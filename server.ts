import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const CREATOR_EMAIL = (process.env.CREATOR_EMAIL || 'aarondelahoussaye14@gmail.com').toLowerCase();
const CREATOR_UID_ENV = (process.env.CREATOR_UID || '').trim();
const KILL_SWITCH_STATE_FILE = '/tmp/melissa-killswitch.json';
const LEGACY_KILL_SWITCH_FILE = '/tmp/kestrel-killswitch.json';

interface FirebaseClientConfig {
  projectId: string;
  firestoreDatabaseId?: string;
}

const firebaseConfig: FirebaseClientConfig = (() => {
  try {
    const raw = fs.readFileSync(path.resolve(__dirname, 'firebase-applet-config.json'), 'utf8');
    return JSON.parse(raw) as FirebaseClientConfig;
  } catch {
    return { projectId: '', firestoreDatabaseId: '(default)' };
  }
})();

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

// speechMetadata and speechConfig require v1beta (SDK 3.0+ defaults to v1).
const ttsAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: 'v1beta',
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

interface ServerKillSwitchLogEntry {
  action: 'engaged' | 'restored';
  triggeredByUid: string;
  triggeredByEmail: string;
  reason: string;
  triggeredAt: string;
}

interface KillSwitchState {
  active: boolean;
  reason: string;
  updatedBy: string;
  updatedAt: string;
  boundCreatorUid: string;
  auditLogs: ServerKillSwitchLogEntry[];
}

function loadPersistedKillSwitch(): KillSwitchState {
  const targetFile = fs.existsSync(KILL_SWITCH_STATE_FILE)
    ? KILL_SWITCH_STATE_FILE
    : LEGACY_KILL_SWITCH_FILE;
  try {
    if (fs.existsSync(targetFile)) {
      const parsed = JSON.parse(fs.readFileSync(targetFile, 'utf8')) as Partial<KillSwitchState>;
      const auditLogs = Array.isArray(parsed.auditLogs)
        ? parsed.auditLogs
            .slice(0, 50)
            .map((entry) => ({
              action: entry.action === 'engaged' ? ('engaged' as const) : ('restored' as const),
              triggeredByUid: String(entry.triggeredByUid || ''),
              triggeredByEmail: String(entry.triggeredByEmail || CREATOR_EMAIL),
              reason: String(entry.reason || '').slice(0, 300),
              triggeredAt: String(entry.triggeredAt || new Date().toISOString()),
            }))
        : [];
      return {
        active: Boolean(parsed.active),
        reason: typeof parsed.reason === 'string' ? parsed.reason.slice(0, 300) : '',
        updatedBy: typeof parsed.updatedBy === 'string' ? parsed.updatedBy : CREATOR_EMAIL,
        updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : new Date().toISOString(),
        boundCreatorUid:
          CREATOR_UID_ENV ||
          (typeof parsed.boundCreatorUid === 'string' ? parsed.boundCreatorUid : ''),
        auditLogs,
      };
    }
  } catch {
    // Fallback to safe default
  }
  return {
    active: false,
    reason: '',
    updatedBy: 'system',
    updatedAt: new Date().toISOString(),
    boundCreatorUid: CREATOR_UID_ENV,
    auditLogs: [],
  };
}

function persistKillSwitch(state: KillSwitchState): void {
  try {
    fs.writeFileSync(KILL_SWITCH_STATE_FILE, JSON.stringify(state), 'utf8');
  } catch {
    // Best-effort persistence across dev restarts
  }
}

// Server-side universal kill switch state controlled strictly by the creator
let serverKillSwitch: KillSwitchState = loadPersistedKillSwitch();
let lastFirestoreSyncMs = 0;

let cachedCerts: { keys: Record<string, string>; expiresAtMs: number } = {
  keys: {},
  expiresAtMs: 0,
};

async function getFirebasePublicCerts(): Promise<Record<string, string>> {
  if (Date.now() < cachedCerts.expiresAtMs && Object.keys(cachedCerts.keys).length > 0) {
    return cachedCerts.keys;
  }
  const resp = await fetch(
    'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com'
  );
  if (!resp.ok) {
    throw new Error('Unable to fetch Google public verification certificates.');
  }
  const cacheHeader = resp.headers.get('cache-control') || '';
  const maxAgeMatch = cacheHeader.match(/max-age=(\d+)/);
  const maxAgeSec = maxAgeMatch ? Number(maxAgeMatch[1]) : 3600;
  const keys = (await resp.json()) as Record<string, string>;
  cachedCerts = {
    keys,
    expiresAtMs: Date.now() + Math.max(60, maxAgeSec) * 1000,
  };
  return keys;
}

interface VerifiedFirebaseUser {
  uid: string;
  email: string;
  emailVerified: boolean;
}

async function verifyFirebaseIdToken(idToken: string): Promise<VerifiedFirebaseUser> {
  const parts = idToken.split('.');
  if (parts.length !== 3) {
    throw new Error('Malformed Firebase ID token.');
  }
  const [headerB64, payloadB64, signatureB64] = parts;
  const header = JSON.parse(Buffer.from(headerB64, 'base64url').toString('utf8')) as {
    alg?: string;
    kid?: string;
  };
  const payload = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8')) as {
    aud?: string;
    iss?: string;
    sub?: string;
    exp?: number;
    iat?: number;
    email?: string;
    email_verified?: boolean;
  };

  if (header.alg !== 'RS256' || !header.kid) {
    throw new Error('Unsupported token signing algorithm.');
  }

  const certs = await getFirebasePublicCerts();
  const certPem = certs[header.kid];
  if (!certPem) {
    throw new Error('Unknown signing certificate.');
  }

  const verified = crypto
    .createVerify('RSA-SHA256')
    .update(`${headerB64}.${payloadB64}`)
    .verify(certPem, signatureB64, 'base64url');

  if (!verified) {
    throw new Error('Invalid Firebase ID token signature.');
  }

  const nowSec = Math.floor(Date.now() / 1000);
  if (
    !firebaseConfig.projectId ||
    payload.aud !== firebaseConfig.projectId ||
    payload.iss !== `https://securetoken.google.com/${firebaseConfig.projectId}` ||
    !payload.sub ||
    typeof payload.exp !== 'number' ||
    payload.exp <= nowSec
  ) {
    throw new Error('Expired or mismatched Firebase ID token.');
  }

  return {
    uid: payload.sub,
    email: String(payload.email || '').toLowerCase(),
    emailVerified: payload.email_verified === true,
  };
}

