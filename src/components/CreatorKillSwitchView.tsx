import { useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import { History, Lock, LogOut, Power, ShieldAlert } from 'lucide-react';
import { BOOTSTRAP_ADMIN_EMAIL, getAuthHeaders } from '../firebase';
import {
  addKillSwitchLog,
  ensureCreatorLock,
  ensureSystemConfigIfAdmin,
  subscribeCreatorLock,
  subscribeKillSwitchLogs,
  subscribeSystemConfig,
  updateSystemConfig,
} from '../services/firestoreService';
import { formatTimestamp } from '../utils/environment';
import type { CreatorLock, KillSwitchLog, SystemConfig } from '../types';

interface CreatorKillSwitchViewProps {
  user: User | null;
  authReady: boolean;
  signingIn: boolean;
  authError: string | null;
  onSignIn: () => void;
  onSignOut: () => void;
}

const DEFAULT_CONFIG: SystemConfig = {
  killSwitchActive: false,
  killSwitchReason: '',
  rolloutStage: 'group_beta',
  allowedTestingGrounds: ['laptop', 'phone'],
  updatedBy: 'system',
  updatedAt: null,
};

export function CreatorKillSwitchView({
  user,
  authReady,
  signingIn,
  authError,
  onSignIn,
  onSignOut,
}: CreatorKillSwitchViewProps) {
  const [systemConfig, setSystemConfig] = useState<SystemConfig>(DEFAULT_CONFIG);
  const [creatorLock, setCreatorLock] = useState<CreatorLock | null>(null);
  const [killSwitchLogs, setKillSwitchLogs] = useState<KillSwitchLog[]>([]);
  const [reasonDraft, setReasonDraft] = useState(
    'Universal emergency halt engaged by creator.'
  );
  const [updating, setUpdating] = useState(false);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const isCreatorEmail = Boolean(
    user &&
      user.emailVerified &&
      user.email?.toLowerCase() === BOOTSTRAP_ADMIN_EMAIL.toLowerCase()
  );

  const uidMismatch = Boolean(
    isCreatorEmail &&
      user &&
      creatorLock &&
      creatorLock.creatorUid &&
      creatorLock.creatorUid !== user.uid
  );

  const isCreatorAuthorized = isCreatorEmail && !uidMismatch;

  useEffect(() => {
    if (!isCreatorEmail || !user?.email) return;

    let cancelled = false;
    let unsubConfig: () => void = () => {};
    let unsubLock: () => void = () => {};
    let unsubLogs: () => void = () => {};

    const initCreatorConsole = async () => {
      try {
        const lock = await ensureCreatorLock(user.uid, user.email!);
        if (cancelled) return;
        if (lock) {
          setCreatorLock(lock);
          if (lock.creatorUid !== user.uid) {
            setErrorMsg('UID mismatch: Signed-in UID does not match bound creator UID.');
            return;
          }
        }

        await ensureSystemConfigIfAdmin(user.email!);
        if (cancelled) return;

        unsubLock = subscribeCreatorLock((nextLock) => {
          if (nextLock) setCreatorLock(nextLock);
        });

        unsubLogs = subscribeKillSwitchLogs((logs) => {
          setKillSwitchLogs(logs);
        });

        unsubConfig = subscribeSystemConfig(async (cfg) => {
          if (!cfg) return;
          setSystemConfig(cfg);
          if (cfg.killSwitchReason) {
            setReasonDraft(cfg.killSwitchReason);
          }
        });

        // Also fetch current server-side state on mount (without logging a false toggle)
        const headers = await getAuthHeaders();
        const resp = await fetch('/api/system/kill-switch', { headers });
        if (!resp.ok) {
          const data = (await resp.json()) as { error?: string };
          if (!cancelled && data.error) setErrorMsg(data.error);
        }
      } catch (err) {
        if (!cancelled) {
          setErrorMsg(
            err instanceof Error ? err.message : 'Unable to verify creator UID lock.'
          );
        }
      }
    };

    void initCreatorConsole();

    return () => {
      cancelled = true;
      unsubConfig();
      unsubLock();
      unsubLogs();
    };
  }, [isCreatorEmail, user?.uid, user?.email]);

  const handleToggle = async () => {
    if (!isCreatorAuthorized || !user?.email || updating) return;
    setUpdating(true);
    setErrorMsg(null);
    setStatusNotice(null);
    const nextActive = !systemConfig.killSwitchActive;
    const nextReason = nextActive
      ? reasonDraft.trim() || 'Universal emergency halt engaged by creator.'
      : reasonDraft.trim() || 'Service restored by creator.';

    try {
      await updateSystemConfig(
        {
          killSwitchActive: nextActive,
          killSwitchReason: nextActive ? nextReason : '',
        },
        user.email
      );

      await addKillSwitchLog({
        action: nextActive ? 'engaged' : 'restored',
        triggeredByUid: user.uid,
        triggeredByEmail: user.email,
        reason: nextReason,
      });

      const headers = await getAuthHeaders();
      const resp = await fetch('/api/system/kill-switch', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          active: nextActive,
          reason: nextReason,
        }),
      });
      if (!resp.ok) {
        const data = (await resp.json()) as { error?: string };
        throw new Error(data.error || 'Failed to sync server kill switch.');
      }

      setStatusNotice(
        nextActive
          ? 'Universal Kill Switch engaged across Melissa server and all connected clients.'
          : 'Universal Kill Switch cleared. Melissa normal operations restored.'
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to update universal kill switch.');
    } finally {
      setUpdating(false);
    }
  };

  if (!authReady) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-950 text-slate-400 text-sm">
        Verifying creator session...
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex items-center justify-center p-6">
      <div className="max-w-xl w-full bg-slate-900 border border-slate-800 rounded-xl p-6 sm:p-8 space-y-6">
        <div className="flex items-start justify-between gap-4 border-b border-slate-800 pb-5">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-slate-100">
              <Lock className="w-4 h-4 text-red-500 shrink-0" />
              <h1 className="text-lg font-display font-semibold tracking-tight">
                Melissa Creator Universal Kill Switch
              </h1>
            </div>
            <p className="text-xs text-slate-400">
              Isolated external control console · UID-locked &amp; strictly separate from Melissa app
            </p>
          </div>
          {user && (
            <button
              type="button"
              onClick={onSignOut}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-300 bg-slate-800 hover:bg-slate-700 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Sign Out</span>
            </button>
          )}
        </div>

        {!user ? (
          <div className="space-y-4">
            <p className="text-sm text-slate-300 leading-relaxed">
              Sign in with the creator Google account to inspect or toggle Melissa&apos;s universal kill switch. Group members and delegated admins cannot access this console.
            </p>
            {authError && <p className="text-xs text-red-400">{authError}</p>}
            <button
              type="button"
              onClick={onSignIn}
              disabled={signingIn}
              className="w-full px-4 py-2.5 text-sm font-medium text-white bg-red-600 hover:bg-red-700 disabled:opacity-60 rounded-lg transition-colors"
            >
              {signingIn ? 'Authenticating...' : 'Authenticate as Creator'}
            </button>
          </div>
        ) : !isCreatorAuthorized ? (
          <div className="space-y-4">
            <div className="p-4 rounded-lg border border-red-900/70 bg-red-950/30 space-y-1.5">
              <p className="text-sm font-semibold text-red-300">
                403 — Creator UID Authorization Required
              </p>
              <p className="text-xs text-slate-300 leading-relaxed">
                Signed in as {user.email} (UID: {user.uid}). Only the verified creator UID is permitted to view or operate the universal kill switch.
              </p>
            </div>
            <button
              type="button"
              onClick={onSignOut}
              className="w-full px-4 py-2 text-sm font-medium text-slate-200 bg-slate-800 hover:bg-slate-700 rounded-lg transition-colors"
            >
              Switch Account
            </button>
          </div>
        ) : (
          <div className="space-y-5">
            <div
              className={`p-4 rounded-lg border space-y-1.5 ${
                systemConfig.killSwitchActive
                  ? 'border-red-800 bg-red-950/40'
                  : 'border-slate-800 bg-slate-950'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs text-slate-400">Global Operational State</span>
                <span
                  className={`text-xs font-semibold ${
                    systemConfig.killSwitchActive ? 'text-red-400' : 'text-emerald-400'
                  }`}
                >
                  {systemConfig.killSwitchActive ? 'HALTED GLOBALLY' : 'OPERATIONAL'}
                </span>
              </div>
              <p className="text-[11px] text-slate-400 tabular-nums">
                Creator: {user.email} · Last updated {formatTimestamp(systemConfig.updatedAt)}
              </p>
              <p className="text-[11px] font-mono text-slate-500 break-all">
                Locked UID: {creatorLock?.creatorUid || user.uid}
              </p>
            </div>

            <div className="space-y-2">
              <label className="block text-xs font-medium text-slate-300">
                Reason / Audit Note (Logged &amp; Shown When Halted)
              </label>
              <input
                type="text"
                maxLength={300}
                value={reasonDraft}
                onChange={(e) => setReasonDraft(e.target.value)}
                placeholder="Reason for universal halt or restore..."
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-red-600"
              />
            </div>

            {errorMsg && <p className="text-xs text-red-400">{errorMsg}</p>}
            {statusNotice && <p className="text-xs text-emerald-400">{statusNotice}</p>}

            <button
              type="button"
              onClick={handleToggle}
              disabled={updating}
              className={`w-full inline-flex items-center justify-center gap-2 px-4 py-3 text-sm font-medium rounded-lg transition-colors whitespace-nowrap ${
                systemConfig.killSwitchActive
                  ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                  : 'bg-red-600 hover:bg-red-700 text-white'
              } disabled:opacity-60`}
            >
              {systemConfig.killSwitchActive ? (
                <Power className="w-4 h-4" />
              ) : (
                <ShieldAlert className="w-4 h-4" />
              )}
              <span>
                {updating
                  ? 'Updating Universal Switch...'
                  : systemConfig.killSwitchActive
                  ? 'Restore Melissa Services'
                  : 'Engage Universal Kill Switch'}
              </span>
            </button>

            {/* Immutable Kill Switch Audit Log */}
            <div className="pt-4 border-t border-slate-800 space-y-3">
              <div className="flex items-center gap-2 text-xs font-medium text-slate-300">
                <History className="w-3.5 h-3.5 text-slate-400" />
                <span>Audit Trail (Who, When, Why)</span>
              </div>

              {killSwitchLogs.length === 0 ? (
                <p className="text-xs text-slate-500">
                  No kill switch events logged yet. Every engagement or restore writes a permanent audit entry.
                </p>
              ) : (
                <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                  {killSwitchLogs.map((log) => (
                    <div
                      key={log.id}
                      className="p-3 rounded-lg bg-slate-950 border border-slate-800 space-y-1"
                    >
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span
                          className={`font-semibold ${
                            log.action === 'engaged' ? 'text-red-400' : 'text-emerald-400'
                          }`}
                        >
                          {log.action === 'engaged' ? 'Halt Engaged' : 'Service Restored'}
                        </span>
                        <span className="text-[11px] text-slate-500 tabular-nums">
                          {formatTimestamp(log.triggeredAt)}
                        </span>
                      </div>
                      <p className="text-xs text-slate-300">{log.reason}</p>
                      <p className="text-[11px] font-mono text-slate-500 break-all">
                        {log.triggeredByEmail} · UID {log.triggeredByUid}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
