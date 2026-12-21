import { clearWorkspaceAccessToken } from '../firebase';

export interface WorkspaceCalendarEvent {
  id: string;
  summary: string;
  description: string;
  location: string;
  start: string;
  end: string;
  isAllDay: boolean;
  htmlLink: string;
}

export interface WorkspaceTaskList {
  id: string;
  title: string;
}

export interface WorkspaceTask {
  id: string;
  title: string;
  notes: string;
  status: 'needsAction' | 'completed';
  due: string;
  updated: string;
}

export interface WorkspaceEmailMessage {
  id: string;
  threadId: string;
  subject: string;
  from: string;
  date: string;
  snippet: string;
  unread: boolean;
}

export interface WorkspaceDriveFile {
  id: string;
  name: string;
  mimeType: string;
  modifiedTime: string;
  size: number | null;
  webViewLink: string;
  shared: boolean;
  parents?: string[];
}

export interface WorkspaceSnapshot {
  events: WorkspaceCalendarEvent[];
  taskLists: WorkspaceTaskList[];
  selectedTaskListId: string;
  tasks: WorkspaceTask[];
  emails: WorkspaceEmailMessage[];
  driveFiles: WorkspaceDriveFile[];
  drivePermissionMissing?: boolean;
  syncedAt: string;
}

export class WorkspaceAuthError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'WorkspaceAuthError';
  }
}

async function googleFetch<T>(url: string, token: string, init?: RequestInit): Promise<T> {
  const resp = await fetch(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
      ...(init?.headers || {}),
    },
  });

  if (resp.status === 401) {
    clearWorkspaceAccessToken();
    throw new WorkspaceAuthError(
      'Your Google Workspace session expired. Click Reconnect Google Workspace to continue.'
    );
  }

  if (resp.status === 403) {
    const errText = await resp.text();
    throw new Error(
      errText.includes('insufficient') || errText.includes('PERMISSION_DENIED')
        ? 'Missing Google Workspace permission. Reconnect and allow Calendar, Tasks, Gmail, and Google Drive access.'
        : 'Google API denied this request (403).'
    );
  }

  if (!resp.ok) {
    const text = await resp.text();
    throw new Error(text || `Google API request failed (${resp.status}).`);
  }

  if (resp.status === 204) {
    return {} as T;
  }

  return (await resp.json()) as T;
}

export async function listUpcomingCalendarEvents(
  token: string,
  daysAhead = 7
): Promise<WorkspaceCalendarEvent[]> {
  const now = new Date();
  const maxDate = new Date(now.getTime() + daysAhead * 24 * 60 * 60 * 1000);
  const params = new URLSearchParams({
    timeMin: now.toISOString(),
    timeMax: maxDate.toISOString(),
    singleEvents: 'true',
    orderBy: 'startTime',
    maxResults: '15',
  });

  const data = await googleFetch<{
    items?: Array<{
      id?: string;
      summary?: string;
      description?: string;
      location?: string;
      htmlLink?: string;
      start?: { dateTime?: string; date?: string };
      end?: { dateTime?: string; date?: string };
    }>;
  }>(
    `https://www.googleapis.com/calendar/v3/calendars/primary/events?${params.toString()}`,
    token
  );

  return (data.items || []).map((item) => ({
    id: String(item.id || ''),
    summary: String(item.summary || '(Untitled event)'),
    description: String(item.description || ''),
    location: String(item.location || ''),
    start: String(item.start?.dateTime || item.start?.date || ''),
    end: String(item.end?.dateTime || item.end?.date || ''),
    isAllDay: Boolean(item.start?.date && !item.start?.dateTime),
    htmlLink: String(item.htmlLink || ''),
  }));
}

