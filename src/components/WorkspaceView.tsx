import { useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Calendar,
  CheckCircle2,
  ChevronRight,
  Circle,
  ExternalLink,
  FileText,
  Folder,
  FolderPlus,
  HardDrive,
  ListTodo,
  LogOut,
  Mail,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  clearWorkspaceAccessToken,
  connectGoogleWorkspace,
  getWorkspaceAccessToken,
} from '../firebase';
import {
  createCalendarEvent,
  createGoogleDriveFolder,
  createGoogleTask,
  deleteCalendarEvent,
  deleteGoogleTask,
  fetchWorkspaceSnapshot,
  formatDriveMimeType,
  listGoogleDriveFiles,
  listGoogleTasks,
  readGoogleDriveFilePreview,
  toggleGoogleTaskStatus,
  trashGoogleDriveFile,
  uploadTextFileToDrive,
  WorkspaceAuthError,
  type WorkspaceCalendarEvent,
  type WorkspaceDriveFile,
  type WorkspaceEmailMessage,
  type WorkspaceSnapshot,
  type WorkspaceTask,
} from '../services/workspaceService';
import type { SystemConfig } from '../types';

interface WorkspaceViewProps {
  assistantName: string;
  systemConfig: SystemConfig;
  snapshot: WorkspaceSnapshot | null;
  onSnapshotChange: (next: WorkspaceSnapshot | null) => void;
  onLaunchDialoguePrompt: (prompt: string) => void;
}

interface PendingConfirmation {
  title: string;
  description: string;
  confirmLabel: string;
  destructive?: boolean;
  run: (token: string) => Promise<void>;
}

