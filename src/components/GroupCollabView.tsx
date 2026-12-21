import { useRef, useState } from 'react';
import {
  CheckCircle2,
  Circle,
  Clock,
  ExternalLink,
  FileText,
  HardDrive,
  ListChecks,
  Mic,
  MicOff,
  Pin,
  Plus,
  ShieldCheck,
  Sparkles,
  Trash2,
  Users,
} from 'lucide-react';
import {
  connectGoogleWorkspace,
  getAuthHeaders,
  getWorkspaceAccessToken,
} from '../firebase';
import {
  sanitizeDriveFilename,
  uploadTextFileToDrive,
  WorkspaceAuthError,
} from '../services/workspaceService';
import { blobToBase64, isAudioRecordingSupported, pickSupportedAudioMimeType } from '../utils/audio';
import {
  createGroupMeeting,
  createGroupNote,
  createGroupTask,
  deleteGroupMeeting,
  deleteGroupNote,
  deleteGroupTask,
  markMeetingTasksSynced,
  updateGroupNote,
  updateGroupTask,
} from '../services/firestoreService';
import { formatTimestamp } from '../utils/environment';
import type {
  GroupMeeting,
  GroupMember,
  GroupNote,
  GroupTask,
  NoteCategory,
  SystemConfig,
  TaskPriority,
  TaskStatus,
} from '../types';

interface GroupCollabViewProps {
  uid: string;
  userDisplayName: string;
  tasks: GroupTask[];
  notes: GroupNote[];
  meetings: GroupMeeting[];
  groupMembers: GroupMember[];
  systemConfig: SystemConfig;
}

type CollabTab = 'tasks' | 'notes' | 'meetings';

const SAMPLE_MEETING_TRANSCRIPT = `Aaron: Let's finalize the beta rollout checklist before Friday.
Maya: I finished testing voice commands on iOS Safari. Latency felt crisp, though we should add a quick reminder for microphone permissions.
Devon: I'll organize the shared onboarding notes and update the troubleshooting guide for Windows 11 DNS stalls by Thursday.
Aaron: Great. Decision: we stay in Group Beta until next Wednesday, then switch to Public Access if zero kill-switch incidents occur.
Maya: Open question—do we want default persona set to Sharp Peer or Chief of Staff for new public users?`;

