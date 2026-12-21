import { useState } from 'react';
import { Globe, Laptop, Smartphone, Trash2, UserPlus, Users } from 'lucide-react';
import {
  addGroupMember,
  removeGroupMember,
  updateGroupMember,
  updateSystemConfig,
} from '../services/firestoreService';
import { formatTimestamp } from '../utils/environment';
import type { GroupMember, RolloutStage, SystemConfig, TestingGround } from '../types';

interface RolloutGovernanceViewProps {
  isAdmin: boolean;
  userEmail: string;
  systemConfig: SystemConfig;
  groupMembers: GroupMember[];
  ownMembership: GroupMember | null;
}

export function RolloutGovernanceView({
  isAdmin,
  userEmail,
  systemConfig,
  groupMembers,
  ownMembership,
}: RolloutGovernanceViewProps) {
  const [updatingRollout, setUpdatingRollout] = useState(false);

  // Add member form state
  const [newEmail, setNewEmail] = useState('');
  const [newName, setNewName] = useState('');
  const [newRole, setNewRole] = useState<'member' | 'admin'>('member');
  const [newDevice, setNewDevice] = useState<TestingGround>('laptop');
  const [addingMember, setAddingMember] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleSwitchRollout = async (stage: RolloutStage) => {
    if (!isAdmin || updatingRollout || stage === systemConfig.rolloutStage) return;
    setUpdatingRollout(true);
    setErrorMsg(null);
    try {
      await updateSystemConfig({ rolloutStage: stage }, userEmail);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to change rollout stage.');
    } finally {
      setUpdatingRollout(false);
    }
  };

  const handleAddMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin || !newEmail.trim() || !newName.trim() || addingMember) return;
    setAddingMember(true);
    setErrorMsg(null);
    try {
      await addGroupMember({
        email: newEmail,
        displayName: newName,
        role: newRole,
        testingDevice: newDevice,
        addedBy: userEmail,
      });
      setNewEmail('');
      setNewName('');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to add group member.');
    } finally {
      setAddingMember(false);
    }
  };

  return (
    <div className="space-y-6">
      {systemConfig.killSwitchActive && (
        <div className="rounded-xl border border-red-300 dark:border-red-900 bg-red-50/70 dark:bg-red-950/30 p-5 text-sm text-red-800 dark:text-red-200">
          {systemConfig.killSwitchReason || 'Assistant services are currently paused by the creator.'}
        </div>
      )}

      {/* Rollout Expansion & Backup Plan 2 */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
          <div className="space-y-1">
            <h3 className="text-base font-display font-semibold text-slate-900 dark:text-white">
              Rollout Stage: Group Beta to Public Access
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              Start restricted to invited group members, then expand into a widely accessible personal assistant.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <button
              type="button"
              disabled={!isAdmin || updatingRollout}
              onClick={() => void handleSwitchRollout('group_beta')}
              className={`text-left p-4 rounded-xl border transition-colors space-y-1 ${
                systemConfig.rolloutStage === 'group_beta'
                  ? 'border-blue-600 bg-blue-50/60 dark:bg-blue-950/30'
                  : 'border-slate-200 dark:border-slate-800'
              } disabled:cursor-default`}
            >
              <div className="flex items-center gap-2 text-slate-900 dark:text-white">
                <Users className="w-4 h-4 text-blue-600" />
                <span className="text-sm font-semibold">Group Beta Only</span>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                Restricted to verified group members on the roster below.
              </p>
            </button>

            <button
              type="button"
              disabled={!isAdmin || updatingRollout}
              onClick={() => void handleSwitchRollout('public_access')}
              className={`text-left p-4 rounded-xl border transition-colors space-y-1 ${
                systemConfig.rolloutStage === 'public_access'
                  ? 'border-blue-600 bg-blue-50/60 dark:bg-blue-950/30'
                  : 'border-slate-200 dark:border-slate-800'
              } disabled:cursor-default`}
            >
              <div className="flex items-center gap-2 text-slate-900 dark:text-white">
                <Globe className="w-4 h-4 text-emerald-600" />
                <span className="text-sm font-semibold">Public Access</span>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                Open to any verified Google user with personal cloud sync.
              </p>
            </button>
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-3">
          <h3 className="text-base font-display font-semibold text-slate-900 dark:text-white">
            Backup Plan 2: Personal Device Testing Ground
          </h3>
          <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
            Minimize rollout risk by validating dialogue, voice commands, and file organization scripts on a personal laptop or phone before widening group or public distribution.
          </p>
          <div className="pt-2 flex flex-wrap gap-6 text-xs text-slate-600 dark:text-slate-300">
            <span className="inline-flex items-center gap-1.5">
              <Laptop className="w-4 h-4 text-slate-500" />
              Personal Laptop Sandbox
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Smartphone className="w-4 h-4 text-slate-500" />
              Personal Phone Sandbox
            </span>
          </div>
        </div>
      </div>

      {/* Group Member Roster (Admin Management or Own Membership View) */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
        <div className="flex items-center justify-between gap-4">
          <div>
            <h3 className="text-base font-display font-semibold text-slate-900 dark:text-white">
              {isAdmin ? `Group Member Roster (${groupMembers.length})` : 'Your Group Membership'}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {isAdmin
                ? 'Invite group members for closed beta testing and assign their primary testing ground.'
                : 'Your verified beta access status and assigned testing ground.'}
            </p>
          </div>
        </div>

        {errorMsg && <p className="text-xs text-red-600 dark:text-red-400">{errorMsg}</p>}

        {isAdmin ? (
          <>
            <form onSubmit={handleAddMember} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
              <input
                type="email"
                required
                value={newEmail}
                onChange={(e) => setNewEmail(e.target.value)}
                placeholder="member@domain.com"
                className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
              />
              <input
                type="text"
                required
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="Full Name"
                className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
              />
              <select
                value={newRole}
                onChange={(e) => setNewRole(e.target.value as 'member' | 'admin')}
                className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
              >
                <option value="member">Group Member</option>
                <option value="admin">Group Admin</option>
              </select>
              <select
                value={newDevice}
                onChange={(e) => setNewDevice(e.target.value as TestingGround)}
                className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
              >
                <option value="laptop">Personal Laptop</option>
                <option value="phone">Personal Phone</option>
              </select>
              <button
                type="submit"
                disabled={addingMember}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                <UserPlus className="w-4 h-4" />
                <span>{addingMember ? 'Adding...' : 'Invite Member'}</span>
              </button>
            </form>

            <div className="divide-y divide-slate-200 dark:divide-slate-800 border-t border-slate-200 dark:border-slate-800">
              {groupMembers.length === 0 ? (
                <p className="py-6 text-sm text-slate-500 dark:text-slate-400">
                  No additional group members invited yet. Your administrator account always has access.
                </p>
              ) : (
                groupMembers.map((member) => (
                  <div
                    key={member.id}
                    className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="space-y-0.5">
                      <p className="text-sm font-medium text-slate-900 dark:text-white">
                        {member.displayName}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                        {member.email} · {member.role} · {member.testingDevice} testing ground ·{' '}
                        {member.memberUid ? 'Synced' : 'Awaiting sign-in'} ·{' '}
                        <span
                          className={
                            member.status === 'active'
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : 'text-red-600 dark:text-red-400'
                          }
                        >
                          {member.status}
                        </span>
                      </p>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          setErrorMsg(null);
                          void updateGroupMember(member.id, {
                            status: member.status === 'active' ? 'revoked' : 'active',
                          }).catch((err) =>
                            setErrorMsg(
                              err instanceof Error ? err.message : 'Failed to update member status.'
                            )
                          );
                        }}
                        className="px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg transition-colors whitespace-nowrap shrink-0"
                      >
                        {member.status === 'active' ? 'Revoke' : 'Restore'}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setErrorMsg(null);
                          void removeGroupMember(member.id).catch((err) =>
                            setErrorMsg(
                              err instanceof Error ? err.message : 'Failed to remove group member.'
                            )
                          );
                        }}
                        aria-label="Remove group member"
                        className="p-1.5 text-slate-400 hover:text-red-600 transition-colors"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </>
        ) : (
          <div className="p-4 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-800 text-sm text-slate-700 dark:text-slate-300 space-y-1">
            <p>
              Account: {userEmail} · Rollout Mode:{' '}
              {systemConfig.rolloutStage === 'group_beta' ? 'Group Beta' : 'Public Access'}
            </p>
            {ownMembership ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Roster Status: {ownMembership.status} · Role: {ownMembership.role} · Assigned Testing Ground:{' '}
                {ownMembership.testingDevice} · Added {formatTimestamp(ownMembership.createdAt)}
              </p>
            ) : (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Access granted via Public Access expansion.
              </p>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
