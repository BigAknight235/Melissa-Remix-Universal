import { useState } from 'react';
import { ArrowRight, CheckCircle2, Mic, ShieldCheck, Smartphone } from 'lucide-react';
import { MelissaAvatar2D } from './MelissaAvatar2D';
import { EXPRESSION_LABELS } from '../constants/avatars';
import type { MelissaExpression } from '../types';

interface LandingViewProps {
  onSignIn: () => void;
  signingIn: boolean;
  authError: string | null;
}

const PREVIEW_EXPRESSIONS: MelissaExpression[] = [
  'neutral',
  'happy',
  'teasing',
  'caring',
  'thinking',
  'concerned',
];

const CORE_CAPABILITIES = [
  {
    index: '01',
    title: 'Human-Like Dialogue & Voice',
    detail:
      'Natural warmth and personality without robotic disclaimers, paired with real-time voice command transcription and low-latency spoken replies.',
  },
  {
    index: '02',
    title: 'Adaptive Learning Memory',
    detail:
      'Extracts and remembers your preferences, coding habits, and communication style across sessions while keeping every fact editable.',
  },
  {
    index: '03',
    title: 'System & File Assistance',
    detail:
      'Organizes messy directories into structured hierarchies and diagnoses OS issues with reversible scripts that always wait for your approval.',
  },
  {
    index: '04',
    title: 'Desktop & Phone Continuity',
    detail:
      'Detects your active OS, timezone, and laptop or phone testing ground, syncing chats, outside-app companion check-ins, and presets.',
  },
];

const BENCHMARK_DOMAINS = [
  {
    area: 'Web Research & Q&A',
    comparison: 'Live grounded search citations compared side-by-side against static single-turn answers.',
  },
  {
    area: 'Coding & Workflow Automation',
    comparison: 'Persistent technical context and environment-aware commands rather than generic snippets.',
  },
  {
    area: 'Living Companion Presence',
    comparison: 'Animated 2D portrait with live expressions, linked voice presets, and scheduled check-ins.',
  },
  {
    area: 'Rollout & Privacy Controls',
    comparison: 'Built-in Group Beta gating, personal device testing grounds, and verified per-account isolation.',
  },
];

