const { app, BrowserWindow, dialog, ipcMain, Menu, session, shell } = require('electron');
const { lookup } = require('node:dns/promises');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { pathToFileURL } = require('node:url');
const { preprocessCourseFolder } = require('./preprocess.cjs');
const { saveBundle } = require('./bundle-store.cjs');
const { mustAskToKeep, freshFolder, startScreen, afterReset, setAside } = require('./saved-setup.cjs');

/** A link of the app and of the exam pages: their windows cannot do it themselves. */
const RESET_URL = 'kibo://reset';
const { startExamServer } = require('./exam-server.cjs');
const { startUpdates } = require('./updates.cjs');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.ico': 'image/x-icon',
};

const SKILL_TARGETS = {
  agents: {
    id: 'agents',
    label: 'Antigravity / .agents tools',
    relPath: '.agents/skills/kibo',
  },
  claude: {
    id: 'claude',
    label: 'Claude Code',
    relPath: '.claude/skills/kibo',
  },
  codex: {
    id: 'codex',
    label: 'Codex CLI',
    relPath: '.codex/skills/kibo',
  },
};

const COURSE_COLORS = [
  ['var(--course-1)', 'var(--course-1-soft)'],
  ['var(--course-2)', 'var(--course-2-soft)'],
  ['var(--course-3)', 'var(--course-3-soft)'],
  ['var(--course-4)', 'var(--course-4-soft)'],
  ['var(--course-5)', 'var(--course-5-soft)'],
  ['var(--course-6)', 'var(--course-6-soft)'],
];

const VALID_PRESETS = new Set(['blocus', 'early', 'semester']);

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
const SLUG_RE = /^[a-z0-9-]+$/;
const DEFAULT_SERVER_PORT = 47321;
const IS_SMOKE_TEST = process.argv.includes('--smoke-test');

const DESKTOP_I18N = {
  en: {
    captureTitle: 'Kibo — Moodle / LMS Capture',
    lmsLoginTitle: 'Sign in to your Course Platform (Ephemeral Session)',
    menuRunWizard: 'Run Setup Wizard / New Term',
    menuReset: 'Restart the setup…',
    resetMsg: 'Restart the setup from the beginning?',
    resetDetail: 'Kibo goes back to its first screen. Your study folders and files are not erased; the exam mode setup is put aside.',
    resetBtn: 'Restart the setup',
    menuCapture: 'Capture Course Materials (Moodle / LMS)…',
    menuOpenFolder: 'Open Workspace Folder',
    menuReload: 'Reload',
    menuDevTools: 'Toggle Developer Tools',
    menuQuit: 'Quit',
    menuExam: 'Exam mode',
    examLoading: 'Opening exam mode…',
    examFailed: 'Exam mode cannot start',
    updateReady: 'ready to install.',
    updateNow: 'Restart now',
    updateLater: 'Later',
    updateMove: 'is available. Move Kibo to your Applications folder to receive updates.',
    menuEdit: 'Edit',
    pickFolderTitle: 'Choose folder for your Kibo workspace',
    overwriteTitle: 'Workspace Already Exists',
    overwriteMsg: 'This folder already contains a Kibo workspace.',
    overwriteDetail: 'Continuing will overwrite src/term.config.ts, src/data/index.ts, starter chapters, and workspace-bundle.json.',
    cancel: 'Cancel',
    overwriteBtn: 'Overwrite Workspace',
    errMissingTemplate: 'Bundled template resources are missing. Rebuild the desktop app.',
    errCancelledOverwrite: 'Cancelled: existing workspace was not modified.',
    errOpenLoginFirst: 'Open the login window first.',
    errLoginClosed: 'Login window is closed. Re-open it and sign in first.',
    errRunWizardFirst: 'Run the Setup Wizard first to create your workspace folder.',
    errNoFilesSelected: 'No files selected.',
    errInvalidUrl: 'Invalid URL (expected http:// or https://).',
    errBlockedUrl: 'Local or private network URLs are not allowed.',
  },
  fr: {
    captureTitle: 'Kibo — Capture Moodle / LMS',
    lmsLoginTitle: 'Connexion à ta plateforme de cours (session temporaire)',
    menuRunWizard: 'Lancer la configuration / Nouvelle session',
    menuReset: 'Recommencer la configuration…',
    resetMsg: 'Recommencer la configuration depuis le début\u00a0?',
    resetDetail: 'Kibo revient à son premier écran. Tes dossiers et fichiers d’étude ne sont pas effacés\u00a0; la configuration du mode examen est mise de côté.',
    resetBtn: 'Recommencer',
    menuCapture: 'Capturer les supports de cours (Moodle / LMS)…',
    menuOpenFolder: 'Ouvrir le dossier d’étude',
    menuReload: 'Recharger',
    menuDevTools: 'Outils de développement',
    menuQuit: 'Quitter',
    menuExam: 'Mode examen',
    examLoading: 'Ouverture du mode examen…',
    examFailed: 'Le mode examen ne démarre pas',
    updateReady: 'prêt à être installé.',
    updateNow: 'Redémarrer',
    updateLater: 'Plus tard',
    updateMove: 'est disponible. Glisse Kibo dans le dossier Applications pour recevoir les mises à jour.',
    menuEdit: 'Édition',
    pickFolderTitle: 'Choisir le dossier de ton espace Kibo',
    overwriteTitle: 'Espace déjà existant',
    overwriteMsg: 'Ce dossier contient déjà un espace Kibo.',
    overwriteDetail: 'Continuer écrasera src/term.config.ts, src/data/index.ts, les chapitres de départ et workspace-bundle.json.',
    cancel: 'Annuler',
    overwriteBtn: 'Écraser l’espace',
    errMissingTemplate: 'Les ressources du modèle intégré sont absentes. Recompile l’application desktop.',
    errCancelledOverwrite: 'Annulé\u00a0: l’espace existant n’a pas été modifié.',
    errOpenLoginFirst: 'Ouvre d’abord la fenêtre de connexion.',
    errLoginClosed: 'La fenêtre de connexion est fermée. Rouvre-la et connecte-toi d’abord.',
    errRunWizardFirst: 'Lance d’abord la configuration pour créer ton dossier d’étude.',
    errNoFilesSelected: 'Aucun fichier sélectionné.',
    errInvalidUrl: 'URL invalide (http:// ou https:// attendu).',
    errBlockedUrl: 'Les adresses locales ou réseau privé ne sont pas autorisées.',
  },
};

function getDesktopLang() {
  try {
    const saved = readSavedConfig();
    if (saved && (saved.lang === 'fr' || saved.lang === 'en')) return saved.lang;
  } catch {
    // ignore config read failures
  }
  try {
    const loc = app.getLocale && app.getLocale();
    if (loc && loc.startsWith('fr')) return 'fr';
  } catch {
    // ignore locale lookup failures
  }
  return 'en';
}

function dt(key) {
  const lang = getDesktopLang();
  return DESKTOP_I18N[lang][key] || DESKTOP_I18N.en[key] || key;
}

let mainWindow = null;
let mainWindowMode = null;
let captureWindow = null;
let lmsWindow = null;
let lmsInitialOrigin = null;
let staticServer = null;
let serverPort = null;
let servedRoot = null;
let examServer = null;
let examStarting = null;
let quitting = false;
const allowedSessionDirs = new Set();

const WIZARD_URL = pathToFileURL(path.join(__dirname, 'wizard.html')).href;
const CAPTURE_URL = pathToFileURL(path.join(__dirname, 'capture.html')).href;

const MAX_LMS_FILES = 100;
const MAX_LMS_FILE_BYTES = 50 * 1024 * 1024;
const MAX_CATALOG_BUNDLE_BYTES = 5 * 1024 * 1024;
const MAX_JSON_DEPTH = 25;
const UNSAFE_JSON_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

function rememberAllowedDir(dir) {
  try {
    allowedSessionDirs.add(fs.realpathSync(dir));
  } catch {
    // Ignore non-existent or inaccessible paths
  }
}