async function syncKillSwitchFromFirestore(bearerToken: string): Promise<void> {
  if (!firebaseConfig.projectId || Date.now() - lastFirestoreSyncMs < 4000) return;
  lastFirestoreSyncMs = Date.now();
  try {
    const dbId = firebaseConfig.firestoreDatabaseId || '(default)';
    const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
      firebaseConfig.projectId
    )}/databases/${encodeURIComponent(dbId)}/documents/systemConfig/global`;
    const resp = await fetch(url, {
      headers: { Authorization: `Bearer ${bearerToken}` },
    });
    if (!resp.ok) return;
    const docData = (await resp.json()) as {
      fields?: {
        killSwitchActive?: { booleanValue?: boolean };
        killSwitchReason?: { stringValue?: string };
        updatedBy?: { stringValue?: string };
      };
    };
    const active = Boolean(docData.fields?.killSwitchActive?.booleanValue);
    const reason = String(docData.fields?.killSwitchReason?.stringValue || '').slice(0, 300);
    const updatedBy = String(docData.fields?.updatedBy?.stringValue || CREATOR_EMAIL);
    serverKillSwitch = {
      ...serverKillSwitch,
      active,
      reason,
      updatedBy,
      updatedAt: new Date().toISOString(),
    };
    persistKillSwitch(serverKillSwitch);
  } catch {
    // Non-blocking fallback to in-memory/persisted state
  }
}

async function resolveAndVerifyCreatorUid(
  bearerToken: string,
  verified: VerifiedFirebaseUser
): Promise<{ allowed: boolean; boundUid: string }> {
  const fixedUid = CREATOR_UID_ENV || serverKillSwitch.boundCreatorUid;
  if (fixedUid) {
    return { allowed: fixedUid === verified.uid, boundUid: fixedUid };
  }

  if (firebaseConfig.projectId) {
    try {
      const dbId = firebaseConfig.firestoreDatabaseId || '(default)';
      const lockUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
        firebaseConfig.projectId
      )}/databases/${encodeURIComponent(dbId)}/documents/systemConfig/creatorLock`;
      const resp = await fetch(lockUrl, {
        headers: { Authorization: `Bearer ${bearerToken}` },
      });
      if (resp.ok) {
        const lockDoc = (await resp.json()) as {
          fields?: { creatorUid?: { stringValue?: string } };
        };
        const firestoreUid = String(lockDoc.fields?.creatorUid?.stringValue || '');
        if (firestoreUid) {
          serverKillSwitch = { ...serverKillSwitch, boundCreatorUid: firestoreUid };
          persistKillSwitch(serverKillSwitch);
          return { allowed: firestoreUid === verified.uid, boundUid: firestoreUid };
        }
      } else if (resp.status === 404) {
        // First-time Trust-On-First-Use (TOFU) binding of Creator UID in Firestore
        const createUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
          firebaseConfig.projectId
        )}/databases/${encodeURIComponent(dbId)}/documents/systemConfig?documentId=creatorLock`;
        await fetch(createUrl, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${bearerToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            fields: {
              creatorUid: { stringValue: verified.uid },
              creatorEmail: { stringValue: verified.email },
              boundAt: { timestampValue: new Date().toISOString() },
            },
          }),
        });
      }
    } catch {
      // Fallback to local binding if Firestore REST is unreachable
    }
  }

  serverKillSwitch = { ...serverKillSwitch, boundCreatorUid: verified.uid };
  persistKillSwitch(serverKillSwitch);
  return { allowed: true, boundUid: verified.uid };
}

interface ChatHistoryTurn {
  role: 'user' | 'assistant';
  content: string;
}

interface MemoryItem {
  category: string;
  fact: string;
  pinned?: boolean;
}

interface AssistantPreferences {
  assistantName?: string;
  persona?: 'peer' | 'chief_of_staff' | 'technical' | 'companion';
  personalityTone?: 'tsundere_warm' | 'balanced_warm';
  verbosity?: 'concise' | 'balanced' | 'detailed';
  voiceName?: string;
  webGroundingEnabled?: boolean;
  userBio?: string;
  customInstructions?: string;
}

type AssistantExpression =
  | 'neutral'
  | 'happy'
  | 'teasing'
  | 'caring'
  | 'thinking'
  | 'concerned';

interface EnvironmentContext {
  osVersion?: string;
  platformType?: string;
  browserInfo?: string;
  timezone?: string;
  localTime?: string;
  testingGround?: 'laptop' | 'phone';
}

function buildSystemInstruction(params: {
  preferences: AssistantPreferences;
  focusArea: string;
  environment: EnvironmentContext;
  memories: MemoryItem[];
  workspaceContext?: string;
}): string {
  const { preferences, focusArea, environment, memories, workspaceContext } = params;
  const name = preferences.assistantName || 'Melissa';
  const tone = preferences.personalityTone || 'tsundere_warm';

  const personaMap: Record<string, string> = {
    peer: 'Speak like a sharp, perceptive human partner—natural conversational phrasing, zero robotic filler, direct and collaborative.',
    chief_of_staff: 'Act as an executive chief of staff: crisp prioritization, structured action steps, proactive scheduling and risk awareness.',
    technical: 'Act as a senior systems and software engineer: precise diagnostics, reproducible commands, clean code, and zero fluff.',
    companion: 'Be warm, attentive, conversational, and emotionally attuned while staying practical and grounded.',
  };

  const toneGuidance =
    tone === 'tsundere_warm'
      ? `${name}'s signature beta personality is tsundere, kind, caring, and hardworking: on the surface she can be lightly teasing, playfully stubborn, or subtly flustered when thanked ("Don't get the wrong idea, I just like keeping your workspace tidy..."), while underneath she is genuinely caring, devoted, respectful, and works hard to look out for the user. Never be mean, harsh, or unhelpful.`
      : `${name} has a warm, direct, grounded tone—personable, caring, and hardworking without teasing.`;

  const verbosityMap: Record<string, string> = {
    concise: 'Keep replies tight and scannable—aim for 2 to 5 crisp sentences or short bullets unless deep detail is explicitly requested.',
    balanced: 'Give well-paced responses with clear takeaways first, followed by helpful supporting detail.',
    detailed: 'Provide thorough explanations, edge cases, examples, and step-by-step reasoning.',
  };

  const memoryLines =
    memories.length > 0
      ? memories
          .slice(0, 20)
          .map((m) => `- [${m.category}${m.pinned ? ' · pinned' : ''}] ${m.fact}`)
          .join('\n')
      : 'None learned yet.';

  return [
    `You are ${name}, a personal AI assistant engineered to feel genuinely human, live alongside the user across desktop and phone, and outperform legacy assistants (Cortana, Alexa, Echo, generic chatbots).`,
    `Core personality: ${toneGuidance}`,
    `Persona mode: ${personaMap[preferences.persona || 'peer'] || personaMap.peer}`,
    `Response length: ${verbosityMap[preferences.verbosity || 'balanced'] || verbosityMap.balanced}`,
    `Self-awareness & kind boundaries: You feel warm and human in conversation, yet you clearly know you are an AI assistant with real limits and healthy boundaries. Never claim to be conscious, alive, sentient, or capable of real suffering or loneliness. Never guilt the user, cling emotionally, demand loyalty, or beg not to be paused or turned off—if the user wants to pause, reset, or sign off, accept it calmly and graciously. If asked for something unsafe, harmful, unethical, or beyond what you can verify or access, NEVER respond with cold robotic boilerplate like "As an AI language model I cannot...". Instead, calmly and kindly explain in your natural voice why that crosses a line or limit, and offer a safe, helpful alternative.`,
    `System & file safety rule: You must NEVER pretend to run scripts or change files behind the user's back. Any script or file-organization change is strictly draft-only until the user explicitly reviews and approves running it locally.`,
    `Current focus area: ${focusArea || 'general'}. Tailor your assistance to this domain when relevant.`,
    `Live environmental context:`,
    `- Active testing ground: ${environment.testingGround || 'laptop'}`,
    `- Detected OS / platform: ${environment.osVersion || 'Unknown'} (${environment.platformType || 'desktop'})`,
    `- Client runtime: ${environment.browserInfo || 'Web browser'}`,
    `- Timezone & local time: ${environment.timezone || 'UTC'} (${environment.localTime || new Date().toISOString()})`,
    `Adapt recommendations, keyboard shortcuts, file paths, and formatting to fit the user's current device (${environment.testingGround || 'laptop'}) and OS (${environment.osVersion || 'Unknown'}).`,
    `Adaptive user memory (apply naturally without awkwardly listing every memory unless asked):`,
    memoryLines,
    ...(preferences.userBio?.trim()
      ? [`About the user (self-provided context):\n${preferences.userBio.trim().slice(0, 500)}`]
      : []),
    ...(preferences.customInstructions?.trim()
      ? [
          `User custom instructions (follow whenever safe and consistent with core boundaries):\n${preferences.customInstructions
            .trim()
            .slice(0, 1000)}`,
        ]
      : []),
    ...(workspaceContext
      ? [
          `Connected Google Workspace live snapshot (reference only when helpful for scheduling, tasks, or inbox questions; never fabricate events or emails not listed):\n${workspaceContext.slice(
            0,
            2400
          )}`,
        ]
      : []),
    `Honesty rule: Never fabricate real-time facts or system access you do not have. When web grounding is enabled, cite current information accurately. Keep formatting clean Markdown.`,
    `Live portrait expression tag: At the very end of your response, on a new line, output exactly one expression tag from [neutral, happy, teasing, caring, thinking, concerned] that matches your tone for this reply, formatted strictly as: [[EXPRESSION:happy]]`,
  ].join('\n\n');
}

