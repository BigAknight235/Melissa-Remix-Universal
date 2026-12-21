import { useState } from 'react';
import { ArrowRight, Brain, Check, Pencil, Pin, Plus, Search, Sparkles, Trash2, X } from 'lucide-react';
import { getAuthHeaders } from '../firebase';
import {
  addMemory,
  addProactiveOffer,
  deleteMemory,
  deleteProactiveOffer,
  updateMemory,
  updateProactiveOfferStatus,
} from '../services/firestoreService';
import { formatTimestamp } from '../utils/environment';
import type {
  AdaptiveMemory,
  DetectedEnvironment,
  DialogueThread,
  GroupMeeting,
  GroupTask,
  MemoryCategory,
  OfferCategory,
  ProactiveOffer,
  SystemConfig,
} from '../types';

interface MemoryViewProps {
  uid: string;
  memories: AdaptiveMemory[];
  proactiveOffers: ProactiveOffer[];
  threads: DialogueThread[];
  tasks: GroupTask[];
  meetings: GroupMeeting[];
  environment: DetectedEnvironment;
  testingGround: 'laptop' | 'phone';
  adaptiveLearningEnabled?: boolean;
  systemConfig: SystemConfig;
  onExecuteProactiveOffer: (offer: ProactiveOffer) => void;
}

const CATEGORIES: Array<{ id: 'all' | MemoryCategory; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'preference', label: 'Preferences' },
  { id: 'workflow', label: 'Workflows' },
  { id: 'context', label: 'Context' },
  { id: 'troubleshooting', label: 'Troubleshooting' },
  { id: 'style', label: 'Style' },
];

const OFFER_CATEGORY_LABELS: Record<OfferCategory, string> = {
  task_prep: 'Task Preparation',
  workflow_shortcut: 'Workflow Shortcut',
  research_brief: 'Research Brief',
  system_check: 'System Check',
  meeting_followup: 'Meeting Follow-up',
};

