const { app, BrowserWindow, dialog, ipcMain, Menu, session, shell } = require('electron');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { preprocessCourseFolder } = require('./preprocess.cjs');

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
    relPath: '.agents/skills/study-atelier',
  },
  claude: {
    id: 'claude',
    label: 'Claude Code',
    relPath: '.claude/skills/study-atelier',
  },
  codex: {
    id: 'codex',
    label: 'Codex CLI',
    relPath: '.codex/skills/study-atelier',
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
const TIME_RE = /^\d{2}:\d{2}$/;
const SLUG_RE = /^[a-z0-9-]+$/;

let mainWindow = null;
let captureWindow = null;
let lmsWindow = null;
let lmsInitialOrigin = null;
let staticServer = null;
let serverPort = null;
let servedRoot = null;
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
  if (h === 'localhost' || h.endsWith('.localhost') || h === '::1' || h === '0.0.0.0') {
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
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(h);
  if (m) {
    const a = Number(m[1]);
    const b = Number(m[2]);
    if (a === 127 || a === 10 || a === 0) return true;
    if (a === 169 && b === 254) return true;
    if (a === 192 && b === 168) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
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
  if (
    allowedOrigin &&
    parsed.origin === allowedOrigin &&
    (parsed.protocol === 'https:' || parsed.protocol === 'http:')
  ) {
    return false;
  }
  if (parsed.protocol !== 'https:') {
    return true;
  }
  return isPrivateOrLocalHost(parsed.hostname);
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

function startStaticServer(rootDir) {
  return new Promise((resolve, reject) => {
    if (staticServer && servedRoot === rootDir && serverPort) {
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

      server.on('error', reject);
      server.listen(0, '127.0.0.1', () => {
        const addr = server.address();
        staticServer = server;
        servedRoot = safeRoot;
        serverPort = addr.port;
        resolve(`http://127.0.0.1:${serverPort}/`);
      });
    });
  });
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
  const storageSlug = slugifyCourseId(`${cfg.appName}-${cfg.termBadge}`);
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
  /** Campus events automatically get round-trip commute buffers when \`commuteMin > 0\`. */
  location?: 'campus' | 'home' | 'other';
}

export interface PersonalScheduleConfig {
  /** One-way commute time to/from campus in minutes. */
  commuteMin: number;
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
  storageKey: ${JSON.stringify(`study-atelier:${storageSlug}:v1`)},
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
    weightSummary: 'Edit in src/data/' + ${JSON.stringify(course.id)} + '/meta.ts',
  },
  professorAdviceMarkdown: 'Add grading details, exam format rules, and professor advice here.',
  plannedChapters: [
    {
      id: 'ch00',
      num: 0,
      title: 'Course Overview & Key Concepts',
      sourceLabel: 'Syllabus / Lecture 0',
      description: 'Starter chapter generated by the Study Atelier installer. Replace with your lectures.',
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
  summary: ${JSON.stringify(`Starter chapter for ${course.code} — ${course.title}. Use your AI assistant with skills/study-atelier/SKILL.md to populate chapters from your lectures.`)},
  estimatedMinutes: 20,
  sections: [
    {
      id: 'overview',
      title: 'Getting Started',
      markdown: ${JSON.stringify(`Welcome to **${course.code} (${course.title})**.

:::callout tip
Drop your lecture PDFs, TDs, and notes into a \`sources/${course.id}/\` folder, then ask your AI assistant to populate this course using \`skills/study-atelier/SKILL.md\` and \`SCHEMA.md\`.
:::`)},
      keyPoints: ['Keep existing IDs stable when adding weekly chapters mid-term.'],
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
  quiz: [
    {
      id: 'q-01',
      type: 'tf',
      q: 'Renaming chapter or question IDs mid-term keeps existing progress intact.',
      answer: false,
      explain: 'Progress keys embed the course, chapter, and item IDs, so keep existing IDs stable.',
    },
  ],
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
${imports}

/** Ordered chronologically by exam date. */
export const COURSES: CourseMeta[] = [${list}];

export function getCourse(id: CourseId): CourseMeta {
  return COURSES.find((c) => c.id === id) ?? COURSES[0];
}

export function getChapter(courseId: CourseId, chapterId: string): Chapter | undefined {
  return getCourse(courseId).chapters.find((ch) => ch.id === chapterId);
}

export const ALL_CHAPTERS: Chapter[] = COURSES.flatMap((c) => c.chapters);
`;
}

function validateAndNormalizeConfig(raw) {
  if (!raw || typeof raw !== 'object') throw new Error('Invalid configuration payload.');

  const workspaceDir = String(raw.workspaceDir || '').trim();
  if (!workspaceDir || !path.isAbsolute(workspaceDir)) {
    throw new Error('Please choose a valid workspace folder.');
  }

  const appName = String(raw.appName || 'Atelier').trim().slice(0, 40) || 'Atelier';
  const termBadge = String(raw.termBadge || 'Term').trim().slice(0, 20) || 'Term';
  const periodStart = String(raw.periodStart || '').trim();
  const periodEnd = String(raw.periodEnd || '').trim();
  if (!DATE_RE.test(periodStart) || !DATE_RE.test(periodEnd) || periodStart > periodEnd) {
    throw new Error('Study period dates must be valid YYYY-MM-DD with start <= end.');
  }

  if (!Array.isArray(raw.courses) || raw.courses.length === 0) {
    throw new Error('Add at least one course before preparing your workspace.');
  }

  const seenIds = new Set();
  const courses = raw.courses.map((c) => {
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
    if (!isTba && !DATE_RE.test(examDateRaw)) throw new Error(`Invalid exam date for ${code} (expected YYYY-MM-DD or TBA).`);
    if (!isTba && (!TIME_RE.test(timeStart) || !TIME_RE.test(timeEnd))) {
      throw new Error(`Invalid exam time for ${code} (expected HH:MM).`);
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
  const commuteRaw = Number(raw.commuteMin ?? 0);
  const commuteMin = Number.isFinite(commuteRaw) ? Math.max(0, Math.min(240, Math.round(commuteRaw))) : 0;

  const personalSchedule =
    commuteMin > 0
      ? {
          commuteMin,
          dayStart: schedulePreset === 'early' ? '08:00' : '08:30',
          dayEnd: schedulePreset === 'early' ? '19:30' : '22:00',
          blockMin: 90,
          breakMin: 15,
          meals: [
            { start: '12:30', end: '13:30', title: 'Lunch' },
            { start: '19:00', end: '20:00', title: 'Dinner' },
          ],
          busyEvents: [],
        }
      : undefined;

  const skillTargets = Array.isArray(raw.skillTargets)
    ? raw.skillTargets.filter((id) => typeof id === 'string' && id in SKILL_TARGETS)
    : [];

  return {
    workspaceDir: path.resolve(workspaceDir),
    appName,
    termBadge,
    sessionTitle: `${termBadge} Exam Session`,
    sessionSubtitle: `Focused study desk across ${courses.map((c) => c.code).join(', ')}.`,
    periodStart,
    periodEnd,
    schedulePreset,
    ...(personalSchedule ? { personalSchedule } : {}),
    courses,
    skillTargets,
  };
}

function loadWizard() {
  if (!mainWindow) return;
  mainWindow.loadFile(path.join(__dirname, 'wizard.html'));
}

async function loadApp() {
  if (!mainWindow) return;
  const distDir = resolveAppDistDir();
  const url = await startStaticServer(distDir);
  await mainWindow.loadURL(url);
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
    title: 'Study Atelier — Moodle / LMS Capture',
    backgroundColor: '#131620',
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
      label: 'Study Atelier',
      submenu: [
        {
          label: 'Run Setup Wizard / New Term',
          click: () => loadWizard(),
        },
        {
          label: 'Capture Course Materials (Moodle / LMS)…',
          click: () => openCaptureWindow(),
        },
        {
          label: 'Open Workspace Folder',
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
        { label: 'Reload', role: 'reload' },
        { label: 'Toggle Developer Tools', role: 'toggleDevTools' },
        { type: 'separator' },
        { label: 'Quit', role: 'quit' },
      ],
    },
    {
      label: 'Edit',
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
  mainWindow = new BrowserWindow({
    width: 1180,
    height: 820,
    minWidth: 760,
    minHeight: 560,
    title: 'Study Atelier',
    backgroundColor: '#131620',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    openExternalIfSafe(url);
    return { action: 'deny' };
  });

  mainWindow.webContents.on('will-navigate', (event, url) => {
    let allowed = false;
    try {
      const parsed = new URL(url);
      const isWizard = parsed.href === WIZARD_URL;
      const isLocalServer =
        Boolean(serverPort) &&
        parsed.protocol === 'http:' &&
        parsed.origin === `http://127.0.0.1:${serverPort}`;
      allowed = isWizard || isLocalServer;
    } catch {
      allowed = false;
    }
    if (!allowed) {
      event.preventDefault();
      openExternalIfSafe(url);
    }
  });

  const saved = readSavedConfig();
  if (saved.workspacePath && fs.existsSync(saved.workspacePath)) {
    loadApp().catch(() => loadWizard());
  } else {
    loadWizard();
  }
}

ipcMain.handle('atelier:get-status', () => {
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
    skillOptions,
  };
});

ipcMain.handle('atelier:pick-folder', async () => {
  const result = await dialog.showOpenDialog(mainWindow, {
    title: 'Choose folder for your Study Atelier workspace',
    properties: ['openDirectory', 'createDirectory'],
  });
  if (result.canceled || !result.filePaths.length) return null;
  const picked = result.filePaths[0];
  rememberAllowedDir(picked);
  return picked;
});

ipcMain.handle('atelier:open-folder', async (_event, dir) => {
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

ipcMain.handle('atelier:launch-app', async () => {
  await loadApp();
  return true;
});

ipcMain.handle('atelier:open-capture', () => {
  openCaptureWindow();
  return true;
});

ipcMain.handle('atelier:save-catalog-bundle', (_event, jsonText) => {
  const saved = readSavedConfig();
  if (!saved.workspacePath || typeof jsonText !== 'string') return { ok: false };
  if (Buffer.byteLength(jsonText, 'utf8') > MAX_CATALOG_BUNDLE_BYTES) {
    throw new Error('Catalog bundle exceeds 5 MB limit.');
  }
  const parsed = JSON.parse(jsonText);
  if (!parsed || typeof parsed !== 'object' || parsed.kind !== 'term-bundle' || !Array.isArray(parsed.courses)) {
    throw new Error('Invalid catalog bundle.');
  }
  assertSafeJsonObject(parsed);
  const dest = path.join(saved.workspacePath, 'workspace-bundle.json');
  fs.mkdirSync(saved.workspacePath, { recursive: true });
  fs.writeFileSync(dest, JSON.stringify(parsed, null, 2), 'utf8');
  return { ok: true };
});

ipcMain.handle('atelier:lms-get-courses', () => {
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

ipcMain.handle('atelier:lms-open', async (_event, url) => {
  if (typeof url !== 'string') {
    throw new Error('Invalid URL (expected http:// or https://).');
  }
  let parsed;
  try {
    parsed = new URL(url.trim());
  } catch {
    throw new Error('Invalid URL (expected http:// or https://).');
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error('Invalid URL (expected http:// or https://).');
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
    title: 'Sign in to your Course Platform (Ephemeral Session)',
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
  lmsWindow.webContents.on('will-navigate', (event, navUrl) => {
    let allowed = false;
    try {
      const navParsed = new URL(navUrl);
      allowed =
        navParsed.protocol === 'https:' ||
        (lmsInitialOrigin !== null && navParsed.origin === lmsInitialOrigin);
    } catch {
      allowed = false;
    }
    if (!allowed) {
      event.preventDefault();
    }
  });
  lmsWindow.on('closed', () => {
    ephemeralSession.clearStorageData().catch(() => {});
    ephemeralSession.clearCache().catch(() => {});
    lmsWindow = null;
    lmsInitialOrigin = null;
  });
  await lmsWindow.loadURL(trimmedUrl);
  return true;
});

ipcMain.handle('atelier:lms-scan', async () => {
  if (!lmsWindow || lmsWindow.isDestroyed()) {
    throw new Error('Open the login window first.');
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

ipcMain.handle('atelier:lms-download', async (_event, payload) => {
  if (!lmsWindow || lmsWindow.isDestroyed()) {
    throw new Error('Login window is closed. Re-open it and sign in first.');
  }
  const saved = readSavedConfig();
  if (!saved.workspacePath) {
    throw new Error('Run the Setup Wizard first to create your workspace folder.');
  }
  const courseId = slugifyCourseId(payload?.courseId || 'general');
  const items = Array.isArray(payload?.items) ? payload.items.slice(0, MAX_LMS_FILES) : [];
  if (!items.length) throw new Error('No files selected.');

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
      let res = await lmsSession.fetch(fetchUrl);
      if (!res.ok) {
        failed.push(item.label || url);
        continue;
      }
      if (res.url && isBlockedLmsUrl(res.url, lmsInitialOrigin)) {
        if (res.body && typeof res.body.cancel === 'function') {
          await res.body.cancel().catch(() => {});
        }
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
          resolvedUrl = directUrl;
          res = await lmsSession.fetch(directUrl);
          if (!res.ok) {
            failed.push(item.label || url);
            continue;
          }
          if (res.url && isBlockedLmsUrl(res.url, lmsInitialOrigin)) {
            if (res.body && typeof res.body.cancel === 'function') {
              await res.body.cancel().catch(() => {});
            }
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
      const urlPathName = path.basename(new URL(res.url || resolvedUrl).pathname) || 'download';
      const rawName = cdMatch ? decodeURIComponent(cdMatch[1]) : urlPathName;
      const fallbackExt = contentType.includes('pdf') ? '.pdf' : contentType.includes('html') ? '.html' : '';
      const fileName = sanitizeFilename(rawName, fallbackExt);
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

  const processed = preprocessCourseFolder(rawDir, preDir, {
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

ipcMain.handle('atelier:prepare-workspace', async (_event, rawConfig) => {
  const cfg = validateAndNormalizeConfig(rawConfig);
  const templateDir = getResourcePath('template');
  if (!fs.existsSync(templateDir)) {
    throw new Error('Bundled template resources are missing. Rebuild the desktop app.');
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
  const storageSlug = slugifyCourseId(`${cfg.appName}-${cfg.termBadge}`);
  const bundle = {
    kind: 'term-bundle',
    term: {
      appName: cfg.appName,
      termBadge: cfg.termBadge,
      sessionTitle: cfg.sessionTitle,
      sessionSubtitle: cfg.sessionSubtitle,
      storageKey: `study-atelier:${storageSlug}:v1`,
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
          weightSummary: `Edit in src/data/${course.id}/meta.ts`,
        },
        professorAdviceMarkdown: 'Add grading details, exam format rules, and professor advice here.',
        plannedChapters: [
          {
            id: 'ch00',
            num: 0,
            title: 'Course Overview & Key Concepts',
            sourceLabel: 'Syllabus / Lecture 0',
            description: 'Starter chapter generated by the Study Atelier installer.',
          },
        ],
        chapters: [
          {
            id: 'ch00',
            courseId: course.id,
            num: 0,
            title: 'Course Overview & Key Concepts',
            sources: ['Starter chapter — add your lecture slides and TDs'],
            summary: `Starter chapter for ${course.code} — ${course.title}. Use the Import / AI tab to add chapters from ChatGPT, Claude, or Gemini.`,
            estimatedMinutes: 20,
            sections: [
              {
                id: 'overview',
                title: 'Getting Started',
                markdown: `Welcome to **${course.code} (${course.title})**.\n\n:::callout tip\nOpen the **Import / AI** tab to copy a ready-made prompt, paste it with your PDFs into ChatGPT, Claude, or Gemini, and drop the returned \`.json\` file right here.\n:::`,
                keyPoints: ['Keep existing IDs stable when adding weekly chapters mid-term.'],
              },
            ],
            glossary: [
              {
                id: 'g-exam',
                term: 'Exam format',
                def: isTba
                  ? `${course.format} exam (date TBA) in ${course.room}.`
                  : `${course.format} exam on ${dateLabel} (${course.timeStart} – ${course.timeEnd}) in ${course.room}.`,
              },
            ],
            flashcards: [
              {
                id: 'fc-01',
                q: `When is the ${course.code} exam?`,
                a: isTba
                  ? `TBA (${course.room}, ${course.format}).`
                  : `${dateLabel}, ${course.timeStart} – ${course.timeEnd} (${course.room}, ${course.format}).`,
                tag: 'Logistics',
              },
            ],
            quiz: [
              {
                id: 'q-01',
                type: 'tf',
                q: 'Renaming chapter or question IDs mid-term keeps existing progress intact.',
                answer: false,
                explain: 'Progress keys embed the course, chapter, and item IDs, so keep existing IDs stable.',
              },
            ],
            exercises: [],
          },
        ],
      };
    }),
  };
  fs.writeFileSync(path.join(cfg.workspaceDir, 'workspace-bundle.json'), JSON.stringify(bundle, null, 2), 'utf8');

  // Install portable AI skill to selected directories
  const installedSkills = [];
  const skillSrc = path.join(templateDir, 'skills', 'study-atelier', 'SKILL.md');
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

  writeSavedConfig({ workspacePath: cfg.workspaceDir, updatedAt: Date.now() });

  return {
    ok: true,
    workspaceDir: cfg.workspaceDir,
    coursesCreated: cfg.courses.map((c) => c.code),
    installedSkills,
  };
});

app.whenReady().then(() => {
  buildMenu();
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (staticServer) {
    staticServer.close();
    staticServer = null;
  }
  if (process.platform !== 'darwin') app.quit();
});