function openExternalIfSafe(rawUrl) {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      shell.openExternal(parsed.href);
    }
  } catch {
    // Ignore malformed URLs
  }
}

function assertSafeJsonObject(value, depth = 0) {
  if (depth > MAX_JSON_DEPTH) {
    throw new Error('Catalog bundle exceeds maximum nesting depth.');
  }
  if (value === null || typeof value !== 'object') return;
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i++) {
      assertSafeJsonObject(value[i], depth + 1);
    }
    return;
  }
  for (const key of Object.keys(value)) {
    if (UNSAFE_JSON_KEYS.has(key)) {
      throw new Error(`Unsafe key "${key}" is not allowed in catalog bundle.`);
    }
    assertSafeJsonObject(value[key], depth + 1);
  }
}

function isPrivateOrLocalHost(host) {
  const h = host.toLowerCase().replace(/^\[|\]$/g, '');
  if (h === 'localhost' || h.endsWith('.localhost') || h === '::1' || h === '::' || h === '0.0.0.0') {
    return true;
  }
  const mappedHex = /^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/.exec(h);
  if (mappedHex) {
    const hi = parseInt(mappedHex[1], 16);
    const lo = parseInt(mappedHex[2], 16);
    const ipv4 = `${(hi >> 8) & 255}.${hi & 255}.${(lo >> 8) & 255}.${lo & 255}`;
    return isPrivateOrLocalHost(ipv4);
  }
  if (h.startsWith('::ffff:')) {
    return isPrivateOrLocalHost(h.slice('::ffff:'.length));
  }
  // IPv6 unique local (fc00::/7) and link-local (fe80::/10)
  if (/^f[cd][0-9a-f]{2}:/.test(h) || /^fe[89ab][0-9a-f]:/.test(h)) {
    return true;
  }
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(h);
  if (m) {
    const a = Number(m[1]);
    const b = Number(m[2]);
    if (a === 127 || a === 10 || a === 0) return true;
    if (a === 169 && b === 254) return true;
    if (a === 192 && b === 168) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
  }
  return false;
}

function isBlockedLmsUrl(rawUrl, allowedOrigin) {
  let parsed;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return true;
  }
  if (isPrivateOrLocalHost(parsed.hostname)) {
    return true;
  }
  if (
    allowedOrigin &&
    parsed.origin === allowedOrigin &&
    (parsed.protocol === 'https:' || parsed.protocol === 'http:')
  ) {
    return false;
  }
  return parsed.protocol !== 'https:';
}

async function fetchFollowingSafeRedirects(lmsSession, initialUrl, allowedOrigin, maxHops = 5) {
  let currentUrl = initialUrl;
  for (let hop = 0; hop <= maxHops; hop++) {
    if (isBlockedLmsUrl(currentUrl, allowedOrigin)) {
      throw new Error('BLOCKED_URL');
    }
    const res = await lmsSession.fetch(currentUrl, { redirect: 'manual' });
    if (res.status >= 300 && res.status < 400) {
      const location = res.headers.get('location');
      if (res.body && typeof res.body.cancel === 'function') {
        await res.body.cancel().catch(() => {});
      }
      if (!location || hop === maxHops) {
        throw new Error('TOO_MANY_REDIRECTS');
      }
      currentUrl = new URL(location, currentUrl).href;
      continue;
    }
    return { res, finalUrl: currentUrl };
  }
  throw new Error('TOO_MANY_REDIRECTS');
}

function isWizardSender(event) {
  try {
    return new URL(event.senderFrame?.url || '').href === WIZARD_URL;
  } catch {
    return false;
  }
}

function isCaptureSender(event) {
  try {
    return new URL(event.senderFrame?.url || '').href === CAPTURE_URL;
  } catch {
    return false;
  }
}

function isAppSender(event) {
  if (!serverPort) return false;
  try {
    const parsed = new URL(event.senderFrame?.url || '');
    return parsed.protocol === 'http:' && parsed.origin === `http://127.0.0.1:${serverPort}`;
  } catch {
    return false;
  }
}

function assertSender(event, predicate) {
  if (!predicate(event)) {
    throw new Error('Unauthorized IPC sender.');
  }
}

async function readResponseBounded(res, maxBytes) {
  const contentLengthHeader = res.headers.get('content-length');
  if (contentLengthHeader) {
    const declared = Number(contentLengthHeader);
    if (Number.isFinite(declared) && declared > maxBytes) {
      if (res.body && typeof res.body.cancel === 'function') {
        await res.body.cancel().catch(() => {});
      }
      throw new Error('FILE_TOO_LARGE');
    }
  }
  if (!res.body || typeof res.body.getReader !== 'function') {
    const ab = await res.arrayBuffer();
    if (ab.byteLength > maxBytes) {
      throw new Error('FILE_TOO_LARGE');
    }
    return Buffer.from(ab);
  }
  const reader = res.body.getReader();
  const chunks = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel().catch(() => {});
        throw new Error('FILE_TOO_LARGE');
      }
      chunks.push(Buffer.from(value));
    }
  } finally {
    try {
      reader.releaseLock();
    } catch {
      // Ignore if reader already released or errored
    }
  }
  return Buffer.concat(chunks, total);
}

function configPath() {
  return path.join(app.getPath('userData'), 'config.json');
}