export function MemoryView({
  uid,
  memories,
  proactiveOffers,
  threads,
  tasks,
  meetings,
  environment,
  testingGround,
  adaptiveLearningEnabled = true,
  systemConfig,
  onExecuteProactiveOffer,
}: MemoryViewProps) {
  const [filter, setFilter] = useState<'all' | MemoryCategory>('all');
  const [search, setSearch] = useState('');
  const [newCategory, setNewCategory] = useState<MemoryCategory>('preference');
  const [newFact, setNewFact] = useState('');
  const [saving, setSaving] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editCategory, setEditCategory] = useState<MemoryCategory>('preference');
  const [editFact, setEditFact] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const [analysisError, setAnalysisError] = useState<string | null>(null);
  const [analysisNotice, setAnalysisNotice] = useState<string | null>(null);

  const filtered = memories.filter((m) => {
    const matchesCat = filter === 'all' || m.category === filter;
    const matchesSearch =
      !search.trim() || m.fact.toLowerCase().includes(search.trim().toLowerCase());
    return matchesCat && matchesSearch;
  });

  const pendingOffers = proactiveOffers.filter((o) => o.status === 'pending');
  const acceptedOffers = proactiveOffers.filter((o) => o.status === 'accepted');
  const dismissedOffers = proactiveOffers.filter((o) => o.status === 'dismissed');
  const decidedCount = acceptedOffers.length + dismissedOffers.length;
  const acceptanceRate =
    decidedCount > 0 ? Math.round((acceptedOffers.length / decidedCount) * 100) : null;

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newFact.trim() || saving) return;
    setSaving(true);
    setAnalysisError(null);
    try {
      await addMemory(uid, {
        category: newCategory,
        fact: newFact.trim(),
        source: 'manual',
        confidence: 1,
        pinned: true,
      });
      setNewFact('');
    } catch (err) {
      setAnalysisError(err instanceof Error ? err.message : 'Unable to save memory.');
    } finally {
      setSaving(false);
    }
  };

  const startEditMemory = (mem: AdaptiveMemory) => {
    setEditingId(mem.id);
    setEditCategory(mem.category);
    setEditFact(mem.fact);
    setAnalysisError(null);
  };

  const handleSaveEdit = async (e: React.FormEvent, memoryId: string) => {
    e.preventDefault();
    if (!editFact.trim() || savingEdit) return;
    setSavingEdit(true);
    setAnalysisError(null);
    try {
      await updateMemory(uid, memoryId, {
        category: editCategory,
        fact: editFact.trim(),
      });
      setEditingId(null);
    } catch (err) {
      setAnalysisError(err instanceof Error ? err.message : 'Unable to update memory.');
    } finally {
      setSavingEdit(false);
    }
  };

  const handlePredictNeeds = async () => {
    if (analyzing || systemConfig.killSwitchActive) return;
    setAnalyzing(true);
    setAnalysisError(null);
    setAnalysisNotice(null);

    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/assistant/predict-needs', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          memories: memories.map((m) => ({
            category: m.category,
            fact: m.fact,
            pinned: m.pinned,
          })),
          recentThreads: threads.slice(0, 10).map((t) => ({
            title: t.title,
            focusArea: t.focusArea,
          })),
          pendingTasks: tasks
            .filter((t) => t.status !== 'done')
            .slice(0, 12)
            .map((t) => ({
              title: t.title,
              priority: t.priority,
              dueDate: t.dueDate,
              assignedToName: t.assignedToName,
            })),
          recentMeetings: meetings.slice(0, 5).map((m) => ({
            title: m.title,
            openQuestions: m.openQuestions,
          })),
          acceptedHistory: acceptedOffers.slice(0, 8).map((o) => o.title),
          dismissedHistory: dismissedOffers.slice(0, 8).map((o) => o.title),
          environment: {
            ...environment,
            testingGround,
            localTime: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          },
          killSwitchActive: systemConfig.killSwitchActive,
        }),
      });

      const data = (await res.json()) as {
        learnedInsights?: Array<{ category: MemoryCategory; fact: string; confidence: number }>;
        predictions?: Array<{
          title: string;
          rationale: string;
          category: OfferCategory;
          confidence: number;
          suggestedPrompt: string;
        }>;
        error?: string;
      };

      if (!res.ok) {
        throw new Error(data.error || 'Failed to analyze behavioral signals.');
      }

      const insights = data.learnedInsights || [];
      const predictions = data.predictions || [];

      for (const insight of insights) {
        await addMemory(uid, {
          category: insight.category,
          fact: insight.fact,
          source: 'learned',
          confidence: insight.confidence,
          pinned: false,
        });
      }

      for (const pred of predictions) {
        await addProactiveOffer(uid, pred);
      }

      setAnalysisNotice(
        `Synthesized ${insights.length} behavioral pattern(s) and ${predictions.length} proactive assistance offer(s).`
      );
    } catch (err) {
      setAnalysisError(err instanceof Error ? err.message : 'Prediction run failed.');
    } finally {
      setAnalyzing(false);
    }
  };

  return (
    <div className="space-y-6">
      {systemConfig.killSwitchActive && (
        <div className="rounded-xl border border-red-300 dark:border-red-900 bg-red-50/70 dark:bg-red-950/30 p-5 text-sm text-red-800 dark:text-red-200">
          {systemConfig.killSwitchReason || 'Melissa services are currently paused by her creator.'}
        </div>
      )}

      {/* Calibration Summary Strip (Zero-pill, tabular-nums) */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-1">
          <p className="text-xs text-slate-500 dark:text-slate-400">Learned & Pinned Rules</p>
          <p className="text-2xl font-display font-bold tabular-nums text-slate-900 dark:text-white">
            {memories.length}
          </p>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-1">
          <p className="text-xs text-slate-500 dark:text-slate-400">Pending Proactive Offers</p>
          <p className="text-2xl font-display font-bold tabular-nums text-slate-900 dark:text-white">
            {pendingOffers.length}
          </p>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-1">
          <p className="text-xs text-slate-500 dark:text-slate-400">Offer Acceptance Calibration</p>
          <p className="text-2xl font-display font-bold tabular-nums text-slate-900 dark:text-white">
            {acceptanceRate !== null ? `${acceptanceRate}%` : 'Calibrating'}
          </p>
        </div>
      </div>

      {/* Proactive Need Prediction Engine */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-blue-600" />
              <h2 className="text-lg font-display font-semibold text-slate-900 dark:text-white">
                Proactive Needs & Behavioral Prediction
              </h2>
            </div>
            <p className="text-sm text-slate-600 dark:text-slate-400">
              Predicts upcoming needs from your past conversations, open group tasks, meeting questions, and current device context.
            </p>
          </div>

          <button
            type="button"
            onClick={handlePredictNeeds}
            disabled={analyzing || systemConfig.killSwitchActive || !adaptiveLearningEnabled}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <Brain className="w-4 h-4" />
            <span>{analyzing ? 'Predicting Needs...' : 'Analyze Behavior & Predict Needs'}</span>
          </button>
        </div>

        {!adaptiveLearningEnabled && (
          <p className="text-xs text-amber-700 dark:text-amber-300">
            Adaptive learning is currently paused in Preferences. Re-enable it there to apply stored memories and run behavioral predictions.
          </p>
        )}

        {(analysisError || analysisNotice) && (
          <p
            className={`text-xs ${
              analysisError
                ? 'text-red-600 dark:text-red-400'
                : 'text-emerald-600 dark:text-emerald-400'
            }`}
          >
            {analysisError || analysisNotice}
          </p>
        )}

        {pendingOffers.length === 0 ? (
          <div className="p-6 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-800 text-center space-y-1">
            <p className="text-sm font-medium text-slate-900 dark:text-white">
              No active proactive offers queued
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Click &ldquo;Analyze Behavior &amp; Predict Needs&rdquo; to synthesize behavioral insights and anticipate your next high-value task.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {pendingOffers.map((offer) => (
              <div
                key={offer.id}
                className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/30 flex flex-col justify-between gap-4"
              >
                <div className="space-y-2">
                  <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                    {OFFER_CATEGORY_LABELS[offer.category]} · {Math.round(offer.confidence * 100)}% confidence
                  </p>
                  <h3 className="text-base font-display font-semibold text-slate-900 dark:text-white">
                    {offer.title}
                  </h3>
                  <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                    {offer.rationale}
                  </p>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                  <button
                    type="button"
                    disabled={systemConfig.killSwitchActive}
                    onClick={() => onExecuteProactiveOffer(offer)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
                  >
                    <span>Run Proactive Help</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() =>
                        void updateProactiveOfferStatus(uid, offer.id, 'accepted').catch((err) =>
                          setAnalysisError(
                            err instanceof Error ? err.message : 'Unable to update offer.'
                          )
                        )
                      }
                      title="Mark helpful without running"
                      className="p-1.5 text-slate-400 hover:text-emerald-600 transition-colors"
                    >
                      <Check className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        void updateProactiveOfferStatus(uid, offer.id, 'dismissed').catch((err) =>
                          setAnalysisError(
                            err instanceof Error ? err.message : 'Unable to dismiss offer.'
                          )
                        )
                      }
                      title="Dismiss prediction"
                      className="p-1.5 text-slate-400 hover:text-red-600 transition-colors"
                    >
                      <X className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        void deleteProactiveOffer(uid, offer.id).catch((err) =>
                          setAnalysisError(
                            err instanceof Error ? err.message : 'Unable to delete offer.'
                          )
                        )
                      }
                      title="Delete offer"
                      className="p-1.5 text-slate-400 hover:text-red-600 transition-colors"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Adaptive Memory Bank */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
        <div className="space-y-1">
          <h3 className="text-base font-display font-semibold text-slate-900 dark:text-white">
            Adaptive Memory Bank
          </h3>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Preferences and behavioral rules learned from your dialogues or pinned manually.
          </p>
        </div>

        <form onSubmit={handleAdd} className="flex flex-col sm:flex-row gap-3">
          <select
            value={newCategory}
            onChange={(e) => setNewCategory(e.target.value as MemoryCategory)}
            className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 sm:w-44"
          >
            <option value="preference">Preference</option>
            <option value="workflow">Workflow</option>
            <option value="context">Context</option>
            <option value="troubleshooting">Troubleshooting</option>
            <option value="style">Style</option>
          </select>

          <input
            type="text"
            value={newFact}
            maxLength={480}
            onChange={(e) => setNewFact(e.target.value)}
            placeholder="Teach Melissa a habit or preference..."
            className="flex-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400"
          />

          <button
            type="submit"
            disabled={!newFact.trim() || saving}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            <span>Add Memory</span>
          </button>
        </form>
      </div>

      {/* Filter & Search Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg overflow-x-auto">
          {CATEGORIES.map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => setFilter(cat.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                filter === cat.id
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              {cat.label}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-64">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter memories..."
            className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 pl-9 pr-3 py-1.5 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400"
          />
        </div>
      </div>

      {/* Memory List */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl divide-y divide-slate-200 dark:divide-slate-800">
        {filtered.length === 0 ? (
          <div className="p-8 text-center space-y-1">
            <p className="text-sm font-medium text-slate-900 dark:text-white">
              No matching adaptive memories
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Run &ldquo;Analyze Behavior &amp; Predict Needs&rdquo; above or &ldquo;Extract Memory&rdquo; in Dialogue.
            </p>
          </div>
        ) : (
          filtered.map((mem) => (
            <div
              key={mem.id}
              className="p-4 flex items-start justify-between gap-4 hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
            >
              {editingId === mem.id ? (
                <form
                  onSubmit={(e) => void handleSaveEdit(e, mem.id)}
                  className="flex-1 flex flex-col sm:flex-row gap-2.5"
                >
                  <select
                    value={editCategory}
                    onChange={(e) => setEditCategory(e.target.value as MemoryCategory)}
                    className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100 sm:w-36"
                  >
                    <option value="preference">Preference</option>
                    <option value="workflow">Workflow</option>
                    <option value="context">Context</option>
                    <option value="troubleshooting">Troubleshooting</option>
                    <option value="style">Style</option>
                  </select>
                  <input
                    type="text"
                    required
                    maxLength={480}
                    value={editFact}
                    onChange={(e) => setEditFact(e.target.value)}
                    className="flex-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5 text-sm text-slate-900 dark:text-slate-100"
                  />
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="submit"
                      disabled={savingEdit || !editFact.trim()}
                      className="px-3 py-1.5 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50 rounded-lg"
                    >
                      {savingEdit ? 'Saving...' : 'Save'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingId(null)}
                      className="px-3 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 rounded-lg"
                    >
                      Cancel
                    </button>
                  </div>
                </form>
              ) : (
                <>
                  <div className="space-y-1 min-w-0">
                    <p className="text-sm text-slate-900 dark:text-slate-100">{mem.fact}</p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                      {mem.category} · {mem.source === 'learned' ? 'Auto-learned' : 'Manual'} ·{' '}
                      {Math.round(mem.confidence * 100)}% confidence · {formatTimestamp(mem.updatedAt)}
                    </p>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => startEditMemory(mem)}
                      title="Edit memory"
                      aria-label="Edit memory"
                      className="p-1.5 rounded-lg text-slate-400 hover:text-blue-600 transition-colors"
                    >
                      <Pencil className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        void updateMemory(uid, mem.id, { pinned: !mem.pinned }).catch((err) =>
                          setAnalysisError(
                            err instanceof Error ? err.message : 'Unable to pin memory.'
                          )
                        )
                      }
                      title={mem.pinned ? 'Unpin memory' : 'Pin priority memory'}
                      className={`p-1.5 rounded-lg transition-colors ${
                        mem.pinned
                          ? 'text-blue-600 dark:text-blue-400 bg-blue-50 dark:bg-blue-950/50'
                          : 'text-slate-400 hover:text-slate-700 dark:hover:text-slate-200'
                      }`}
                    >
                      <Pin className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        void deleteMemory(uid, mem.id).catch((err) =>
                          setAnalysisError(
                            err instanceof Error ? err.message : 'Unable to delete memory.'
                          )
                        )
                      }
                      title="Forget memory"
                      className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 transition-colors"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </>
              )}
            </div>
          ))
        )}
      </div>
    </div>
  );
}
