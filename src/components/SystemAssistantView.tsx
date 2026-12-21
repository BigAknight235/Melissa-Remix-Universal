import { useState } from 'react';
import {
  Check,
  Copy,
  Download,
  FolderSearch,
  FolderTree,
  ShieldCheck,
  Terminal,
  Trash2,
  Wrench,
} from 'lucide-react';
import { getAuthHeaders } from '../firebase';
import { deleteSystemPlan, saveSystemPlan } from '../services/firestoreService';
import { formatTimestamp } from '../utils/environment';
import type { DetectedEnvironment, SystemConfig, SystemPlan } from '../types';

interface SystemAssistantViewProps {
  uid: string;
  plans: SystemPlan[];
  environment: DetectedEnvironment;
  systemConfig: SystemConfig;
}

const SAMPLE_MESSY_FOLDER = `Downloads/
  invoice_march_2026.pdf
  IMG_4821.PNG
  project_notes_final_v2.docx
  installer_pkg_arm64.dmg
  screenshot 2026-10-12.png
  quarterly_budget.xlsx
  archive_old.zip
  meeting_recording.mp3`;

const SAMPLE_OS_ISSUE =
  'Wi-Fi stays connected after sleep, but DNS lookups stall for 20 seconds and external sites fail to load until I toggle Wi-Fi off and on.';

