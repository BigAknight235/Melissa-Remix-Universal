import { useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import { doc, getDoc } from 'firebase/firestore';
import {
  Brain,
  Calendar,
  LogOut,
  Menu,
  MessageSquare,
  Shield,
  Sliders,
  Terminal,
  Users,
  X,
} from 'lucide-react';
import { CompanionWidget } from './components/CompanionWidget';
import { CustomizationView } from './components/CustomizationView';
import { DialogueWorkspace } from './components/DialogueWorkspace';
import { GroupCollabView } from './components/GroupCollabView';
import { LandingView } from './components/LandingView';
import { MelissaAvatar2D } from './components/MelissaAvatar2D';
import { MemoryView } from './components/MemoryView';
import { OfflineIndicator } from './components/OfflineIndicator';
import { PWAInstallButton } from './components/PWAInstallButton';
import { RolloutGovernanceView } from './components/RolloutGovernanceView';
import { SystemAssistantView } from './components/SystemAssistantView';
import { WorkspaceView } from './components/WorkspaceView';
import {
  auth,
  BOOTSTRAP_ADMIN_EMAIL,
  clearWorkspaceAccessToken,
  db,
  googleProvider,
  testConnection,
} from './firebase';
import {
  buildWorkspaceContextSummary,
  type WorkspaceSnapshot,
} from './services/workspaceService';
import {
  claimGroupMemberUid,
  ensureSystemConfigIfAdmin,
  ensureUserWorkspace,
  subscribeCustomAvatars,
  subscribeCustomVoices,
  subscribeDevices,
  subscribeGroupMeetings,
  subscribeGroupMembers,
  subscribeGroupNotes,
  subscribeGroupTasks,
  subscribeMemories,
  subscribeOwnMembership,
  subscribePreferences,
  subscribeProactiveOffers,
  subscribeSavedAvatars,
  subscribeSystemConfig,
  subscribeSystemPlans,
  subscribeThreads,
  updateGroupMeetingMembers,
  updateGroupNote,
  updateGroupTask,
  updatePreferences,
  updateProactiveOfferStatus,
  updateSystemConfig,
} from './services/firestoreService';
import { detectDeviceEnvironment } from './utils/environment';
import type {
  AdaptiveMemory,
  CustomAvatar,
  CustomVoice,
  DialogueThread,
  GroupMeeting,
  GroupMember,
  GroupNote,
  GroupTask,
  MelissaExpression,
  ProactiveOffer,
  SavedAvatar,
  SyncedDevice,
  SystemConfig,
  SystemPlan,
  TestingGround,
  UserPreferences,
} from './types';

type ActiveSection =
  | 'dialogue'
  | 'workspace'
  | 'collab'
  | 'system'
  | 'memory'
  | 'customization'
  | 'governance';

const DEFAULT_PREFERENCES: UserPreferences = {
  ownerId: '',
  assistantName: 'Melissa',
  persona: 'peer',
  verbosity: 'balanced',
  voiceName: 'Kore',
  voiceAutoSpeak: false,
  webGroundingEnabled: true,
  adaptiveLearningEnabled: true,
  theme: 'light',
  testingGround: 'laptop',
  avatarId: 'melissa_classic',
  personalityTone: 'tsundere_warm',
  outsideAppEnabled: false,
  checkInTimes: ['09:00', '14:00', '19:00'],
  checkInFrequencyMinutes: 0,
  quietHoursStart: '22:00',
  quietHoursEnd: '07:30',
  voicePitch: 1.0,
  voiceRate: 1.0,
  activeCustomVoiceId: '',
  activeCustomAvatarId: '',
  activeSavedAvatarId: '',
  activeUserAvatarId: '',
  customAvatarCrop: { zoom: 1, offsetX: 0, offsetY: 0 },
  adultCustomizationEnabled: false,
  reducedMotion: false,
  largeText: false,
  highContrast: false,
  accentColor: 'blue',
  userBio: '',
  customInstructions: '',
  updatedAt: null,
};

const DEFAULT_SYSTEM_CONFIG: SystemConfig = {
  killSwitchActive: false,
  killSwitchReason: '',
  rolloutStage: 'group_beta',
  allowedTestingGrounds: ['laptop', 'phone'],
  updatedBy: 'system',
  updatedAt: null,
};

const NAV_ITEMS: Array<{ id: ActiveSection; label: string; icon: typeof MessageSquare }> = [
  { id: 'dialogue', label: 'Dialogue', icon: MessageSquare },
  { id: 'workspace', label: 'Google Workspace', icon: Calendar },
  { id: 'collab', label: 'Collaboration', icon: Users },
  { id: 'system', label: 'System & Files', icon: Terminal },
  { id: 'memory', label: 'Memory', icon: Brain },
  { id: 'customization', label: 'Preferences', icon: Sliders },
  { id: 'governance', label: 'Group & Rollout', icon: Shield },
];

export default function App() {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [isAdminDoc, setIsAdminDoc] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [activeSection, setActiveSection] = useState<ActiveSection>('dialogue');
  const [activeThreadId, setActiveThreadId] = useState<string | null>(null);
  const [pendingPromptLaunch, setPendingPromptLaunch] = useState<{ id: string; prompt: string } | null>(null);

  const [systemConfig, setSystemConfig] = useState<SystemConfig>(DEFAULT_SYSTEM_CONFIG);
  const [ownMembership, setOwnMembership] = useState<GroupMember | null>(null);
  const [groupMembers, setGroupMembers] = useState<GroupMember[]>([]);
  const [preferences, setPreferences] = useState<UserPreferences>(DEFAULT_PREFERENCES);
  const [customVoices, setCustomVoices] = useState<CustomVoice[]>([]);
  const [customAvatars, setCustomAvatars] = useState<CustomAvatar[]>([]);
  const [savedAvatars, setSavedAvatars] = useState<SavedAvatar[]>([]);
  const [mobileMoreOpen, setMobileMoreOpen] = useState(false);
  const [customDisplayName, setCustomDisplayName] = useState<string>('');
  const [memories, setMemories] = useState<AdaptiveMemory[]>([]);
  const [proactiveOffers, setProactiveOffers] = useState<ProactiveOffer[]>([]);
  const [threads, setThreads] = useState<DialogueThread[]>([]);
  const [devices, setDevices] = useState<SyncedDevice[]>([]);
  const [systemPlans, setSystemPlans] = useState<SystemPlan[]>([]);
  const [groupTasks, setGroupTasks] = useState<GroupTask[]>([]);
  const [groupNotes, setGroupNotes] = useState<GroupNote[]>([]);
  const [groupMeetings, setGroupMeetings] = useState<GroupMeeting[]>([]);
  const [workspaceReady, setWorkspaceReady] = useState(false);
  const [workspaceSnapshot, setWorkspaceSnapshot] = useState<WorkspaceSnapshot | null>(null);
  const [liveExpression, setLiveExpression] = useState<MelissaExpression>('neutral');
  const [assistantSpeaking, setAssistantSpeaking] = useState(false);
  const [companionStandalone, setCompanionStandalone] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return new URLSearchParams(window.location.search).get('companion') === '1';
  });
  const [sharedDraftPrompt, setSharedDraftPrompt] = useState<{ id: string; text: string } | null>(null);
  const [voiceLaunchTrigger, setVoiceLaunchTrigger] = useState(0);
  const syncedMemberKeysRef = useRef<Set<string>>(new Set());

  const environment = useMemo(() => detectDeviceEnvironment(), []);
  const workspaceSummary = useMemo(
    () => buildWorkspaceContextSummary(workspaceSnapshot),
    [workspaceSnapshot]
  );

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const url = new URL(window.location.href);
    const params = url.searchParams;
    const action = params.get('action');
    const shareTitle = params.get('share_title')?.trim() || '';
    const shareText = params.get('share_text')?.trim() || '';
    const shareUrl = params.get('share_url')?.trim() || '';

    let modified = false;
    if (action === 'dialogue') {
      setActiveSection('dialogue');
      setActiveThreadId(null);
      params.delete('action');
      modified = true;
    } else if (action === 'voice') {
      setActiveSection('dialogue');
      setActiveThreadId(null);
      setVoiceLaunchTrigger((n) => n + 1);
      params.delete('action');
      modified = true;
    } else if (action === 'workspace') {
      setActiveSection('workspace');
      params.delete('action');
      modified = true;
    }

    if (shareTitle || shareText || shareUrl) {
      const assembled = [shareTitle, shareText, shareUrl].filter(Boolean).join('\n');
      setSharedDraftPrompt({ id: `share_${Date.now()}`, text: assembled });
      setActiveSection('dialogue');
      setActiveThreadId(null);
      params.delete('share_title');
      params.delete('share_text');
      params.delete('share_url');
      modified = true;
    }

    if (modified) {
      window.history.replaceState({}, '', url.toString());
    }
  }, []);

  useEffect(() => {
    void testConnection();
    const unsub = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      if (nextUser) {
        try {
          const adminSnap = await getDoc(doc(db, 'admins', nextUser.uid));
          setIsAdminDoc(adminSnap.exists());
        } catch {
          setIsAdminDoc(false);
        }
      } else {
        setIsAdminDoc(false);
        setWorkspaceReady(false);
        setWorkspaceSnapshot(null);
        clearWorkspaceAccessToken();
      }
      setAuthReady(true);
    });
    return () => unsub();
  }, []);

  const isAdmin = Boolean(
    user &&
      user.emailVerified &&
      (user.email?.toLowerCase() === BOOTSTRAP_ADMIN_EMAIL.toLowerCase() || isAdminDoc)
  );

  // Subscribe to global systemConfig & own group membership
  useEffect(() => {
    if (!user || !user.emailVerified) return;

    if (isAdmin && user.email) {
      void ensureSystemConfigIfAdmin(user.email);
    }

    const unsubConfig = subscribeSystemConfig((cfg) => {
      if (cfg) {
        setSystemConfig(cfg);
      }
    });

    const unsubMember = user.email
      ? subscribeOwnMembership(user.email, (member) => setOwnMembership(member))
      : () => {};

    let unsubRoster: () => void = () => {};
    if (isAdmin) {
      unsubRoster = subscribeGroupMembers((list) => setGroupMembers(list));
    } else {
      setGroupMembers([]);
    }

    return () => {
      unsubConfig();
      unsubMember();
      unsubRoster();
    };
  }, [user, isAdmin]);

  const hasAccess = Boolean(
    user &&
      user.emailVerified &&
      (isAdmin ||
        systemConfig.rolloutStage === 'public_access' ||
        (ownMembership && ownMembership.status === 'active'))
  );

  // Initialize & subscribe to user's cross-platform workspace
  useEffect(() => {
    if (!user || !hasAccess) {
      setWorkspaceReady(false);
      return;
    }

    let cancelled = false;
    let unsubs: Array<() => void> = [];

    const init = async () => {
      await ensureUserWorkspace(
        user.uid,
        user.displayName || user.email || 'Member',
        environment
      );
      if (cancelled) return;

      try {
        const profileSnap = await getDoc(doc(db, 'users', user.uid));
        if (profileSnap.exists()) {
          const data = profileSnap.data() as { displayName?: string };
          if (data.displayName) setCustomDisplayName(data.displayName);
        }
      } catch {
        // Fallback to auth displayName
      }

      unsubs = [
        subscribePreferences(user.uid, (prefs) => {
          if (prefs) setPreferences({ ...DEFAULT_PREFERENCES, ...prefs });
        }),
        subscribeCustomVoices(user.uid, (list) => setCustomVoices(list)),
        subscribeCustomAvatars(user.uid, (list) => setCustomAvatars(list)),
        subscribeSavedAvatars(user.uid, (list) => setSavedAvatars(list)),
        subscribeMemories(user.uid, (items) => setMemories(items)),
        subscribeProactiveOffers(user.uid, (items) => setProactiveOffers(items)),
        subscribeThreads(user.uid, (list) => setThreads(list)),
        subscribeDevices(user.uid, (list) => setDevices(list)),
        subscribeSystemPlans(user.uid, (list) => setSystemPlans(list)),
        subscribeGroupTasks(user.uid, isAdmin, (list) => setGroupTasks(list)),
        subscribeGroupNotes(user.uid, isAdmin, (list) => setGroupNotes(list)),
        subscribeGroupMeetings(user.uid, isAdmin, (list) => setGroupMeetings(list)),
      ];
      setWorkspaceReady(true);
    };

    void init();

    return () => {
      cancelled = true;
      unsubs.forEach((fn) => fn());
    };
  }, [user, hasAccess, isAdmin, environment]);

  // Auto-claim memberUid when an active group member signs in with verified email
  useEffect(() => {
    if (!user || !user.emailVerified || !ownMembership) return;
    if (ownMembership.status === 'active' && ownMembership.memberUid !== user.uid) {
      void claimGroupMemberUid(ownMembership.id, user.uid);
    }
  }, [user, ownMembership]);

  // Admin sync: propagate newly claimed active group member UIDs into shared group docs
  useEffect(() => {
    if (!isAdmin || !user || !workspaceReady || systemConfig.killSwitchActive) return;
    const activeRosterUids = Array.from(
      new Set([
        user.uid,
        ...groupMembers
          .filter((m) => m.status === 'active' && Boolean(m.memberUid))
          .map((m) => m.memberUid),
      ])
    ).slice(0, 50);

    if (activeRosterUids.length <= 1) return;

    for (const task of groupTasks) {
      if (task.memberUids.length >= 50) continue;
      const missing = activeRosterUids.filter((id) => !task.memberUids.includes(id));
      if (missing.length > 0) {
        const key = `task:${task.id}:${missing.slice().sort().join(',')}`;
        if (!syncedMemberKeysRef.current.has(key)) {
          syncedMemberKeysRef.current.add(key);
          const merged = Array.from(new Set([...task.memberUids, ...missing])).slice(0, 50);
          void updateGroupTask(task.id, { memberUids: merged });
        }
      }
    }

    for (const note of groupNotes) {
      if (note.memberUids.length >= 50) continue;
      const missing = activeRosterUids.filter((id) => !note.memberUids.includes(id));
      if (missing.length > 0) {
        const key = `note:${note.id}:${missing.slice().sort().join(',')}`;
        if (!syncedMemberKeysRef.current.has(key)) {
          syncedMemberKeysRef.current.add(key);
          const merged = Array.from(new Set([...note.memberUids, ...missing])).slice(0, 50);
          void updateGroupNote(note.id, { memberUids: merged });
        }
      }
    }

    for (const mtg of groupMeetings) {
      if (mtg.memberUids.length >= 50) continue;
      const missing = activeRosterUids.filter((id) => !mtg.memberUids.includes(id));
      if (missing.length > 0) {
        const key = `mtg:${mtg.id}:${missing.slice().sort().join(',')}`;
        if (!syncedMemberKeysRef.current.has(key)) {
          syncedMemberKeysRef.current.add(key);
          const merged = Array.from(new Set([...mtg.memberUids, ...missing])).slice(0, 50);
          void updateGroupMeetingMembers(mtg.id, merged);
        }
      }
    }
  }, [isAdmin, user, workspaceReady, systemConfig.killSwitchActive, groupMembers, groupTasks, groupNotes, groupMeetings]);

  // Apply light/dark theme and workspace accent color to <html>
  useEffect(() => {
    const isDark = preferences.theme === 'dark';
    document.documentElement.classList.toggle('dark', isDark);
  }, [preferences.theme]);

  useEffect(() => {
    document.documentElement.dataset.accent = preferences.accentColor || 'blue';
  }, [preferences.accentColor]);

  useEffect(() => {
    document.documentElement.dataset.textSize = preferences.largeText ? 'large' : 'default';
    document.documentElement.dataset.contrast = preferences.highContrast ? 'high' : 'default';
    document.documentElement.dataset.motion = preferences.reducedMotion ? 'reduced' : 'default';
  }, [preferences.largeText, preferences.highContrast, preferences.reducedMotion]);

  const activeCustomVoice = useMemo(
    () =>
      preferences.activeCustomVoiceId
        ? customVoices.find((v) => v.id === preferences.activeCustomVoiceId) || null
        : null,
    [customVoices, preferences.activeCustomVoiceId]
  );

  const activeCustomAvatarUrl = useMemo(
    () =>
      preferences.activeCustomAvatarId
        ? customAvatars.find(
            (a) => a.id === preferences.activeCustomAvatarId && a.kind === 'assistant'
          )?.imageDataUrl
        : undefined,
    [customAvatars, preferences.activeCustomAvatarId]
  );

  const activeSavedAvatar = useMemo(
    () =>
      preferences.activeSavedAvatarId && !activeCustomAvatarUrl
        ? savedAvatars.find((a) => a.id === preferences.activeSavedAvatarId) || null
        : null,
    [savedAvatars, preferences.activeSavedAvatarId, activeCustomAvatarUrl]
  );

  const activeUserAvatarUrl = useMemo(
    () =>
      preferences.activeUserAvatarId
        ? customAvatars.find((a) => a.id === preferences.activeUserAvatarId && a.kind === 'user')
            ?.imageDataUrl
        : undefined,
    [customAvatars, preferences.activeUserAvatarId]
  );

  const resolvedUserDisplayName = customDisplayName || user?.displayName || 'Workspace Member';

  const handleSignIn = async () => {
    setSigningIn(true);
    setAuthError(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Google Sign-In failed.');
    } finally {
      setSigningIn(false);
    }
  };

  const handleSignOut = async () => {
    clearWorkspaceAccessToken();
    setWorkspaceSnapshot(null);
    await signOut(auth);
    setActiveThreadId(null);
  };

  const handleChangeTestingGround = (ground: TestingGround) => {
    if (!user) return;
    void updatePreferences(user.uid, { testingGround: ground }).catch((err) =>
      console.warn('Unable to update testing ground preference:', err)
    );
  };

  const handleExecuteProactiveOffer = (offer: ProactiveOffer) => {
    if (!user || systemConfig.killSwitchActive) return;
    if (offer.status === 'pending') {
      void updateProactiveOfferStatus(user.uid, offer.id, 'accepted');
    }
    setActiveThreadId(null);
    setPendingPromptLaunch({ id: offer.id, prompt: offer.suggestedPrompt });
    setActiveSection('dialogue');
  };

  if (!authReady) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950 text-slate-600 dark:text-slate-400 text-sm">
        Connecting workspace...
      </div>
    );
  }

  if (!user) {
    return (
      <LandingView
        onSignIn={handleSignIn}
        signingIn={signingIn}
        authError={authError}
      />
    );
  }

  if (!hasAccess) {
    const needsVerification = !user.emailVerified;
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950 p-6">
        <div className="max-w-md w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
          <h1 className="text-lg font-display font-semibold text-slate-900 dark:text-white">
            {needsVerification ? 'Email Verification Required' : 'Group Beta Access Required'}
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
            {needsVerification
              ? `Your signed-in account (${user.email}) does not have a verified email address yet. Please verify your Google account email or sign in with a verified account.`
              : `Melissa is currently in its private group-member testing phase. Your account (${user.email}) has not been added to the active beta roster yet.`}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {needsVerification
              ? 'Email verification protects your private chats, memories, and Google Workspace data.'
              : 'Ask a group administrator to invite your email or switch the rollout stage to Public Access.'}
          </p>
          <button
            type="button"
            onClick={handleSignOut}
            className="w-full px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg transition-colors"
          >
            Sign Out
          </button>
        </div>
      </div>
    );
  }

  if (companionStandalone) {
    if (!workspaceReady) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950 text-slate-600 dark:text-slate-400 text-sm">
          Connecting {preferences.assistantName} companion...
        </div>
      );
    }
    return (
      <CompanionWidget
        preferences={preferences}
        customAvatarUrl={activeCustomAvatarUrl}
        customAvatarCrop={preferences.customAvatarCrop}
        savedAvatar={activeSavedAvatar}
        systemConfig={systemConfig}
        proactiveOffers={proactiveOffers}
        currentExpression={liveExpression}
        isSpeaking={assistantSpeaking}
        standaloneMode
        onQuickPrompt={(prompt) => {
          setCompanionStandalone(false);
          setActiveSection('dialogue');
          setActiveThreadId(null);
          setPendingPromptLaunch({ id: `cmp_${Date.now()}`, prompt });
        }}
        onExitStandalone={() => {
          setCompanionStandalone(false);
          if (typeof window !== 'undefined') {
            const url = new URL(window.location.href);
            url.searchParams.delete('companion');
            window.history.replaceState({}, '', url.toString());
          }
        }}
      />
    );
  }

  const activeNavLabel = NAV_ITEMS.find((i) => i.id === activeSection)?.label || 'Workspace';

  return (
    <div className="min-h-screen flex bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      {/* Desktop Sidebar */}
      <aside className="hidden md:flex w-60 shrink-0 flex-col justify-between border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
        <div className="space-y-6">
          <div className="px-2 pt-1 flex items-center gap-3">
            <MelissaAvatar2D
              avatarId={preferences.avatarId}
              customAvatarUrl={activeCustomAvatarUrl}
              customAvatarCrop={preferences.customAvatarCrop}
              savedAvatar={activeSavedAvatar}
              expression={liveExpression}
              assistantName={preferences.assistantName}
              isSpeaking={assistantSpeaking}
              paused={systemConfig.killSwitchActive}
              reducedMotion={Boolean(preferences.reducedMotion)}
              size="xs"
            />
            <span className="text-base font-display font-bold tracking-tight text-slate-900 dark:text-white whitespace-nowrap shrink-0 truncate">
              {preferences.assistantName}
            </span>
          </div>

          <nav className="space-y-1">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = activeSection === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveSection(item.id)}
                  className={`w-full flex items-center gap-3 px-3 py-2 text-sm font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-white'
                      : 'text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800/50 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
          <div className="px-2 flex items-center gap-2.5">
            {activeUserAvatarUrl && (
              <img
                src={activeUserAvatarUrl}
                alt={resolvedUserDisplayName}
                className="w-8 h-8 rounded-lg object-cover object-top border border-slate-200 dark:border-slate-700 shrink-0"
              />
            )}
            <div className="min-w-0 space-y-0.5">
              <p className="text-xs font-medium text-slate-900 dark:text-white truncate">
                {resolvedUserDisplayName}
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                {isAdmin ? 'Admin' : 'Group Member'} · {preferences.testingGround}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleSignOut}
            className="w-full flex items-center gap-2 px-3 py-2 text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Sign Out</span>
          </button>
        </div>
      </aside>

      {/* Main Content Shell */}
      <div className="flex-1 flex flex-col min-w-0 pb-20 md:pb-0">
        <OfflineIndicator />

        {/* Single-Row Workspace Top Bar */}
        <header className="h-14 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 lg:px-6 flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-2 text-sm min-w-0">
            <span className="font-display font-semibold text-slate-900 dark:text-white md:hidden">
              {preferences.assistantName}
            </span>
            <span className="text-slate-400 md:hidden">/</span>
            <span className="font-medium text-slate-700 dark:text-slate-200 truncate">
              {activeNavLabel}
            </span>
            <span className="hidden sm:inline text-xs text-slate-400 dark:text-slate-500 whitespace-nowrap">
              · {systemConfig.rolloutStage === 'group_beta' ? 'Group Beta' : 'Public Access'} ·{' '}
              <span
                className={
                  systemConfig.killSwitchActive
                    ? 'text-red-600 dark:text-red-400 font-medium'
                    : 'text-emerald-600 dark:text-emerald-400'
                }
              >
                {systemConfig.killSwitchActive ? 'Services Paused' : 'Operational'}
              </span>
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <PWAInstallButton compact />
            <button
              type="button"
              onClick={() => {
                setActiveSection('dialogue');
                setActiveThreadId(null);
              }}
              className="px-3 py-1.5 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              New Chat
            </button>
          </div>
        </header>

        {/* Active Viewport */}
        <main className="flex-1 p-4 lg:p-6 max-w-7xl w-full mx-auto">
          {!workspaceReady ? (
            <div className="py-16 text-center text-sm text-slate-500 dark:text-slate-400">
              Synchronizing cross-platform workspace...
            </div>
          ) : (
            <>
              {activeSection === 'dialogue' && (
                <DialogueWorkspace
                  uid={user.uid}
                  threads={threads}
                  activeThreadId={activeThreadId}
                  onSelectThread={setActiveThreadId}
                  preferences={preferences}
                  customAvatarUrl={activeCustomAvatarUrl}
                  customAvatarCrop={preferences.customAvatarCrop}
                  savedAvatar={activeSavedAvatar}
                  activeCustomVoice={activeCustomVoice}
                  memories={memories}
                  proactiveOffers={proactiveOffers}
                  pendingPromptLaunch={pendingPromptLaunch}
                  onConsumePendingPrompt={() => setPendingPromptLaunch(null)}
                  onAcceptProactiveOffer={handleExecuteProactiveOffer}
                  onDismissProactiveOffer={(offerId) =>
                    void updateProactiveOfferStatus(user.uid, offerId, 'dismissed').catch((err) =>
                      console.warn('Unable to dismiss proactive offer:', err)
                    )
                  }
                  environment={environment}
                  systemConfig={systemConfig}
                  testingGroundPreview={preferences.testingGround}
                  onChangeTestingGroundPreview={handleChangeTestingGround}
                  onExpressionChange={setLiveExpression}
                  onSpeakingChange={setAssistantSpeaking}
                  workspaceSummary={workspaceSummary}
                  initialDraftPrompt={sharedDraftPrompt}
                  onConsumeInitialDraft={() => setSharedDraftPrompt(null)}
                  voiceLaunchTrigger={voiceLaunchTrigger}
                />
              )}
              {activeSection === 'workspace' && (
                <WorkspaceView
                  assistantName={preferences.assistantName}
                  systemConfig={systemConfig}
                  snapshot={workspaceSnapshot}
                  onSnapshotChange={setWorkspaceSnapshot}
                  onLaunchDialoguePrompt={(prompt) => {
                    if (systemConfig.killSwitchActive) return;
                    setActiveThreadId(null);
                    setPendingPromptLaunch({ id: `ws_${Date.now()}`, prompt });
                    setActiveSection('dialogue');
                  }}
                />
              )}
              {activeSection === 'collab' && (
                <GroupCollabView
                  uid={user.uid}
                  userDisplayName={user.displayName || user.email || 'Member'}
                  tasks={groupTasks}
                  notes={groupNotes}
                  meetings={groupMeetings}
                  groupMembers={groupMembers}
                  systemConfig={systemConfig}
                />
              )}
              {activeSection === 'system' && (
                <SystemAssistantView
                  uid={user.uid}
                  plans={systemPlans}
                  environment={environment}
                  systemConfig={systemConfig}
                />
              )}
              {activeSection === 'memory' && (
                <MemoryView
                  uid={user.uid}
                  memories={memories}
                  proactiveOffers={proactiveOffers}
                  threads={threads}
                  tasks={groupTasks}
                  meetings={groupMeetings}
                  environment={environment}
                  testingGround={preferences.testingGround}
                  adaptiveLearningEnabled={preferences.adaptiveLearningEnabled}
                  systemConfig={systemConfig}
                  onExecuteProactiveOffer={handleExecuteProactiveOffer}
                />
              )}
              {activeSection === 'customization' && (
                <CustomizationView
                  uid={user.uid}
                  userDisplayName={resolvedUserDisplayName}
                  onDisplayNameUpdated={setCustomDisplayName}
                  preferences={preferences}
                  customVoices={customVoices}
                  customAvatars={customAvatars}
                  savedAvatars={savedAvatars}
                  devices={devices}
                  environment={environment}
                  systemConfig={systemConfig}
                  onOpenCompanionMode={() => {
                    setCompanionStandalone(true);
                    if (typeof window !== 'undefined') {
                      const url = new URL(window.location.href);
                      url.searchParams.set('companion', '1');
                      window.history.replaceState({}, '', url.toString());
                    }
                  }}
                />
              )}
              {activeSection === 'governance' && (
                <RolloutGovernanceView
                  isAdmin={isAdmin}
                  userEmail={user.email || ''}
                  systemConfig={systemConfig}
                  groupMembers={groupMembers}
                  ownMembership={ownMembership}
                />
              )}
            </>
          )}
        </main>
      </div>

      {/* Clean Mobile Bottom Navigation (5 ergonomic >=44px tap targets + More drawer) */}
      <nav
        aria-label="Mobile navigation"
        className="md:hidden fixed bottom-0 inset-x-0 min-h-[60px] pb-[env(safe-area-inset-bottom)] bg-white/95 dark:bg-slate-900/95 backdrop-blur border-t border-slate-200 dark:border-slate-800 grid grid-cols-5 z-30"
      >
        {(
          [
            { id: 'dialogue', label: 'Chat', icon: MessageSquare },
            { id: 'customization', label: 'Avatar', icon: Sliders },
            { id: 'memory', label: 'Memory', icon: Brain },
            { id: 'collab', label: 'Groups', icon: Users },
          ] as Array<{ id: ActiveSection; label: string; icon: typeof MessageSquare }>
        ).map((item) => {
          const Icon = item.icon;
          const active = activeSection === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setActiveSection(item.id);
                setMobileMoreOpen(false);
              }}
              className={`min-h-[48px] py-1.5 flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium transition-colors ${
                active
                  ? 'text-blue-600 dark:text-blue-400'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              <Icon className="w-5 h-5" />
              <span>{item.label}</span>
            </button>
          );
        })}
        <button
          type="button"
          onClick={() => setMobileMoreOpen((o) => !o)}
          aria-expanded={mobileMoreOpen}
          className={`min-h-[48px] py-1.5 flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium transition-colors ${
            mobileMoreOpen || ['workspace', 'system', 'governance'].includes(activeSection)
              ? 'text-blue-600 dark:text-blue-400'
              : 'text-slate-500 dark:text-slate-400'
          }`}
        >
          {mobileMoreOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          <span>More</span>
        </button>
      </nav>

      {/* Slide-up Mobile More Sheet */}
      {mobileMoreOpen && (
        <div
          className="md:hidden fixed inset-0 z-40 bg-slate-950/50 backdrop-blur-xs flex items-end"
          onClick={() => setMobileMoreOpen(false)}
        >
          <div
            className="w-full bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 rounded-t-2xl p-4 pb-20 space-y-2 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-1 pb-2 border-b border-slate-200 dark:border-slate-800">
              <p className="text-sm font-display font-semibold text-slate-900 dark:text-white">
                More Workspace Sections
              </p>
              <button
                type="button"
                aria-label="Close menu"
                onClick={() => setMobileMoreOpen(false)}
                className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {(
              [
                { id: 'workspace', label: 'Google Workspace (Drive, Calendar, Mail)', icon: Calendar },
                { id: 'system', label: 'System & Files Assistant', icon: Terminal },
                { id: 'governance', label: 'Group & Rollout Settings', icon: Shield },
              ] as Array<{ id: ActiveSection; label: string; icon: typeof MessageSquare }>
            ).map((item) => {
              const Icon = item.icon;
              const active = activeSection === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setActiveSection(item.id);
                    setMobileMoreOpen(false);
                  }}
                  className={`w-full min-h-[48px] flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-colors ${
                    active
                      ? 'bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300'
                      : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{item.label}</span>
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => {
                setMobileMoreOpen(false);
                void handleSignOut();
              }}
              className="w-full min-h-[48px] flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 mt-2"
            >
              <LogOut className="w-4 h-4 shrink-0" />
              <span>Sign Out</span>
            </button>
          </div>
        </div>
      )}

      {workspaceReady && (
        <CompanionWidget
          preferences={preferences}
          customAvatarUrl={activeCustomAvatarUrl}
          customAvatarCrop={preferences.customAvatarCrop}
          savedAvatar={activeSavedAvatar}
          systemConfig={systemConfig}
          proactiveOffers={proactiveOffers}
          currentExpression={liveExpression}
          isSpeaking={assistantSpeaking}
          onQuickPrompt={(prompt) => {
            setActiveSection('dialogue');
            setActiveThreadId(null);
            setPendingPromptLaunch({ id: `cmp_${Date.now()}`, prompt });
          }}
        />
      )}
    </div>
  );
}