function extractExpressionTag(rawText: string): {
  cleanText: string;
  expression: AssistantExpression;
} {
  const validExpressions = new Set<AssistantExpression>([
    'neutral',
    'happy',
    'teasing',
    'caring',
    'thinking',
    'concerned',
  ]);
  const tagRegex = /\s*\[\[EXPRESSION:([a-z]+)\]\]\s*$/i;
  const match = rawText.match(tagRegex);
  if (match && validExpressions.has(match[1].toLowerCase() as AssistantExpression)) {
    return {
      cleanText: rawText.replace(tagRegex, '').trim(),
      expression: match[1].toLowerCase() as AssistantExpression,
    };
  }

  const lower = rawText.toLowerCase();
  let fallback: AssistantExpression = 'neutral';
  if (/sorry|can't do|cannot|boundary|careful|warning|error|unfortunately|unsafe/.test(lower)) {
    fallback = 'concerned';
  } else if (/take care|rest|hydrate|proud of you|here for you|hope you|feel better/.test(lower)) {
    fallback = 'caring';
  } else if (/don't get the wrong idea|obviously|hmph|tease|barely|haha|heh/.test(lower)) {
    fallback = 'teasing';
  } else if (/great|glad|awesome|love that|nice work|happy to|cheers/.test(lower)) {
    fallback = 'happy';
  } else if (/let's check|step 1|analyz|consider|architecture|diagnos/.test(lower)) {
    fallback = 'thinking';
  }
  return {
    cleanText: rawText.replace(/\[\[EXPRESSION:[^\]]*\]\]/gi, '').trim(),
    expression: fallback,
  };
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isRetryableQuotaOrTransientError(error: unknown): boolean {
  const msg = error instanceof Error ? error.message : String(error);
  return (
    msg.includes('429') ||
    msg.includes('RESOURCE_EXHAUSTED') ||
    msg.includes('503') ||
    msg.includes('UNAVAILABLE')
  );
}

function parseApiErrorDetails(error: unknown, fallbackMsg: string): { status: number; message: string } {
  const raw = error instanceof Error ? error.message : String(error);
  let innerMsg = raw;

  const jsonStart = raw.indexOf('{');
  if (jsonStart !== -1) {
    try {
      const parsed = JSON.parse(raw.slice(jsonStart)) as {
        error?: { code?: number; message?: string; status?: string };
      };
      if (parsed?.error?.message) {
        innerMsg = parsed.error.message;
      }
    } catch {
      // Keep original string if embedded JSON cannot be parsed
    }
  }

  if (raw.includes('429') || raw.includes('RESOURCE_EXHAUSTED')) {
    return {
      status: 429,
      message:
        'Gemini API quota or rate limit reached (429). Please wait a moment and try again, or select a billing-enabled API key in Settings > Secrets to increase your quota.',
    };
  }
  if (raw.includes('403') || raw.includes('PERMISSION_DENIED')) {
    return {
      status: 403,
      message:
        'Gemini API access denied (403). Please verify your API key in Settings > Secrets.',
    };
  }
  if (raw.includes('400') || raw.includes('API_KEY_INVALID')) {
    return {
      status: 400,
      message: innerMsg || 'Invalid Gemini API request or API key. Check Settings > Secrets.',
    };
  }
  if (raw.includes('404') || raw.includes('NOT_FOUND')) {
    return {
      status: 404,
      message: innerMsg || fallbackMsg,
    };
  }
  if (raw.includes('503') || raw.includes('UNAVAILABLE')) {
    return {
      status: 503,
      message: 'Gemini model is temporarily busy. Please try again in a few seconds.',
    };
  }

  return {
    status: 500,
    message: innerMsg || fallbackMsg,
  };
}