export async function createCalendarEvent(
  token: string,
  input: {
    summary: string;
    startIso: string;
    endIso: string;
    description?: string;
    location?: string;
  }
): Promise<WorkspaceCalendarEvent> {
  const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  const created = await googleFetch<{
    id?: string;
    summary?: string;
    description?: string;
    location?: string;
    htmlLink?: string;
    start?: { dateTime?: string; date?: string };
    end?: { dateTime?: string; date?: string };
  }>('https://www.googleapis.com/calendar/v3/calendars/primary/events', token, {
    method: 'POST',
    body: JSON.stringify({
      summary: input.summary.trim(),
      description: input.description?.trim() || undefined,
      location: input.location?.trim() || undefined,
      start: { dateTime: input.startIso, timeZone },
      end: { dateTime: input.endIso, timeZone },
    }),
  });

  return {
    id: String(created.id || ''),
    summary: String(created.summary || input.summary),
    description: String(created.description || ''),
    location: String(created.location || ''),
    start: String(created.start?.dateTime || created.start?.date || input.startIso),
    end: String(created.end?.dateTime || created.end?.date || input.endIso),
    isAllDay: false,
    htmlLink: String(created.htmlLink || ''),
  };
}

export async function deleteCalendarEvent(token: string, eventId: string): Promise<void> {
  await googleFetch(
    `https://www.googleapis.com/calendar/v3/calendars/primary/events/${encodeURIComponent(eventId)}`,
    token,
    { method: 'DELETE' }
  );
}

export async function listGoogleTaskLists(token: string): Promise<WorkspaceTaskList[]> {
  const data = await googleFetch<{
    items?: Array<{ id?: string; title?: string }>;
  }>('https://tasks.googleapis.com/tasks/v1/users/@me/lists?maxResults=10', token);

  const lists = (data.items || [])
    .filter((l) => Boolean(l.id))
    .map((l) => ({
      id: String(l.id),
      title: String(l.title || 'My Tasks'),
    }));

  return lists.length > 0 ? lists : [{ id: '@default', title: 'My Tasks' }];
}

export async function listGoogleTasks(
  token: string,
  taskListId = '@default'
): Promise<WorkspaceTask[]> {
  const params = new URLSearchParams({
    showCompleted: 'true',
    showHidden: 'false',
    maxResults: '25',
  });
  const data = await googleFetch<{
    items?: Array<{
      id?: string;
      title?: string;
      notes?: string;
      status?: string;
      due?: string;
      updated?: string;
    }>;
  }>(
    `https://tasks.googleapis.com/tasks/v1/lists/${encodeURIComponent(taskListId)}/tasks?${params.toString()}`,
    token
  );

  return (data.items || [])
    .filter((t) => Boolean(t.id && t.title))
    .map((t) => ({
      id: String(t.id),
      title: String(t.title),
      notes: String(t.notes || ''),
      status: t.status === 'completed' ? 'completed' : 'needsAction',
      due: String(t.due || ''),
      updated: String(t.updated || ''),
    }));
}

export async function createGoogleTask(
  token: string,
  taskListId: string,
  input: { title: string; notes?: string; dueIso?: string }
): Promise<WorkspaceTask> {
  const payload: Record<string, string> = {
    title: input.title.trim(),
  };
  if (input.notes?.trim()) payload.notes = input.notes.trim();
  if (input.dueIso) payload.due = input.dueIso;

  const created = await googleFetch<{
    id?: string;
    title?: string;
    notes?: string;
    status?: string;
    due?: string;
    updated?: string;
  }>(
    `https://tasks.googleapis.com/tasks/v1/lists/${encodeURIComponent(taskListId)}/tasks`,
    token,
    {
      method: 'POST',
      body: JSON.stringify(payload),
    }
  );

  return {
    id: String(created.id || ''),
    title: String(created.title || input.title),
    notes: String(created.notes || ''),
    status: created.status === 'completed' ? 'completed' : 'needsAction',
    due: String(created.due || ''),
    updated: String(created.updated || ''),
  };
}

export async function toggleGoogleTaskStatus(
  token: string,
  taskListId: string,
  taskId: string,
  nextStatus: 'needsAction' | 'completed'
): Promise<void> {
  await googleFetch(
    `https://tasks.googleapis.com/tasks/v1/lists/${encodeURIComponent(taskListId)}/tasks/${encodeURIComponent(taskId)}`,
    token,
    {
      method: 'PATCH',
      body: JSON.stringify({
        status: nextStatus,
        ...(nextStatus === 'needsAction' ? { completed: null } : {}),
      }),
    }
  );
}