function formatEventTime(iso: string, isAllDay: boolean): string {
  if (!iso) return 'Scheduled';
  try {
    const dt = new Date(iso);
    if (isAllDay) {
      return dt.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' });
    }
    return dt.toLocaleString([], {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
}

export function WorkspaceView({
  assistantName,
  systemConfig,
  snapshot,
  onSnapshotChange,
  onLaunchDialoguePrompt,
}: WorkspaceViewProps) {
  const [loading, setLoading] = useState(false);
  const [mutating, setMutating] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [pendingConfirm, setPendingConfirm] = useState<PendingConfirmation | null>(null);

  // New calendar event form state
  const nowDate = new Date();
  const todayStr = `${nowDate.getFullYear()}-${String(nowDate.getMonth() + 1).padStart(2, '0')}-${String(nowDate.getDate()).padStart(2, '0')}`;
  const [eventTitle, setEventTitle] = useState('');
  const [eventDate, setEventDate] = useState(todayStr);
  const [eventStartTime, setEventStartTime] = useState('10:00');
  const [eventEndTime, setEventEndTime] = useState('11:00');
  const [eventLocation, setEventLocation] = useState('');

  // New task form state
  const [taskTitle, setTaskTitle] = useState('');
  const [taskDueDate, setTaskDueDate] = useState('');
  const [taskNotes, setTaskNotes] = useState('');

  // Google Drive state
  const [driveQuery, setDriveQuery] = useState('');
  const [driveActiveSearch, setDriveActiveSearch] = useState('');
  const [driveFolderStack, setDriveFolderStack] = useState<Array<{ id: string; name: string }>>([
    { id: 'root', name: 'My Drive' },
  ]);
  const [driveSearching, setDriveSearching] = useState(false);
  const [drivePreviewingId, setDrivePreviewingId] = useState<string | null>(null);
  const [newFolderName, setNewFolderName] = useState('');
  const [uploadFileName, setUploadFileName] = useState('');
  const [uploadFileContent, setUploadFileContent] = useState('');
  const [driveComposerMode, setDriveComposerMode] = useState<'none' | 'folder' | 'note'>('none');

  const currentFolder = driveFolderStack[driveFolderStack.length - 1] || { id: 'root', name: 'My Drive' };
  const token = getWorkspaceAccessToken();
  const isConnected = Boolean(token);

  const syncWorkspace = async (
    activeToken: string,
    preferredListId?: string,
    parentFolderId?: string
  ) => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const targetParent = parentFolderId ?? currentFolder.id;
      const next = await fetchWorkspaceSnapshot(activeToken, preferredListId, targetParent);
      onSnapshotChange(next);
    } catch (err) {
      if (err instanceof WorkspaceAuthError) {
        onSnapshotChange(null);
      }
      setErrorMsg(err instanceof Error ? err.message : 'Unable to sync Google Workspace.');
    } finally {
      setLoading(false);
    }
  };

  const handleConnect = async () => {
    if (loading || systemConfig.killSwitchActive) return;
    setErrorMsg(null);
    setStatusNotice(null);
    setLoading(true);
    try {
      const nextToken = await connectGoogleWorkspace();
      await syncWorkspace(nextToken, snapshot?.selectedTaskListId);
      setStatusNotice('Connected Google Calendar, Google Tasks, Gmail, and Google Drive for this session.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to connect Google Workspace.');
      setLoading(false);
    }
  };

  const handleDisconnect = () => {
    clearWorkspaceAccessToken();
    onSnapshotChange(null);
    setDriveFolderStack([{ id: 'root', name: 'My Drive' }]);
    setDriveQuery('');
    setDriveActiveSearch('');
    setStatusNotice('Disconnected Google Workspace session token.');
  };

  const handleSwitchTaskList = async (listId: string) => {
    const activeToken = getWorkspaceAccessToken();
    if (!activeToken || !snapshot || systemConfig.killSwitchActive) return;
    setLoading(true);
    setErrorMsg(null);
    try {
      const tasks = await listGoogleTasks(activeToken, listId);
      onSnapshotChange({ ...snapshot, selectedTaskListId: listId, tasks });
    } catch (err) {
      if (err instanceof WorkspaceAuthError) {
        onSnapshotChange(null);
      }
      setErrorMsg(err instanceof Error ? err.message : 'Unable to load Google Task list.');
    } finally {
      setLoading(false);
    }
  };

  const handleConfirmExecution = async () => {
    if (!pendingConfirm || mutating || systemConfig.killSwitchActive) return;
    const activeToken = getWorkspaceAccessToken();
    if (!activeToken) {
      setPendingConfirm(null);
      setErrorMsg('Workspace session expired. Please reconnect Google Workspace.');
      return;
    }

    setMutating(true);
    setErrorMsg(null);
    try {
      await pendingConfirm.run(activeToken);
      setPendingConfirm(null);
      if (driveActiveSearch.trim() && snapshot) {
        const refreshedFiles = await listGoogleDriveFiles(activeToken, {
          queryText: driveActiveSearch,
          pageSize: 30,
        });
        const next = await fetchWorkspaceSnapshot(
          activeToken,
          snapshot.selectedTaskListId,
          currentFolder.id
        );
        onSnapshotChange({ ...next, driveFiles: refreshedFiles });
      } else {
        await syncWorkspace(activeToken, snapshot?.selectedTaskListId, currentFolder.id);
      }
    } catch (err) {
      if (err instanceof WorkspaceAuthError) {
        onSnapshotChange(null);
      }
      setErrorMsg(err instanceof Error ? err.message : 'Workspace change failed.');
      setPendingConfirm(null);
    } finally {
      setMutating(false);
    }
  };

  const requestCreateEvent = (e: React.FormEvent) => {
    e.preventDefault();
    if (!eventTitle.trim() || systemConfig.killSwitchActive) return;
    const startLocal = new Date(`${eventDate}T${eventStartTime}:00`);
    const endLocal = new Date(`${eventDate}T${eventEndTime}:00`);
    if (Number.isNaN(startLocal.getTime()) || Number.isNaN(endLocal.getTime()) || endLocal <= startLocal) {
      setErrorMsg('End time must be after start time.');
      return;
    }

    const summary = eventTitle.trim();
    const location = eventLocation.trim();
    setPendingConfirm({
      title: 'Create Google Calendar Event?',
      description: `Add "${summary}" on ${eventDate} from ${eventStartTime} to ${eventEndTime}${location ? ` at ${location}` : ''} to your primary Google Calendar.`,
      confirmLabel: 'Create Event',
      run: async (activeToken) => {
        await createCalendarEvent(activeToken, {
          summary,
          startIso: startLocal.toISOString(),
          endIso: endLocal.toISOString(),
          location,
        });
        setEventTitle('');
        setEventLocation('');
        setStatusNotice(`Added "${summary}" to Google Calendar.`);
      },
    });
  };

  const requestDeleteEvent = (ev: WorkspaceCalendarEvent) => {
    if (systemConfig.killSwitchActive) return;
    setPendingConfirm({
      title: 'Delete Google Calendar Event?',
      description: `Permanently remove "${ev.summary}" (${formatEventTime(ev.start, ev.isAllDay)}) from your primary Google Calendar.`,
      confirmLabel: 'Delete Event',
      destructive: true,
      run: async (activeToken) => {
        await deleteCalendarEvent(activeToken, ev.id);
        setStatusNotice(`Removed "${ev.summary}" from Google Calendar.`);
      },
    });
  };

  const requestCreateTask = (e: React.FormEvent) => {
    e.preventDefault();
    if (!taskTitle.trim() || !snapshot || systemConfig.killSwitchActive) return;
    const title = taskTitle.trim();
    const notes = taskNotes.trim();
    const dueIso = taskDueDate ? new Date(`${taskDueDate}T09:00:00.000Z`).toISOString() : undefined;
    const listId = snapshot.selectedTaskListId;
    const listName =
      snapshot.taskLists.find((l) => l.id === listId)?.title || 'your Google Tasks list';

    setPendingConfirm({
      title: 'Create Google Task?',
      description: `Add "${title}"${taskDueDate ? ` (due ${taskDueDate})` : ''} to ${listName}.`,
      confirmLabel: 'Create Task',
      run: async (activeToken) => {
        await createGoogleTask(activeToken, listId, { title, notes, dueIso });
        setTaskTitle('');
        setTaskDueDate('');
        setTaskNotes('');
        setStatusNotice(`Added "${title}" to Google Tasks.`);
      },
    });
  };

  const requestToggleTask = (task: WorkspaceTask) => {
    if (!snapshot || systemConfig.killSwitchActive) return;
    const nextStatus = task.status === 'completed' ? 'needsAction' : 'completed';
    const listId = snapshot.selectedTaskListId;
    setPendingConfirm({
      title: nextStatus === 'completed' ? 'Mark Google Task Complete?' : 'Reopen Google Task?',
      description: `Change "${task.title}" to ${nextStatus === 'completed' ? 'completed' : 'open'}.`,
      confirmLabel: nextStatus === 'completed' ? 'Mark Complete' : 'Reopen Task',
      run: async (activeToken) => {
        await toggleGoogleTaskStatus(activeToken, listId, task.id, nextStatus);
        setStatusNotice(
          `Updated "${task.title}" to ${nextStatus === 'completed' ? 'completed' : 'open'}.`
        );
      },
    });
  };

  const requestDeleteTask = (task: WorkspaceTask) => {
    if (!snapshot || systemConfig.killSwitchActive) return;
    const listId = snapshot.selectedTaskListId;
    setPendingConfirm({
      title: 'Delete Google Task?',
      description: `Permanently delete "${task.title}" from Google Tasks.`,
      confirmLabel: 'Delete Task',
      destructive: true,
      run: async (activeToken) => {
        await deleteGoogleTask(activeToken, listId, task.id);
        setStatusNotice(`Deleted "${task.title}" from Google Tasks.`);
      },
    });
  };

  const handleDailyBriefing = () => {
    if (!snapshot || systemConfig.killSwitchActive) return;
    const eventsSummary =
      snapshot.events.length > 0
        ? snapshot.events
            .slice(0, 6)
            .map((e) => `- ${e.summary} (${formatEventTime(e.start, e.isAllDay)})`)
            .join('\n')
        : '- No events scheduled for the next 7 days.';
    const tasksSummary =
      snapshot.tasks.filter((t) => t.status === 'needsAction').length > 0
        ? snapshot.tasks
            .filter((t) => t.status === 'needsAction')
            .slice(0, 8)
            .map((t) => `- ${t.title}${t.due ? ` (due ${t.due.slice(0, 10)})` : ''}`)
            .join('\n')
        : '- All current Google Tasks are completed.';
    const inboxSummary =
      snapshot.emails.length > 0
        ? snapshot.emails
            .slice(0, 5)
            .map((m) => `- ${m.unread ? '[Unread] ' : ''}${m.subject} (from ${m.from})`)
            .join('\n')
        : '- Inbox is clear.';

    onLaunchDialoguePrompt(
      `Give me a crisp daily briefing and help me prioritize my day based on my connected Google Workspace:\n\nUpcoming Calendar:\n${eventsSummary}\n\nOpen Google Tasks:\n${tasksSummary}\n\nRecent Inbox Emails:\n${inboxSummary}`
    );
  };

  const handleDiscussEmail = (email: WorkspaceEmailMessage) => {
    if (systemConfig.killSwitchActive) return;
    onLaunchDialoguePrompt(
      `Summarize this email, highlight any follow-up actions, and draft a concise reply I can copy if needed:\n\nFrom: ${email.from}\nSubject: ${email.subject}\nDate: ${email.date}\nSnippet: ${email.snippet}`
    );
  };

  const loadDriveFolder = async (folderId: string, nextStack: Array<{ id: string; name: string }>) => {
    const activeToken = getWorkspaceAccessToken();
    if (!activeToken || !snapshot || systemConfig.killSwitchActive) return;
    setDriveSearching(true);
    setErrorMsg(null);
    try {
      const files = await listGoogleDriveFiles(activeToken, {
        parentId: folderId,
        pageSize: 30,
      });
      setDriveFolderStack(nextStack);
      setDriveQuery('');
      setDriveActiveSearch('');
      onSnapshotChange({ ...snapshot, driveFiles: files, drivePermissionMissing: false });
    } catch (err) {
      if (err instanceof WorkspaceAuthError) {
        onSnapshotChange(null);
      }
      setErrorMsg(err instanceof Error ? err.message : 'Unable to open Google Drive folder.');
    } finally {
      setDriveSearching(false);
    }
  };

  const handleOpenDriveFolder = (folder: WorkspaceDriveFile) => {
    const existingIdx = driveFolderStack.findIndex((f) => f.id === folder.id);
    const nextStack =
      existingIdx >= 0
        ? driveFolderStack.slice(0, existingIdx + 1)
        : [...driveFolderStack, { id: folder.id, name: folder.name }];
    void loadDriveFolder(folder.id, nextStack);
  };

  const handleBreadcrumbClick = (index: number) => {
    const target = driveFolderStack[index];
    if (!target) return;
    void loadDriveFolder(target.id, driveFolderStack.slice(0, index + 1));
  };

  const handleGoUpFolder = () => {
    if (driveFolderStack.length <= 1) return;
    const nextStack = driveFolderStack.slice(0, -1);
    const parent = nextStack[nextStack.length - 1];
    void loadDriveFolder(parent.id, nextStack);
  };

  const handleSearchDrive = async (e?: React.FormEvent, overrideQuery?: string) => {
    e?.preventDefault();
    const activeToken = getWorkspaceAccessToken();
    if (!activeToken || !snapshot || systemConfig.killSwitchActive) return;
    const targetQuery = (overrideQuery !== undefined ? overrideQuery : driveQuery).trim();
    setDriveSearching(true);
    setErrorMsg(null);
    try {
      const files = targetQuery
        ? await listGoogleDriveFiles(activeToken, { queryText: targetQuery, pageSize: 30 })
        : await listGoogleDriveFiles(activeToken, { parentId: currentFolder.id, pageSize: 30 });
      setDriveActiveSearch(targetQuery);
      onSnapshotChange({ ...snapshot, driveFiles: files, drivePermissionMissing: false });
    } catch (err) {
      if (err instanceof WorkspaceAuthError) {
        onSnapshotChange(null);
      }
      setErrorMsg(err instanceof Error ? err.message : 'Unable to search Google Drive.');
    } finally {
      setDriveSearching(false);
    }
  };

  const requestCreateDriveFolder = (e: React.FormEvent) => {
    e.preventDefault();
    const folderName = newFolderName.trim();
    if (!folderName || systemConfig.killSwitchActive) return;
    const targetFolderId = currentFolder.id;
    const targetFolderLabel = currentFolder.id === 'root' ? 'My Drive' : `"${currentFolder.name}"`;
    setPendingConfirm({
      title: 'Create Google Drive Folder?',
      description: `Create a new folder named "${folderName}" inside ${targetFolderLabel}.`,
      confirmLabel: 'Create Folder',
      run: async (activeToken) => {
        await createGoogleDriveFolder(activeToken, folderName, targetFolderId);
        setNewFolderName('');
        setDriveComposerMode('none');
        setDriveActiveSearch('');
        setDriveQuery('');
        setStatusNotice(`Created folder "${folderName}" in ${targetFolderLabel}.`);
      },
    });
  };

  const requestUploadDriveNote = (e: React.FormEvent) => {
    e.preventDefault();
    const rawName = uploadFileName.trim();
    const content = uploadFileContent;
    if (!rawName || !content.trim() || systemConfig.killSwitchActive) return;
    const fileName = rawName.includes('.') ? rawName : `${rawName}.txt`;
    const targetFolderId = currentFolder.id;
    const targetFolderLabel = currentFolder.id === 'root' ? 'My Drive' : `"${currentFolder.name}"`;
    setPendingConfirm({
      title: 'Save File to Google Drive?',
      description: `Upload a new text file named "${fileName}" (${content.length} characters) to ${targetFolderLabel}.`,
      confirmLabel: 'Upload File',
      run: async (activeToken) => {
        await uploadTextFileToDrive(activeToken, {
          name: fileName,
          content,
          mimeType: fileName.endsWith('.md') ? 'text/markdown' : 'text/plain',
          parentId: targetFolderId,
        });
        setUploadFileName('');
        setUploadFileContent('');
        setDriveComposerMode('none');
        setDriveActiveSearch('');
        setDriveQuery('');
        setStatusNotice(`Saved "${fileName}" to ${targetFolderLabel}.`);
      },
    });
  };

  const requestTrashDriveFile = (file: WorkspaceDriveFile) => {
    if (systemConfig.killSwitchActive) return;
    setPendingConfirm({
      title: 'Move Google Drive Item to Trash?',
      description: `Move "${file.name}" (${formatDriveMimeType(file.mimeType)}) to your Google Drive Trash. You can restore it later from Drive Trash.`,
      confirmLabel: 'Move to Trash',
      destructive: true,
      run: async (activeToken) => {
        await trashGoogleDriveFile(activeToken, file.id);
        setStatusNotice(`Moved "${file.name}" to Google Drive Trash.`);
      },
    });
  };

  const handleDiscussDriveFile = async (file: WorkspaceDriveFile) => {
    if (systemConfig.killSwitchActive) return;
    const activeToken = getWorkspaceAccessToken();
    if (!activeToken) {
      setErrorMsg('Workspace session expired. Please reconnect Google Workspace.');
      return;
    }
    setDrivePreviewingId(file.id);
    setErrorMsg(null);
    try {
      const preview = await readGoogleDriveFilePreview(activeToken, file);
      if (preview) {
        onLaunchDialoguePrompt(
          `Summarize this Google Drive file and call out key takeaways or next steps:\n\nFile: ${file.name} (${formatDriveMimeType(file.mimeType)})\nContent preview:\n${preview}`
        );
      } else {
        onLaunchDialoguePrompt(
          `Help me organize or follow up on my Google Drive file "${file.name}" (${formatDriveMimeType(file.mimeType)}).${file.webViewLink ? ` Link: ${file.webViewLink}` : ''} (The file content is binary or not previewable as plain text.)`
        );
      }
    } catch (err) {
      if (err instanceof WorkspaceAuthError) {
        onSnapshotChange(null);
      }
      setErrorMsg(err instanceof Error ? err.message : 'Unable to read Google Drive file preview.');
    } finally {
      setDrivePreviewingId(null);
    }
  };

  const formatFileSize = (bytes: number | null): string => {
    if (bytes === null || Number.isNaN(bytes) || bytes < 0) return '';
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  };

  return (
    <div className="space-y-6">
      {systemConfig.killSwitchActive && (
        <div className="rounded-xl border border-red-300 dark:border-red-900 bg-red-50/70 dark:bg-red-950/30 p-5 text-sm text-red-800 dark:text-red-200">
          {systemConfig.killSwitchReason ||
            `${assistantName} is currently paused by her creator. Google Workspace actions are disabled.`}
        </div>
      )}

      {/* Connection Header */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1 max-w-2xl">
            <h2 className="text-lg font-display font-semibold text-slate-900 dark:text-white">
              Google Calendar, Tasks, Gmail &amp; Drive
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-400">
              Connect your Google Workspace directly in this browser session so {assistantName} can read inbox briefings, inspect upcoming events, sync tasks, and browse or save Google Drive files. Every change asks for your confirmation first.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {isConnected ? (
              <>
                <button
                  type="button"
                  disabled={loading || systemConfig.killSwitchActive}
                  onClick={() => token && void syncWorkspace(token, snapshot?.selectedTaskListId)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                  <span>{loading ? 'Syncing...' : 'Refresh'}</span>
                </button>
                <button
                  type="button"
                  disabled={!snapshot || systemConfig.killSwitchActive}
                  onClick={handleDailyBriefing}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Daily Briefing with {assistantName}</span>
                </button>
                <button
                  type="button"
                  onClick={handleDisconnect}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-red-600 border border-slate-200 dark:border-slate-700 rounded-lg transition-colors whitespace-nowrap shrink-0"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>Disconnect</span>
                </button>
              </>
            ) : (
              <button
                type="button"
                disabled={loading || systemConfig.killSwitchActive}
                onClick={() => void handleConnect()}
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                <ShieldCheck className="w-4 h-4" />
                <span>{loading ? 'Connecting...' : 'Connect Google Workspace'}</span>
              </button>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-4 text-xs text-slate-500 dark:text-slate-400 pt-1">
          <span>
            Session status:{' '}
            <strong
              className={
                isConnected
                  ? 'text-emerald-600 dark:text-emerald-400 font-medium'
                  : 'text-slate-700 dark:text-slate-300 font-medium'
              }
            >
              {isConnected ? 'Connected (in-memory only)' : 'Not connected'}
            </strong>
          </span>
          {snapshot?.syncedAt && (
            <span className="tabular-nums">
              Last synced: {new Date(snapshot.syncedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
            </span>
          )}
        </div>

        {errorMsg && <p className="text-xs text-red-600 dark:text-red-400">{errorMsg}</p>}
        {statusNotice && <p className="text-xs text-blue-600 dark:text-blue-400">{statusNotice}</p>}
      </div>

      {!isConnected || !snapshot ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-8 text-center space-y-3">
          <p className="text-sm font-medium text-slate-900 dark:text-white">
            Connect Google Calendar, Tasks, Gmail, and Drive to unlock live briefings &amp; file workflows
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 max-w-lg mx-auto leading-relaxed">
            Access tokens stay strictly in memory for your active tab and clear automatically when you sign out or disconnect. No Workspace credentials are stored on the server.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Calendar Column */}
          <section className="lg:col-span-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Calendar className="w-4 h-4 text-blue-600" />
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Upcoming Events ({snapshot.events.length})
                </h3>
              </div>
            </div>

            <form onSubmit={requestCreateEvent} className="space-y-2.5 p-3 rounded-lg bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-800">
              <input
                type="text"
                required
                maxLength={120}
                value={eventTitle}
                onChange={(e) => setEventTitle(e.target.value)}
                placeholder="New calendar event title..."
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100"
              />
              <div className="grid grid-cols-3 gap-2">
                <input
                  type="date"
                  required
                  value={eventDate}
                  onChange={(e) => setEventDate(e.target.value)}
                  className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 text-[11px] text-slate-900 dark:text-slate-100"
                />
                <input
                  type="time"
                  required
                  value={eventStartTime}
                  onChange={(e) => setEventStartTime(e.target.value)}
                  className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 text-[11px] text-slate-900 dark:text-slate-100"
                />
                <input
                  type="time"
                  required
                  value={eventEndTime}
                  onChange={(e) => setEventEndTime(e.target.value)}
                  className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 text-[11px] text-slate-900 dark:text-slate-100"
                />
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  maxLength={120}
                  value={eventLocation}
                  onChange={(e) => setEventLocation(e.target.value)}
                  placeholder="Location or link (optional)"
                  className="flex-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100"
                />
                <button
                  type="submit"
                  disabled={mutating || !eventTitle.trim() || systemConfig.killSwitchActive}
                  className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50 rounded-lg whitespace-nowrap shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add</span>
                </button>
              </div>
            </form>

            <div className="divide-y divide-slate-200 dark:divide-slate-800 max-h-[380px] overflow-y-auto">
              {snapshot.events.length === 0 ? (
                <p className="py-6 text-xs text-slate-500 dark:text-slate-400">
                  No events scheduled in the next 7 days.
                </p>
              ) : (
                snapshot.events.map((ev) => (
                  <div key={ev.id} className="py-3 flex items-start justify-between gap-2">
                    <div className="min-w-0 space-y-0.5">
                      <p className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                        {ev.summary}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                        {formatEventTime(ev.start, ev.isAllDay)}
                      </p>
                      {ev.location && (
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                          {ev.location}
                        </p>
                      )}
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      {ev.htmlLink && (
                        <a
                          href={ev.htmlLink}
                          target="_blank"
                          rel="noreferrer"
                          aria-label="Open in Google Calendar"
                          className="p-1 text-slate-400 hover:text-blue-600"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                      )}
                      <button
                        type="button"
                        disabled={mutating || systemConfig.killSwitchActive}
                        onClick={() => requestDeleteEvent(ev)}
                        aria-label="Delete calendar event"
                        className="p-1 text-slate-400 hover:text-red-600 disabled:opacity-40"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </section>

          {/* Google Tasks Column */}
          <section className="lg:col-span-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <ListTodo className="w-4 h-4 text-emerald-600" />
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Google Tasks ({snapshot.tasks.length})
                </h3>
              </div>

              <select
                aria-label="Task list"
                value={snapshot.selectedTaskListId}
                onChange={(e) => void handleSwitchTaskList(e.target.value)}
                className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1 text-xs text-slate-700 dark:text-slate-200 max-w-[140px]"
              >
                {snapshot.taskLists.map((list) => (
                  <option key={list.id} value={list.id}>
                    {list.title}
                  </option>
                ))}
              </select>
            </div>

            <form onSubmit={requestCreateTask} className="space-y-2 p-3 rounded-lg bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-800">
              <input
                type="text"
                required
                maxLength={140}
                value={taskTitle}
                onChange={(e) => setTaskTitle(e.target.value)}
                placeholder="New Google Task..."
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100"
              />
              <div className="flex items-center gap-2">
                <input
                  type="date"
                  value={taskDueDate}
                  onChange={(e) => setTaskDueDate(e.target.value)}
                  className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 text-[11px] text-slate-900 dark:text-slate-100"
                />
                <input
                  type="text"
                  maxLength={200}
                  value={taskNotes}
                  onChange={(e) => setTaskNotes(e.target.value)}
                  placeholder="Optional notes"
                  className="flex-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 text-xs text-slate-900 dark:text-slate-100"
                />
                <button
                  type="submit"
                  disabled={mutating || !taskTitle.trim() || systemConfig.killSwitchActive}
                  className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50 rounded-lg whitespace-nowrap shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add</span>
                </button>
              </div>
            </form>

            <div className="divide-y divide-slate-200 dark:divide-slate-800 max-h-[380px] overflow-y-auto">
              {snapshot.tasks.length === 0 ? (
                <p className="py-6 text-xs text-slate-500 dark:text-slate-400">
                  No tasks in this list yet.
                </p>
              ) : (
                snapshot.tasks.map((task) => {
                  const done = task.status === 'completed';
                  return (
                    <div key={task.id} className="py-2.5 flex items-start justify-between gap-2">
                      <button
                        type="button"
                        disabled={mutating || systemConfig.killSwitchActive}
                        onClick={() => requestToggleTask(task)}
                        className="flex items-start gap-2 text-left min-w-0 flex-1 disabled:opacity-50"
                      >
                        {done ? (
                          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                        ) : (
                          <Circle className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
                        )}
                        <div className="min-w-0">
                          <p
                            className={`text-xs font-medium truncate ${
                              done
                                ? 'line-through text-slate-400'
                                : 'text-slate-900 dark:text-white'
                            }`}
                          >
                            {task.title}
                          </p>
                          {task.due && (
                            <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                              Due {task.due.slice(0, 10)}
                            </p>
                          )}
                        </div>
                      </button>
                      <button
                        type="button"
                        disabled={mutating || systemConfig.killSwitchActive}
                        onClick={() => requestDeleteTask(task)}
                        aria-label="Delete Google Task"
                        className="p-1 text-slate-400 hover:text-red-600 shrink-0 disabled:opacity-40"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  );
                })
              )}
            </div>
          </section>

          {/* Gmail Inbox Column */}
          <section className="lg:col-span-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Mail className="w-4 h-4 text-rose-500" />
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Recent Inbox ({snapshot.emails.length})
                </h3>
              </div>
              <span className="text-[11px] text-slate-400">Read-only</span>
            </div>

            <div className="divide-y divide-slate-200 dark:divide-slate-800 max-h-[490px] overflow-y-auto">
              {snapshot.emails.length === 0 ? (
                <p className="py-6 text-xs text-slate-500 dark:text-slate-400">
                  No recent inbox messages found.
                </p>
              ) : (
                snapshot.emails.map((email) => (
                  <div key={email.id} className="py-3 space-y-1.5">
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-xs font-semibold text-slate-900 dark:text-white line-clamp-1">
                        {email.unread && (
                          <span
                            aria-label="Unread"
                            className="inline-block w-1.5 h-1.5 rounded-full bg-blue-600 mr-1.5 align-middle"
                          />
                        )}
                        {email.subject}
                      </p>
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                      {email.from}
                    </p>
                    {email.snippet && (
                      <p className="text-[11px] text-slate-600 dark:text-slate-300 line-clamp-2 leading-relaxed">
                        {email.snippet}
                      </p>
                    )}
                    <button
                      type="button"
                      disabled={systemConfig.killSwitchActive}
                      onClick={() => handleDiscussEmail(email)}
                      className="inline-flex items-center gap-1 text-[11px] font-medium text-blue-600 dark:text-blue-400 hover:underline disabled:opacity-50"
                    >
                      <Sparkles className="w-3 h-3" />
                      <span>Summarize or draft reply with {assistantName}</span>
                    </button>
                  </div>
                ))
              )}
            </div>
          </section>

          {/* Google Drive Section (Full Width Below) */}
          <section className="lg:col-span-12 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <HardDrive className="w-4 h-4 text-sky-600" />
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Google Drive ({snapshot.driveFiles.length})
                </h3>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <form onSubmit={(e) => void handleSearchDrive(e)} className="flex items-center gap-1.5">
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={driveQuery}
                      onChange={(e) => setDriveQuery(e.target.value)}
                      placeholder="Search Drive files..."
                      aria-label="Search Google Drive files"
                      className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 pl-8 pr-7 py-1.5 text-xs text-slate-900 dark:text-slate-100 w-44 sm:w-56"
                    />
                    {driveQuery && (
                      <button
                        type="button"
                        onClick={() => {
                          setDriveQuery('');
                          void handleSearchDrive(undefined, '');
                        }}
                        aria-label="Clear Drive search"
                        className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                  <button
                    type="submit"
                    disabled={driveSearching || systemConfig.killSwitchActive}
                    className="px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 disabled:opacity-50 rounded-lg whitespace-nowrap shrink-0"
                  >
                    {driveSearching ? 'Searching...' : 'Search'}
                  </button>
                </form>

                <button
                  type="button"
                  disabled={systemConfig.killSwitchActive}
                  onClick={() =>
                    setDriveComposerMode((m) => (m === 'folder' ? 'none' : 'folder'))
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 rounded-lg whitespace-nowrap shrink-0"
                >
                  <FolderPlus className="w-3.5 h-3.5" />
                  <span>New Folder</span>
                </button>

                <button
                  type="button"
                  disabled={systemConfig.killSwitchActive}
                  onClick={() =>
                    setDriveComposerMode((m) => (m === 'note' ? 'none' : 'note'))
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50 rounded-lg whitespace-nowrap shrink-0"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>Save Note to Drive</span>
                </button>
              </div>
            </div>

            {/* Folder Breadcrumb Trail */}
            <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-800">
              <div className="flex flex-wrap items-center gap-1 min-w-0 text-xs">
                {driveFolderStack.length > 1 && !driveActiveSearch && (
                  <button
                    type="button"
                    disabled={driveSearching}
                    onClick={handleGoUpFolder}
                    aria-label="Go up one folder"
                    className="inline-flex items-center gap-1 mr-1.5 px-2 py-0.5 rounded-md text-slate-600 dark:text-slate-300 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50"
                  >
                    <ArrowLeft className="w-3 h-3" />
                    <span>Up</span>
                  </button>
                )}
                {driveActiveSearch ? (
                  <span className="text-slate-600 dark:text-slate-300">
                    Search results for{' '}
                    <strong className="font-semibold text-slate-900 dark:text-white">
                      &ldquo;{driveActiveSearch}&rdquo;
                    </strong>
                    <button
                      type="button"
                      onClick={() => {
                        setDriveQuery('');
                        void handleSearchDrive(undefined, '');
                      }}
                      className="ml-2 text-blue-600 dark:text-blue-400 hover:underline font-medium"
                    >
                      Back to {currentFolder.name}
                    </button>
                  </span>
                ) : (
                  driveFolderStack.map((crumb, idx) => {
                    const isLast = idx === driveFolderStack.length - 1;
                    return (
                      <span key={crumb.id} className="inline-flex items-center gap-1 min-w-0">
                        {idx > 0 && (
                          <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        )}
                        <button
                          type="button"
                          disabled={isLast || driveSearching}
                          onClick={() => handleBreadcrumbClick(idx)}
                          className={`truncate max-w-[160px] ${
                            isLast
                              ? 'font-semibold text-slate-900 dark:text-white cursor-default'
                              : 'text-slate-600 dark:text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 hover:underline'
                          }`}
                        >
                          {crumb.name}
                        </button>
                      </span>
                    );
                  })
                )}
              </div>
              {driveSearching && (
                <span className="text-[11px] text-slate-500 dark:text-slate-400">Loading...</span>
              )}
            </div>

            {snapshot.drivePermissionMissing && (
              <div className="rounded-lg border border-amber-200 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/30 p-3 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-800 dark:text-amber-200">
                <span>
                  Google Drive access was not granted in your current session. Reconnect to enable Drive file browsing, uploads, and summarization.
                </span>
                <button
                  type="button"
                  onClick={() => void handleConnect()}
                  className="px-3 py-1 font-medium text-amber-900 dark:text-amber-100 bg-amber-200/70 dark:bg-amber-900/50 hover:bg-amber-200 rounded-md whitespace-nowrap shrink-0"
                >
                  Reconnect Workspace
                </button>
              </div>
            )}

            {driveComposerMode === 'folder' && (
              <form
                onSubmit={requestCreateDriveFolder}
                className="flex flex-wrap items-center gap-2 p-3 rounded-lg bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-800"
              >
                <input
                  type="text"
                  required
                  maxLength={120}
                  value={newFolderName}
                  onChange={(e) => setNewFolderName(e.target.value)}
                  placeholder="New folder name..."
                  className="flex-1 min-w-[200px] rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs text-slate-900 dark:text-slate-100"
                />
                <button
                  type="submit"
                  disabled={mutating || !newFolderName.trim()}
                  className="px-3.5 py-1.5 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50 rounded-lg whitespace-nowrap shrink-0"
                >
                  Create Folder
                </button>
                <button
                  type="button"
                  onClick={() => setDriveComposerMode('none')}
                  className="px-3 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-slate-900"
                >
                  Cancel
                </button>
              </form>
            )}

            {driveComposerMode === 'note' && (
              <form
                onSubmit={requestUploadDriveNote}
                className="space-y-2.5 p-3 rounded-lg bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-800"
              >
                <input
                  type="text"
                  required
                  maxLength={120}
                  value={uploadFileName}
                  onChange={(e) => setUploadFileName(e.target.value)}
                  placeholder="File name (e.g., meeting-notes.md or plan.txt)"
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs text-slate-900 dark:text-slate-100"
                />
                <textarea
                  required
                  rows={4}
                  value={uploadFileContent}
                  onChange={(e) => setUploadFileContent(e.target.value)}
                  placeholder="Write text or markdown content to save directly to Google Drive..."
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 resize-y"
                />
                <div className="flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setDriveComposerMode('none')}
                    className="px-3 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-slate-900"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={mutating || !uploadFileName.trim() || !uploadFileContent.trim()}
                    className="px-3.5 py-1.5 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50 rounded-lg whitespace-nowrap shrink-0"
                  >
                    Upload to Drive
                  </button>
                </div>
              </form>
            )}

            <div className="divide-y divide-slate-200 dark:divide-slate-800 max-h-[380px] overflow-y-auto">
              {snapshot.driveFiles.length === 0 ? (
                <p className="py-6 text-xs text-slate-500 dark:text-slate-400 text-center">
                  {snapshot.drivePermissionMissing
                    ? 'Reconnect Google Workspace to view your Google Drive files.'
                    : driveQuery.trim()
                    ? `No Google Drive files match "${driveQuery.trim()}".`
                    : 'No files found in Google Drive yet.'}
                </p>
              ) : (
                snapshot.driveFiles.map((file) => {
                  const isFolder = file.mimeType === 'application/vnd.google-apps.folder';
                  const sizeLabel = formatFileSize(file.size);
                  return (
                    <div
                      key={file.id}
                      className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                    >
                      <div className="flex items-start gap-2.5 min-w-0">
                        {isFolder ? (
                          <Folder className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
                        ) : (
                          <FileText className="w-4 h-4 text-sky-600 shrink-0 mt-0.5" />
                        )}
                        <div className="min-w-0 space-y-0.5">
                          {isFolder ? (
                            <button
                              type="button"
                              disabled={driveSearching || systemConfig.killSwitchActive}
                              onClick={() => handleOpenDriveFolder(file)}
                              className="text-left text-xs font-semibold text-slate-900 dark:text-white hover:text-blue-600 dark:hover:text-blue-400 hover:underline truncate block max-w-full"
                            >
                              {file.name}
                            </button>
                          ) : (
                            <p className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                              {file.name}
                            </p>
                          )}
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                            {formatDriveMimeType(file.mimeType)}
                            {sizeLabel ? ` · ${sizeLabel}` : ''}
                            {file.modifiedTime
                              ? ` · Updated ${new Date(file.modifiedTime).toLocaleDateString([], { month: 'short', day: 'numeric' })}`
                              : ''}
                            {file.shared ? ' · Shared' : ''}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0 pl-6 sm:pl-0">
                        {isFolder ? (
                          <button
                            type="button"
                            disabled={driveSearching || systemConfig.killSwitchActive}
                            onClick={() => handleOpenDriveFolder(file)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40 hover:bg-amber-100 dark:hover:bg-amber-950/70 rounded-md disabled:opacity-50 whitespace-nowrap shrink-0"
                          >
                            <Folder className="w-3 h-3" />
                            <span>Open</span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={drivePreviewingId === file.id || systemConfig.killSwitchActive}
                            onClick={() => void handleDiscussDriveFile(file)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-blue-600 dark:text-blue-400 bg-blue-50 dark:bg-blue-950/40 hover:bg-blue-100 dark:hover:bg-blue-950/70 rounded-md disabled:opacity-50 whitespace-nowrap shrink-0"
                          >
                            <Sparkles className="w-3 h-3" />
                            <span>
                              {drivePreviewingId === file.id ? 'Reading...' : `Ask ${assistantName}`}
                            </span>
                          </button>
                        )}
                        {file.webViewLink && (
                          <a
                            href={file.webViewLink}
                            target="_blank"
                            rel="noreferrer"
                            aria-label={`Open ${file.name} in Google Drive`}
                            className="p-1.5 text-slate-400 hover:text-blue-600"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                          </a>
                        )}
                        <button
                          type="button"
                          disabled={mutating || systemConfig.killSwitchActive}
                          onClick={() => requestTrashDriveFile(file)}
                          aria-label={`Move ${file.name} to Trash`}
                          className="p-1.5 text-slate-400 hover:text-red-600 disabled:opacity-40"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </section>
        </div>
      )}

      {/* Explicit Confirmation Modal */}
      {pendingConfirm && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="workspace-confirm-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4"
        >
          <div className="max-w-md w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4 shadow-xl">
            <div className="flex items-start gap-3">
              <div
                className={`p-2 rounded-lg shrink-0 ${
                  pendingConfirm.destructive
                    ? 'bg-red-50 dark:bg-red-950/50 text-red-600'
                    : 'bg-blue-50 dark:bg-blue-950/50 text-blue-600'
                }`}
              >
                {pendingConfirm.destructive ? (
                  <AlertTriangle className="w-5 h-5" />
                ) : (
                  <ShieldCheck className="w-5 h-5" />
                )}
              </div>
              <div className="space-y-1">
                <h3
                  id="workspace-confirm-title"
                  className="text-base font-display font-semibold text-slate-900 dark:text-white"
                >
                  {pendingConfirm.title}
                </h3>
                <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                  {pendingConfirm.description}
                </p>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={mutating}
                onClick={() => setPendingConfirm(null)}
                className="px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={mutating}
                onClick={() => void handleConfirmExecution()}
                className={`px-4 py-2 text-xs font-medium text-white rounded-lg disabled:opacity-50 ${
                  pendingConfirm.destructive
                    ? 'bg-red-600 hover:bg-red-700'
                    : 'bg-blue-600 hover:bg-blue-700'
                }`}
              >
                {mutating ? 'Applying...' : pendingConfirm.confirmLabel}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