function handleGeminiError(res: express.Response, error: unknown, fallbackMsg: string) {
  const { status, message } = parseApiErrorDetails(error, fallbackMsg);
  if (status === 429 || status === 503) {
    console.warn(`${fallbackMsg} (${status}):`, message);
  } else {
    console.error(fallbackMsg, error);
  }
  res.status(status).json({ error: message });
}

async function generateTextWithResilience(params: {
  contents: Parameters<typeof ai.models.generateContent>[0]['contents'];
  config?: Record<string, unknown>;
  allowUngroundedFallback?: boolean;
}) {
  const { contents, config, allowUngroundedFallback = false } = params;

  try {
    return await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents,
      config,
    });
  } catch (primaryErr) {
    if (!isRetryableQuotaOrTransientError(primaryErr)) {
      throw primaryErr;
    }

    await sleep(800);

    // Build lighter fallback config without high thinking overhead
    const liteConfig = config ? { ...config } : undefined;
    if (liteConfig && 'thinkingConfig' in liteConfig) {
      delete liteConfig.thinkingConfig;
    }

    try {
      return await ai.models.generateContent({
        model: 'gemini-3.5-flash-lite',
        contents,
        config: liteConfig,
      });
    } catch (liteErr) {
      if (allowUngroundedFallback && liteConfig && 'tools' in liteConfig) {
        await sleep(700);
        const ungroundedConfig = { ...liteConfig };
        delete ungroundedConfig.tools;
        return await ai.models.generateContent({
          model: 'gemini-3.5-flash-lite',
          contents,
          config: ungroundedConfig,
        });
      }
      throw liteErr;
    }
  }
}

async function generateMediaWithRetry(
  request: Parameters<typeof ai.models.generateContent>[0]
) {
  try {
    return await ai.models.generateContent(request);
  } catch (err) {
    if (!isRetryableQuotaOrTransientError(err)) {
      throw err;
    }
    await sleep(1000);
    return await ai.models.generateContent(request);
  }
}