export function GroupCollabView({
  uid,
  userDisplayName,
  tasks,
  notes,
  meetings,
  groupMembers,
  systemConfig,
}: GroupCollabViewProps) {
  const [tab, setTab] = useState<CollabTab>('tasks');

  // Shared Tasks state
  const [taskFilter, setTaskFilter] = useState<'all' | TaskStatus>('all');
  const [taskTitle, setTaskTitle] = useState('');
  const [taskDesc, setTaskDesc] = useState('');
  const [taskPriority, setTaskPriority] = useState<TaskPriority>('medium');
  const [taskAssignee, setTaskAssignee] = useState(userDisplayName || 'Group');
  const [taskDue, setTaskDue] = useState('');
  const [savingTask, setSavingTask] = useState(false);

  // Collaborative Notes state
  const [activeNoteId, setActiveNoteId] = useState<string | null>(notes[0]?.id || null);
  const [noteTitle, setNoteTitle] = useState('');
  const [noteCategory, setNoteCategory] = useState<NoteCategory>('brainstorm');
  const [noteContent, setNoteContent] = useState('');
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const [savingNote, setSavingNote] = useState(false);
  const [refiningNote, setRefiningNote] = useState(false);

  // Meeting Summarizer state
  const [transcript, setTranscript] = useState(SAMPLE_MEETING_TRANSCRIPT);
  const [summarizing, setSummarizing] = useState(false);
  const [recordingMeeting, setRecordingMeeting] = useState(false);
  const [transcribingMeeting, setTranscribingMeeting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [savedDriveFile, setSavedDriveFile] = useState<{ name: string; webViewLink: string } | null>(null);
  const [savingToDrive, setSavingToDrive] = useState(false);
  const [pendingDriveExport, setPendingDriveExport] = useState<{
    kind: 'note' | 'meeting';
    fileName: string;
    title: string;
    content: string;
  } | null>(null);

  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);

  const activeMemberUids = Array.from(
    new Set([
      uid,
      ...groupMembers.filter((m) => m.status === 'active' && m.memberUid).map((m) => m.memberUid),
      ...tasks.flatMap((t) => t.memberUids || []),
      ...notes.flatMap((n) => n.memberUids || []),
      ...meetings.flatMap((m) => m.memberUids || []),
    ])
  ).slice(0, 50);

  const memberNames = Array.from(
    new Set([
      userDisplayName || 'Member',
      ...groupMembers.filter((m) => m.status === 'active').map((m) => m.displayName),
      ...tasks.map((t) => t.assignedToName).filter(Boolean),
      ...tasks.map((t) => t.createdByName).filter(Boolean),
      'Group',
    ])
  );

  // Tasks handlers
  const handleAddTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!taskTitle.trim() || savingTask) return;
    setSavingTask(true);
    setErrorMsg(null);
    try {
      await createGroupTask({
        title: taskTitle,
        description: taskDesc,
        priority: taskPriority,
        assignedToName: taskAssignee,
        dueDate: taskDue,
        createdByUid: uid,
        createdByName: userDisplayName || 'Member',
        memberUids: activeMemberUids,
      });
      setTaskTitle('');
      setTaskDesc('');
      setTaskDue('');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to create task.');
    } finally {
      setSavingTask(false);
    }
  };

  const cycleTaskStatus = (task: GroupTask) => {
    const next: TaskStatus =
      task.status === 'todo'
        ? 'in_progress'
        : task.status === 'in_progress'
        ? 'done'
        : 'todo';
    setErrorMsg(null);
    void updateGroupTask(task.id, { status: next }).catch((err) =>
      setErrorMsg(err instanceof Error ? err.message : 'Unable to update task status.')
    );
  };

  const filteredTasks = tasks.filter((t) => taskFilter === 'all' || t.status === taskFilter);

  // Notes handlers
  const activeNote = notes.find((n) => n.id === activeNoteId) || null;

  const startNewNote = () => {
    setEditingNoteId('new');
    setNoteTitle('');
    setNoteCategory('brainstorm');
    setNoteContent('');
  };

  const startEditNote = (note: GroupNote) => {
    setActiveNoteId(note.id);
    setEditingNoteId(note.id);
    setNoteTitle(note.title);
    setNoteCategory(note.category);
    setNoteContent(note.content);
  };

  const handleSaveNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!noteTitle.trim() || savingNote) return;
    setSavingNote(true);
    setErrorMsg(null);
    try {
      if (editingNoteId === 'new' || !editingNoteId) {
        const id = await createGroupNote({
          title: noteTitle,
          category: noteCategory,
          content: noteContent,
          createdByUid: uid,
          lastEditedByName: userDisplayName || 'Member',
          memberUids: activeMemberUids,
        });
        setActiveNoteId(id);
      } else {
        await updateGroupNote(editingNoteId, {
          title: noteTitle,
          category: noteCategory,
          content: noteContent,
          lastEditedByName: userDisplayName || 'Member',
        });
      }
      setEditingNoteId(null);
      setStatusNotice('Collaborative note saved and synced with group members.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save note.');
    } finally {
      setSavingNote(false);
    }
  };

  const handleRefineNote = async (note: GroupNote) => {
    if (refiningNote || systemConfig.killSwitchActive || !note.content.trim()) return;
    setRefiningNote(true);
    setErrorMsg(null);
    setStatusNotice(null);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/assistant/refine-note', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          title: note.title,
          content: note.content,
          killSwitchActive: systemConfig.killSwitchActive,
        }),
      });
      const data = (await res.json()) as {
        refinedContent?: string;
        extractedTasks?: Array<{ title: string; priority: TaskPriority }>;
        error?: string;
      };
      if (!res.ok || !data.refinedContent) {
        throw new Error(data.error || 'Unable to refine note.');
      }
      await updateGroupNote(note.id, {
        content: data.refinedContent,
        lastEditedByName: `${userDisplayName || 'Member'} (AI Refined)`,
      });
      const extracted = data.extractedTasks || [];
      for (const task of extracted) {
        await createGroupTask({
          title: task.title,
          description: `Extracted from collaborative note: ${note.title}`,
          priority: task.priority,
          assignedToName: 'Group',
          dueDate: '',
          createdByUid: uid,
          createdByName: userDisplayName || 'Member',
          memberUids: activeMemberUids,
        });
      }
      setStatusNotice(
        extracted.length > 0
          ? `Note refined and ${extracted.length} action task(s) added to Shared Tasks.`
          : 'Note structured cleanly.'
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Note refinement failed.');
    } finally {
      setRefiningNote(false);
    }
  };

  // Meeting summarization handlers
  const handleTranscriptFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg(null);
    try {
      const text = await file.text();
      setTranscript(text.slice(0, 14500));
    } catch {
      setErrorMsg('Unable to read the selected transcript file.');
    }
  };

  const handleToggleMeetingRecording = async () => {
    if (systemConfig.killSwitchActive) return;
    if (recordingMeeting && recorderRef.current) {
      recorderRef.current.stop();
      setRecordingMeeting(false);
      return;
    }
    setErrorMsg(null);
    if (!isAudioRecordingSupported()) {
      setErrorMsg('Audio recording is not supported in this browser.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const chosenMime = pickSupportedAudioMimeType();
      const recorder = chosenMime
        ? new MediaRecorder(stream, { mimeType: chosenMime })
        : new MediaRecorder(stream);
      const effectiveMime = recorder.mimeType || chosenMime || 'audio/webm';
      chunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };
      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(chunksRef.current, { type: effectiveMime });
        if (blob.size < 400) {
          setErrorMsg('Recording was too short—please record a few seconds and try again.');
          return;
        }
        setTranscribingMeeting(true);
        try {
          const audioBase64 = await blobToBase64(blob);
          const headers = await getAuthHeaders();
          const res = await fetch('/api/assistant/transcribe', {
            method: 'POST',
            headers,
            body: JSON.stringify({
              audioBase64,
              mimeType: effectiveMime,
              killSwitchActive: systemConfig.killSwitchActive,
            }),
          });
          const data = (await res.json()) as { transcript?: string; error?: string };
          if (!res.ok || !data.transcript) {
            throw new Error(data.error || 'Transcription failed.');
          }
          setTranscript((prev) =>
            prev.trim() ? `${prev.trim()}\n\n${data.transcript}` : data.transcript || ''
          );
        } catch (err) {
          setErrorMsg(err instanceof Error ? err.message : 'Unable to transcribe audio.');
        } finally {
          setTranscribingMeeting(false);
        }
      };
      recorderRef.current = recorder;
      recorder.start();
      setRecordingMeeting(true);
    } catch {
      setErrorMsg('Microphone permission is required to record meeting audio.');
    }
  };

  const handleSummarizeMeeting = async () => {
    if (!transcript.trim() || summarizing || systemConfig.killSwitchActive) return;
    setSummarizing(true);
    setErrorMsg(null);
    setStatusNotice(null);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/assistant/summarize-meeting', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          transcript,
          memberNames,
          killSwitchActive: systemConfig.killSwitchActive,
        }),
      });
      const data = (await res.json()) as {
        title?: string;
        executiveSummary?: string;
        keyDecisions?: string[];
        openQuestions?: string[];
        actionItems?: Array<{
          title: string;
          assigneeName: string;
          priority: TaskPriority;
          dueDate: string;
        }>;
        error?: string;
      };
      if (!res.ok || !data.executiveSummary) {
        throw new Error(data.error || 'Meeting summarization failed.');
      }

      await createGroupMeeting({
        title: data.title || 'Group Meeting Summary',
        executiveSummary: data.executiveSummary,
        rawTranscript: transcript,
        keyDecisions: data.keyDecisions || [],
        openQuestions: data.openQuestions || [],
        actionItems: data.actionItems || [],
        createdByUid: uid,
        createdByName: userDisplayName || 'Member',
        memberUids: activeMemberUids,
      });
      setStatusNotice('Meeting summary saved and shared with active group members.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to summarize meeting.');
    } finally {
      setSummarizing(false);
    }
  };

  const handlePushMeetingTasks = async (meeting: GroupMeeting) => {
    if (meeting.tasksSynced || meeting.actionItems.length === 0) return;
    setErrorMsg(null);
    try {
      for (const item of meeting.actionItems) {
        await createGroupTask({
          title: item.title,
          description: `Action item from meeting: ${meeting.title}`,
          priority: item.priority,
          assignedToName: item.assigneeName || 'Group',
          dueDate: item.dueDate || '',
          sourceMeetingId: meeting.id,
          createdByUid: uid,
          createdByName: userDisplayName || 'Member',
          memberUids: activeMemberUids,
        });
      }
      await markMeetingTasksSynced(meeting.id);
      setStatusNotice(`Added ${meeting.actionItems.length} action item(s) to Shared Tasks.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to sync action items.');
    }
  };

  const requestExportNoteToDrive = (note: GroupNote) => {
    const fileName = sanitizeDriveFilename(`note-${note.title}`, 'md');
    const content = [
      `# ${note.title}`,
      '',
      `- **Category:** ${note.category}`,
      `- **Last Edited By:** ${note.lastEditedByName}`,
      `- **Last Updated:** ${formatTimestamp(note.updatedAt)}`,
      '',
      '---',
      '',
      note.content || '_(Empty note)_',
      '',
    ].join('\n');
    setSavedDriveFile(null);
    setPendingDriveExport({
      kind: 'note',
      fileName,
      title: note.title,
      content,
    });
  };

  const requestExportMeetingToDrive = (meeting: GroupMeeting) => {
    const fileName = sanitizeDriveFilename(`meeting-${meeting.title}`, 'md');
    const sections = [
      `# ${meeting.title}`,
      '',
      `- **Summarized By:** ${meeting.createdByName}`,
      `- **Date:** ${formatTimestamp(meeting.createdAt)}`,
      '',
      '## Executive Summary',
      '',
      meeting.executiveSummary,
      '',
      '## Key Decisions',
      '',
      meeting.keyDecisions.length > 0
        ? meeting.keyDecisions.map((d) => `- ${d}`).join('\n')
        : '_None recorded._',
      '',
      '## Open Questions',
      '',
      meeting.openQuestions.length > 0
        ? meeting.openQuestions.map((q) => `- ${q}`).join('\n')
        : '_None recorded._',
      '',
      '## Action Items',
      '',
      meeting.actionItems.length > 0
        ? meeting.actionItems
            .map(
              (a) =>
                `- [ ] **${a.title}** — ${a.assigneeName || 'Group'} (${a.priority}${a.dueDate ? `, due ${a.dueDate}` : ''})`
            )
            .join('\n')
        : '_None extracted._',
    ];
    if (meeting.rawTranscript?.trim()) {
      sections.push('', '## Transcript', '', meeting.rawTranscript.trim());
    }
    setSavedDriveFile(null);
    setPendingDriveExport({
      kind: 'meeting',
      fileName,
      title: meeting.title,
      content: `${sections.join('\n')}\n`,
    });
  };

  const handleConfirmSaveToDrive = async () => {
    if (!pendingDriveExport || savingToDrive || systemConfig.killSwitchActive) return;
    setSavingToDrive(true);
    setErrorMsg(null);
    setSavedDriveFile(null);
    try {
      let activeToken = getWorkspaceAccessToken();
      if (!activeToken) {
        activeToken = await connectGoogleWorkspace();
      }
      const created = await uploadTextFileToDrive(activeToken, {
        name: pendingDriveExport.fileName,
        content: pendingDriveExport.content,
        mimeType: 'text/markdown',
      });
      const kindLabel = pendingDriveExport.kind === 'meeting' ? 'meeting summary' : 'note';
      setPendingDriveExport(null);
      setSavedDriveFile({ name: created.name, webViewLink: created.webViewLink });
      setStatusNotice(`Saved ${kindLabel} to Google Drive as "${created.name}".`);
    } catch (err) {
      setPendingDriveExport(null);
      if (err instanceof WorkspaceAuthError) {
        setErrorMsg('Your Google Workspace session expired. Click Save to Drive again to reconnect.');
      } else {
        setErrorMsg(err instanceof Error ? err.message : 'Unable to save to Google Drive.');
      }
    } finally {
      setSavingToDrive(false);
    }
  };

  return (
    <div className="space-y-6">
      {systemConfig.killSwitchActive && (
        <div className="rounded-xl border border-red-300 dark:border-red-900 bg-red-50/70 dark:bg-red-950/30 p-5 text-sm text-red-800 dark:text-red-200">
          {systemConfig.killSwitchReason || 'Melissa AI features are currently paused by her creator.'}
        </div>
      )}

      {/* Header & Segmented Tab Bar */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Users className="w-4 h-4 text-blue-600" />
            <h2 className="text-lg font-display font-semibold text-slate-900 dark:text-white">
              Group Collaboration Hub
            </h2>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {tasks.filter((t) => t.status !== 'done').length} open tasks · {notes.length} shared notes · {meetings.length} meeting summaries
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg self-start">
          <button
            type="button"
            onClick={() => setTab('tasks')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              tab === 'tasks'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            <ListChecks className="w-3.5 h-3.5" />
            <span>Shared Tasks</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('notes')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              tab === 'notes'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            <FileText className="w-3.5 h-3.5" />
            <span>Collaborative Notes</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('meetings')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              tab === 'meetings'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>Meeting Summarizer</span>
          </button>
        </div>
      </div>

      {(errorMsg || statusNotice) && (
        <div
          className={`px-4 py-3 rounded-xl border text-xs flex items-center justify-between gap-4 ${
            errorMsg
              ? 'bg-red-50 dark:bg-red-950/40 border-red-200 dark:border-red-900 text-red-700 dark:text-red-300'
              : 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-900 text-emerald-700 dark:text-emerald-300'
          }`}
        >
          <span>
            {errorMsg || statusNotice}
            {!errorMsg && savedDriveFile?.webViewLink && (
              <a
                href={savedDriveFile.webViewLink}
                target="_blank"
                rel="noopener noreferrer"
                className="ml-2 inline-flex items-center gap-1 underline text-blue-600 dark:text-blue-400"
              >
                <span>Open in Drive</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            )}
          </span>
          <button
            type="button"
            onClick={() => {
              setErrorMsg(null);
              setStatusNotice(null);
              setSavedDriveFile(null);
            }}
            className="underline shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* TAB 1: SHARED TASK LISTS */}
      {tab === 'tasks' && (
        <div className="space-y-5">
          <form
            onSubmit={handleAddTask}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4"
          >
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              Add Shared Group Task
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
              <input
                type="text"
                required
                maxLength={140}
                value={taskTitle}
                onChange={(e) => setTaskTitle(e.target.value)}
                placeholder="Task title..."
                className="md:col-span-5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
              />
              <select
                value={taskAssignee}
                onChange={(e) => setTaskAssignee(e.target.value)}
                className="md:col-span-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
              >
                {memberNames.map((name) => (
                  <option key={name} value={name}>
                    Assign: {name}
                  </option>
                ))}
              </select>
              <select
                value={taskPriority}
                onChange={(e) => setTaskPriority(e.target.value as TaskPriority)}
                className="md:col-span-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
              >
                <option value="low">Low priority</option>
                <option value="medium">Medium priority</option>
                <option value="high">High priority</option>
              </select>
              <input
                type="date"
                value={taskDue}
                onChange={(e) => setTaskDue(e.target.value)}
                className="md:col-span-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
              />
            </div>

            <div className="flex flex-col sm:flex-row gap-3">
              <input
                type="text"
                maxLength={1000}
                value={taskDesc}
                onChange={(e) => setTaskDesc(e.target.value)}
                placeholder="Optional context or acceptance criteria..."
                className="flex-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
              />
              <button
                type="submit"
                disabled={savingTask || !taskTitle.trim()}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                <Plus className="w-4 h-4" />
                <span>{savingTask ? 'Adding...' : 'Add Task'}</span>
              </button>
            </div>
          </form>

          <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg w-fit">
            {(['all', 'todo', 'in_progress', 'done'] as const).map((status) => (
              <button
                key={status}
                type="button"
                onClick={() => setTaskFilter(status)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  taskFilter === status
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                {status === 'all'
                  ? 'All'
                  : status === 'todo'
                  ? 'To Do'
                  : status === 'in_progress'
                  ? 'In Progress'
                  : 'Done'}
              </button>
            ))}
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl divide-y divide-slate-200 dark:divide-slate-800">
            {filteredTasks.length === 0 ? (
              <div className="p-8 text-center space-y-1">
                <p className="text-sm font-medium text-slate-900 dark:text-white">
                  No shared tasks in this view
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Add a task above or summarize a meeting to auto-populate group action items.
                </p>
              </div>
            ) : (
              filteredTasks.map((task) => (
                <div
                  key={task.id}
                  className="p-4 flex items-start justify-between gap-4 hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <button
                      type="button"
                      onClick={() => cycleTaskStatus(task)}
                      title="Advance task status"
                      className="mt-0.5 text-slate-500 hover:text-blue-600 transition-colors shrink-0"
                    >
                      {task.status === 'done' ? (
                        <CheckCircle2 className="w-5 h-5 text-emerald-600" />
                      ) : task.status === 'in_progress' ? (
                        <Clock className="w-5 h-5 text-amber-600" />
                      ) : (
                        <Circle className="w-5 h-5" />
                      )}
                    </button>

                    <div className="space-y-1 min-w-0">
                      <p
                        className={`text-sm font-medium ${
                          task.status === 'done'
                            ? 'line-through text-slate-400 dark:text-slate-500'
                            : 'text-slate-900 dark:text-white'
                        }`}
                      >
                        {task.title}
                      </p>
                      {task.description && (
                        <p className="text-xs text-slate-600 dark:text-slate-400">
                          {task.description}
                        </p>
                      )}
                      <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                        {task.status.replace('_', ' ')} ·{' '}
                        <span
                          className={
                            task.priority === 'high'
                              ? 'text-red-600 dark:text-red-400 font-medium'
                              : task.priority === 'medium'
                              ? 'text-amber-700 dark:text-amber-400'
                              : ''
                          }
                        >
                          {task.priority} priority
                        </span>{' '}
                        · Assigned to {task.assignedToName}
                        {task.dueDate ? ` · Due ${task.dueDate}` : ''} · Added by {task.createdByName}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <select
                      aria-label="Reassign task"
                      value={task.assignedToName}
                      onChange={(e) => {
                        setErrorMsg(null);
                        void updateGroupTask(task.id, { assignedToName: e.target.value }).catch(
                          (err) =>
                            setErrorMsg(
                              err instanceof Error ? err.message : 'Unable to reassign task.'
                            )
                        );
                      }}
                      className="hidden sm:block rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1 text-xs text-slate-700 dark:text-slate-200"
                    >
                      {memberNames.map((name) => (
                        <option key={name} value={name}>
                          {name}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={() => {
                        setErrorMsg(null);
                        void deleteGroupTask(task.id).catch((err) =>
                          setErrorMsg(
                            err instanceof Error ? err.message : 'Unable to delete task.'
                          )
                        );
                      }}
                      aria-label="Delete task"
                      className="p-1.5 text-slate-400 hover:text-red-600 transition-colors"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* TAB 2: COLLABORATIVE NOTE-TAKING */}
      {tab === 'notes' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <aside className="lg:col-span-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                Shared Notes
              </h3>
              <button
                type="button"
                onClick={startNewNote}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>New Note</span>
              </button>
            </div>

            <div className="space-y-1.5 max-h-[460px] overflow-y-auto">
              {notes.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400 py-4">
                  Create a shared note to collaborate on brainstorms, architecture, or standups.
                </p>
              ) : (
                notes.map((note) => {
                  const selected = note.id === activeNoteId && editingNoteId !== 'new';
                  return (
                    <button
                      key={note.id}
                      type="button"
                      onClick={() => {
                        setActiveNoteId(note.id);
                        setEditingNoteId(null);
                      }}
                      className={`w-full text-left p-3 rounded-lg border transition-colors space-y-1 ${
                        selected
                          ? 'border-blue-600 bg-blue-50/50 dark:bg-blue-950/30'
                          : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/50'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-sm font-medium text-slate-900 dark:text-white truncate">
                          {note.title}
                        </p>
                        {note.pinned && <Pin className="w-3.5 h-3.5 text-blue-600 shrink-0" />}
                      </div>
                      <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums truncate">
                        {note.category} · Edited by {note.lastEditedByName} · {formatTimestamp(note.updatedAt)}
                      </p>
                    </button>
                  );
                })
              )}
            </div>
          </aside>

          <div className="lg:col-span-8 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
            {editingNoteId ? (
              <form onSubmit={handleSaveNote} className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <input
                    type="text"
                    required
                    maxLength={140}
                    value={noteTitle}
                    onChange={(e) => setNoteTitle(e.target.value)}
                    placeholder="Note title..."
                    className="sm:col-span-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                  />
                  <select
                    value={noteCategory}
                    onChange={(e) => setNoteCategory(e.target.value as NoteCategory)}
                    className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                  >
                    <option value="brainstorm">Brainstorm</option>
                    <option value="architecture">Architecture</option>
                    <option value="decision">Decision</option>
                    <option value="standup">Standup</option>
                  </select>
                </div>

                <textarea
                  rows={12}
                  maxLength={12000}
                  value={noteContent}
                  onChange={(e) => setNoteContent(e.target.value)}
                  placeholder="Write shared group notes, architecture ideas, or rough meeting thoughts..."
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-3.5 text-sm text-slate-900 dark:text-slate-100 leading-relaxed"
                />

                <div className="flex items-center justify-end gap-3">
                  <button
                    type="button"
                    onClick={() => setEditingNoteId(null)}
                    className="px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 rounded-lg"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={savingNote || !noteTitle.trim()}
                    className="px-4 py-2 text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50 rounded-lg"
                  >
                    {savingNote ? 'Saving...' : 'Save Shared Note'}
                  </button>
                </div>
              </form>
            ) : activeNote ? (
              <div className="space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-slate-200 dark:border-slate-800">
                  <div className="space-y-1">
                    <h3 className="text-lg font-display font-semibold text-slate-900 dark:text-white">
                      {activeNote.title}
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                      {activeNote.category} · Last edited by {activeNote.lastEditedByName} · {formatTimestamp(activeNote.updatedAt)}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={refiningNote || systemConfig.killSwitchActive || !activeNote.content.trim()}
                      onClick={() => void handleRefineNote(activeNote)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>{refiningNote ? 'Refining...' : 'Refine & Extract Tasks'}</span>
                    </button>
                    <button
                      type="button"
                      disabled={savingToDrive || systemConfig.killSwitchActive}
                      onClick={() => requestExportNoteToDrive(activeNote)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
                    >
                      <HardDrive className="w-3.5 h-3.5 text-sky-600" />
                      <span>Save to Drive</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => startEditNote(activeNote)}
                      className="px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg whitespace-nowrap shrink-0"
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setErrorMsg(null);
                        void updateGroupNote(activeNote.id, {
                          pinned: !activeNote.pinned,
                          lastEditedByName: userDisplayName || 'Member',
                        }).catch((err) =>
                          setErrorMsg(err instanceof Error ? err.message : 'Unable to update note.')
                        );
                      }}
                      aria-label="Pin note"
                      className={`p-1.5 rounded-lg ${
                        activeNote.pinned
                          ? 'text-blue-600 bg-blue-50 dark:bg-blue-950/40'
                          : 'text-slate-400 hover:text-slate-700'
                      }`}
                    >
                      <Pin className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setErrorMsg(null);
                        const deletedId = activeNote.id;
                        void deleteGroupNote(deletedId)
                          .then(() => {
                            if (activeNoteId === deletedId) setActiveNoteId(null);
                          })
                          .catch((err) =>
                            setErrorMsg(
                              err instanceof Error ? err.message : 'Unable to delete note.'
                            )
                          );
                      }}
                      aria-label="Delete note"
                      className="p-1.5 text-slate-400 hover:text-red-600"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                <div className="text-sm text-slate-700 dark:text-slate-300 whitespace-pre-wrap leading-relaxed min-h-[240px]">
                  {activeNote.content || 'This note is empty. Click Edit to start collaborating.'}
                </div>
              </div>
            ) : (
              <div className="py-12 text-center space-y-3">
                <p className="text-sm font-medium text-slate-900 dark:text-white">
                  Select or create a collaborative note
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Group notes sync in real time and can be structured automatically into shared tasks.
                </p>
                <button
                  type="button"
                  onClick={startNewNote}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Create First Note</span>
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: INTELLIGENT MEETING SUMMARIZATION */}
      {tab === 'meetings' && (
        <div className="space-y-6">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h3 className="text-base font-display font-semibold text-slate-900 dark:text-white">
                  Intelligent Meeting Summarizer
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Record meeting audio, upload a transcript, or paste notes to extract decisions, open questions, and assigned tasks.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleToggleMeetingRecording}
                  disabled={systemConfig.killSwitchActive || transcribingMeeting}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                    recordingMeeting
                      ? 'bg-red-600 text-white border-red-600'
                      : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700'
                  }`}
                >
                  {recordingMeeting ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
                  <span>
                    {recordingMeeting
                      ? 'Stop Recording'
                      : transcribingMeeting
                      ? 'Transcribing...'
                      : 'Record Audio'}
                  </span>
                </button>

                <label className="px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg cursor-pointer whitespace-nowrap shrink-0">
                  Upload Transcript
                  <input
                    type="file"
                    accept=".txt,.md,.csv"
                    onChange={handleTranscriptFile}
                    className="hidden"
                  />
                </label>
              </div>
            </div>

            <textarea
              rows={7}
              value={transcript}
              onChange={(e) => setTranscript(e.target.value)}
              placeholder="Paste meeting dialogue or spoken notes..."
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-3.5 text-sm text-slate-900 dark:text-slate-100 leading-relaxed"
            />

            <div className="flex items-center justify-end">
              <button
                type="button"
                onClick={handleSummarizeMeeting}
                disabled={summarizing || !transcript.trim() || systemConfig.killSwitchActive}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                <Sparkles className="w-4 h-4" />
                <span>{summarizing ? 'Summarizing...' : 'Summarize & Extract Actions'}</span>
              </button>
            </div>
          </div>

          {/* Saved Meeting Summaries */}
          <div className="space-y-4">
            {meetings.length === 0 ? (
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-8 text-center space-y-1">
                <p className="text-sm font-medium text-slate-900 dark:text-white">
                  No meeting summaries yet
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Summarize a transcript above to share decisions and action items across your group.
                </p>
              </div>
            ) : (
              meetings.map((mtg) => (
                <article
                  key={mtg.id}
                  className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4"
                >
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div className="space-y-1">
                      <h4 className="text-base font-display font-semibold text-slate-900 dark:text-white">
                        {mtg.title}
                      </h4>
                      <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                        Summarized by {mtg.createdByName} · {formatTimestamp(mtg.createdAt)} ·{' '}
                        {mtg.actionItems.length} action item(s)
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        disabled={savingToDrive || systemConfig.killSwitchActive}
                        onClick={() => requestExportMeetingToDrive(mtg)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
                      >
                        <HardDrive className="w-3.5 h-3.5 text-sky-600" />
                        <span>Save to Drive</span>
                      </button>
                      {mtg.actionItems.length > 0 && (
                        <button
                          type="button"
                          disabled={mtg.tasksSynced}
                          onClick={() => void handlePushMeetingTasks(mtg)}
                          className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                            mtg.tasksSynced
                              ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300'
                              : 'bg-blue-600 hover:bg-blue-700 text-white'
                          }`}
                        >
                          {mtg.tasksSynced ? 'Tasks Added to Board' : 'Push Actions to Shared Tasks'}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setErrorMsg(null);
                          void deleteGroupMeeting(mtg.id).catch((err) =>
                            setErrorMsg(
                              err instanceof Error
                                ? err.message
                                : 'Unable to delete meeting summary.'
                            )
                          );
                        }}
                        aria-label="Delete meeting summary"
                        className="p-1.5 text-slate-400 hover:text-red-600"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
                    {mtg.executiveSummary}
                  </p>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-5 pt-3 border-t border-slate-200 dark:border-slate-800">
                    <div className="space-y-2">
                      <h5 className="text-xs font-semibold text-slate-900 dark:text-white">
                        Key Decisions
                      </h5>
                      {mtg.keyDecisions.length === 0 ? (
                        <p className="text-xs text-slate-500">None recorded.</p>
                      ) : (
                        <ul className="space-y-1.5 text-xs text-slate-600 dark:text-slate-400 list-disc pl-4">
                          {mtg.keyDecisions.map((d, i) => (
                            <li key={i}>{d}</li>
                          ))}
                        </ul>
                      )}
                    </div>

                    <div className="space-y-2">
                      <h5 className="text-xs font-semibold text-slate-900 dark:text-white">
                        Open Questions
                      </h5>
                      {mtg.openQuestions.length === 0 ? (
                        <p className="text-xs text-slate-500">None recorded.</p>
                      ) : (
                        <ul className="space-y-1.5 text-xs text-slate-600 dark:text-slate-400 list-disc pl-4">
                          {mtg.openQuestions.map((q, i) => (
                            <li key={i}>{q}</li>
                          ))}
                        </ul>
                      )}
                    </div>

                    <div className="space-y-2">
                      <h5 className="text-xs font-semibold text-slate-900 dark:text-white">
                        Extracted Action Items
                      </h5>
                      {mtg.actionItems.length === 0 ? (
                        <p className="text-xs text-slate-500">None extracted.</p>
                      ) : (
                        <ul className="space-y-2 text-xs text-slate-700 dark:text-slate-300">
                          {mtg.actionItems.map((item, i) => (
                            <li key={i} className="space-y-0.5">
                              <p className="font-medium">{item.title}</p>
                              <p className="text-[11px] text-slate-500 tabular-nums">
                                {item.assigneeName} · {item.priority}
                                {item.dueDate ? ` · ${item.dueDate}` : ''}
                              </p>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  </div>
                </article>
              ))
            )}
          </div>
        </div>
      )}

      {/* Save Note / Meeting Summary to Google Drive Confirmation Modal */}
      {pendingDriveExport && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="group-save-drive-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4"
        >
          <div className="max-w-md w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4 shadow-xl">
            <div className="flex items-start gap-3">
              <div className="p-2 rounded-lg shrink-0 bg-blue-50 dark:bg-blue-950/50 text-blue-600">
                <ShieldCheck className="w-5 h-5" />
              </div>
              <div className="space-y-1">
                <h3
                  id="group-save-drive-title"
                  className="text-base font-display font-semibold text-slate-900 dark:text-white"
                >
                  Save {pendingDriveExport.kind === 'meeting' ? 'Meeting Summary' : 'Note'} to Google Drive?
                </h3>
                <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                  Upload <strong>{pendingDriveExport.fileName}</strong> (&ldquo;{pendingDriveExport.title}&rdquo;) as Markdown to your Google Drive root folder.
                </p>
                {!getWorkspaceAccessToken() && (
                  <p className="text-[11px] text-amber-700 dark:text-amber-300 pt-1">
                    Google Drive is not connected in this session yet. Confirming will open Google sign-in to authorize saving this file.
                  </p>
                )}
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={savingToDrive}
                onClick={() => setPendingDriveExport(null)}
                className="px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={savingToDrive}
                onClick={() => void handleConfirmSaveToDrive()}
                className="px-4 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg disabled:opacity-50"
              >
                {savingToDrive
                  ? 'Saving...'
                  : getWorkspaceAccessToken()
                  ? 'Save to Drive'
                  : 'Connect Drive & Save'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