function readSavedConfig() {
  try {
    const raw = fs.readFileSync(configPath(), 'utf8');
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writeSavedConfig(data) {
  fs.mkdirSync(app.getPath('userData'), { recursive: true });
  fs.writeFileSync(configPath(), JSON.stringify(data, null, 2), 'utf8');
}

function getResourcePath(name) {
  if (app.isPackaged) {
    return path.join(process.resourcesPath, name);
  }
  return path.join(__dirname, 'resources', name);
}

function resolveAppDistDir() {
  const saved = readSavedConfig();
  if (saved.workspacePath && typeof saved.workspacePath === 'string') {
    const customDist = path.join(saved.workspacePath, 'dist');
    if (fs.existsSync(path.join(customDist, 'index.html'))) {
      return customDist;
    }
  }
  return getResourcePath('app-dist');
}

function startStaticServer(rootDir, options = {}) {
  const ephemeral = Boolean(options.ephemeral);
  return new Promise((resolve, reject) => {
    if (staticServer && servedRoot === rootDir && serverPort && !ephemeral) {
      resolve(`http://127.0.0.1:${serverPort}/`);
      return;
    }

    const closeOld = () =>
      new Promise((done) => {
        if (!staticServer) return done();
        staticServer.close(() => done());
        staticServer = null;
        serverPort = null;
      });

    closeOld().then(() => {
      const safeRoot = path.resolve(rootDir);
      const server = http.createServer((req, res) => {
        const expectedHost = serverPort ? `127.0.0.1:${serverPort}` : null;
        if (!expectedHost || req.headers.host !== expectedHost) {
          res.writeHead(403);
          res.end('Forbidden');
          return;
        }
        let reqUrl;
        let pathname;
        try {
          reqUrl = new URL(req.url || '/', `http://${expectedHost}`);
          pathname = decodeURIComponent(reqUrl.pathname);
        } catch {
          res.writeHead(400);
          res.end('Bad Request');
          return;
        }
        if (pathname === '/') pathname = '/index.html';

        // Serve the wizard-generated workspace bundle live so zero-build previews show student config immediately
        if (pathname === '/workspace-bundle.json') {
          const saved = readSavedConfig();
          const bundlePath = saved.workspacePath ? path.join(saved.workspacePath, 'workspace-bundle.json') : null;
          if (bundlePath && fs.existsSync(bundlePath)) {
            fs.readFile(bundlePath, (err, content) => {
              if (err) {
                res.writeHead(404);
                res.end('Not Found');
                return;
              }
              res.writeHead(200, {
                'Content-Type': 'application/json; charset=utf-8',
                'X-Content-Type-Options': 'nosniff',
                'Cache-Control': 'no-store',
              });
              res.end(content);
            });
            return;
          }
          res.writeHead(404);
          res.end('Not Found');
          return;
        }

        const target = path.resolve(safeRoot, `.${pathname}`);
        if (target !== safeRoot && !target.startsWith(safeRoot + path.sep)) {
          res.writeHead(403);
          res.end('Forbidden');
          return;
        }

        let filePath = target;
        if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
          filePath = path.join(safeRoot, 'index.html');
        }

        let realRoot;
        let realFile;
        try {
          realRoot = fs.realpathSync(safeRoot);
          realFile = fs.realpathSync(filePath);
        } catch {
          res.writeHead(404);
          res.end('Not Found');
          return;
        }
        if (!realFile.startsWith(realRoot + path.sep)) {
          res.writeHead(403);
          res.end('Forbidden');
          return;
        }

        fs.readFile(realFile, (err, content) => {
          if (err) {
            res.writeHead(404);
            res.end('Not Found');
            return;
          }
          const ext = path.extname(realFile).toLowerCase();
          res.writeHead(200, {
            'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
            'X-Content-Type-Options': 'nosniff',
            'Cache-Control': 'no-cache',
          });
          res.end(content);
        });
      });

      const saved = readSavedConfig();
      const preferredPort = ephemeral
        ? 0
        : Number.isInteger(saved.serverPort) && saved.serverPort > 0 && saved.serverPort < 65536
          ? saved.serverPort
          : DEFAULT_SERVER_PORT;

      let triedFallback = false;
      const onError = (err) => {
        if (!ephemeral && !triedFallback && err && err.code === 'EADDRINUSE') {
          triedFallback = true;
          server.listen(0, '127.0.0.1');
          return;
        }
        reject(err);
      };

      server.on('error', onError);
      server.listen(preferredPort, '127.0.0.1', () => {
        server.off('error', onError);
        const addr = server.address();
        staticServer = server;
        servedRoot = safeRoot;
        serverPort = addr.port;
        if (!ephemeral && saved.serverPort !== serverPort) {
          writeSavedConfig({ ...saved, serverPort });
        }
        resolve(`http://127.0.0.1:${serverPort}/`);
      });
    });
  });
}

function slugifyStorageSlug(input) {
  const slug = String(input || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
  return slug || 'term';
}

function isValidCalendarDate(dateStr) {
  if (!DATE_RE.test(dateStr)) return false;
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

function slugifyCourseId(input) {
  const slug = String(input || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
  if (!slug || !SLUG_RE.test(slug)) {
    throw new Error(`Invalid course code/id: "${input}"`);
  }
  return slug;
}

function toIdentifier(slug) {
  const camel = slug.replace(/-([a-z0-9])/g, (_, ch) => ch.toUpperCase());
  const safe = /^[a-zA-Z_]/.test(camel) ? camel : `course_${camel}`;
  return `${safe}Meta`;
}

function formatReadableDate(dateStr) {
  if (!dateStr || dateStr === 'TBA') return 'TBA';
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Intl.DateTimeFormat('en-GB', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(new Date(y, m - 1, d, 12, 0, 0));
}

function computeDurationLabel(start, end) {
  const [sh, sm] = start.split(':').map(Number);
  const [eh, em] = end.split(':').map(Number);
  const diff = eh * 60 + em - (sh * 60 + sm);
  if (!Number.isFinite(diff) || diff <= 0) return '2h';
  if (diff < 60) return `${diff}m`;
  const h = Math.floor(diff / 60);
  const m = diff % 60;
  return m === 0 ? `${h}h` : `${h}h${String(m).padStart(2, '0')}`;
}

function buildTermConfigTs(cfg) {
  const storageSlug = slugifyStorageSlug(`${cfg.appName}-${cfg.termBadge}`);
  return `import type { CourseId } from './types/course';

export interface TermPeriodConfig {
  /** Inclusive start date (\`YYYY-MM-DD\`). */
  start: string;
  /** Inclusive end date (\`YYYY-MM-DD\`). */
  end: string;
  /** Navigation label for the schedule view. */
  label: string;
}

export type SchedulePreset = 'blocus' | 'early' | 'semester';

export interface BusyEvent {
  /** ISO weekday (1 = Mon .. 7 = Sun) or exact date (\`YYYY-MM-DD\`). */
  day: number | string;
  /** Start time (\`HH:MM\`). */
  start: string;
  /** End time (\`HH:MM\`). */
  end: string;
  /** Short label (e.g. "ALGO301 Lecture", "Football practice"). */
  title: string;
  /** Campus events automatically get commute/transfer buffers when configured. */
  location?: 'campus' | 'home' | 'other';
  /** Optional campus name (e.g. "ULB Solbosch", "ULB Erasme", "UCL LLN"). */
  campus?: string;
}

export interface PersonalScheduleConfig {
  /** Default one-way commute time to/from campus in minutes (fallback if \`campus\` isn't listed in \`commuteByCampus\`). */
  commuteMin: number;
  /** Optional per-campus one-way commute time in minutes (e.g. \`{ "ULB Solbosch": 25, "UCL LLN": 50 }\`). */
  commuteByCampus?: Record<string, number>;
  /** Optional inter-campus transfer durations in minutes keyed \`"CampusA->CampusB"\` (matched symmetrically). */
  campusTransfers?: Record<string, number>;
  /** Breathing buffer in minutes left before/after fixed events before starting study blocks (default 10). */
  transitionMin?: number;
  /** Earliest study window start (\`HH:MM\`). */
  dayStart: string;
  /** Latest study window end (\`HH:MM\`). */
  dayEnd: string;
  /** Protected meal breaks skipped only if they overlap a class/commute. */
  meals?: { start: string; end: string; title: string }[];
  /** Preferred study block length in minutes (default 90). */
  blockMin?: number;
  /** Short pause between carved study blocks in minutes (default 15). */
  breakMin?: number;
  /** Optional cap on total study minutes per day. */
  maxDailyStudyMin?: number;
  /** Part of the day filled first when the daily cap leaves a choice. */
  bestMoment?: 'morning' | 'afternoon' | 'evening';
  /** ISO weekdays (1..7) defaulted to rest unless overridden. */
  restWeekdays?: number[];
  /** Fixed classes, labs, work shifts, sports, or appointments. */
  busyEvents: BusyEvent[];
}

export interface TermConfig {
  appName: string;
  termBadge: string;
  sessionTitle: string;
  sessionSubtitle: string;
  storageKey: string;
  period: TermPeriodConfig;
  schedulePreset?: SchedulePreset;
  personalSchedule?: PersonalScheduleConfig;
  chapterWeights?: Partial<Record<CourseId, Record<string, number>>>;
}

export const TERM_CONFIG: TermConfig = {
  appName: ${JSON.stringify(cfg.appName)},
  termBadge: ${JSON.stringify(cfg.termBadge)},
  sessionTitle: ${JSON.stringify(cfg.sessionTitle)},
  sessionSubtitle: ${JSON.stringify(cfg.sessionSubtitle)},
  storageKey: ${JSON.stringify(`kibo:${storageSlug}:v1`)},
  period: {
    start: ${JSON.stringify(cfg.periodStart)},
    end: ${JSON.stringify(cfg.periodEnd)},
    label: 'Study schedule',
  },
  schedulePreset: ${JSON.stringify(cfg.schedulePreset)},${cfg.personalSchedule ? `\n  personalSchedule: ${JSON.stringify(cfg.personalSchedule)},` : ''}
  chapterWeights: {},
};
`;
}

function buildCourseMetaTs(course, index) {
  const [colorVar, softColorVar] = COURSE_COLORS[index % COURSE_COLORS.length];
  const exportName = toIdentifier(course.id);
  const isTba = course.examDate === 'TBA';
  const durationLabel = isTba ? 'TBA' : computeDurationLabel(course.timeStart, course.timeEnd);
  const dateLabel = isTba ? 'TBA' : formatReadableDate(course.examDate);
  const dateIso = isTba ? 'TBA' : `${course.examDate}T${course.timeStart}:00`;
  const timeLabel = isTba ? 'TBA' : `${course.timeStart} – ${course.timeEnd}`;

  return `import { CourseMeta } from '../../types/course';
import { ch00 } from './chapters/ch00';

export const ${exportName}: CourseMeta = {
  id: ${JSON.stringify(course.id)},
  code: ${JSON.stringify(course.code)},
  title: ${JSON.stringify(course.title)},
  shortTitle: ${JSON.stringify(course.code)},
  professor: ${JSON.stringify(course.professor)},
  colorVar: ${JSON.stringify(colorVar)},
  softColorVar: ${JSON.stringify(softColorVar)},
  exam: {
    dateIso: ${JSON.stringify(dateIso)},
    dateLabel: ${JSON.stringify(dateLabel)},
    timeLabel: ${JSON.stringify(timeLabel)},
    durationLabel: ${JSON.stringify(durationLabel)},
    format: ${JSON.stringify(course.format)},
    room: ${JSON.stringify(course.room)},
    conditions: ${JSON.stringify(course.conditions)},
    weightSummary: 'TBA',
  },
  professorAdviceMarkdown: 'Add grading details, exam format rules, and professor advice here.',
  plannedChapters: [
    {
      id: 'ch00',
      num: 0,
      title: 'Course Overview & Key Concepts',
      sourceLabel: 'Syllabus / Lecture 0',
      description: 'Starter chapter generated by Kibo. Replace with your lectures.',
    },
  ],
  chapters: [ch00],
};
`;
}

function buildStarterChapterTs(course) {
  const isTba = course.examDate === 'TBA';
  const dateLabel = isTba ? 'TBA' : formatReadableDate(course.examDate);
  const glossaryDef = isTba
    ? `${course.format} exam (date TBA) in ${course.room}.`
    : `${course.format} exam on ${dateLabel} (${course.timeStart} – ${course.timeEnd}) in ${course.room}.`;
  const flashcardAnswer = isTba
    ? `TBA (${course.room}, ${course.format}).`
    : `${dateLabel}, ${course.timeStart} – ${course.timeEnd} (${course.room}, ${course.format}).`;

  return `import { Chapter } from '../../../types/course';

export const ch00: Chapter = {
  id: 'ch00',
  courseId: ${JSON.stringify(course.id)},
  num: 0,
  title: 'Course Overview & Key Concepts',
  sources: ['Starter chapter — add your lecture slides and TDs'],
  summary: ${JSON.stringify(`Starter chapter for ${course.code} — ${course.title}. Use your assistant with skills/kibo/SKILL.md to populate chapters from your lectures.`)},
  estimatedMinutes: 20,
  sections: [
    {
      id: 'overview',
      title: 'Getting Started',
      markdown: ${JSON.stringify(`Welcome to **${course.code} (${course.title})**.

:::tip
Drop your lecture PDFs, TDs, and notes into a \`sources/${course.id}/\` folder, then ask your assistant to populate this course using \`skills/kibo/SKILL.md\` and \`SCHEMA.md\`.
:::`)},
    },
  ],
  glossary: [
    {
      id: 'g-exam',
      term: 'Exam format',
      def: ${JSON.stringify(glossaryDef)},
    },
  ],
  flashcards: [
    {
      id: 'fc-01',
      q: ${JSON.stringify(`When is the ${course.code} exam?`)},
      a: ${JSON.stringify(flashcardAnswer)},
      tag: 'Logistics',
    },
  ],
  quiz: [],
  exercises: [],
};
`;
}

function buildDataIndexTs(courses) {
  const imports = courses
    .map((c) => `import { ${toIdentifier(c.id)} } from './${c.id}/meta';`)
    .join('\n');
  const list = courses.map((c) => toIdentifier(c.id)).join(', ');
  return `import { Chapter, CourseId, CourseMeta } from '../types/course';
${imports ? imports + '\n' : ''}
/** Ordered chronologically by exam date. */
export const COURSES: CourseMeta[] = [${list}];

export function getCourse(id: CourseId): CourseMeta | undefined {
  return COURSES.find((c) => c.id === id) ?? COURSES[0];
}

export function getChapter(courseId: CourseId, chapterId: string): Chapter | undefined {
  return getCourse(courseId)?.chapters.find((ch) => ch.id === chapterId);
}

export const ALL_CHAPTERS: Chapter[] = COURSES.flatMap((c) => c.chapters);
`;
}

const VALID_WIZARD_THEMES = new Set(['light', 'dark']);

function validateAndNormalizeConfig(raw) {
  if (!raw || typeof raw !== 'object') throw new Error('Invalid configuration payload.');

  const workspaceDir = String(raw.workspaceDir || '').trim();
  if (!workspaceDir || !path.isAbsolute(workspaceDir)) {
    throw new Error('Please choose a valid workspace folder.');
  }

  const appName = String(raw.appName || 'Kibo').trim().slice(0, 40) || 'Kibo';
  const termBadge = String(raw.termBadge || 'Term').trim().slice(0, 20) || 'Term';
  const periodStart = String(raw.periodStart || '').trim();
  const periodEnd = String(raw.periodEnd || '').trim();
  if (!isValidCalendarDate(periodStart) || !isValidCalendarDate(periodEnd) || periodStart > periodEnd) {
    throw new Error('Study period dates must be valid YYYY-MM-DD calendar dates with start <= end.');
  }

  const rawCourses = Array.isArray(raw.courses) ? raw.courses : [];
  const seenIds = new Set();
  const courses = rawCourses.map((c) => {
    const code = String(c.code || '').trim().slice(0, 24);
    const title = String(c.title || '').trim().slice(0, 120);
    if (!code || !title) throw new Error('Every course needs a code and a title.');
    const id = slugifyCourseId(code);
    if (seenIds.has(id)) throw new Error(`Duplicate course code "${code}".`);
    seenIds.add(id);

    const examDateRaw = String(c.examDate || 'TBA').trim();
    const isTba = !examDateRaw || examDateRaw.toUpperCase() === 'TBA';
    const timeStart = isTba ? '09:00' : String(c.timeStart || '09:00').trim();
    const timeEnd = isTba ? '12:00' : String(c.timeEnd || '12:00').trim();
    if (!isTba && !isValidCalendarDate(examDateRaw)) {
      throw new Error(`Invalid exam date for ${code} (expected valid YYYY-MM-DD or TBA).`);
    }
    if (!isTba && (!TIME_RE.test(timeStart) || !TIME_RE.test(timeEnd) || timeStart >= timeEnd)) {
      throw new Error(`Invalid exam time for ${code} (expected HH:MM with start < end).`);
    }

    return {
      id,
      code,
      title,
      professor: String(c.professor || 'TBA').trim().slice(0, 80) || 'TBA',
      examDate: isTba ? 'TBA' : examDateRaw,
      timeStart,
      timeEnd,
      room: String(c.room || 'TBA').trim().slice(0, 60) || 'TBA',
      format: c.format === 'Oral' ? 'Oral' : 'Written',
      conditions: String(c.conditions || 'Check syllabus').trim().slice(0, 80) || 'Check syllabus',
    };
  });

  courses.sort((a, b) => {
    if (a.examDate === 'TBA' && b.examDate === 'TBA') return a.code.localeCompare(b.code);
    if (a.examDate === 'TBA') return 1;
    if (b.examDate === 'TBA') return -1;
    return `${a.examDate}T${a.timeStart}`.localeCompare(`${b.examDate}T${b.timeStart}`);
  });

  const schedulePreset = VALID_PRESETS.has(raw.schedulePreset) ? raw.schedulePreset : 'blocus';
  const entryMode = raw.entryMode === 'semester' ? 'semester' : 'exam';
  const theme = VALID_WIZARD_THEMES.has(raw.theme) ? raw.theme : 'light';
  const commuteRaw = Number(raw.commuteMin ?? 0);
  const commuteMin = Number.isFinite(commuteRaw) ? Math.max(0, Math.min(240, Math.round(commuteRaw))) : 0;

  // Only emit personalSchedule once the user has actual busyEvents, so schedulePreset is never overridden.
  const personalSchedule = undefined;

  const skillTargets = Array.isArray(raw.skillTargets)
    ? raw.skillTargets.filter((id) => typeof id === 'string' && id in SKILL_TARGETS)
    : [];

  return {
    workspaceDir: path.resolve(workspaceDir),
    appName,
    termBadge,
    sessionTitle:
      raw.lang === 'fr'
        ? `${entryMode === 'semester' ? 'Semestre' : 'Examens'} · ${termBadge}`
        : `${termBadge} ${entryMode === 'semester' ? 'Semester' : 'Exam Session'}`,
    sessionSubtitle:
      courses.length > 0
        ? `Focused study desk across ${courses.map((c) => c.code).join(', ')}.`
        : 'Your calm, local-first study desk — ready for your courses.',
    periodStart,
    periodEnd,
    schedulePreset,
    entryMode,
    theme,
    defaultCommuteMin: commuteMin,
    ...(personalSchedule ? { personalSchedule } : {}),
    courses,
    skillTargets,
  };
}

function ensureMainWindow(mode) {
  if (mainWindow && !mainWindow.isDestroyed() && mainWindowMode === mode) {
    return mainWindow;
  }
  const old = mainWindow;
  // The exam pages are served by the engine and get no bridge to the computer
  const preloadFile = mode === 'app' ? 'preload-app.cjs' : mode === 'wizard' ? 'preload.cjs' : null;
  const win = new BrowserWindow({
    width: 1180,
    height: 820,
    minWidth: 760,
    minHeight: 560,
    title: 'Kibo',
    backgroundColor: '#FCF5E7',
    webPreferences: {
      ...(preloadFile && { preload: path.join(__dirname, preloadFile) }),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  win.webContents.setWindowOpenHandler(({ url }) => {
    openExternalIfSafe(url);
    return { action: 'deny' };
  });

  win.webContents.on('will-navigate', (event, url) => {
    if (url === RESET_URL && mode !== 'wizard') {
      event.preventDefault();
      resetKibo().catch((error) => dialog.showErrorBox(dt('menuReset'), error.message));
      return;
    }
    let allowed = false;
    try {
      const parsed = new URL(url);
      if (mode === 'wizard') {
        allowed = parsed.href === WIZARD_URL;
      } else if (mode === 'exam') {
        allowed = parsed.origin === examServer?.origin;
      } else {
        allowed =
          Boolean(serverPort) &&
          parsed.protocol === 'http:' &&
          parsed.origin === `http://127.0.0.1:${serverPort}`;
      }
    } catch {
      allowed = false;
    }
    if (!allowed) {
      event.preventDefault();
      openExternalIfSafe(url);
    }
  });

  win.on('closed', () => {
    if (mainWindow === win) {
      mainWindow = null;
      mainWindowMode = null;
    }
  });

  mainWindow = win;
  mainWindowMode = mode;
  if (old && !old.isDestroyed()) {
    old.destroy();
  }
  return win;
}

