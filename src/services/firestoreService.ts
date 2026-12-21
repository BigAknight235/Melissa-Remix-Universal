import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  type Unsubscribe,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import {
  MAX_LENGTHS,
  type AdaptiveMemory,
  type AvatarAppearanceConfig,
  type AvatarImageCrop,
  type AvatarVoiceBinding,
  type CreatorLock,
  type CustomAvatar,
  type CustomAvatarKind,
  type CustomVoice,
  type DetectedEnvironment,
  type DialogueMessage,
  type DialogueThread,
  type FocusArea,
  type GroundedSource,
  type GroupMeeting,
  type GroupMember,
  type GroupNote,
  type GroupTask,
  type KillSwitchLog,
  type MeetingActionItem,
  type MelissaExpression,
  type MemoryCategory,
  type NoteCategory,
  type OfferCategory,
  type PersonaMode,
  type PersonalityTone,
  type ProactiveOffer,
  type SavedAvatar,
  type SystemConfig,
  type SystemPlan,
  type SyncedDevice,
  type TaskPriority,
  type TaskStatus,
  type TestingGround,
  type UserPreferences,
  type VoiceProfile,
} from '../types';
import { MELISSA_DEFAULT_PREFERENCES_PATCH } from '../constants/avatarCreator';
import {
  sanitizeAvatarConfig,
  sanitizeAvatarCrop,
  sanitizeVoiceBinding,
} from '../utils/avatarConfig';

function makeSafeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 9);
  return `${prefix}_${Date.now().toString(36)}_${rand}`.replace(/[^a-zA-Z0-9_-]/g, '');
}

function getMillis(ts: unknown): number {
  if (!ts) return Date.now();
  if (typeof ts === 'object' && ts !== null && 'toMillis' in ts && typeof (ts as { toMillis: () => number }).toMillis === 'function') {
    return (ts as { toMillis: () => number }).toMillis();
  }
  if (ts instanceof Date) return ts.getTime();
  return 0;
}