export async function deleteGoogleTask(
  token: string,
  taskListId: string,
  taskId: string
): Promise<void> {
  await googleFetch(
    `https://tasks.googleapis.com/tasks/v1/lists/${encodeURIComponent(taskListId)}/tasks/${encodeURIComponent(taskId)}`,
    token,
    { method: 'DELETE' }
  );
}

export async function listRecentInboxMessages(
  token: string,
  maxResults = 8
): Promise<WorkspaceEmailMessage[]> {
  const listData = await googleFetch<{
    messages?: Array<{ id: string; threadId: string }>;
  }>(
    `https://gmail.googleapis.com/gmail/v1/users/me/messages?maxResults=${maxResults}&q=${encodeURIComponent('in:inbox')}`,
    token
  );

  const refs = listData.messages || [];
  if (refs.length === 0) return [];

  const details = await Promise.all(
    refs.map((ref) =>
      googleFetch<{
        id: string;
        threadId: string;
        snippet?: string;
        labelIds?: string[];
        payload?: {
          headers?: Array<{ name?: string; value?: string }>;
        };
      }>(
        `https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(ref.id)}?format=metadata&metadataHeaders=Subject&metadataHeaders=From&metadataHeaders=Date`,
        token
      )
    )
  );

  return details.map((msg) => {
    const headers = msg.payload?.headers || [];
    const findHeader = (name: string) =>
      headers.find((h) => h.name?.toLowerCase() === name.toLowerCase())?.value || '';

    return {
      id: msg.id,
      threadId: msg.threadId,
      subject: findHeader('Subject') || '(No Subject)',
      from: findHeader('From') || 'Unknown sender',
      date: findHeader('Date'),
      snippet: String(msg.snippet || ''),
      unread: Boolean(msg.labelIds?.includes('UNREAD')),
    };
  });
}