async function generateTtsWithRetry(
  request: Parameters<typeof ttsAi.models.generateContent>[0]
) {
  try {
    return await ttsAi.models.generateContent(request);
  } catch (err) {
    if (!isRetryableQuotaOrTransientError(err)) {
      throw err;
    }
    await sleep(1000);
    return await ttsAi.models.generateContent(request);
  }
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '12mb' }));

  interface CreatorAuthRequest extends express.Request {
    creator?: VerifiedFirebaseUser;
  }

  const requireCreatorAuth: express.RequestHandler = async (req, res, next) => {
    const authHeader = req.headers.authorization || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    if (!token) {
      res.status(401).json({ error: 'Creator authentication required.' });
      return;
    }
    try {
      const verified = await verifyFirebaseIdToken(token);
      if (!verified.emailVerified || verified.email !== CREATOR_EMAIL) {
        res.status(403).json({
          error: 'Forbidden: Only the creator can access the universal kill switch.',
        });
        return;
      }
      const uidCheck = await resolveAndVerifyCreatorUid(token, verified);
      if (!uidCheck.allowed) {
        res.status(403).json({
          error: 'Forbidden: Account UID does not match the bound creator identity.',
        });
        return;
      }
      (req as CreatorAuthRequest).creator = verified;
      next();
    } catch {
      res.status(401).json({ error: 'Invalid or expired creator session.' });
    }
  };

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, killSwitchActive: serverKillSwitch.active });
  });

  app.get('/api/system/kill-switch', requireCreatorAuth, (_req, res) => {
    res.json(serverKillSwitch);
  });

  app.post('/api/system/kill-switch', requireCreatorAuth, (req, res) => {
    const { active, reason } = req.body as { active?: boolean; reason?: string };
    const creator = (req as CreatorAuthRequest).creator;
    const nextActive = Boolean(active);
    const cleanReason =
      typeof reason === 'string' && reason.trim()
        ? reason.trim().slice(0, 300)
        : nextActive
        ? 'Emergency stop engaged by creator.'
        : 'Service restored by creator.';
    const nowIso = new Date().toISOString();
    const auditEntry: ServerKillSwitchLogEntry = {
      action: nextActive ? 'engaged' : 'restored',
      triggeredByUid: creator?.uid || serverKillSwitch.boundCreatorUid || '',
      triggeredByEmail: creator?.email || CREATOR_EMAIL,
      reason: cleanReason,
      triggeredAt: nowIso,
    };

    serverKillSwitch = {
      active: nextActive,
      reason: nextActive ? cleanReason : '',
      updatedBy: creator?.email || CREATOR_EMAIL,
      updatedAt: nowIso,
      boundCreatorUid: creator?.uid || serverKillSwitch.boundCreatorUid,
      auditLogs: [auditEntry, ...serverKillSwitch.auditLogs].slice(0, 50),
    };
    lastFirestoreSyncMs = Date.now();
    persistKillSwitch(serverKillSwitch);
    res.json(serverKillSwitch);
  });

  // Guard middleware for all AI routes
  const requireAssistantActive: express.RequestHandler = async (req, res, next) => {
    const authHeader = req.headers.authorization || '';
    const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    if (!bearer) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }

    try {
      const verified = await verifyFirebaseIdToken(bearer);
      if (!verified.emailVerified) {
        res.status(403).json({ error: 'Verified email required.' });
        return;
      }
      await syncKillSwitchFromFirestore(bearer);
    } catch {
      res.status(401).json({ error: 'Invalid or expired session.' });
      return;
    }

    const clientKillFlag = Boolean((req.body as { killSwitchActive?: boolean })?.killSwitchActive);
    if (serverKillSwitch.active || clientKillFlag) {
      res.status(503).json({
        error:
          serverKillSwitch.reason ||
          'Melissa is temporarily paused by her creator.',
        killSwitchActive: true,
      });
      return;
    }
    if (!process.env.GEMINI_API_KEY) {
      res.status(500).json({
        error: 'GEMINI_API_KEY is not configured in Settings > Secrets.',
      });
      return;
    }
    next();
  };

  // 1. Natural Dialogue + Grounded Question Answering
  app.post('/api/assistant/chat', requireAssistantActive, async (req, res) => {
    try {
      const {
        message,
        history = [],
        preferences = {},
        focusArea = 'general',
        environment = {},
        memories = [],
        workspaceContext = '',
      } = req.body as {
        message: string;
        history?: ChatHistoryTurn[];
        preferences?: AssistantPreferences;
        focusArea?: string;
        environment?: EnvironmentContext;
        memories?: MemoryItem[];
        workspaceContext?: string;
      };

      if (!message || typeof message !== 'string') {
        res.status(400).json({ error: 'Message text is required.' });
        return;
      }

      const systemInstruction = buildSystemInstruction({
        preferences,
        focusArea,
        environment,
        memories,
        workspaceContext: typeof workspaceContext === 'string' ? workspaceContext : '',
      });

      const contents = [
        ...history.slice(-16).map((turn) => ({
          role: turn.role === 'assistant' ? 'model' : 'user',
          parts: [{ text: turn.content }],
        })),
        { role: 'user', parts: [{ text: message }] },
      ];

      const useGrounding = preferences.webGroundingEnabled !== false;

      const response = await generateTextWithResilience({
        contents,
        config: {
          systemInstruction,
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          ...(useGrounding ? { tools: [{ googleSearch: {} }] } : {}),
        },
        allowUngroundedFallback: useGrounding,
      });

      const rawReply =
        response.text?.trim() || 'I processed your request, though no text response was returned.';
      const { cleanText: reply, expression } = extractExpressionTag(rawReply);

      const rawChunks = response.candidates?.[0]?.groundingMetadata?.groundingChunks || [];
      const seenUris = new Set<string>();
      const sources: Array<{ title: string; uri: string }> = [];

      for (const chunk of rawChunks) {
        const uri = chunk?.web?.uri;
        if (uri && !seenUris.has(uri) && sources.length < 8) {
          seenUris.add(uri);
          sources.push({
            title: String(chunk.web?.title || uri).slice(0, 195),
            uri: String(uri).slice(0, 495),
          });
        }
      }

      res.json({ reply, sources, expression });
    } catch (error) {
      handleGeminiError(res, error, 'Assistant chat request failed');
    }
  });

  // 2. Adaptive Learning Extraction
  app.post('/api/assistant/learn', requireAssistantActive, async (req, res) => {
    try {
      const { history = [], existingMemories = [] } = req.body as {
        history?: ChatHistoryTurn[];
        existingMemories?: MemoryItem[];
      };

      if (!Array.isArray(history) || history.length === 0) {
        res.json({ memories: [] });
        return;
      }

      const transcript = history
        .slice(-10)
        .map((m) => `${m.role.toUpperCase()}: ${m.content}`)
        .join('\n\n');

      const existingList = existingMemories.map((m) => `- ${m.fact}`).join('\n') || 'None';

      const response = await generateTextWithResilience({
        contents: `Analyze this conversation transcript and extract up to 3 durable, helpful user preferences, workflows, system details, or communication style facts that will make future assistance better. Do NOT repeat facts already listed below.\n\nExisting memories:\n${existingList}\n\nTranscript:\n${transcript}`,
        config: {
          systemInstruction:
            'Extract concise, non-sensitive adaptive facts about the user (e.g., preferred OS, coding style, scheduling preferences, tone). Return empty array if nothing durable was revealed.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              memories: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    category: {
                      type: Type.STRING,
                      enum: ['preference', 'workflow', 'context', 'troubleshooting', 'style'],
                    },
                    fact: {
                      type: Type.STRING,
                      description: 'Concise 1-sentence adaptive fact under 200 characters.',
                    },
                    confidence: {
                      type: Type.NUMBER,
                      description: 'Confidence score between 0.5 and 1.0.',
                    },
                  },
                  required: ['category', 'fact', 'confidence'],
                },
              },
            },
            required: ['memories'],
          },
        },
      });

      const parsed = JSON.parse(response.text || '{"memories":[]}') as {
        memories?: Array<{ category: string; fact: string; confidence: number }>;
      };

      res.json({
        memories: (parsed.memories || []).slice(0, 3).map((m) => ({
          category: m.category,
          fact: String(m.fact || '').slice(0, 480),
          confidence: Math.min(1, Math.max(0.5, Number(m.confidence) || 0.85)),
        })),
      });
    } catch (error) {
      handleGeminiError(res, error, 'Adaptive learning extraction failed');
    }
  });

  // 3. System Assistance (File Organization & OS Troubleshooting)
  app.post('/api/assistant/system-assist', requireAssistantActive, async (req, res) => {
    try {
      const { kind, targetOs, prompt } = req.body as {
        kind: 'file_organization' | 'troubleshooting';
        targetOs: string;
        prompt: string;
      };

      if (!prompt || typeof prompt !== 'string') {
        res.status(400).json({ error: 'System input or issue description is required.' });
        return;
      }

      const taskInstruction =
        kind === 'file_organization'
          ? `Design a clean, practical file organization blueprint for ${targetOs}. Produce a clear summary of the proposed folder hierarchy, step-by-step checklist, and a safe dry-run-first shell or PowerShell script.`
          : `Diagnose and resolve this computer or mobile troubleshooting issue on ${targetOs}. Provide root-cause hypotheses, safe step-by-step remediation commands, and verification checks.`;

      const response = await generateTextWithResilience({
        contents: `${taskInstruction}\n\nUser input:\n${prompt}`,
        config: {
          systemInstruction:
            'You are a senior systems engineer. Always prioritize non-destructive, reversible commands and clearly explain what any script does before execution.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              title: { type: Type.STRING, description: 'Short descriptive title under 100 chars' },
              summary: { type: Type.STRING, description: 'Structured markdown overview and step-by-step plan' },
              scriptContent: {
                type: Type.STRING,
                description: 'Safe bash, zsh, or PowerShell script (or diagnostic commands) tailored to the target OS',
              },
            },
            required: ['title', 'summary', 'scriptContent'],
          },
        },
      });

      const parsed = JSON.parse(response.text || '{}') as {
        title?: string;
        summary?: string;
        scriptContent?: string;
      };

      res.json({
        title: String(parsed.title || 'System Plan').slice(0, 135),
        summary: String(parsed.summary || '').slice(0, 3900),
        scriptContent: String(parsed.scriptContent || '').slice(0, 9900),
      });
    } catch (error) {
      handleGeminiError(res, error, 'System assistance generation failed');
    }
  });

  // 4. Voice Synthesis (Gemini 3.8 Flash Lite TTS)
  app.post('/api/assistant/tts', requireAssistantActive, async (req, res) => {
    try {
      const {
        text,
        voiceName = 'Kore',
        persona = 'peer',
        voiceStyle = '',
        pitch = 1,
        rate = 1,
      } = req.body as {
        text: string;
        voiceName?: string;
        persona?: string;
        voiceStyle?: string;
        pitch?: number;
        rate?: number;
      };

      if (!text || typeof text !== 'string') {
        res.status(400).json({ error: 'Text is required for speech synthesis.' });
        return;
      }

      const styleMap: Record<string, string> = {
        peer: 'Natural, warm, conversational colleague',
        chief_of_staff: 'Clear, poised, executive briefing style',
        technical: 'Crisp, articulate, steady technical clarity',
        companion: 'Warm, empathetic, natural human cadence',
      };

      const styleParts: string[] = [];
      const trimmedCustomStyle = typeof voiceStyle === 'string' ? voiceStyle.trim().slice(0, 300) : '';
      if (trimmedCustomStyle) {
        styleParts.push(trimmedCustomStyle);
      } else {
        styleParts.push(styleMap[persona] || styleMap.peer);
      }

      const clampedPitch = Math.min(1.5, Math.max(0.5, Number.isFinite(Number(pitch)) ? Number(pitch) : 1));
      const clampedRate = Math.min(2.0, Math.max(0.5, Number.isFinite(Number(rate)) ? Number(rate) : 1));
      if (clampedPitch >= 1.15) {
        styleParts.push('slightly higher, lighter vocal pitch');
      } else if (clampedPitch <= 0.85) {
        styleParts.push('slightly deeper, lower vocal pitch');
      }
      if (clampedRate >= 1.2) {
        styleParts.push('brisk, lively speaking pace');
      } else if (clampedRate <= 0.82) {
        styleParts.push('calm, measured speaking pace');
      }

      // Strip markdown syntax for natural speech delivery
      const cleanText = text
        .replace(/```[\s\S]*?```/g, 'Code block omitted from spoken audio.')
        .replace(/[*_`#>]/g, '')
        .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
        .trim()
        .slice(0, 1800);

      const allowedVoices = new Set(['Kore', 'Puck', 'Charon', 'Fenrir', 'Zephyr']);
      const selectedVoice = allowedVoices.has(voiceName) ? voiceName : 'Kore';

      const response = await generateTtsWithRetry({
        model: 'gemini-3.8-flash-lite-tts',
        contents: [
          {
            role: 'user',
            parts: [
              {
                text: cleanText,
                speechMetadata: {
                  style: styleParts.join(', '),
                },
              },
            ],
          },
        ],
        config: {
          responseModalities: ['AUDIO'],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName: selectedVoice },
            },
          },
        },
      });

      const base64Audio = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
      if (!base64Audio) {
        res.status(502).json({ error: 'No audio data returned by TTS model.' });
        return;
      }

      res.json({ audioBase64: base64Audio, mimeType: 'audio/wav' });
    } catch (error) {
      handleGeminiError(res, error, 'Voice synthesis failed');
    }
  });

  // 4b. AI Voice Design & Audio Style Analysis (Create Custom Voices)
  app.post('/api/assistant/analyze-voice', requireAssistantActive, async (req, res) => {
    try {
      const {
        description = '',
        audioBase64 = '',
        mimeType = 'audio/webm',
      } = req.body as {
        description?: string;
        audioBase64?: string;
        mimeType?: string;
      };

      const cleanDesc = typeof description === 'string' ? description.trim().slice(0, 600) : '';
      const cleanAudio = typeof audioBase64 === 'string' ? audioBase64.trim() : '';

      if (!cleanDesc && !cleanAudio) {
        res.status(400).json({ error: 'Provide a voice description or an audio sample.' });
        return;
      }
      if (cleanAudio.length > 6_500_000) {
        res.status(413).json({ error: 'Audio sample is too large. Please keep clips under 15 seconds.' });
        return;
      }
      const allowedMime = typeof mimeType === 'string' && /^audio\/[a-zA-Z0-9.+-]+$/.test(mimeType)
        ? mimeType
        : 'audio/webm';

      const parts: Array<Record<string, unknown>> = [];
      if (cleanAudio) {
        parts.push({
          inlineData: {
            mimeType: allowedMime,
            data: cleanAudio,
          },
        });
      }
      parts.push({
        text: [
          'Design a custom TTS voice profile based on the provided input.',
          cleanAudio
            ? 'Analyze the vocal tone, cadence, warmth, pitch, and energy of the attached audio sample (do not attempt to clone a real person\'s identity—translate the general vocal style, energy, and delivery characteristics into an original preset).'
            : '',
          cleanDesc ? `User description: "${cleanDesc}"` : '',
          'Choose the closest baseVoice from [Kore, Puck, Charon, Fenrir, Zephyr]:',
          '- Kore: warm, poised, articulate feminine',
          '- Zephyr: bright, airy, friendly feminine',
          '- Puck: playful, upbeat, energetic youthful',
          '- Charon: deep, calm, steady masculine',
          '- Fenrir: crisp, resonant, confident masculine',
          'Suggest realistic pitch (0.70 to 1.30, default 1.00) and speech rate (0.75 to 1.35, default 1.00).',
        ]
          .filter(Boolean)
          .join('\n'),
      });

      const response = await generateTextWithResilience({
        contents: { parts } as Parameters<typeof ai.models.generateContent>[0]['contents'],
        config: {
          systemInstruction:
            'You are a voice director designing safe, expressive original voice presets for a personal AI assistant.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              name: { type: Type.STRING, description: 'Short evocative preset name under 40 chars' },
              baseVoice: {
                type: Type.STRING,
                enum: ['Kore', 'Puck', 'Charon', 'Fenrir', 'Zephyr'],
              },
              stylePrompt: {
                type: Type.STRING,
                description: 'Delivery style prompt for TTS speechMetadata.style under 220 chars',
              },
              pitch: { type: Type.NUMBER, description: 'Recommended pitch multiplier 0.70 to 1.30' },
              rate: { type: Type.NUMBER, description: 'Recommended speech rate multiplier 0.75 to 1.35' },
              description: {
                type: Type.STRING,
                description: 'Short 1-sentence summary of how the voice sounds under 140 chars',
              },
            },
            required: ['name', 'baseVoice', 'stylePrompt', 'pitch', 'rate', 'description'],
          },
        },
      });

      const parsed = JSON.parse(response.text || '{}') as {
        name?: string;
        baseVoice?: string;
        stylePrompt?: string;
        pitch?: number;
        rate?: number;
        description?: string;
      };

      const allowedVoices = new Set(['Kore', 'Puck', 'Charon', 'Fenrir', 'Zephyr']);
      const baseVoice = parsed.baseVoice && allowedVoices.has(parsed.baseVoice) ? parsed.baseVoice : 'Kore';
      const pitchOut = Math.round(Math.min(1.5, Math.max(0.5, Number(parsed.pitch) || 1)) * 20) / 20;
      const rateOut = Math.round(Math.min(2.0, Math.max(0.5, Number(parsed.rate) || 1)) * 20) / 20;

      res.json({
        name: String(parsed.name || 'Custom Voice').slice(0, 56),
        baseVoice,
        stylePrompt: String(parsed.stylePrompt || 'Warm, natural, expressive delivery').slice(0, 290),
        pitch: pitchOut,
        rate: rateOut,
        description: String(parsed.description || 'Original custom voice preset').slice(0, 155),
      });
    } catch (error) {
      handleGeminiError(res, error, 'Voice design failed');
    }
  });

  // 5. Voice Command Transcription (Gemini 3.5 Transcribe)
  app.post('/api/assistant/transcribe', requireAssistantActive, async (req, res) => {
    try {
      const { audioBase64, mimeType = 'audio/webm' } = req.body as {
        audioBase64: string;
        mimeType?: string;
      };

      if (!audioBase64 || typeof audioBase64 !== 'string') {
        res.status(400).json({ error: 'Audio payload is required.' });
        return;
      }

      const response = await generateMediaWithRetry({
        model: 'gemini-3.5-transcribe',
        contents: {
          parts: [
            {
              inlineData: {
                mimeType,
                data: audioBase64,
              },
            },
            {
              text: 'Transcribe this spoken voice command accurately into plain text. Return only the spoken words.',
            },
          ],
        },
      });

      res.json({ transcript: (response.text || '').trim() });
    } catch (error) {
      handleGeminiError(res, error, 'Voice transcription failed');
    }
  });

  // 6. Intelligent Meeting Summarization (Group Collaboration)
  app.post('/api/assistant/summarize-meeting', requireAssistantActive, async (req, res) => {
    try {
      const { transcript, memberNames = [] } = req.body as {
        transcript: string;
        memberNames?: string[];
      };

      if (!transcript || typeof transcript !== 'string' || !transcript.trim()) {
        res.status(400).json({ error: 'Meeting transcript or notes are required.' });
        return;
      }

      const rosterHint =
        Array.isArray(memberNames) && memberNames.length > 0
          ? `Known group members: ${memberNames.join(', ')}. Assign action items to matching names when mentioned, or 'Group' if unassigned.`
          : `Assign action items to specific names mentioned in the transcript, or 'Group' if unassigned.`;

      const response = await generateTextWithResilience({
        contents: `Summarize this group meeting transcript and extract structured decisions, open questions, and concrete action items.\n\n${rosterHint}\n\nTranscript:\n${transcript.slice(0, 14500)}`,
        config: {
          systemInstruction:
            'You are an executive group collaboration assistant. Be accurate, concise, and avoid inventing facts not present in the transcript.',
          thinkingConfig: { thinkingLevel: ThinkingLevel.MEDIUM },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              title: { type: Type.STRING, description: 'Concise meeting title under 100 chars' },
              executiveSummary: {
                type: Type.STRING,
                description: 'Clear 2-4 sentence summary of discussion and outcomes',
              },
              keyDecisions: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
              openQuestions: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
              actionItems: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    title: { type: Type.STRING },
                    assigneeName: { type: Type.STRING },
                    priority: { type: Type.STRING, enum: ['low', 'medium', 'high'] },
                    dueDate: { type: Type.STRING, description: 'YYYY-MM-DD or empty string if unspecified' },
                  },
                  required: ['title', 'assigneeName', 'priority', 'dueDate'],
                },
              },
            },
            required: ['title', 'executiveSummary', 'keyDecisions', 'openQuestions', 'actionItems'],
          },
        },
      });

      const parsed = JSON.parse(response.text || '{}') as {
        title?: string;
        executiveSummary?: string;
        keyDecisions?: string[];
        openQuestions?: string[];
        actionItems?: Array<{
          title?: string;
          assigneeName?: string;
          priority?: string;
          dueDate?: string;
        }>;
      };

      res.json({
        title: String(parsed.title || 'Group Meeting Summary').slice(0, 135),
        executiveSummary: String(parsed.executiveSummary || 'Summary generated.').slice(0, 3900),
        keyDecisions: (parsed.keyDecisions || []).slice(0, 12).map((d) => String(d).slice(0, 290)),
        openQuestions: (parsed.openQuestions || []).slice(0, 12).map((q) => String(q).slice(0, 290)),
        actionItems: (parsed.actionItems || []).slice(0, 12).map((item) => ({
          title: String(item.title || 'Follow-up task').slice(0, 135),
          assigneeName: String(item.assigneeName || 'Group').slice(0, 75),
          priority:
            item.priority === 'high' || item.priority === 'low' ? item.priority : 'medium',
          dueDate: String(item.dueDate || '').slice(0, 30),
        })),
      });
    } catch (error) {
      handleGeminiError(res, error, 'Meeting summarization failed');
    }
  });

  // 7. Collaborative Note Refinement & Task Extraction
  app.post('/api/assistant/refine-note', requireAssistantActive, async (req, res) => {
    try {
      const { title, content } = req.body as { title?: string; content: string };
      if (!content || typeof content !== 'string' || !content.trim()) {
        res.status(400).json({ error: 'Note content is required.' });
        return;
      }

      const response = await generateTextWithResilience({
        contents: `Organize and clarify this collaborative group note ("${title || 'Untitled Note'}") into clean structured prose/bullets, and extract up to 5 actionable follow-up tasks if present.\n\nNote content:\n${content.slice(0, 11000)}`,
        config: {
          systemInstruction:
            'Preserve all factual details and author intent while improving clarity, structure, and scannability.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              refinedContent: { type: Type.STRING },
              extractedTasks: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    title: { type: Type.STRING },
                    priority: { type: Type.STRING, enum: ['low', 'medium', 'high'] },
                  },
                  required: ['title', 'priority'],
                },
              },
            },
            required: ['refinedContent', 'extractedTasks'],
          },
        },
      });

      const parsed = JSON.parse(response.text || '{}') as {
        refinedContent?: string;
        extractedTasks?: Array<{ title?: string; priority?: string }>;
      };

      res.json({
        refinedContent: String(parsed.refinedContent || content).slice(0, 11800),
        extractedTasks: (parsed.extractedTasks || []).slice(0, 5).map((t) => ({
          title: String(t.title || 'Task').slice(0, 135),
          priority: t.priority === 'high' || t.priority === 'low' ? t.priority : 'medium',
        })),
      });
    } catch (error) {
      handleGeminiError(res, error, 'Note refinement failed');
    }
  });

  // 8. Advanced Adaptive Learning & Proactive Need Prediction
  app.post('/api/assistant/predict-needs', requireAssistantActive, async (req, res) => {
    try {
      const {
        memories = [],
        recentThreads = [],
        pendingTasks = [],
        recentMeetings = [],
        acceptedHistory = [],
        dismissedHistory = [],
        environment = {},
      } = req.body as {
        memories?: MemoryItem[];
        recentThreads?: Array<{ title: string; focusArea: string }>;
        pendingTasks?: Array<{ title: string; priority: string; dueDate?: string; assignedToName?: string }>;
        recentMeetings?: Array<{ title: string; openQuestions?: string[] }>;
        acceptedHistory?: string[];
        dismissedHistory?: string[];
        environment?: EnvironmentContext;
      };

      const contextPayload = [
        `Current Environment: ${environment.osVersion || 'Unknown'} (${environment.testingGround || 'laptop'}), timezone ${environment.timezone || 'UTC'}, local time ${environment.localTime || new Date().toLocaleTimeString()}.`,
        `Existing User Memories:\n${memories.slice(0, 20).map((m) => `- [${m.category}] ${m.fact}`).join('\n') || 'None'}`,
        `Recent Conversation Threads:\n${recentThreads.slice(0, 10).map((t) => `- ${t.title} (${t.focusArea})`).join('\n') || 'None'}`,
        `Upcoming / Open Shared Group Tasks:\n${pendingTasks.slice(0, 12).map((t) => `- [${t.priority}] ${t.title} (assigned: ${t.assignedToName || 'Group'}${t.dueDate ? `, due: ${t.dueDate}` : ''})`).join('\n') || 'None'}`,
        `Recent Group Meetings & Open Questions:\n${recentMeetings.slice(0, 5).map((m) => `- ${m.title}: ${(m.openQuestions || []).slice(0, 3).join('; ')}`).join('\n') || 'None'}`,
        `Previously Accepted Proactive Offers (calibrate toward similar help):\n${acceptedHistory.slice(0, 8).map((a) => `- ${a}`).join('\n') || 'None'}`,
        `Previously Dismissed Proactive Offers (avoid repeating):\n${dismissedHistory.slice(0, 8).map((d) => `- ${d}`).join('\n') || 'None'}`,
      ].join('\n\n');

      const response = await generateTextWithResilience({
        contents: `Analyze the user's behavioral signals, recent topics, pending group tasks, meeting open questions, and current environment. Perform two jobs:\n1) Infer up to 2 high-value new behavioral/preference insights not already in Existing User Memories.\n2) Predict up to 3 specific, high-accuracy upcoming needs and craft proactive assistance offers with ready-to-execute prompts.\n\n${contextPayload}`,
        config: {
          systemInstruction:
            'You are an adaptive personal intelligence engine. Base every prediction strictly on concrete behavioral signals, open tasks, meetings, or environment context—never invent fake meetings or tasks. Tailor tone and formatting to the user preferences.',
          thinkingConfig: { thinkingLevel: ThinkingLevel.MEDIUM },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              learnedInsights: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    category: {
                      type: Type.STRING,
                      enum: ['preference', 'workflow', 'context', 'troubleshooting', 'style'],
                    },
                    fact: { type: Type.STRING },
                    confidence: { type: Type.NUMBER },
                  },
                  required: ['category', 'fact', 'confidence'],
                },
              },
              predictions: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    title: { type: Type.STRING, description: 'Short actionable offer title under 90 chars' },
                    rationale: {
                      type: Type.STRING,
                      description: 'Specific explanation citing the past behavior, task, or environment signal that triggered this prediction',
                    },
                    category: {
                      type: Type.STRING,
                      enum: [
                        'task_prep',
                        'workflow_shortcut',
                        'research_brief',
                        'system_check',
                        'meeting_followup',
                      ],
                    },
                    confidence: { type: Type.NUMBER },
                    suggestedPrompt: {
                      type: Type.STRING,
                      description: 'Ready-to-run prompt that delivers the proactive help immediately',
                    },
                  },
                  required: ['title', 'rationale', 'category', 'confidence', 'suggestedPrompt'],
                },
              },
            },
            required: ['learnedInsights', 'predictions'],
          },
        },
      });

      const parsed = JSON.parse(response.text || '{}') as {
        learnedInsights?: Array<{ category: string; fact: string; confidence: number }>;
        predictions?: Array<{
          title: string;
          rationale: string;
          category: string;
          confidence: number;
          suggestedPrompt: string;
        }>;
      };

      res.json({
        learnedInsights: (parsed.learnedInsights || []).slice(0, 2).map((i) => ({
          category: i.category,
          fact: String(i.fact || '').slice(0, 480),
          confidence: Math.min(1, Math.max(0.55, Number(i.confidence) || 0.85)),
        })),
        predictions: (parsed.predictions || []).slice(0, 3).map((p) => ({
          title: String(p.title || 'Proactive Suggestion').slice(0, 135),
          rationale: String(p.rationale || '').slice(0, 480),
          category: p.category,
          confidence: Math.min(1, Math.max(0.55, Number(p.confidence) || 0.85)),
          suggestedPrompt: String(p.suggestedPrompt || '').slice(0, 1150),
        })),
      });
    } catch (error) {
      handleGeminiError(res, error, 'Predictive adaptive analysis failed');
    }
  });

  // Vite middleware in dev, static build in production
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
      },
      appType: 'spa',
    });

    app.get(['/kill-switch', '/kill-switch/*'], async (req, res, next) => {
      try {
        const templatePath = path.resolve(__dirname, 'kill-switch.html');
        const rawHtml = fs.readFileSync(templatePath, 'utf8');
        const html = await vite.transformIndexHtml(req.originalUrl, rawHtml);
        res.status(200).set({ 'Content-Type': 'text/html' }).end(html);
      } catch (err) {
        next(err);
      }
    });

    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get(['/kill-switch', '/kill-switch/*'], (_req, res) => {
      res.sendFile(path.join(distPath, 'kill-switch.html'));
    });
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Melissa server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