export async function ensureUserWorkspace(
  uid: string,
  displayName: string,
  env: DetectedEnvironment
): Promise<void> {
  const userPath = `users/${uid}`;
  const userRef = doc(db, 'users', uid);
  const initialGround: TestingGround = env.platformType === 'phone' ? 'phone' : 'laptop';

  try {
    const userSnap = await getDoc(userRef);
    if (!userSnap.exists()) {
      await setDoc(userRef, {
        uid,
        displayName: (displayName || 'Workspace Member').slice(0, MAX_LENGTHS.displayName),
        activeTestingGround: initialGround,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, userPath);
  }

  const prefPath = `users/${uid}/preferences/default`;
  const prefRef = doc(db, 'users', uid, 'preferences', 'default');
  try {
    const prefSnap = await getDoc(prefRef);
    if (!prefSnap.exists()) {
      await setDoc(prefRef, {
        ownerId: uid,
        assistantName: 'Melissa',
        persona: 'peer',
        verbosity: 'balanced',
        voiceName: 'Kore',
        voiceAutoSpeak: false,
        webGroundingEnabled: true,
        adaptiveLearningEnabled: true,
        theme: 'light',
        testingGround: initialGround,
        avatarId: 'melissa_classic',
        personalityTone: 'tsundere_warm',
        outsideAppEnabled: false,
        checkInTimes: ['09:00', '14:00', '19:00'],
        checkInFrequencyMinutes: 0,
        quietHoursStart: '22:00',
        quietHoursEnd: '07:30',
        updatedAt: serverTimestamp(),
      });
    } else {
      const existing = prefSnap.data() as Partial<UserPreferences>;
      const backfill: Record<string, unknown> = {};
      if (!existing.assistantName || existing.assistantName === 'Kestrel') {
        backfill.assistantName = 'Melissa';
      }
      if (!existing.avatarId) backfill.avatarId = 'melissa_classic';
      if (!existing.personalityTone) backfill.personalityTone = 'tsundere_warm';
      if (existing.outsideAppEnabled === undefined) backfill.outsideAppEnabled = false;
      if (!Array.isArray(existing.checkInTimes)) {
        backfill.checkInTimes = ['09:00', '14:00', '19:00'];
      }
      if (existing.checkInFrequencyMinutes === undefined) {
        backfill.checkInFrequencyMinutes = 0;
      }
      if (!existing.quietHoursStart) backfill.quietHoursStart = '22:00';
      if (!existing.quietHoursEnd) backfill.quietHoursEnd = '07:30';
      if (Object.keys(backfill).length > 0) {
        await updateDoc(prefRef, {
          ...backfill,
          updatedAt: serverTimestamp(),
        });
      }
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, prefPath);
  }

  await upsertDeviceContext(uid, env, initialGround === env.platformType);
}

export async function upsertDeviceContext(
  uid: string,
  env: DetectedEnvironment,
  isTestingGround: boolean
): Promise<void> {
  const devicePath = `users/${uid}/devices/${env.deviceId}`;
  const deviceRef = doc(db, 'users', uid, 'devices', env.deviceId);
  try {
    const snap = await getDoc(deviceRef);
    const payload = {
      ownerId: uid,
      deviceName: env.deviceName.slice(0, MAX_LENGTHS.displayName),
      platformType: env.platformType,
      osVersion: env.osVersion.slice(0, MAX_LENGTHS.displayName),
      browserInfo: env.browserInfo.slice(0, MAX_LENGTHS.displayName),
      timezone: env.timezone.slice(0, 60),
      testingGround: isTestingGround,
      lastSyncedAt: serverTimestamp(),
    };
    if (!snap.exists()) {
      await setDoc(deviceRef, payload);
    } else {
      await updateDoc(deviceRef, {
        deviceName: payload.deviceName,
        platformType: payload.platformType,
        osVersion: payload.osVersion,
        browserInfo: payload.browserInfo,
        timezone: payload.timezone,
        testingGround: payload.testingGround,
        lastSyncedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, devicePath);
  }
}

export async function ensureSystemConfigIfAdmin(adminEmail: string): Promise<void> {
  const path = 'systemConfig/global';
  const ref = doc(db, 'systemConfig', 'global');
  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        killSwitchActive: false,
        killSwitchReason: '',
        rolloutStage: 'group_beta',
        allowedTestingGrounds: ['laptop', 'phone'],
        updatedBy: adminEmail.slice(0, 128),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export function subscribeSystemConfig(
  onData: (config: SystemConfig | null) => void
): Unsubscribe {
  const path = 'systemConfig/global';
  return onSnapshot(
    doc(db, 'systemConfig', 'global'),
    (snap) => {
      onData(snap.exists() ? (snap.data() as SystemConfig) : null);
    },
    (error) => handleFirestoreError(error, OperationType.GET, path)
  );
}

export async function updateSystemConfig(
  updates: Partial<Pick<SystemConfig, 'killSwitchActive' | 'killSwitchReason' | 'rolloutStage' | 'allowedTestingGrounds'>>,
  updatedBy: string
): Promise<void> {
  const path = 'systemConfig/global';
  const ref = doc(db, 'systemConfig', 'global');
  try {
    await updateDoc(ref, {
      ...updates,
      ...(updates.killSwitchReason !== undefined
        ? { killSwitchReason: updates.killSwitchReason.slice(0, MAX_LENGTHS.killSwitchReason) }
        : {}),
      updatedBy: updatedBy.slice(0, 128),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function ensureCreatorLock(uid: string, email: string): Promise<CreatorLock | null> {
  const path = 'systemConfig/creatorLock';
  const ref = doc(db, 'systemConfig', 'creatorLock');
  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      const payload = {
        creatorUid: uid,
        creatorEmail: email.toLowerCase().slice(0, MAX_LENGTHS.email),
        boundAt: serverTimestamp(),
      };
      await setDoc(ref, payload);
      return {
        creatorUid: uid,
        creatorEmail: email.toLowerCase(),
        boundAt: new Date().toISOString(),
      };
    }
    return snap.data() as CreatorLock;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
    return null;
  }
}

export function subscribeCreatorLock(
  onData: (lock: CreatorLock | null) => void
): Unsubscribe {
  const path = 'systemConfig/creatorLock';
  return onSnapshot(
    doc(db, 'systemConfig', 'creatorLock'),
    (snap) => {
      onData(snap.exists() ? (snap.data() as CreatorLock) : null);
    },
    (error) => handleFirestoreError(error, OperationType.GET, path)
  );
}

export async function addKillSwitchLog(input: {
  action: 'engaged' | 'restored';
  triggeredByUid: string;
  triggeredByEmail: string;
  reason: string;
}): Promise<void> {
  const id = makeSafeId('ksl');
  const path = `killSwitchLogs/${id}`;
  try {
    await setDoc(doc(db, 'killSwitchLogs', id), {
      action: input.action,
      triggeredByUid: input.triggeredByUid,
      triggeredByEmail: input.triggeredByEmail.toLowerCase().slice(0, MAX_LENGTHS.email),
      reason: input.reason.slice(0, MAX_LENGTHS.killSwitchReason),
      triggeredAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export function subscribeKillSwitchLogs(
  onData: (logs: KillSwitchLog[]) => void
): Unsubscribe {
  const path = 'killSwitchLogs';
  const q = query(collection(db, 'killSwitchLogs'), limit(30));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<KillSwitchLog, 'id'>),
      }));
      list.sort((a, b) => getMillis(b.triggeredAt) - getMillis(a.triggeredAt));
      onData(list);
    },
    (error) => handleFirestoreError(error, OperationType.LIST, path)
  );
}

export function subscribeOwnMembership(
  email: string,
  onData: (member: GroupMember | null) => void
): Unsubscribe {
  const path = 'groupMembers';
  const q = query(collection(db, 'groupMembers'), where('email', '==', email.toLowerCase()));
  return onSnapshot(
    q,
    (snap) => {
      if (snap.empty) {
        onData(null);
      } else {
        const d = snap.docs[0];
        onData({ id: d.id, ...(d.data() as Omit<GroupMember, 'id'>) });
      }
    },
    (error) => handleFirestoreError(error, OperationType.LIST, path)
  );
}

export async function claimGroupMemberUid(memberId: string, uid: string): Promise<void> {
  const path = `groupMembers/${memberId}`;
  try {
    await updateDoc(doc(db, 'groupMembers', memberId), {
      memberUid: uid,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export function subscribeGroupMembers(
  onData: (members: GroupMember[]) => void
): Unsubscribe {
  const path = 'groupMembers';
  return onSnapshot(
    collection(db, 'groupMembers'),
    (snap) => {
      const list = snap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<GroupMember, 'id'>),
      }));
      list.sort((a, b) => getMillis(b.createdAt) - getMillis(a.createdAt));
      onData(list);
    },
    (error) => handleFirestoreError(error, OperationType.LIST, path)
  );
}

export async function addGroupMember(input: {
  email: string;
  displayName: string;
  role: 'admin' | 'member';
  testingDevice: TestingGround;
  addedBy: string;
}): Promise<void> {
  const id = makeSafeId('mbr');
  const path = `groupMembers/${id}`;
  try {
    await setDoc(doc(db, 'groupMembers', id), {
      email: input.email.trim().toLowerCase().slice(0, MAX_LENGTHS.email),
      displayName: input.displayName.trim().slice(0, MAX_LENGTHS.displayName),
      role: input.role,
      status: 'active',
      testingDevice: input.testingDevice,
      memberUid: '',
      addedBy: input.addedBy.slice(0, 128),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateGroupMember(
  id: string,
  updates: Partial<Pick<GroupMember, 'displayName' | 'role' | 'status' | 'testingDevice' | 'memberUid'>>
): Promise<void> {
  const path = `groupMembers/${id}`;
  try {
    await updateDoc(doc(db, 'groupMembers', id), {
      ...updates,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function removeGroupMember(id: string): Promise<void> {
  const path = `groupMembers/${id}`;
  try {
    await deleteDoc(doc(db, 'groupMembers', id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

// Group Collaboration: Shared Tasks
export function subscribeGroupTasks(
  uid: string,
  isAdmin: boolean,
  onData: (tasks: GroupTask[]) => void
): Unsubscribe {
  const path = 'groupTasks';
  const target = isAdmin
    ? collection(db, 'groupTasks')
    : query(collection(db, 'groupTasks'), where('memberUids', 'array-contains', uid));

  return onSnapshot(
    target,
    (snap) => {
      const list = snap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<GroupTask, 'id'>),
      }));
      list.sort((a, b) => getMillis(b.updatedAt) - getMillis(a.updatedAt));
      onData(list);
    },
    (error) => handleFirestoreError(error, OperationType.LIST, path)
  );
}

export async function createGroupTask(input: {
  title: string;
  description: string;
  priority: TaskPriority;
  assignedToName: string;
  dueDate: string;
  sourceMeetingId?: string;
  createdByUid: string;
  createdByName: string;
  memberUids: string[];
}): Promise<string> {
  const id = makeSafeId('tsk');
  const path = `groupTasks/${id}`;
  const uids = Array.from(new Set([input.createdByUid, ...input.memberUids].filter(Boolean))).slice(0, 50);
  try {
    await setDoc(doc(db, 'groupTasks', id), {
      title: input.title.trim().slice(0, MAX_LENGTHS.threadTitle),
      description: input.description.trim().slice(0, MAX_LENGTHS.taskDescription),
      status: 'todo',
      priority: input.priority,
      assignedToName: (input.assignedToName.trim() || 'Group').slice(0, MAX_LENGTHS.displayName),
      dueDate: input.dueDate.trim().slice(0, 32),
      sourceMeetingId: (input.sourceMeetingId || '').slice(0, 128),
      createdByUid: input.createdByUid,
      createdByName: (input.createdByName.trim() || 'Member').slice(0, MAX_LENGTHS.displayName),
      memberUids: uids,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateGroupTask(
  taskId: string,
  updates: Partial<Pick<GroupTask, 'title' | 'description' | 'status' | 'priority' | 'assignedToName' | 'dueDate' | 'memberUids'>>
): Promise<void> {
  const path = `groupTasks/${taskId}`;
  try {
    await updateDoc(doc(db, 'groupTasks', taskId), {
      ...updates,
      ...(updates.title !== undefined ? { title: updates.title.trim().slice(0, MAX_LENGTHS.threadTitle) } : {}),
      ...(updates.description !== undefined
        ? { description: updates.description.trim().slice(0, MAX_LENGTHS.taskDescription) }
        : {}),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteGroupTask(taskId: string): Promise<void> {
  const path = `groupTasks/${taskId}`;
  try {
    await deleteDoc(doc(db, 'groupTasks', taskId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

// Group Collaboration: Shared Notes
export function subscribeGroupNotes(
  uid: string,
  isAdmin: boolean,
  onData: (notes: GroupNote[]) => void
): Unsubscribe {
  const path = 'groupNotes';
  const target = isAdmin
    ? collection(db, 'groupNotes')
    : query(collection(db, 'groupNotes'), where('memberUids', 'array-contains', uid));

  return onSnapshot(
    target,
    (snap) => {
      const list = snap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<GroupNote, 'id'>),
      }));
      list.sort((a, b) => {
        if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
        return getMillis(b.updatedAt) - getMillis(a.updatedAt);
      });
      onData(list);
    },
    (error) => handleFirestoreError(error, OperationType.LIST, path)
  );
}

export async function createGroupNote(input: {
  title: string;
  category: NoteCategory;
  content: string;
  pinned?: boolean;
  createdByUid: string;
  lastEditedByName: string;
  memberUids: string[];
}): Promise<string> {
  const id = makeSafeId('nte');
  const path = `groupNotes/${id}`;
  const uids = Array.from(new Set([input.createdByUid, ...input.memberUids].filter(Boolean))).slice(0, 50);
  try {
    await setDoc(doc(db, 'groupNotes', id), {
      title: (input.title.trim() || 'Shared Note').slice(0, MAX_LENGTHS.threadTitle),
      category: input.category,
      content: input.content.slice(0, MAX_LENGTHS.noteContent),
      pinned: Boolean(input.pinned),
      createdByUid: input.createdByUid,
      lastEditedByName: (input.lastEditedByName.trim() || 'Member').slice(0, MAX_LENGTHS.displayName),
      memberUids: uids,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateGroupNote(
  noteId: string,
  updates: Partial<Pick<GroupNote, 'title' | 'category' | 'content' | 'pinned' | 'lastEditedByName' | 'memberUids'>>
): Promise<void> {
  const path = `groupNotes/${noteId}`;
  try {
    await updateDoc(doc(db, 'groupNotes', noteId), {
      ...updates,
      ...(updates.title !== undefined ? { title: updates.title.trim().slice(0, MAX_LENGTHS.threadTitle) } : {}),
      ...(updates.content !== undefined ? { content: updates.content.slice(0, MAX_LENGTHS.noteContent) } : {}),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteGroupNote(noteId: string): Promise<void> {
  const path = `groupNotes/${noteId}`;
  try {
    await deleteDoc(doc(db, 'groupNotes', noteId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

// Group Collaboration: Meeting Summaries
export function subscribeGroupMeetings(
  uid: string,
  isAdmin: boolean,
  onData: (meetings: GroupMeeting[]) => void
): Unsubscribe {
  const path = 'groupMeetings';
  const target = isAdmin
    ? collection(db, 'groupMeetings')
    : query(collection(db, 'groupMeetings'), where('memberUids', 'array-contains', uid));

  return onSnapshot(
    target,
    (snap) => {
      const list = snap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<GroupMeeting, 'id'>),
      }));
      list.sort((a, b) => getMillis(b.createdAt) - getMillis(a.createdAt));
      onData(list);
    },
    (error) => handleFirestoreError(error, OperationType.LIST, path)
  );
}

export async function createGroupMeeting(input: {
  title: string;
  executiveSummary: string;
  rawTranscript: string;
  keyDecisions: string[];
  openQuestions: string[];
  actionItems: MeetingActionItem[];
  createdByUid: string;
  createdByName: string;
  memberUids: string[];
}): Promise<string> {
  const id = makeSafeId('mtg');
  const path = `groupMeetings/${id}`;
  const uids = Array.from(new Set([input.createdByUid, ...input.memberUids].filter(Boolean))).slice(0, 50);
  try {
    await setDoc(doc(db, 'groupMeetings', id), {
      title: input.title.trim().slice(0, MAX_LENGTHS.threadTitle),
      executiveSummary: input.executiveSummary.slice(0, MAX_LENGTHS.systemSummary),
      rawTranscript: input.rawTranscript.slice(0, MAX_LENGTHS.meetingTranscript),
      keyDecisions: input.keyDecisions.slice(0, 15).map((d) => d.slice(0, 300)),
      openQuestions: input.openQuestions.slice(0, 15).map((q) => q.slice(0, 300)),
      actionItems: input.actionItems.slice(0, 15).map((item) => ({
        title: item.title.slice(0, 140),
        assigneeName: (item.assigneeName || 'Group').slice(0, 80),
        priority: item.priority,
        dueDate: (item.dueDate || '').slice(0, 32),
      })),
      tasksSynced: false,
      createdByUid: input.createdByUid,
      createdByName: (input.createdByName.trim() || 'Member').slice(0, MAX_LENGTHS.displayName),
      memberUids: uids,
      createdAt: serverTimestamp(),
    });
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function markMeetingTasksSynced(meetingId: string): Promise<void> {
  const path = `groupMeetings/${meetingId}`;
  try {
    await updateDoc(doc(db, 'groupMeetings', meetingId), {
      tasksSynced: true,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function updateGroupMeetingMembers(
  meetingId: string,
  memberUids: string[]
): Promise<void> {
  const path = `groupMeetings/${meetingId}`;
  const uids = Array.from(new Set(memberUids.filter(Boolean))).slice(0, 50);
  if (uids.length === 0) return;
  try {
    await updateDoc(doc(db, 'groupMeetings', meetingId), {
      memberUids: uids,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteGroupMeeting(meetingId: string): Promise<void> {
  const path = `groupMeetings/${meetingId}`;
  try {
    await deleteDoc(doc(db, 'groupMeetings', meetingId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export function subscribePreferences(
  uid: string,
  onData: (prefs: UserPreferences | null) => void
): Unsubscribe {
  const path = `users/${uid}/preferences/default`;
  return onSnapshot(
    doc(db, 'users', uid, 'preferences', 'default'),
    (snap) => {
      onData(snap.exists() ? (snap.data() as UserPreferences) : null);
    },
    (error) => handleFirestoreError(error, OperationType.GET, path)
  );
}

export async function updatePreferences(
  uid: string,
  updates: Partial<Omit<UserPreferences, 'ownerId' | 'updatedAt'>>
): Promise<void> {
  const path = `users/${uid}/preferences/default`;
  const cleanUpdates: Record<string, unknown> = { ...updates };
  if (updates.assistantName !== undefined) {
    cleanUpdates.assistantName =
      updates.assistantName.trim().slice(0, MAX_LENGTHS.assistantName) || 'Melissa';
  }
  if (updates.checkInTimes !== undefined) {
    cleanUpdates.checkInTimes = Array.from(
      new Set(
        updates.checkInTimes
          .map((t) => t.trim())
          .filter((t) => /^\d{2}:\d{2}$/.test(t))
      )
    )
      .sort()
      .slice(0, 6);
  }
  if (updates.checkInFrequencyMinutes !== undefined) {
    cleanUpdates.checkInFrequencyMinutes = Math.min(
      720,
      Math.max(0, Math.round(updates.checkInFrequencyMinutes))
    );
  }
  if (updates.quietHoursStart !== undefined) {
    cleanUpdates.quietHoursStart = /^\d{2}:\d{2}$/.test(updates.quietHoursStart)
      ? updates.quietHoursStart
      : '22:00';
  }
  if (updates.quietHoursEnd !== undefined) {
    cleanUpdates.quietHoursEnd = /^\d{2}:\d{2}$/.test(updates.quietHoursEnd)
      ? updates.quietHoursEnd
      : '07:30';
  }
  if (updates.voicePitch !== undefined) {
    cleanUpdates.voicePitch = Math.min(1.5, Math.max(0.5, Number(updates.voicePitch.toFixed(2))));
  }
  if (updates.voiceRate !== undefined) {
    cleanUpdates.voiceRate = Math.min(2.0, Math.max(0.5, Number(updates.voiceRate.toFixed(2))));
  }
  if (updates.activeCustomVoiceId !== undefined) {
    cleanUpdates.activeCustomVoiceId = updates.activeCustomVoiceId.slice(0, 128);
  }
  if (updates.activeCustomAvatarId !== undefined) {
    cleanUpdates.activeCustomAvatarId = updates.activeCustomAvatarId.slice(0, 128);
  }
  if (updates.activeSavedAvatarId !== undefined) {
    cleanUpdates.activeSavedAvatarId = updates.activeSavedAvatarId.slice(0, 128);
  }
  if (updates.activeUserAvatarId !== undefined) {
    cleanUpdates.activeUserAvatarId = updates.activeUserAvatarId.slice(0, 128);
  }
  if (updates.customAvatarCrop !== undefined) {
    cleanUpdates.customAvatarCrop = sanitizeAvatarCrop(updates.customAvatarCrop as AvatarImageCrop);
  }
  if (updates.userBio !== undefined) {
    cleanUpdates.userBio = updates.userBio.slice(0, MAX_LENGTHS.userBio);
  }
  if (updates.customInstructions !== undefined) {
    cleanUpdates.customInstructions = updates.customInstructions.slice(
      0,
      MAX_LENGTHS.customInstructions
    );
  }

  try {
    await updateDoc(doc(db, 'users', uid, 'preferences', 'default'), {
      ...cleanUpdates,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function updateUserProfileDisplayName(
  uid: string,
  displayName: string
): Promise<void> {
  const path = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), {
      displayName: displayName.trim().slice(0, MAX_LENGTHS.displayName) || 'Workspace Member',
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

// Custom Voices subcollection
export function subscribeCustomVoices(
  uid: string,
  onData: (voices: CustomVoice[]) => void
): Unsubscribe {
  const path = `users/${uid}/customVoices`;
  const q = query(collection(db, 'users', uid, 'customVoices'), where('ownerId', '==', uid));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<CustomVoice, 'id'>),
      }));
      list.sort((a, b) => getMillis(b.updatedAt) - getMillis(a.updatedAt));
      onData(list);
    },
    (error) => handleFirestoreError(error, OperationType.LIST, path)
  );
}

export async function createCustomVoice(
  uid: string,
  input: {
    name: string;
    baseVoice: VoiceProfile;
    stylePrompt: string;
    pitch: number;
    rate: number;
    description?: string;
  }
): Promise<string> {
  const id = makeSafeId('voc');
  const path = `users/${uid}/customVoices/${id}`;
  try {
    await setDoc(doc(db, 'users', uid, 'customVoices', id), {
      ownerId: uid,
      name: (input.name.trim() || 'Custom Voice').slice(0, MAX_LENGTHS.customVoiceName),
      baseVoice: input.baseVoice,
      stylePrompt: input.stylePrompt.trim().slice(0, MAX_LENGTHS.voiceStylePrompt),
      pitch: Math.min(1.5, Math.max(0.5, Number(input.pitch.toFixed(2)))),
      rate: Math.min(2.0, Math.max(0.5, Number(input.rate.toFixed(2)))),
      description: (input.description || '').trim().slice(0, MAX_LENGTHS.voiceDescription),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateCustomVoice(
  uid: string,
  voiceId: string,
  updates: Partial<Pick<CustomVoice, 'name' | 'baseVoice' | 'stylePrompt' | 'pitch' | 'rate' | 'description'>>
): Promise<void> {
  const path = `users/${uid}/customVoices/${voiceId}`;
  const clean: Record<string, unknown> = { ...updates };
  if (updates.name !== undefined) {
    clean.name = updates.name.trim().slice(0, MAX_LENGTHS.customVoiceName) || 'Custom Voice';
  }
  if (updates.stylePrompt !== undefined) {
    clean.stylePrompt = updates.stylePrompt.trim().slice(0, MAX_LENGTHS.voiceStylePrompt);
  }
  if (updates.description !== undefined) {
    clean.description = updates.description.trim().slice(0, MAX_LENGTHS.voiceDescription);
  }
  if (updates.pitch !== undefined) {
    clean.pitch = Math.min(1.5, Math.max(0.5, Number(updates.pitch.toFixed(2))));
  }
  if (updates.rate !== undefined) {
    clean.rate = Math.min(2.0, Math.max(0.5, Number(updates.rate.toFixed(2))));
  }
  try {
    await updateDoc(doc(db, 'users', uid, 'customVoices', voiceId), {
      ...clean,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteCustomVoice(uid: string, voiceId: string): Promise<void> {
  const path = `users/${uid}/customVoices/${voiceId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'customVoices', voiceId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

// Custom Uploaded Avatars subcollection
export function subscribeCustomAvatars(
  uid: string,
  onData: (avatars: CustomAvatar[]) => void
): Unsubscribe {
  const path = `users/${uid}/customAvatars`;
  const q = query(collection(db, 'users', uid, 'customAvatars'), where('ownerId', '==', uid));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<CustomAvatar, 'id'>),
      }));
      list.sort((a, b) => getMillis(b.createdAt) - getMillis(a.createdAt));
      onData(list);
    },
    (error) => handleFirestoreError(error, OperationType.LIST, path)
  );
}

export async function createCustomAvatar(
  uid: string,
  input: {
    label: string;
    kind: CustomAvatarKind;
    imageDataUrl: string;
  }
): Promise<string> {
  const id = makeSafeId('avt');
  const path = `users/${uid}/customAvatars/${id}`;
  if (input.imageDataUrl.length > MAX_LENGTHS.avatarDataUrl) {
    throw new Error('Image is too large after compression. Please choose a smaller image.');
  }
  try {
    await setDoc(doc(db, 'users', uid, 'customAvatars', id), {
      ownerId: uid,
      label: (input.label.trim() || 'Uploaded Image').slice(0, MAX_LENGTHS.avatarLabel),
      kind: input.kind,
      imageDataUrl: input.imageDataUrl,
      createdAt: serverTimestamp(),
    });
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function renameCustomAvatar(
  uid: string,
  avatarId: string,
  label: string
): Promise<void> {
  const path = `users/${uid}/customAvatars/${avatarId}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'customAvatars', avatarId), {
      label: label.trim().slice(0, MAX_LENGTHS.avatarLabel) || 'Uploaded Image',
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteCustomAvatar(uid: string, avatarId: string): Promise<void> {
  const path = `users/${uid}/customAvatars/${avatarId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'customAvatars', avatarId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function resetToMelissaDefault(uid: string): Promise<void> {
  await updatePreferences(uid, MELISSA_DEFAULT_PREFERENCES_PATCH);
}

// Saved Layered Character Avatars subcollection
export function subscribeSavedAvatars(
  uid: string,
  onData: (avatars: SavedAvatar[]) => void
): Unsubscribe {
  const path = `users/${uid}/savedAvatars`;
  const q = query(collection(db, 'users', uid, 'savedAvatars'), where('ownerId', '==', uid));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<SavedAvatar, 'id'>),
      }));
      list.sort((a, b) => getMillis(b.updatedAt) - getMillis(a.updatedAt));
      onData(list);
    },
    (error) => handleFirestoreError(error, OperationType.LIST, path)
  );
}

export async function createSavedAvatar(
  uid: string,
  input: {
    name: string;
    assistantName: string;
    personalityTone: PersonalityTone;
    persona: PersonaMode;
    isAdultProfile: boolean;
    config: AvatarAppearanceConfig;
    voice: AvatarVoiceBinding;
  }
): Promise<string> {
  const id = makeSafeId('sav');
  const path = `users/${uid}/savedAvatars/${id}`;
  try {
    await setDoc(doc(db, 'users', uid, 'savedAvatars', id), {
      ownerId: uid,
      name: (input.name.trim() || 'Custom Avatar').slice(0, MAX_LENGTHS.savedAvatarName),
      assistantName: (input.assistantName.trim() || 'Melissa').slice(0, MAX_LENGTHS.assistantName),
      personalityTone: input.personalityTone,
      persona: input.persona,
      isAdultProfile: Boolean(input.isAdultProfile),
      config: sanitizeAvatarConfig(input.config),
      voice: sanitizeVoiceBinding(input.voice),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateSavedAvatar(
  uid: string,
  avatarId: string,
  updates: Partial<{
    name: string;
    assistantName: string;
    personalityTone: PersonalityTone;
    persona: PersonaMode;
    isAdultProfile: boolean;
    config: AvatarAppearanceConfig;
    voice: AvatarVoiceBinding;
  }>
): Promise<void> {
  const path = `users/${uid}/savedAvatars/${avatarId}`;
  const clean: Record<string, unknown> = {};
  if (updates.name !== undefined) {
    clean.name = updates.name.trim().slice(0, MAX_LENGTHS.savedAvatarName) || 'Custom Avatar';
  }
  if (updates.assistantName !== undefined) {
    clean.assistantName =
      updates.assistantName.trim().slice(0, MAX_LENGTHS.assistantName) || 'Melissa';
  }
  if (updates.personalityTone !== undefined) clean.personalityTone = updates.personalityTone;
  if (updates.persona !== undefined) clean.persona = updates.persona;
  if (updates.isAdultProfile !== undefined) clean.isAdultProfile = Boolean(updates.isAdultProfile);
  if (updates.config !== undefined) clean.config = sanitizeAvatarConfig(updates.config);
  if (updates.voice !== undefined) clean.voice = sanitizeVoiceBinding(updates.voice);

  try {
    await updateDoc(doc(db, 'users', uid, 'savedAvatars', avatarId), {
      ...clean,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteSavedAvatar(uid: string, avatarId: string): Promise<void> {
  const path = `users/${uid}/savedAvatars/${avatarId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'savedAvatars', avatarId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export function subscribeMemories(
  uid: string,
  onData: (memories: AdaptiveMemory[]) => void
): Unsubscribe {
  const path = `users/${uid}/memories`;
  const q = query(collection(db, 'users', uid, 'memories'), where('ownerId', '==', uid));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<AdaptiveMemory, 'id'>),
      }));
      list.sort((a, b) => getMillis(b.updatedAt) - getMillis(a.updatedAt));
      onData(list);
    },
    (error) => handleFirestoreError(error, OperationType.LIST, path)
  );
}

export async function addMemory(
  uid: string,
  input: {
    category: MemoryCategory;
    fact: string;
    source: 'learned' | 'manual';
    confidence: number;
    pinned?: boolean;
  }
): Promise<void> {
  const id = makeSafeId('mem');
  const path = `users/${uid}/memories/${id}`;
  try {
    await setDoc(doc(db, 'users', uid, 'memories', id), {
      ownerId: uid,
      category: input.category,
      fact: input.fact.trim().slice(0, MAX_LENGTHS.memoryFact),
      source: input.source,
      confidence: Math.min(1, Math.max(0, input.confidence)),
      pinned: Boolean(input.pinned),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateMemory(
  uid: string,
  memoryId: string,
  updates: Partial<Pick<AdaptiveMemory, 'category' | 'fact' | 'confidence' | 'pinned'>>
): Promise<void> {
  const path = `users/${uid}/memories/${memoryId}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'memories', memoryId), {
      ...updates,
      ...(updates.fact !== undefined
        ? { fact: updates.fact.trim().slice(0, MAX_LENGTHS.memoryFact) }
        : {}),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteMemory(uid: string, memoryId: string): Promise<void> {
  const path = `users/${uid}/memories/${memoryId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'memories', memoryId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

// Advanced Adaptive Learning: Proactive Predictions & Offers
export function subscribeProactiveOffers(
  uid: string,
  onData: (offers: ProactiveOffer[]) => void
): Unsubscribe {
  const path = `users/${uid}/proactiveOffers`;
  const q = query(collection(db, 'users', uid, 'proactiveOffers'), where('ownerId', '==', uid));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<ProactiveOffer, 'id'>),
      }));
      list.sort((a, b) => getMillis(b.createdAt) - getMillis(a.createdAt));
      onData(list);
    },
    (error) => handleFirestoreError(error, OperationType.LIST, path)
  );
}

export async function addProactiveOffer(
  uid: string,
  input: {
    title: string;
    rationale: string;
    category: OfferCategory;
    confidence: number;
    suggestedPrompt: string;
  }
): Promise<void> {
  const id = makeSafeId('ofr');
  const path = `users/${uid}/proactiveOffers/${id}`;
  try {
    await setDoc(doc(db, 'users', uid, 'proactiveOffers', id), {
      ownerId: uid,
      title: input.title.trim().slice(0, MAX_LENGTHS.threadTitle),
      rationale: input.rationale.trim().slice(0, MAX_LENGTHS.offerRationale),
      category: input.category,
      confidence: Math.min(1, Math.max(0, input.confidence)),
      suggestedPrompt: input.suggestedPrompt.trim().slice(0, MAX_LENGTHS.offerPrompt),
      status: 'pending',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateProactiveOfferStatus(
  uid: string,
  offerId: string,
  status: 'pending' | 'accepted' | 'dismissed'
): Promise<void> {
  const path = `users/${uid}/proactiveOffers/${offerId}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'proactiveOffers', offerId), {
      status,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteProactiveOffer(uid: string, offerId: string): Promise<void> {
  const path = `users/${uid}/proactiveOffers/${offerId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'proactiveOffers', offerId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export function subscribeThreads(
  uid: string,
  onData: (threads: DialogueThread[]) => void
): Unsubscribe {
  const path = `users/${uid}/threads`;
  const q = query(collection(db, 'users', uid, 'threads'), where('ownerId', '==', uid));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<DialogueThread, 'id'>),
      }));
      list.sort((a, b) => getMillis(b.updatedAt) - getMillis(a.updatedAt));
      onData(list);
    },
    (error) => handleFirestoreError(error, OperationType.LIST, path)
  );
}

export async function createThread(
  uid: string,
  title: string,
  focusArea: FocusArea,
  deviceOrigin: string
): Promise<string> {
  const id = makeSafeId('thr');
  const path = `users/${uid}/threads/${id}`;
  try {
    await setDoc(doc(db, 'users', uid, 'threads', id), {
      ownerId: uid,
      title: (title.trim() || 'New conversation').slice(0, MAX_LENGTHS.threadTitle),
      focusArea,
      deviceOrigin: deviceOrigin.slice(0, 40),
      messageCount: 0,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateThreadMeta(
  uid: string,
  threadId: string,
  updates: Partial<Pick<DialogueThread, 'title' | 'focusArea' | 'deviceOrigin' | 'messageCount'>>
): Promise<void> {
  const path = `users/${uid}/threads/${threadId}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'threads', threadId), {
      ...updates,
      ...(updates.title !== undefined
        ? { title: updates.title.trim().slice(0, MAX_LENGTHS.threadTitle) }
        : {}),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteThread(uid: string, threadId: string): Promise<void> {
  const path = `users/${uid}/threads/${threadId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'threads', threadId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export function subscribeMessages(
  uid: string,
  threadId: string,
  onData: (messages: DialogueMessage[]) => void
): Unsubscribe {
  const path = `users/${uid}/threads/${threadId}/messages`;
  const q = query(
    collection(db, 'users', uid, 'threads', threadId, 'messages'),
    where('ownerId', '==', uid)
  );
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<DialogueMessage, 'id'>),
      }));
      list.sort((a, b) => getMillis(a.createdAt) - getMillis(b.createdAt));
      onData(list);
    },
    (error) => handleFirestoreError(error, OperationType.LIST, path)
  );
}

export async function addMessage(
  uid: string,
  threadId: string,
  input: {
    role: 'user' | 'assistant';
    content: string;
    inputMode: 'text' | 'voice';
    deviceContext: string;
    expression?: MelissaExpression;
    sources?: GroundedSource[];
  }
): Promise<void> {
  const id = makeSafeId('msg');
  const path = `users/${uid}/threads/${threadId}/messages/${id}`;
  const cleanSources = (input.sources || [])
    .slice(0, 10)
    .map((s) => ({
      title: String(s.title || s.uri).slice(0, 200),
      uri: String(s.uri).slice(0, 500),
    }));

  try {
    await setDoc(doc(db, 'users', uid, 'threads', threadId, 'messages', id), {
      ownerId: uid,
      threadId,
      role: input.role,
      content: input.content.slice(0, MAX_LENGTHS.messageContent),
      inputMode: input.inputMode,
      deviceContext: input.deviceContext.slice(0, MAX_LENGTHS.deviceContext),
      ...(input.expression ? { expression: input.expression } : {}),
      ...(cleanSources.length > 0 ? { sources: cleanSources } : {}),
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export function subscribeDevices(
  uid: string,
  onData: (devices: SyncedDevice[]) => void
): Unsubscribe {
  const path = `users/${uid}/devices`;
  const q = query(collection(db, 'users', uid, 'devices'), where('ownerId', '==', uid));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<SyncedDevice, 'id'>),
      }));
      list.sort((a, b) => getMillis(b.lastSyncedAt) - getMillis(a.lastSyncedAt));
      onData(list);
    },
    (error) => handleFirestoreError(error, OperationType.LIST, path)
  );
}

export function subscribeSystemPlans(
  uid: string,
  onData: (plans: SystemPlan[]) => void
): Unsubscribe {
  const path = `users/${uid}/systemPlans`;
  const q = query(collection(db, 'users', uid, 'systemPlans'), where('ownerId', '==', uid));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<SystemPlan, 'id'>),
      }));
      list.sort((a, b) => getMillis(b.createdAt) - getMillis(a.createdAt));
      onData(list);
    },
    (error) => handleFirestoreError(error, OperationType.LIST, path)
  );
}

export async function saveSystemPlan(
  uid: string,
  input: {
    title: string;
    kind: 'file_organization' | 'troubleshooting';
    targetOs: string;
    summary: string;
    scriptContent: string;
  }
): Promise<void> {
  const id = makeSafeId('pln');
  const path = `users/${uid}/systemPlans/${id}`;
  try {
    await setDoc(doc(db, 'users', uid, 'systemPlans', id), {
      ownerId: uid,
      title: input.title.slice(0, MAX_LENGTHS.threadTitle),
      kind: input.kind,
      targetOs: input.targetOs.slice(0, 60),
      summary: input.summary.slice(0, MAX_LENGTHS.systemSummary),
      scriptContent: input.scriptContent.slice(0, MAX_LENGTHS.scriptContent),
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function deleteSystemPlan(uid: string, planId: string): Promise<void> {
  const path = `users/${uid}/systemPlans/${planId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'systemPlans', planId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export type { TaskStatus };