function escapeDriveQueryValue(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

export function sanitizeDriveFilename(rawTitle: string, extension = 'md'): string {
  const cleaned = rawTitle
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
  const ext = extension.replace(/^\./, '').trim() || 'md';
  return `${cleaned || 'melissa-export'}.${ext}`;
}

export async function listGoogleDriveFiles(
  token: string,
  options?: { queryText?: string; pageSize?: number; parentId?: string }
): Promise<WorkspaceDriveFile[]> {
  const search = options?.queryText?.trim();
  const qParts = ['trashed = false'];
  if (search) {
    qParts.push(`name contains '${escapeDriveQueryValue(search)}'`);
  } else {
    const parentId = options?.parentId || 'root';
    qParts.push(`'${escapeDriveQueryValue(parentId)}' in parents`);
  }
  const params = new URLSearchParams({
    q: qParts.join(' and '),
    pageSize: String(options?.pageSize ?? 30),
    orderBy: 'folder,modifiedTime desc',
    fields: 'files(id,name,mimeType,modifiedTime,size,webViewLink,shared,parents)',
    supportsAllDrives: 'true',
    includeItemsFromAllDrives: 'true',
  });

  const data = await googleFetch<{
    files?: Array<{
      id?: string;
      name?: string;
      mimeType?: string;
      modifiedTime?: string;
      size?: string;
      webViewLink?: string;
      shared?: boolean;
      parents?: string[];
    }>;
  }>(`https://www.googleapis.com/drive/v3/files?${params.toString()}`, token);

  return (data.files || [])
    .filter((f) => Boolean(f.id && f.name))
    .map((f) => ({
      id: String(f.id),
      name: String(f.name),
      mimeType: String(f.mimeType || 'application/octet-stream'),
      modifiedTime: String(f.modifiedTime || ''),
      size: f.size !== undefined ? Number(f.size) : null,
      webViewLink: String(f.webViewLink || ''),
      shared: Boolean(f.shared),
      parents: Array.isArray(f.parents) ? f.parents.map(String) : undefined,
    }));
}

export async function createGoogleDriveFolder(
  token: string,
  name: string,
  parentId?: string
): Promise<WorkspaceDriveFile> {
  const payload: {
    name: string;
    mimeType: string;
    parents?: string[];
  } = {
    name: name.trim(),
    mimeType: 'application/vnd.google-apps.folder',
  };
  if (parentId && parentId !== 'root') {
    payload.parents = [parentId];
  }
  const created = await googleFetch<{
    id?: string;
    name?: string;
    mimeType?: string;
    modifiedTime?: string;
    webViewLink?: string;
    shared?: boolean;
    parents?: string[];
  }>('https://www.googleapis.com/drive/v3/files?fields=id,name,mimeType,modifiedTime,webViewLink,shared,parents', token, {
    method: 'POST',
    body: JSON.stringify(payload),
  });

  return {
    id: String(created.id || ''),
    name: String(created.name || name.trim()),
    mimeType: 'application/vnd.google-apps.folder',
    modifiedTime: String(created.modifiedTime || new Date().toISOString()),
    size: null,
    webViewLink: String(created.webViewLink || ''),
    shared: Boolean(created.shared),
    parents: Array.isArray(created.parents) ? created.parents.map(String) : undefined,
  };
}

export async function uploadTextFileToDrive(
  token: string,
  input: { name: string; content: string; mimeType?: string; parentId?: string }
): Promise<WorkspaceDriveFile> {
  const boundary = `melissa_drive_${Date.now().toString(36)}`;
  const fileMime = input.mimeType || 'text/plain';
  const metadata: { name: string; mimeType: string; parents?: string[] } = {
    name: input.name.trim(),
    mimeType: fileMime,
  };
  if (input.parentId && input.parentId !== 'root') {
    metadata.parents = [input.parentId];
  }
  const body = [
    `--${boundary}`,
    'Content-Type: application/json; charset=UTF-8',
    '',
    JSON.stringify(metadata),
    `--${boundary}`,
    `Content-Type: ${fileMime}; charset=UTF-8`,
    '',
    input.content,
    `--${boundary}--`,
  ].join('\r\n');

  const resp = await fetch(
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,mimeType,modifiedTime,size,webViewLink,shared',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': `multipart/related; boundary=${boundary}`,
      },
      body,
    }
  );

  if (resp.status === 401) {
    clearWorkspaceAccessToken();
    throw new WorkspaceAuthError(
      'Your Google Workspace session expired. Click Reconnect Google Workspace to continue.'
    );
  }
  if (!resp.ok) {
    const text = await resp.text();
    throw new Error(text || `Google Drive upload failed (${resp.status}).`);
  }

  const created = (await resp.json()) as {
    id?: string;
    name?: string;
    mimeType?: string;
    modifiedTime?: string;
    size?: string;
    webViewLink?: string;
    shared?: boolean;
  };
  return {
    id: String(created.id || ''),
    name: String(created.name || input.name.trim()),
    mimeType: String(created.mimeType || fileMime),
    modifiedTime: String(created.modifiedTime || new Date().toISOString()),
    size: created.size !== undefined ? Number(created.size) : null,
    webViewLink: String(created.webViewLink || ''),
    shared: Boolean(created.shared),
  };
}