function loadWizard() {
  const win = ensureMainWindow('wizard');
  win.loadFile(path.join(__dirname, 'wizard.html'));
}

function examFiles() {
  return path.join(getResourcePath('exam'), 'server.mjs');
}

function startExam(dataDir, logFile, onExit) {
  return startExamServer({ execPath: process.execPath, serverFile: examFiles(), dataDir, logFile, onExit });
}

async function loadExam() {
  const win = ensureMainWindow('exam');
  if (!examServer) {
    await win.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(`<!doctype html><meta charset="utf-8"><body style="margin:0;height:100vh;display:grid;place-content:center;font:16px system-ui;background:#fcf5e7;color:#143f43">${dt('examLoading')}`)}`);
    // Asked twice in a row, the engine is still started once
    examStarting ??= startExam(path.join(app.getPath('userData'), 'exam'), path.join(app.getPath('logs'), 'exam.log'), (code) => {
      examServer = null;
      if (quitting) return;
      // "Quit" in the menu of the page stops the engine
      if (code === 0) return app.quit();
      dialog.showErrorBox(dt('examFailed'), path.join(app.getPath('logs'), 'exam.log'));
      loadWizard();
    }).finally(() => (examStarting = null));
    examServer = await examStarting;
  }
  writeSavedConfig({ ...readSavedConfig(), mode: 'exam', setupPending: false });
  if (!win.isDestroyed()) await win.loadURL(examServer.origin);
}

function openExam() {
  return loadExam().catch((error) => {
    dialog.showErrorBox(dt('examFailed'), error.message);
    loadWizard();
  });
}

async function resetKibo() {
  const options = {
    type: 'question',
    buttons: [dt('cancel'), dt('resetBtn')],
    defaultId: 0,
    cancelId: 0,
    message: dt('resetMsg'),
    detail: dt('resetDetail'),
  };
  // On a Mac the menu stays when every window is closed
  const { response } = await (mainWindow ? dialog.showMessageBox(mainWindow, options) : dialog.showMessageBox(options));
  if (response !== 1) return;
  await examStarting?.catch(() => {});
  await examServer?.stop();
  examServer = null;
  setAside(path.join(app.getPath('userData'), 'exam'));
  writeSavedConfig(afterReset(readSavedConfig()));
  loadWizard();
}

async function loadApp() {
  writeSavedConfig({ ...readSavedConfig(), mode: 'app', setupPending: false });
  const distDir = resolveAppDistDir();
  const url = await startStaticServer(distDir);
  const win = ensureMainWindow('app');
  await win.loadURL(`${url}?lang=${getDesktopLang()}`);
}

function openCaptureWindow() {
  if (captureWindow && !captureWindow.isDestroyed()) {
    captureWindow.focus();
    return;
  }
  captureWindow = new BrowserWindow({
    width: 820,
    height: 760,
    minWidth: 640,
    minHeight: 500,
    title: dt('captureTitle'),
    backgroundColor: '#FCF5E7',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  captureWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  captureWindow.webContents.on('will-navigate', (event, url) => {
    let allowed = false;
    try {
      const parsed = new URL(url);
      allowed = parsed.href === CAPTURE_URL;
    } catch {
      allowed = false;
    }
    if (!allowed) {
      event.preventDefault();
    }
  });
  captureWindow.loadFile(path.join(__dirname, 'capture.html'));
  captureWindow.on('closed', () => {
    captureWindow = null;
  });
}

function sanitizeFilename(rawName, fallbackExt = '') {
  let clean = String(rawName || 'file')
    .replace(/[\r\n]/g, '')
    .replace(/[^a-zA-Z0-9._-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 120);
  if (!clean) clean = 'download';
  if (fallbackExt && !path.extname(clean)) clean += fallbackExt;
  return clean;
}

function buildMenu() {
  const template = [
    {
      label: 'Kibo',
      submenu: [
        {
          label: dt('menuRunWizard'),
          click: () => loadWizard(),
        },
        {
          label: dt('menuExam'),
          click: () => openExam(),
        },
        {
          label: dt('menuReset'),
          click: () => resetKibo().catch((error) => dialog.showErrorBox(dt('menuReset'), error.message)),
        },
        {
          label: dt('menuCapture'),
          click: () => openCaptureWindow(),
        },
        {
          label: dt('menuOpenFolder'),
          click: () => {
            const saved = readSavedConfig();
            if (saved.workspacePath && fs.existsSync(saved.workspacePath)) {
              shell.openPath(saved.workspacePath);
            } else {
              loadWizard();
            }
          },
        },
        { type: 'separator' },
        { label: dt('menuReload'), role: 'reload' },
        { label: dt('menuDevTools'), role: 'toggleDevTools' },
        { type: 'separator' },
        { label: dt('menuQuit'), role: 'quit' },
      ],
    },
    {
      label: dt('menuEdit'),
      submenu: [
        { role: 'undo' },
        { role: 'redo' },
        { type: 'separator' },
        { role: 'cut' },
        { role: 'copy' },
        { role: 'paste' },
        { role: 'selectAll' },
      ],
    },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

function createWindow() {
  const screen = startScreen(readSavedConfig());
  if (screen === 'exam') openExam();
  else if (screen === 'app') loadApp().catch(() => loadWizard());
  else loadWizard();
}

function waitForWindowLoad(win, loadFn, timeoutMs = 15_000) {
  return new Promise((resolve, reject) => {
    let settled = false;
    const finish = (fn, arg) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      fn(arg);
    };
    const timer = setTimeout(() => finish(reject, new Error('Timed out waiting for window load')), timeoutMs);
    win.webContents.once('did-finish-load', () => finish(resolve));
    win.webContents.once('did-fail-load', (_event, code, desc, url) =>
      finish(reject, new Error(`did-fail-load (${code}) ${desc} at ${url}`))
    );
    win.webContents.once('render-process-gone', (_event, details) =>
      finish(reject, new Error(`render-process-gone: ${details.reason}`))
    );
    Promise.resolve()
      .then(loadFn)
      .catch((err) => finish(reject, err));
  });
}

/** The packaged engine answers, serves its pages and can load the one part that is compiled. */
async function smokeTestExam() {
  const data = fs.mkdtempSync(path.join(os.tmpdir(), 'kibo-smoke-'));
  const canvas = path.join(getResourcePath('exam'), 'node_modules/@napi-rs/canvas');
  execFileSync(process.execPath, ['-e', `require(${JSON.stringify(canvas)}).createCanvas(2, 2)`], { env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' }, timeout: 20_000 });
  const server = await startExam(data, path.join(data, 'exam.log'));
  try {
    const html = await (await fetch(server.origin)).text();
    if (!html.includes('<div id="root">')) throw new Error('Exam page missing <div id="root">');
  } finally {
    server.stop();
    fs.rmSync(data, { recursive: true, force: true });
  }
}

async function runSmokeTest() {
  const required = [
    path.join(getResourcePath('app-dist'), 'index.html'),
    path.join(getResourcePath('template'), 'package.json'),
    path.join(getResourcePath('template'), 'skills', 'kibo', 'SKILL.md'),
    examFiles(),
  ];
  for (const file of required) {
    if (!fs.existsSync(file)) {
      throw new Error(`Missing bundled resource: ${file}`);
    }
  }

  await smokeTestExam();

  const url = await startStaticServer(getResourcePath('app-dist'), { ephemeral: true });
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`Local static server returned HTTP ${res.status}`);
  }
  const html = await res.text();
  if (!html.includes('<div id="root">')) {
    throw new Error('Served index.html missing <div id="root">');
  }

  const wizardWin = new BrowserWindow({
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  let appWin = null;
  try {
    await waitForWindowLoad(wizardWin, () => wizardWin.loadFile(path.join(__dirname, 'wizard.html')));
    appWin = new BrowserWindow({
      show: false,
      webPreferences: {
        preload: path.join(__dirname, 'preload-app.cjs'),
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
      },
    });
    wizardWin.destroy();
    await waitForWindowLoad(appWin, () => appWin.loadURL(url));
    await new Promise((r) => setTimeout(r, 800));
    const rootLen = await appWin.webContents.executeJavaScript(
      'document.getElementById("root")?.innerHTML.length || 0',
      true
    );
    if (!Number.isFinite(rootLen) || rootLen <= 0) {
      throw new Error('React app did not render content inside #root');
    }
  } finally {
    if (!wizardWin.isDestroyed()) wizardWin.destroy();
    if (appWin && !appWin.isDestroyed()) appWin.destroy();
  }
}

ipcMain.handle('atelier:get-status', (event) => {
  assertSender(event, isWizardSender);
  const saved = readSavedConfig();
  const home = os.homedir();
  const skillOptions = Object.values(SKILL_TARGETS).map((target) => ({
    ...target,
    fullPath: path.join(home, target.relPath),
    exists: fs.existsSync(path.join(home, target.relPath.split('/')[0])),
  }));
  return {
    platform: process.platform,
    workspacePath: saved.workspacePath || null,
    defaultWorkspaceDir: freshFolder(path.join(home, 'Documents', 'Kibo')),
    askToKeep: mustAskToKeep(saved),
    lang: getDesktopLang(),
    freshWorkspaceDir: freshFolder(path.join(home, 'Documents', 'Kibo')),
    theme: VALID_WIZARD_THEMES.has(saved.theme) ? saved.theme : 'light',
    skillOptions,
  };
});

ipcMain.handle('atelier:pick-folder', async (event) => {
  assertSender(event, isWizardSender);
  const result = await dialog.showOpenDialog(mainWindow, {
    title: dt('pickFolderTitle'),
    properties: ['openDirectory', 'createDirectory'],
  });
  if (result.canceled || !result.filePaths.length) return null;
  const picked = result.filePaths[0];
  rememberAllowedDir(picked);
  return picked;
});

ipcMain.handle('atelier:open-folder', async (event, dir) => {
  assertSender(event, (ev) => isWizardSender(ev) || isCaptureSender(ev));
  if (typeof dir !== 'string' || !path.isAbsolute(dir)) return false;
  let realDir;
  try {
    realDir = fs.realpathSync(dir);
    if (!fs.statSync(realDir).isDirectory()) return false;
  } catch {
    return false;
  }
  const saved = readSavedConfig();
  const candidates = [...allowedSessionDirs];
  if (saved.workspacePath && typeof saved.workspacePath === 'string') {
    candidates.push(saved.workspacePath);
  }
  const allowed = candidates.some((root) => {
    try {
      const realRoot = fs.realpathSync(root);
      return realDir === realRoot || realDir.startsWith(realRoot + path.sep);
    } catch {
      return false;
    }
  });
  if (!allowed) return false;
  await shell.openPath(realDir);
  return true;
});

ipcMain.handle('atelier:keep-save', async (event) => {
  assertSender(event, isWizardSender);
  writeSavedConfig({ ...readSavedConfig(), saveConfirmed: true });
  await loadApp();
  return true;
});

ipcMain.handle('atelier:launch-app', async (event) => {
  assertSender(event, isWizardSender);
  await loadApp();
  return true;
});

ipcMain.handle('atelier:open-exam', async (event) => {
  assertSender(event, isWizardSender);
  await openExam();
  return true;
});

ipcMain.handle('atelier:open-capture', (event) => {
  assertSender(event, (ev) => isWizardSender(ev) || isAppSender(ev));
  openCaptureWindow();
  return true;
});

ipcMain.handle('atelier:read-calendar', async (event, url) => {
  assertSender(event, isAppSender);
  // Copied from functions/lib by desktop/scripts/stage-template.mjs.
  const { readCalendar } = await import('./resources/calendar-reader.mjs');
  const addresses = async (name) => (await lookup(name, { all: true })).map((found) => found.address);
  return readCalendar(url, { lookup: addresses });
});

ipcMain.handle('atelier:save-catalog-bundle', (event, jsonText, expectedText) => {
  assertSender(event, (ev) => isAppSender(ev) || isWizardSender(ev));
  const saved = readSavedConfig();
  if (!saved.workspacePath || typeof jsonText !== 'string') return { ok: false, reason: 'no-workspace' };
  if (Buffer.byteLength(jsonText, 'utf8') > MAX_CATALOG_BUNDLE_BYTES) {
    throw new Error('Catalog bundle exceeds 5 MB limit.');
  }
  const parsed = JSON.parse(jsonText);
  if (!parsed || typeof parsed !== 'object' || parsed.kind !== 'term-bundle' || !Array.isArray(parsed.courses)) {
    throw new Error('Invalid catalog bundle.');
  }
  assertSafeJsonObject(parsed);
  // Without a string, the app saw no workspace file.
  return saveBundle(saved.workspacePath, jsonText, typeof expectedText === 'string' ? expectedText : null);
});

ipcMain.handle('atelier:lms-get-courses', (event) => {
  assertSender(event, isCaptureSender);
  const saved = readSavedConfig();
  if (!saved.workspacePath) return [];
  const bundlePath = path.join(saved.workspacePath, 'workspace-bundle.json');
  if (!fs.existsSync(bundlePath)) return [];
  try {
    const parsed = JSON.parse(fs.readFileSync(bundlePath, 'utf8'));
    return Array.isArray(parsed.courses)
      ? parsed.courses.map((c) => ({ id: c.id, code: c.code, title: c.title }))
      : [];
  } catch {
    return [];
  }
});

ipcMain.handle('atelier:lms-open', async (event, url) => {
  assertSender(event, isCaptureSender);
  if (typeof url !== 'string') {
    throw new Error(dt('errInvalidUrl'));
  }
  let parsed;
  try {
    parsed = new URL(url.trim());
  } catch {
    throw new Error(dt('errInvalidUrl'));
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error(dt('errInvalidUrl'));
  }
  if (isPrivateOrLocalHost(parsed.hostname)) {
    throw new Error(dt('errBlockedUrl'));
  }
  const trimmedUrl = parsed.href;
  lmsInitialOrigin = parsed.origin;
  const ephemeralSession = session.fromPartition('lms-capture-ephemeral');
  if (lmsWindow && !lmsWindow.isDestroyed()) {
    await lmsWindow.loadURL(trimmedUrl);
    lmsWindow.focus();
    return true;
  }
  lmsWindow = new BrowserWindow({
    width: 1080,
    height: 760,
    title: dt('lmsLoginTitle'),
    webPreferences: {
      session: ephemeralSession,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  lmsWindow.webContents.setWindowOpenHandler(({ url: targetUrl, disposition }) => {
    if (disposition === 'foreground-tab' || disposition === 'background-tab' || disposition === 'new-window') {
      openExternalIfSafe(targetUrl);
    }
    return { action: 'deny' };
  });
  const blockUnsafeNav = (navEvent, navUrl) => {
    if (isBlockedLmsUrl(navUrl, lmsInitialOrigin)) {
      navEvent.preventDefault();
    }
  };
  lmsWindow.webContents.on('will-navigate', blockUnsafeNav);
  lmsWindow.webContents.on('will-redirect', blockUnsafeNav);
  lmsWindow.on('closed', () => {
    ephemeralSession.clearStorageData().catch(() => {});
    ephemeralSession.clearCache().catch(() => {});
    lmsWindow = null;
    lmsInitialOrigin = null;
  });
  await lmsWindow.loadURL(trimmedUrl);
  return true;
});

ipcMain.handle('atelier:lms-scan', async (event) => {
  assertSender(event, isCaptureSender);
  if (!lmsWindow || lmsWindow.isDestroyed()) {
    throw new Error(dt('errOpenLoginFirst'));
  }
  const result = await lmsWindow.webContents.executeJavaScript(`(() => {
    const seen = new Set();
    const links = [];
    const extRe = /\\.(pdf|pptx|ppt|docx|doc|ipynb|md|txt|zip)(\\?|#|$)/i;
    const modRe = /(mod\\/resource\\/view\\.php|pluginfile\\.php)/i;
    for (const a of document.querySelectorAll('a[href]')) {
      const href = a.href;
      if (!/^https?:\\/\\//i.test(href) || seen.has(href)) continue;
      if (!extRe.test(href) && !modRe.test(href)) continue;
      seen.add(href);
      const label = (a.innerText || a.title || href.split('/').pop() || 'file').replace(/\\s+/g, ' ').trim().slice(0, 120);
      links.push({ url: href, label: label || href });
      if (links.length >= ${MAX_LMS_FILES}) break;
    }
    const notes = (document.body ? document.body.innerText : '').replace(/\\s+\\n/g, '\\n').trim().slice(0, 4000);
    return { title: document.title || '', url: location.href, links, notes };
  })()`, true);
  return result;
});

ipcMain.handle('atelier:lms-download', async (event, payload) => {
  assertSender(event, isCaptureSender);
  if (!lmsWindow || lmsWindow.isDestroyed()) {
    throw new Error(dt('errLoginClosed'));
  }
  const saved = readSavedConfig();
  if (!saved.workspacePath) {
    throw new Error(dt('errRunWizardFirst'));
  }
  const courseId = slugifyCourseId(payload?.courseId || 'general');
  const items = Array.isArray(payload?.items) ? payload.items.slice(0, MAX_LMS_FILES) : [];
  if (!items.length) throw new Error(dt('errNoFilesSelected'));

  const rawDir = path.join(saved.workspacePath, 'sources', courseId, 'raw');
  const preDir = path.join(saved.workspacePath, 'sources', courseId, 'preprocessed');
  fs.mkdirSync(rawDir, { recursive: true });
  fs.mkdirSync(preDir, { recursive: true });

  const lmsSession = lmsWindow.webContents.session;
  const safeRawRoot = path.resolve(rawDir);
  let downloaded = 0;
  const failed = [];

  for (const item of items) {
    const url = String(item?.url || '').trim();
    if (isBlockedLmsUrl(url, lmsInitialOrigin)) {
      failed.push(item?.label || url);
      continue;
    }
    try {
      const isModResource = /mod\/resource\/view\.php/i.test(url);
      let fetchUrl = url;
      if (isModResource) {
        const parsed = new URL(url);
        if (parsed.searchParams.get('redirect') !== '1') {
          parsed.searchParams.set('redirect', '1');
          fetchUrl = parsed.toString();
        }
      }
      if (isBlockedLmsUrl(fetchUrl, lmsInitialOrigin)) {
        failed.push(item.label || url);
        continue;
      }
      let resolvedUrl = fetchUrl;
      let { res, finalUrl } = await fetchFollowingSafeRedirects(lmsSession, fetchUrl, lmsInitialOrigin);
      resolvedUrl = finalUrl;
      if (!res.ok) {
        failed.push(item.label || url);
        continue;
      }
      let contentType = (res.headers.get('content-type') || '').toLowerCase();
      let buf;
      if (isModResource && contentType.includes('text/html')) {
        const htmlBuf = await readResponseBounded(res, MAX_LMS_FILE_BYTES);
        const html = htmlBuf.toString('utf8');
        const match = /https?:\/\/[^"'\s<>]+pluginfile\.php[^"'\s<>]+/i.exec(html);
        const directUrl = match ? match[0].replace(/&amp;/gi, '&') : '';
        if (directUrl) {
          if (isBlockedLmsUrl(directUrl, lmsInitialOrigin)) {
            failed.push(item.label || url);
            continue;
          }
          const next = await fetchFollowingSafeRedirects(lmsSession, directUrl, lmsInitialOrigin);
          res = next.res;
          resolvedUrl = next.finalUrl;
          if (!res.ok) {
            failed.push(item.label || url);
            continue;
          }
          contentType = (res.headers.get('content-type') || '').toLowerCase();
          buf = await readResponseBounded(res, MAX_LMS_FILE_BYTES);
        } else {
          buf = htmlBuf;
        }
      } else {
        buf = await readResponseBounded(res, MAX_LMS_FILE_BYTES);
      }
      const cd = res.headers.get('content-disposition') || '';
      const cdMatch = /filename\*?=(?:UTF-8'')?"?([^";\r\n]+)"?/i.exec(cd);
      const urlPathName = path.basename(new URL(resolvedUrl).pathname) || 'download';
      const rawName = cdMatch ? decodeURIComponent(cdMatch[1]) : urlPathName;
      const fallbackExt = contentType.includes('pdf') ? '.pdf' : contentType.includes('html') ? '.html' : '';
      let fileName = sanitizeFilename(rawName, fallbackExt);
      const ext = path.extname(fileName);
      const stem = ext ? fileName.slice(0, -ext.length) : fileName;
      let suffix = 2;
      while (fs.existsSync(path.resolve(safeRawRoot, fileName))) {
        fileName = `${stem}_${suffix}${ext}`;
        suffix++;
      }
      const dest = path.resolve(safeRawRoot, fileName);
      if (!dest.startsWith(safeRawRoot + path.sep)) {
        failed.push(item.label || url);
        continue;
      }
      fs.writeFileSync(dest, buf);
      downloaded++;
    } catch (err) {
      if (err && err.message === 'FILE_TOO_LARGE') {
        failed.push(`${item.label || url} (over 50 MB)`);
      } else {
        failed.push(item.label || url);
      }
    }
  }

  const processed = await preprocessCourseFolder(rawDir, preDir, {
    pageTitle: String(payload?.pageTitle || ''),
    pageUrl: String(payload?.pageUrl || ''),
    pageNotes: String(payload?.pageNotes || ''),
  });

  return {
    ok: true,
    downloaded,
    failed,
    rawDir,
    preDir,
    indexFile: processed.indexFile,
    aiBundleFile: processed.aiBundleFile,
  };
});

ipcMain.handle('atelier:prepare-workspace', async (event, rawConfig) => {
  assertSender(event, isWizardSender);
  const cfg = validateAndNormalizeConfig(rawConfig);
  const templateDir = getResourcePath('template');
  if (!fs.existsSync(templateDir)) {
    throw new Error(dt('errMissingTemplate'));
  }

  const existingMarker =
    fs.existsSync(path.join(cfg.workspaceDir, 'workspace-bundle.json')) ||
    fs.existsSync(path.join(cfg.workspaceDir, 'src', 'term.config.ts'));
  if (existingMarker && !rawConfig?.allowOverwrite) {
    const choice = await dialog.showMessageBox(mainWindow, {
      type: 'warning',
      buttons: [dt('cancel'), dt('overwriteBtn')],
      defaultId: 0,
      cancelId: 0,
      title: dt('overwriteTitle'),
      message: dt('overwriteMsg'),
      detail: dt('overwriteDetail'),
    });
    if (choice.response !== 1) {
      throw new Error(dt('errCancelledOverwrite'));
    }
  }

  fs.mkdirSync(cfg.workspaceDir, { recursive: true });
  rememberAllowedDir(cfg.workspaceDir);
  fs.cpSync(templateDir, cfg.workspaceDir, { recursive: true });

  // Remove starter sample course and create configured courses
  const sampleDir = path.join(cfg.workspaceDir, 'src', 'data', 'sample-101');
  if (fs.existsSync(sampleDir)) {
    fs.rmSync(sampleDir, { recursive: true, force: true });
  }

  fs.writeFileSync(
    path.join(cfg.workspaceDir, 'src', 'term.config.ts'),
    buildTermConfigTs(cfg),
    'utf8'
  );

  fs.mkdirSync(path.join(cfg.workspaceDir, 'sources'), { recursive: true });
  for (let i = 0; i < cfg.courses.length; i++) {
    const course = cfg.courses[i];
    const courseDir = path.join(cfg.workspaceDir, 'src', 'data', course.id);
    const chaptersDir = path.join(courseDir, 'chapters');
    fs.mkdirSync(chaptersDir, { recursive: true });
    fs.writeFileSync(path.join(courseDir, 'meta.ts'), buildCourseMetaTs(course, i), 'utf8');
    fs.writeFileSync(path.join(chaptersDir, 'ch00.ts'), buildStarterChapterTs(course), 'utf8');

    // Create empty source folder for student PDFs/TDs
    fs.mkdirSync(path.join(cfg.workspaceDir, 'sources', course.id), { recursive: true });
  }

  fs.writeFileSync(
    path.join(cfg.workspaceDir, 'src', 'data', 'index.ts'),
    buildDataIndexTs(cfg.courses),
    'utf8'
  );

  // Also emit a runtime JSON bundle so launching the desktop app immediately displays the configured courses without npm build.
  const storageSlug = slugifyStorageSlug(`${cfg.appName}-${cfg.termBadge}`);
  const bundle = {
    kind: 'term-bundle',
    term: {
      appName: cfg.appName,
      termBadge: cfg.termBadge,
      sessionTitle: cfg.sessionTitle,
      sessionSubtitle: cfg.sessionSubtitle,
      storageKey: `kibo:${storageSlug}:v1`,
      schedulePreset: cfg.schedulePreset,
      ...(cfg.personalSchedule ? { personalSchedule: cfg.personalSchedule } : {}),
      period: {
        start: cfg.periodStart,
        end: cfg.periodEnd,
        label: 'Study schedule',
      },
    },
    courses: cfg.courses.map((course, idx) => {
      const [colorVar, softColorVar] = COURSE_COLORS[idx % COURSE_COLORS.length];
      const isTba = course.examDate === 'TBA';
      const dateLabel = isTba ? 'TBA' : formatReadableDate(course.examDate);
      return {
        id: course.id,
        code: course.code,
        title: course.title,
        shortTitle: course.code,
        professor: course.professor,
        colorVar,
        softColorVar,
        exam: {
          dateIso: isTba ? 'TBA' : `${course.examDate}T${course.timeStart}:00`,
          dateLabel,
          timeLabel: isTba ? 'TBA' : `${course.timeStart} – ${course.timeEnd}`,
          durationLabel: isTba ? 'TBA' : computeDurationLabel(course.timeStart, course.timeEnd),
          format: course.format,
          room: course.room,
          conditions: course.conditions,
          weightSummary: 'TBA',
        },
        professorAdviceMarkdown: '',
        // Same shape as a course added in the app: the student edits the chapters there, an agent can write them.
        plannedChapters: [
          {
            id: 'ch01',
            num: 1,
            title: rawConfig?.lang === 'fr' ? 'Chapitre 1' : 'Chapter 1',
            sourceLabel: '',
            description: '',
            selfStudy: true,
          },
        ],
        chapters: [],
      };
    }),
  };
  fs.writeFileSync(path.join(cfg.workspaceDir, 'workspace-bundle.json'), JSON.stringify(bundle, null, 2), 'utf8');

  // Install portable agent skill to selected directories
  const installedSkills = [];
  const skillSrc = path.join(templateDir, 'skills', 'kibo', 'SKILL.md');
  if (fs.existsSync(skillSrc)) {
    const home = os.homedir();
    for (const targetId of cfg.skillTargets) {
      const target = SKILL_TARGETS[targetId];
      if (!target) continue;
      const destDir = path.join(home, target.relPath);
      fs.mkdirSync(destDir, { recursive: true });
      fs.copyFileSync(skillSrc, path.join(destDir, 'SKILL.md'));
      installedSkills.push(destDir);
    }
  }

  const saved = readSavedConfig();
  const nextLang = rawConfig && (rawConfig.lang === 'fr' || rawConfig.lang === 'en') ? rawConfig.lang : saved.lang;
  writeSavedConfig({
    ...saved,
    workspacePath: cfg.workspaceDir,
    saveConfirmed: true,
    setupPending: true,
    theme: cfg.theme,
    entryMode: cfg.entryMode,
    ...(nextLang ? { lang: nextLang } : {}),
    updatedAt: Date.now(),
  });
  buildMenu();

  return {
    ok: true,
    workspaceDir: cfg.workspaceDir,
    coursesCreated: cfg.courses.map((c) => c.code),
    installedSkills,
  };
});

app.whenReady().then(async () => {
  if (IS_SMOKE_TEST) {
    try {
      await runSmokeTest();
      if (staticServer) {
        staticServer.close();
        staticServer = null;
      }
      console.log('[smoke-test] PASS');
      app.exit(0);
    } catch (err) {
      if (staticServer) {
        staticServer.close();
        staticServer = null;
      }
      console.error(`[smoke-test] FAIL: ${err && err.message ? err.message : String(err)}`);
      app.exit(1);
    }
    return;
  }

  // Two windows would run two engines on the same files
  if (!app.requestSingleInstanceLock()) return app.quit();
  app.on('second-instance', () => {
    if (mainWindow?.isMinimized()) mainWindow.restore();
    mainWindow?.focus();
  });

  buildMenu();
  createWindow();
  startUpdates({ app, dialog, dt });

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('before-quit', () => {
  quitting = true;
  examServer?.stop();
});

app.on('window-all-closed', () => {
  if (IS_SMOKE_TEST) return;
  if (staticServer) {
    staticServer.close();
    staticServer = null;
  }
  if (process.platform !== 'darwin') app.quit();
});
