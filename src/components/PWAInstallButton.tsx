import { useState } from 'react';
import { Check, Copy, Download, ExternalLink, Share, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  compact?: boolean;
}

export function PWAInstallButton({ compact = false }: PWAInstallButtonProps) {
  const {
    canInstallPrompt,
    canShowIOSInstructions,
    canShowManualGuide,
    isEmbeddedFrame,
    isInstalled,
    promptInstall,
  } = usePWAInstall();
  const [showGuideModal, setShowGuideModal] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState(false);

  if (isInstalled) return null;

  const currentUrl = typeof window !== 'undefined' ? window.location.origin : '/';

  const handleCopyUrl = () => {
    if (typeof navigator === 'undefined' || !navigator.clipboard) return;
    void navigator.clipboard.writeText(currentUrl).then(() => {
      setCopiedUrl(true);
      window.setTimeout(() => setCopiedUrl(false), 1800);
    });
  };

  return (
    <>
      <button
        type="button"
        onClick={() => {
          if (canInstallPrompt) {
            void promptInstall();
          } else {
            setShowGuideModal(true);
          }
        }}
        className={`inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-medium transition-colors whitespace-nowrap shrink-0 ${
          compact ? 'px-2.5 py-1.5 text-xs' : 'px-3.5 py-2 text-xs'
        }`}
      >
        <Download className="w-3.5 h-3.5" />
        <span>Install App</span>
      </button>

      {showGuideModal && (canShowIOSInstructions || canShowManualGuide) && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4"
        >
          <div className="max-w-sm w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
            <div className="flex items-center justify-between gap-3">
              <h3 className="text-base font-display font-semibold text-slate-900 dark:text-white">
                {canShowIOSInstructions
                  ? 'Install Melissa on iPhone / iPad'
                  : 'Install Melissa as a Standalone App'}
              </h3>
              <button
                type="button"
                onClick={() => setShowGuideModal(false)}
                aria-label="Close instructions"
                className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {canShowIOSInstructions ? (
              <ol className="text-xs text-slate-600 dark:text-slate-300 space-y-2 list-decimal pl-4 leading-relaxed">
                <li>
                  Tap the{' '}
                  <span className="inline-flex items-center gap-1 font-medium text-slate-900 dark:text-white">
                    <Share className="w-3 h-3" /> Share
                  </span>{' '}
                  button in Safari&apos;s toolbar.
                </li>
                <li>Scroll down and tap &ldquo;Add to Home Screen&rdquo;.</li>
                <li>
                  Launch Melissa directly from your home screen with offline cache, Quick Chat, Voice, and Companion Widget shortcuts.
                </li>
              </ol>
            ) : (
              <div className="space-y-3 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                {isEmbeddedFrame ? (
                  <p>
                    Browsers suppress one-click app installation inside embedded previews. Open Melissa in its own browser tab first, then click{' '}
                    <strong className="text-slate-900 dark:text-white">Install App</strong> or use your browser&apos;s address-bar install icon.
                  </p>
                ) : (
                  <ol className="space-y-2 list-decimal pl-4">
                    <li>
                      On Chrome or Edge: click the install icon in the address bar (or menu &rarr; &ldquo;Install Melissa&rdquo;).
                    </li>
                    <li>
                      On Safari (Mac): choose <strong className="text-slate-900 dark:text-white">File &rarr; Add to Dock</strong>.
                    </li>
                    <li>
                      On Android Chrome: open browser menu &rarr; &ldquo;Add to Home screen&rdquo; / &ldquo;Install app&rdquo;.
                    </li>
                  </ol>
                )}

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <a
                    href={currentUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>Open Standalone Tab</span>
                  </a>
                  <button
                    type="button"
                    onClick={handleCopyUrl}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg"
                  >
                    {copiedUrl ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedUrl ? 'Copied Link' : 'Copy Link'}</span>
                  </button>
                </div>
              </div>
            )}

            <button
              type="button"
              onClick={() => setShowGuideModal(false)}
              className="w-full px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg transition-colors"
            >
              Done
            </button>
          </div>
        </div>
      )}
    </>
  );
}