export function LandingView({ onSignIn, signingIn, authError }: LandingViewProps) {
  const [previewExpression, setPreviewExpression] = useState<MelissaExpression>('happy');

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      {/* Strict 3-Zone Top Bar Contract */}
      <header className="border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
        <div className="max-w-7xl mx-auto px-6 py-4 flex items-center justify-between gap-8">
          <a
            href="#top"
            className="text-lg font-display font-bold tracking-tight text-slate-900 dark:text-white whitespace-nowrap shrink-0"
          >
            Melissa
          </a>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600 dark:text-slate-300">
            <a href="#capabilities" className="hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0">
              Capabilities
            </a>
            <a href="#architecture" className="hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0">
              Architecture
            </a>
            <a href="#safeguards" className="hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0">
              Safeguards
            </a>
            <a href="#rollout" className="hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0">
              Rollout
            </a>
          </nav>

          <button
            type="button"
            onClick={onSignIn}
            disabled={signingIn}
            className="px-4 py-2 text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
          >
            {signingIn ? 'Signing in...' : 'Sign in with Google'}
          </button>
        </div>
      </header>

      <main id="top" className="max-w-7xl mx-auto px-6 py-12 lg:py-16 space-y-16">
        {/* Hero 2-Column Split */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-stretch">
          <div className="lg:col-span-6 flex flex-col justify-center space-y-6">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Personal AI Companion · Creator Beta to Group &amp; Public Access
            </p>
            <h1 className="text-4xl lg:text-5xl font-display font-bold tracking-tight text-slate-900 dark:text-white leading-tight text-balance">
              Meet Melissa — a personal assistant built to feel human and live alongside you.
            </h1>
            <p className="text-base text-slate-600 dark:text-slate-300 leading-relaxed max-w-xl">
              Melissa unifies natural human dialogue, expressive 2D presence, adaptive memory, live web research, file organization, and voice commands across your desktop and phone—starting private and expanding cleanly to group members and public access.
            </p>

            {authError && (
              <div className="p-3 rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 text-sm text-red-700 dark:text-red-300">
                {authError}
              </div>
            )}

            <div className="flex flex-wrap items-center gap-4 pt-2">
              <button
                type="button"
                onClick={onSignIn}
                disabled={signingIn}
                className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                <span>{signingIn ? 'Connecting Account...' : 'Launch Melissa Workspace'}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
              <span className="text-xs text-slate-500 dark:text-slate-400">
                Verified Google Sign-In · Cross-Device Sync Included
              </span>
            </div>
          </div>

          <div className="lg:col-span-6">
            <div className="h-full rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 flex flex-col gap-4">
              <div className="relative mx-auto w-full max-w-[380px] aspect-[3/4] rounded-lg overflow-hidden bg-[#b2bac7] dark:bg-slate-800">
                <MelissaAvatar2D
                  avatarId="melissa_classic"
                  expression={previewExpression}
                  assistantName="Melissa"
                  size="hero"
                  showLabel
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  Preview live 2D expressions:
                </span>
                <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
                  {PREVIEW_EXPRESSIONS.map((expr) => (
                    <button
                      key={expr}
                      type="button"
                      onClick={() => setPreviewExpression(expr)}
                      className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                        previewExpression === expr
                          ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      {EXPRESSION_LABELS[expr]}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Full-Width 4-Column Capability Strip */}
        <section id="capabilities" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6 pt-4 border-t border-slate-200 dark:border-slate-800">
          {CORE_CAPABILITIES.map((cap) => (
            <div
              key={cap.index}
              className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-3"
            >
              <p className="text-xs font-mono tabular-nums text-slate-400 dark:text-slate-500">
                {cap.index}
              </p>
              <h2 className="text-base font-display font-semibold text-slate-900 dark:text-white">
                {cap.title}
              </h2>
              <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                {cap.detail}
              </p>
            </div>
          ))}
        </section>

        {/* Architecture & Competitive Edge */}
        <section id="architecture" className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          <div className="lg:col-span-5 space-y-4">
            <h2 className="text-2xl font-display font-bold text-slate-900 dark:text-white text-balance">
              Unified across the categories single-purpose assistants split apart.
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
              Instead of juggling separate tools for web research, coding assistance, Google Calendar/Tasks/Gmail/Drive briefings, voice commands, file cleanup, and team workflows, Melissa keeps one adaptive memory layer synchronized everywhere you work—plus 4 customizable 2D companion looks with 6 live expressions each.
            </p>
            <div className="rounded-xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 flex items-center gap-4">
              <MelissaAvatar2D
                avatarId="melissa_classic"
                expression="caring"
                assistantName="Melissa"
                size="md"
              />
              <div className="space-y-1">
                <p className="text-sm font-medium text-slate-900 dark:text-white">
                  Persistent Context &amp; Kind Boundaries
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Adaptive memory · Grounded search · Caring, honest limits
                </p>
              </div>
            </div>
          </div>

          <div className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl divide-y divide-slate-200 dark:divide-slate-800">
            {BENCHMARK_DOMAINS.map((row) => (
              <div key={row.area} className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="space-y-1">
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                    {row.area}
                  </h3>
                  <p className="text-sm text-slate-600 dark:text-slate-400">
                    {row.comparison}
                  </p>
                </div>
                <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-500 shrink-0" />
              </div>
            ))}
          </div>
        </section>

        {/* Safeguards & Rollout */}
        <section id="safeguards" className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <div id="rollout" className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-2">
            <div className="flex items-center gap-2 text-slate-900 dark:text-white">
              <ShieldCheck className="w-4 h-4 text-emerald-600" />
              <h3 className="text-sm font-semibold">Verified Access &amp; Data Isolation</h3>
            </div>
            <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
              Protected by verified Google Sign-In, strict per-user memory and avatar customization isolation, and an isolated creator-only kill switch.
            </p>
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-2">
            <div className="flex items-center gap-2 text-slate-900 dark:text-white">
              <Smartphone className="w-4 h-4 text-blue-600" />
              <h3 className="text-sm font-semibold">Laptop &amp; Phone Testing Ground</h3>
            </div>
            <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
              Installable as a PWA on desktop and mobile with home-screen shortcuts, companion widget presence, and explicit human approval before any script runs.
            </p>
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-2">
            <div className="flex items-center gap-2 text-slate-900 dark:text-white">
              <Mic className="w-4 h-4 text-emerald-600" />
              <h3 className="text-sm font-semibold">Group-First to Public Scale</h3>
            </div>
            <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
              Invite specific group members by email during closed beta, then switch rollout stage to Public Access when ready.
            </p>
          </div>
        </section>
      </main>
    </div>
  );
}