export async function trashGoogleDriveFile(token: string, fileId: string): Promise<void> {
  await googleFetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?supportsAllDrives=true`,
    token,
    {
      method: 'PATCH',
      body: JSON.stringify({ trashed: true }),
    }
  );
}

export async function readGoogleDriveFilePreview(
  token: string,
  file: WorkspaceDriveFile
): Promise<string | null> {
  let url: string | null = null;
  if (file.mimeType === 'application/vnd.google-apps.document') {
    url = `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(file.id)}/export?mimeType=text/plain`;
  } else if (file.mimeType === 'application/vnd.google-apps.spreadsheet') {
    url = `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(file.id)}/export?mimeType=text/csv`;
  } else if (file.mimeType === 'application/vnd.google-apps.presentation') {
    url = `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(file.id)}/export?mimeType=text/plain`;
  } else if (
    file.mimeType.startsWith('text/') ||
    file.mimeType === 'application/json' ||
    file.mimeType === 'application/javascript' ||
    file.mimeType === 'application/xml'
  ) {
    url = `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(file.id)}?alt=media`;
  }

  if (!url) return null;

  const resp = await fetch(url, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (resp.status === 401) {
    clearWorkspaceAccessToken();
    throw new WorkspaceAuthError(
      'Your Google Workspace session expired. Click Reconnect Google Workspace to continue.'
    );
  }
  if (!resp.ok) {
    return null;
  }
  const text = await resp.text();
  return text.slice(0, 6000);
}

export function formatDriveMimeType(mimeType: string): string {
  switch (mimeType) {
    case 'application/vnd.google-apps.folder':
      return 'Folder';
    case 'application/vnd.google-apps.document':
      return 'Google Doc';
    case 'application/vnd.google-apps.spreadsheet':
      return 'Google Sheet';
    case 'application/vnd.google-apps.presentation':
      return 'Google Slides';
    case 'application/vnd.google-apps.form':
      return 'Google Form';
    case 'application/pdf':
      return 'PDF';
    default:
      if (mimeType.startsWith('image/')) return 'Image';
      if (mimeType.startsWith('video/')) return 'Video';
      if (mimeType.startsWith('audio/')) return 'Audio';
      if (mimeType.startsWith('text/')) return 'Text';
      if (mimeType === 'application/json') return 'JSON';
      return 'File';
  }
}

export async function fetchWorkspaceSnapshot(
  token: string,
  preferredTaskListId?: string,
  driveParentId = 'root'
): Promise<WorkspaceSnapshot> {
  const [events, taskLists, emails, driveResult] = await Promise.all([
    listUpcomingCalendarEvents(token, 7),
    listGoogleTaskLists(token),
    listRecentInboxMessages(token, 8),
    listGoogleDriveFiles(token, { pageSize: 30, parentId: driveParentId })
      .then((files) => ({ files, permissionMissing: false }))
      .catch((err) => {
        if (err instanceof WorkspaceAuthError) throw err;
        return { files: [] as WorkspaceDriveFile[], permissionMissing: true };
      }),
  ]);

  const selectedTaskListId =
    preferredTaskListId && taskLists.some((l) => l.id === preferredTaskListId)
      ? preferredTaskListId
      : taskLists[0]?.id || '@default';

  const tasks = await listGoogleTasks(token, selectedTaskListId);

  return {
    events,
    taskLists,
    selectedTaskListId,
    tasks,
    emails,
    driveFiles: driveResult.files,
    drivePermissionMissing: driveResult.permissionMissing,
    syncedAt: new Date().toISOString(),
  };
}

export function buildWorkspaceContextSummary(snapshot: WorkspaceSnapshot | null): string {
  if (!snapshot) return '';

  const eventLines =
    snapshot.events.length > 0
      ? snapshot.events
          .slice(0, 6)
          .map((e) => `- ${e.summary} (${e.start}${e.location ? ` @ ${e.location}` : ''})`)
          .join('\n')
      : 'None in next 7 days';

  const openTasks = snapshot.tasks.filter((t) => t.status === 'needsAction');
  const taskLines =
    openTasks.length > 0
      ? openTasks
          .slice(0, 8)
          .map((t) => `- ${t.title}${t.due ? ` (due ${t.due.slice(0, 10)})` : ''}`)
          .join('\n')
      : 'No open Google Tasks';

  const emailLines =
    snapshot.emails.length > 0
      ? snapshot.emails
          .slice(0, 5)
          .map((m) => `- ${m.unread ? '[UNREAD] ' : ''}${m.subject} — from ${m.from}`)
          .join('\n')
      : 'No recent inbox emails';

  const driveLines =
    snapshot.driveFiles && snapshot.driveFiles.length > 0
      ? snapshot.driveFiles
          .slice(0, 6)
          .map((f) => `- ${f.name} (${formatDriveMimeType(f.mimeType)})`)
          .join('\n')
      : 'No recent Drive files';

  return [
    `Upcoming Google Calendar Events (next 7 days):\n${eventLines}`,
    `Open Google Tasks:\n${taskLines}`,
    `Recent Gmail Inbox Subjects:\n${emailLines}`,
    `Recent Google Drive Files:\n${driveLines}`,
  ]
    .join('\n\n')
    .slice(0, 2800);
}
