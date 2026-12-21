import { useRef, useState } from 'react';
import { Check, ImagePlus, Pencil, Trash2, User as UserIcon } from 'lucide-react';
import {
  createCustomAvatar,
  deleteCustomAvatar,
  renameCustomAvatar,
  updatePreferences,
} from '../services/firestoreService';
import { compressAvatarImage } from '../utils/imageUpload';
import type { CustomAvatar, CustomAvatarKind, UserPreferences } from '../types';

interface CustomAvatarSectionProps {
  uid: string;
  preferences: UserPreferences;
  customAvatars: CustomAvatar[];
  userDisplayName: string;
  onNotice: (message: string | null) => void;
}

export function CustomAvatarSection({
  uid,
  preferences,
  customAvatars,
  userDisplayName,
  onNotice,
}: CustomAvatarSectionProps) {
  const assistantInputRef = useRef<HTMLInputElement | null>(null);
  const userInputRef = useRef<HTMLInputElement | null>(null);

  const [uploadingKind, setUploadingKind] = useState<CustomAvatarKind | null>(null);
  const [newLabel, setNewLabel] = useState('');
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const assistantAvatars = customAvatars.filter((a) => a.kind === 'assistant');
  const userAvatars = customAvatars.filter((a) => a.kind === 'user');
  const activeUserAvatar = preferences.activeUserAvatarId
    ? userAvatars.find((a) => a.id === preferences.activeUserAvatarId) || null
    : null;

  const handleUpload = async (
    kind: CustomAvatarKind,
    event: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    setUploadingKind(kind);
    onNotice(null);
    try {
      const dataUrl = await compressAvatarImage(file);
      const fallbackLabel = file.name.replace(/\.[^.]+$/, '').slice(0, 48) || 'Uploaded Image';
      const label = kind === 'assistant' ? newLabel.trim() || fallbackLabel : 'Profile Photo';
      const newId = await createCustomAvatar(uid, {
        label,
        kind,
        imageDataUrl: dataUrl,
      });

      if (kind === 'assistant') {
        await updatePreferences(uid, { activeCustomAvatarId: newId });
        setNewLabel('');
        onNotice(`Uploaded "${label}" and applied it as your assistant portrait.`);
      } else {
        await updatePreferences(uid, { activeUserAvatarId: newId });
        onNotice('Updated your profile photo.');
      }
    } catch (err) {
      onNotice(err instanceof Error ? err.message : 'Unable to upload image.');
    } finally {
      setUploadingKind(null);
    }
  };

  const handleSaveRename = async (avatarId: string) => {
    if (!renameDraft.trim()) return;
    try {
      await renameCustomAvatar(uid, avatarId, renameDraft.trim());
      setRenamingId(null);
      setRenameDraft('');
      onNotice('Portrait renamed.');
    } catch (err) {
      onNotice(err instanceof Error ? err.message : 'Unable to rename portrait.');
    }
  };

  const handleDelete = async (avatar: CustomAvatar) => {
    try {
      await deleteCustomAvatar(uid, avatar.id);
      if (avatar.kind === 'assistant' && preferences.activeCustomAvatarId === avatar.id) {
        await updatePreferences(uid, { activeCustomAvatarId: '' });
      }
      if (avatar.kind === 'user' && preferences.activeUserAvatarId === avatar.id) {
        await updatePreferences(uid, { activeUserAvatarId: '' });
      }
      setConfirmDeleteId(null);
      onNotice(`Removed "${avatar.label}".`);
    } catch (err) {
      onNotice(err instanceof Error ? err.message : 'Unable to remove image.');
    }
  };

  return (
    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-6">
      <div className="space-y-1">
        <h3 className="text-base font-display font-semibold text-slate-900 dark:text-white">
          Custom Portrait &amp; Photo Uploads
        </h3>
        <p className="text-xs text-slate-600 dark:text-slate-400">
          Upload your own JPG, PNG, or WebP images for your assistant portrait or your profile photo. Images are automatically center-cropped and stored privately for your account.
        </p>
      </div>

      {/* Assistant Custom Portrait Upload */}
      <div className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="flex-1 min-w-[200px] max-w-sm">
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Label for New Assistant Portrait (Optional)
            </label>
            <input
              type="text"
              maxLength={60}
              value={newLabel}
              onChange={(e) => setNewLabel(e.target.value)}
              placeholder="e.g., Studio Portrait, Anime Sketch"
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
            />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {preferences.activeCustomAvatarId && (
              <button
                type="button"
                onClick={() =>
                  void updatePreferences(uid, { activeCustomAvatarId: '' }).catch((err) =>
                    onNotice(err instanceof Error ? err.message : 'Unable to reset portrait.')
                  )
                }
                className="px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg"
              >
                Use Built-In Preset
              </button>
            )}
            <button
              type="button"
              disabled={uploadingKind !== null}
              onClick={() => assistantInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <ImagePlus className="w-3.5 h-3.5" />
              <span>
                {uploadingKind === 'assistant' ? 'Uploading...' : 'Upload Assistant Image'}
              </span>
            </button>
            <input
              ref={assistantInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              className="hidden"
              onChange={(e) => void handleUpload('assistant', e)}
            />
          </div>
        </div>

        {assistantAvatars.length > 0 ? (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
            {assistantAvatars.map((avatar) => {
              const isActive = preferences.activeCustomAvatarId === avatar.id;
              return (
                <div
                  key={avatar.id}
                  className={`rounded-xl border p-2.5 space-y-2 transition-colors ${
                    isActive
                      ? 'border-blue-600 bg-blue-50/50 dark:bg-blue-950/30'
                      : 'border-slate-200 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-800/30'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() =>
                      void updatePreferences(uid, { activeCustomAvatarId: avatar.id })
                        .then(() => onNotice(`Applied "${avatar.label}" as your assistant portrait.`))
                        .catch((err) =>
                          onNotice(err instanceof Error ? err.message : 'Unable to apply portrait.')
                        )
                    }
                    className="relative w-full aspect-square rounded-lg overflow-hidden bg-slate-200 dark:bg-slate-800 block"
                  >
                    <img
                      src={avatar.imageDataUrl}
                      alt={avatar.label}
                      className="w-full h-full object-cover object-top"
                    />
                    {isActive && (
                      <span className="absolute top-1.5 right-1.5 inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md bg-blue-600 text-white text-[10px] font-medium">
                        <Check className="w-2.5 h-2.5" />
                        Active
                      </span>
                    )}
                  </button>

                  {renamingId === avatar.id ? (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        void handleSaveRename(avatar.id);
                      }}
                      className="flex items-center gap-1"
                    >
                      <input
                        type="text"
                        maxLength={60}
                        value={renameDraft}
                        onChange={(e) => setRenameDraft(e.target.value)}
                        className="flex-1 min-w-0 rounded border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 px-1.5 py-1 text-[11px]"
                      />
                      <button
                        type="submit"
                        className="px-2 py-1 text-[11px] font-medium text-white bg-blue-600 rounded"
                      >
                        Save
                      </button>
                    </form>
                  ) : (
                    <div className="flex items-center justify-between gap-1">
                      <p className="text-xs font-medium text-slate-800 dark:text-slate-200 truncate">
                        {avatar.label}
                      </p>
                      <div className="flex items-center gap-0.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            setRenamingId(avatar.id);
                            setRenameDraft(avatar.label);
                          }}
                          aria-label={`Rename ${avatar.label}`}
                          className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                        >
                          <Pencil className="w-3 h-3" />
                        </button>
                        {confirmDeleteId === avatar.id ? (
                          <button
                            type="button"
                            onClick={() => void handleDelete(avatar)}
                            className="px-1.5 py-0.5 text-[10px] font-medium text-white bg-red-600 rounded"
                          >
                            Confirm
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(avatar.id)}
                            aria-label={`Delete ${avatar.label}`}
                            className="p-1 text-slate-400 hover:text-red-600"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        ) : (
          <p className="text-xs text-slate-500 dark:text-slate-400">
            No uploaded assistant portraits yet. Any image you upload appears here and across Dialogue, the Sidebar, and Companion Mode.
          </p>
        )}
      </div>

      {/* Personal User Profile Photo */}
      <div className="pt-4 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          {activeUserAvatar ? (
            <img
              src={activeUserAvatar.imageDataUrl}
              alt={userDisplayName}
              className="w-12 h-12 rounded-xl object-cover object-top border border-slate-200 dark:border-slate-700 shrink-0"
            />
          ) : (
            <div className="w-12 h-12 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 flex items-center justify-center text-slate-500 shrink-0">
              <UserIcon className="w-5 h-5" />
            </div>
          )}
          <div className="min-w-0">
            <p className="text-sm font-medium text-slate-900 dark:text-white">
              Your Profile Photo
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Shown in your workspace sidebar alongside your display name.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={uploadingKind !== null}
            onClick={() => userInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 disabled:opacity-50 rounded-lg"
          >
            <ImagePlus className="w-3.5 h-3.5" />
            <span>
              {uploadingKind === 'user'
                ? 'Uploading...'
                : activeUserAvatar
                ? 'Change Photo'
                : 'Upload Photo'}
            </span>
          </button>
          <input
            ref={userInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            className="hidden"
            onChange={(e) => void handleUpload('user', e)}
          />
          {activeUserAvatar && (
            <button
              type="button"
              onClick={() => void handleDelete(activeUserAvatar)}
              className="px-3 py-1.5 text-xs font-medium text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 rounded-lg"
            >
              Remove
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