export function SystemAssistantView({
  uid,
  plans,
  environment,
  systemConfig,
}: SystemAssistantViewProps) {
  const [kind, setKind] = useState<'file_organization' | 'troubleshooting'>('file_organization');
  const [targetOs, setTargetOs] = useState<string>(environment.osVersion || 'macOS');
  const [prompt, setPrompt] = useState<string>(SAMPLE_MESSY_FOLDER);
  const [generating, setGenerating] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [approvedPlanIds, setApprovedPlanIds] = useState<Record<string, boolean>>({});
  const [scanningFolder, setScanningFolder] = useState(false);

  const supportsDirectoryPicker =
    typeof window !== 'undefined' &&
    'showDirectoryPicker' in window &&
    typeof (window as unknown as { showDirectoryPicker?: unknown }).showDirectoryPicker === 'function';

  const handleModeChange = (nextKind: 'file_organization' | 'troubleshooting') => {
    setKind(nextKind);
    setPrompt(nextKind === 'file_organization' ? SAMPLE_MESSY_FOLDER : SAMPLE_OS_ISSUE);
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const fileList = e.target.files;
    if (!fileList || fileList.length === 0) return;
    const names = Array.from(fileList)
      .slice(0, 120)
      .map((f) => `${f.name} (${Math.max(1, Math.round(f.size / 1024))} KB)`)
      .join('\n');
    setPrompt(`Uploaded local file sample:\n${names}`);
  };

  const handleInspectLocalFolder = async () => {
    if (!supportsDirectoryPicker || scanningFolder) return;
    const picker = (
      window as unknown as {
        showDirectoryPicker: (opts?: { mode?: 'read' | 'readwrite' }) => Promise<FileSystemDirectoryHandle>;
      }
    ).showDirectoryPicker;

    setScanningFolder(true);
    setErrorMsg(null);
    try {
      const rootHandle = await picker({ mode: 'read' });
      const lines: string[] = [`${rootHandle.name}/`];
      const MAX_ENTRIES = 200;
      const SKIP_DIRS = new Set(['node_modules', '.git', 'dist', '.next']);

      const walk = async (dir: FileSystemDirectoryHandle, depth: number) => {
        if (lines.length >= MAX_ENTRIES || depth > 3) return;
        const entries = (
          dir as unknown as {
            entries: () => AsyncIterableIterator<[string, FileSystemHandle]>;
          }
        ).entries();
        for await (const [name, handle] of entries) {
          if (lines.length >= MAX_ENTRIES) break;
          const indent = '  '.repeat(depth + 1);
          if (handle.kind === 'directory') {
            lines.push(`${indent}${name}/`);
            if (!SKIP_DIRS.has(name)) {
              await walk(handle as FileSystemDirectoryHandle, depth + 1);
            }
          } else {
            let sizeSuffix = '';
            try {
              const file = await (handle as FileSystemFileHandle).getFile();
              sizeSuffix = ` (${Math.max(1, Math.round(file.size / 1024))} KB)`;
            } catch {
              // Ignore metadata read restriction
            }
            lines.push(`${indent}${name}${sizeSuffix}`);
          }
        }
      };

      await walk(rootHandle, 0);
      if (lines.length >= MAX_ENTRIES) {
        lines.push('  ... (truncated at 200 entries)');
      }
      setPrompt(lines.join('\n'));
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        return;
      }
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Unable to read folder directly in this browser window. Use "Inspect Local Files" instead.'
      );
    } finally {
      setScanningFolder(false);
    }
  };

  const handleGenerate = async () => {
    if (!prompt.trim() || generating || systemConfig.killSwitchActive) return;
    setGenerating(true);
    setErrorMsg(null);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/assistant/system-assist', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          kind,
          targetOs,
          prompt: prompt.trim(),
          killSwitchActive: systemConfig.killSwitchActive,
        }),
      });
      const data = (await res.json()) as {
        title?: string;
        summary?: string;
        scriptContent?: string;
        error?: string;
      };
      if (!res.ok || !data.summary) {
        throw new Error(data.error || 'Failed to generate system assistance plan.');
      }
      await saveSystemPlan(uid, {
        title: data.title || 'System Assistance Plan',
        kind,
        targetOs,
        summary: data.summary,
        scriptContent: data.scriptContent || '',
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to generate plan.');
    } finally {
      setGenerating(false);
    }
  };

  const handleDownloadScript = (plan: SystemPlan) => {
    const ext = plan.targetOs.toLowerCase().includes('windows') ? 'ps1' : 'sh';
    const blob = new Blob([plan.scriptContent], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${plan.title.toLowerCase().replace(/[^a-z0-9]+/g, '_')}.${ext}`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleCopy = (id: string, text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1500);
  };

  return (
    <div className="space-y-6">
      {systemConfig.killSwitchActive && (
        <div className="rounded-xl border border-red-300 dark:border-red-900 bg-red-50/70 dark:bg-red-950/30 p-5 text-sm text-red-800 dark:text-red-200">
          {systemConfig.killSwitchReason || 'Melissa AI features are currently paused by her creator.'}
        </div>
      )}

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="text-lg font-display font-semibold text-slate-900 dark:text-white">
              System Assistance & File Organization
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-400">
              Detected environment: {environment.osVersion} · {environment.platformType} · {environment.browserInfo}
            </p>
          </div>

          <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg self-start">
            <button
              type="button"
              onClick={() => handleModeChange('file_organization')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                kind === 'file_organization'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              <FolderTree className="w-3.5 h-3.5" />
              <span>File Organization</span>
            </button>
            <button
              type="button"
              onClick={() => handleModeChange('troubleshooting')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                kind === 'troubleshooting'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              <Wrench className="w-3.5 h-3.5" />
              <span>OS Troubleshooting</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              Target Operating System
            </label>
            <select
              value={targetOs}
              onChange={(e) => setTargetOs(e.target.value)}
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
            >
              <option value={environment.osVersion}>{environment.osVersion} (Detected)</option>
              <option value="macOS Sequoia">macOS Sequoia</option>
              <option value="Windows 11">Windows 11</option>
              <option value="Ubuntu Linux">Ubuntu Linux</option>
              <option value="iOS">iOS</option>
              <option value="Android">Android</option>
            </select>
          </div>

          {kind === 'file_organization' && (
            <div className="md:col-span-2 flex flex-wrap items-end gap-2">
              {supportsDirectoryPicker && (
                <button
                  type="button"
                  disabled={scanningFolder}
                  onClick={() => void handleInspectLocalFolder()}
                  className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
                >
                  <FolderSearch className="w-3.5 h-3.5" />
                  <span>{scanningFolder ? 'Scanning Folder...' : 'Inspect Local Folder (Read-Only)'}</span>
                </button>
              )}
              <label className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg cursor-pointer transition-colors whitespace-nowrap shrink-0">
                <span>Inspect Local Files (Select multiple files)</span>
                <input type="file" multiple onChange={handleFileUpload} className="hidden" />
              </label>
            </div>
          )}
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
            {kind === 'file_organization'
              ? 'Folder Listing or File Names to Organize'
              : 'System Symptom, Error Message, or Hardware Issue'}
          </label>
          <textarea
            rows={6}
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            className="w-full font-mono text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-3 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
          />
        </div>

        {errorMsg && (
          <p className="text-xs text-red-600 dark:text-red-400">{errorMsg}</p>
        )}

        <div className="flex items-center justify-between gap-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Safety guarantee: Melissa drafts non-destructive dry-run plans only and never runs scripts or changes files without your explicit review and approval.
          </p>
          <button
            type="button"
            onClick={handleGenerate}
            disabled={generating || !prompt.trim() || systemConfig.killSwitchActive}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <Terminal className="w-4 h-4" />
            <span>
              {generating
                ? 'Analyzing...'
                : kind === 'file_organization'
                ? 'Build Organization Plan'
                : 'Diagnose & Generate Fix'}
            </span>
          </button>
        </div>
      </div>

      {/* Saved System Plans */}
      <div className="space-y-4">
        <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
          Saved System Plans ({plans.length})
        </h3>

        {plans.length === 0 ? (
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-8 text-center space-y-2">
            <p className="text-sm font-medium text-slate-900 dark:text-white">
              No system plans saved yet
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Run a file organization blueprint or OS troubleshooting diagnosis above to save it across your synced devices.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {plans.map((plan) => (
              <article
                key={plan.id}
                className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="space-y-1">
                    <h4 className="text-base font-display font-semibold text-slate-900 dark:text-white">
                      {plan.title}
                    </h4>
                    <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                      {plan.kind === 'file_organization' ? 'File Organization' : 'Troubleshooting'} · {plan.targetOs} · {formatTimestamp(plan.createdAt)}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    {plan.scriptContent && (
                      <>
                        <button
                          type="button"
                          disabled={!approvedPlanIds[plan.id]}
                          onClick={() => handleCopy(plan.id, plan.scriptContent)}
                          title={
                            approvedPlanIds[plan.id]
                              ? 'Copy approved script'
                              : 'Review and check approval below first'
                          }
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 disabled:opacity-45 rounded-lg transition-colors whitespace-nowrap shrink-0"
                        >
                          {copiedId === plan.id ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                          <span>{copiedId === plan.id ? 'Copied' : 'Copy Script'}</span>
                        </button>
                        <button
                          type="button"
                          disabled={!approvedPlanIds[plan.id]}
                          onClick={() => handleDownloadScript(plan)}
                          title={
                            approvedPlanIds[plan.id]
                              ? 'Export approved script'
                              : 'Review and check approval below first'
                          }
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 disabled:opacity-45 rounded-lg transition-colors whitespace-nowrap shrink-0"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>Export</span>
                        </button>
                      </>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        void deleteSystemPlan(uid, plan.id).catch((err) =>
                          setErrorMsg(
                            err instanceof Error ? err.message : 'Unable to delete system plan.'
                          )
                        );
                      }}
                      aria-label="Delete system plan"
                      className="p-1.5 text-slate-400 hover:text-red-600 transition-colors"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                <div className="text-sm text-slate-700 dark:text-slate-300 whitespace-pre-wrap leading-relaxed">
                  {plan.summary}
                </div>

                {plan.scriptContent && (
                  <div className="space-y-3">
                    <label className="flex items-start gap-2.5 p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/40 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={Boolean(approvedPlanIds[plan.id])}
                        onChange={(e) =>
                          setApprovedPlanIds((prev) => ({
                            ...prev,
                            [plan.id]: e.target.checked,
                          }))
                        }
                        className="mt-0.5 rounded border-slate-300 text-blue-600 focus:ring-blue-600"
                      />
                      <span className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                        <strong className="inline-flex items-center gap-1 font-medium text-slate-900 dark:text-white">
                          <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                          Explicit approval required:
                        </strong>{' '}
                        I have reviewed this script and approve copying or exporting it for manual execution on my own device.
                      </span>
                    </label>
                    <pre className="font-mono text-xs bg-slate-900 text-slate-100 dark:bg-slate-950 border border-slate-800 rounded-lg p-4 overflow-x-auto">
                      <code>{plan.scriptContent}</code>
                    </pre>
                  </div>
                )}
              </article>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
