import { useMemo, useRef, useState } from 'react';
import { Check, Copy, Download, Globe, RotateCcw, Upload } from 'lucide-react';
import { useCourseCatalog } from '../store/courseStore';
import { useStudyStore } from '../store/useStudyStore';
import type { CourseMeta } from '../types/course';
import { buildCourseSynthesisMarkdown, downloadSynthesisPack } from '../utils/synthesisExport';

function buildSchedulePrompt(): string {
  return `You are helping me configure a realistic, commute-aware personal study timetable for Kibo.

TASK:
1. Read the timetable I attach (PDF, screenshot, text, or calendar export). Extract every recurring class, lab, TD, or seminar with its ISO weekday (1=Mon .. 7=Sun) or exact YYYY-MM-DD date, start/end HH:MM, title, location ("campus", "home", or "other"), and exact "campus" name (e.g. "ULB Solbosch", "ULB Erasme", "UCL LLN").
2. BEFORE outputting any JSON, ask me these 6 short personalization questions and wait for my reply:
   - Which campuses do you attend, and what is your one-way commute time (minutes) between home and each campus?
   - If you switch campuses during the same day (e.g. Solbosch → Erasme), how many minutes does that transfer take?
   - What is your earliest daily study start (HH:MM) and evening cutoff (HH:MM)?
   - Which meal windows (HH:MM–HH:MM) should be protected whenever you are not in class?
   - Do you have recurring sport, work, or personal commitments not on the timetable?
   - What is your max target study time per day, preferred block length (e.g. 60/90/120 min), breathing buffer between events (5–10 min), and preferred weekly rest day?
3. Once I answer, output ONLY valid JSON matching this schema (no invented classes):

{
  "kind": "schedule-bundle",
  "personalSchedule": {
    "commuteMin": 30,
    "commuteByCampus": { "ULB Solbosch": 25, "ULB Erasme": 40, "UCL LLN": 50 },
    "campusTransfers": { "ULB Solbosch->ULB Erasme": 35 },
    "transitionMin": 10,
    "dayStart": "08:30",
    "dayEnd": "21:30",
    "blockMin": 90,
    "breakMin": 15,
    "maxDailyStudyMin": 300,
    "restWeekdays": [7],
    "meals": [
      { "start": "12:15", "end": "13:15", "title": "Lunch" },
      { "start": "19:00", "end": "20:00", "title": "Dinner" }
    ],
    "busyEvents": [
      { "day": 1, "start": "09:00", "end": "11:00", "title": "ALGO301 Lecture", "location": "campus", "campus": "ULB Solbosch" },
      { "day": 1, "start": "14:00", "end": "16:00", "title": "BIO201 Lab", "location": "campus", "campus": "ULB Erasme" },
      { "day": 3, "start": "18:00", "end": "19:30", "title": "Sport", "location": "other" }
    ]
  }
}

Rules: dayStart < dayEnd, every event must have start < end (HH:MM), commute/transfer times 0..240, transitionMin 0..30, location in "campus"|"home"|"other".`;
}

function buildSkeletonPrompt(): string {
  return `You are creating the SHORT term skeleton for Kibo (my interactive study app).
Keep this response compact (NO full chapter bodies yet — we will add one chapter at a time next).
Output ONLY raw JSON matching this schema:

{
  "kind": "term-bundle",
  "term": {
    "appName": "Kibo",
    "termBadge": "Spring 2027",
    "sessionTitle": "Spring 2027 Exam Session",
    "sessionSubtitle": "Focused study desk",
    "storageKey": "kibo-spring-2027:v1",
    "schedulePreset": "semester",
    "period": { "start": "2027-02-01", "end": "2027-06-20", "label": "Study schedule" }
  },
  "courses": [
    {
      "id": "cs101",
      "code": "CS101",
      "title": "Course Title",
      "shortTitle": "CS101",
      "professor": "Prof. Name",
      "colorVar": "var(--course-1)",
      "softColorVar": "var(--course-1-soft)",
      "exam": {
        "dateIso": "TBA",
        "dateLabel": "TBA",
        "timeLabel": "TBA",
        "durationLabel": "TBA",
        "format": "Written",
        "room": "TBA",
        "conditions": "Check syllabus",
        "weightSummary": "TBA"
      },
      "professorAdviceMarkdown": "Summary of grading rules and tips.",
      "plannedChapters": [
        { "id": "ch00", "num": 0, "title": "Lecture 0 Title", "sourceLabel": "Lecture 0", "description": "Short summary" }
      ],
      "chapters": []
    }
  ]
}

Rules: use "TBA" for unknown exam dates, lowercase hyphenated course IDs, and unique chapter IDs.`;
}

function buildChapterPrompt(course: CourseMeta): string {
  const existingIds = course.chapters.map((ch) => ch.id);
  const nextNum = course.chapters.length ? Math.max(...course.chapters.map((c) => c.num)) + 1 : 0;
  const nextId = `ch${String(nextNum).padStart(2, '0')}`;
  const queued = course.plannedChapters.find((p) => !existingIds.includes(p.id));
  const targetId = queued ? queued.id : nextId;
  const targetNum = queued ? queued.num : nextNum;
  const targetTitle = queued ? queued.title : `Lecture ${targetNum} Title`;

  return `Add ONE rigorous, exam-ready chapter to my existing Kibo course WITHOUT resetting my progress.
Course: ${course.code} — ${course.title} (courseId: "${course.id}")
Already authored chapter IDs (DO NOT overwrite unless asked): ${existingIds.length ? existingIds.join(', ') : 'none yet'}
Target chapter: id="${targetId}", num=${targetNum}, title="${targetTitle}"

QUALITY & RIGOR BAR (must match or exceed the attached slides/TDs):
1. EXHAUSTIVE COVERAGE: Cover 100% of every slide, page, figure, table, formula, algorithm, and TD problem in the attached material. Never skip edge cases or summarize superficially. Reconstruct pseudocode/diagrams cleanly in Markdown or ASCII/code blocks.
2. SCIENTIFIC HONESTY: Never fabricate formulas, numbers, or references. Cite exact filenames/pages in "sources". Explicitly label any answer not printed in the sources as "[Derived solution]" and any helpful extra intuition beyond the slides as "[Beyond slides]".
3. QUANTITY TARGETS (scale to source density):
   - Dense chapter (20+ slides or with TD/lab): 25–40 flashcards, 25–45 quiz questions (mix single/multi "mcq", "tf", and "short"), 8–15 exercises (reproduce ALL TD/sheet problems with progressive hints + full step-by-step derivations), 15–30 glossary terms.
   - Light/intro chapter: 12–20 flashcards, 12–20 quiz questions, 4–6 exercises, 10–15 glossary terms.
4. EXPLANATIONS THAT TEACH: Every quiz "explain" must state WHY the correct answer holds AND briefly explain why tempting distractors fail. Every exercise solution must show intermediate algebraic/logical steps and units.

Output ONLY valid JSON matching this schema:

{
  "kind": "chapter-bundle",
  "courseId": "${course.id}",
  "chapter": {
    "id": "${targetId}",
    "courseId": "${course.id}",
    "num": ${targetNum},
    "title": "${targetTitle}",
    "sources": ["Lecture filename.pdf (pp. 1–42)", "TD1.pdf"],
    "summary": "Concise 1-2 sentence summary.",
    "estimatedMinutes": 60,
    "sections": [
      {
        "id": "${targetId}-s1",
        "title": "Section Title",
        "markdown": "Complete study text with **bold**, tables, code blocks, $inline$ and $$display$$ LaTeX, and :::def / :::theorem / :::algo / :::example / :::intuition / :::warn / :::exam / :::code / :::note / :::tip callout blocks.",
        "keyPoints": ["Key exam takeaway 1", "Key exam takeaway 2"]
      }
    ],
    "glossary": [{ "id": "${targetId}-g1", "term": "Term", "def": "Precise definition." }],
    "flashcards": [{ "id": "${targetId}-fc1", "q": "Question?", "a": "Crisp answer.", "tag": "Core" }],
    "quiz": [
      { "id": "${targetId}-q1", "type": "mcq", "q": "Question?", "options": ["A", "B", "C", "D"], "answer": 0, "explain": "Why A is correct, and why B/C/D fail." },
      { "id": "${targetId}-q2", "type": "tf", "q": "Statement.", "answer": true, "explain": "Exact justification." },
      { "id": "${targetId}-q3", "type": "short", "q": "Short answer question?", "answer": "Model answer", "explain": "Key points graded." }
    ],
    "exercises": [
      { "id": "${targetId}-ex1", "title": "TD1 — Ex 1", "source": "TD1.pdf p. 2", "difficulty": "medium", "statement": "Full problem statement.", "hints": ["Progressive hint 1", "Hint 2"], "solution": "Complete step-by-step derivation with units." }
    ]
  }
}

Formatting rules: keep all IDs unique, balance EVERY $ and $$ math delimiter outside code blocks, and use 0-based MCQ answer indices (number or number[] for multi-select). If the chapter is very dense, split it cleanly across two sequential messages rather than dropping exercises.`;
}

export function ImportView() {
  const { courses, termConfig, isCustom, importJsonText, importIcsText, resetToBuiltIn, exportCatalogJson } = useCourseCatalog();
  const { state } = useStudyStore();
  const [selectedCourseId, setSelectedCourseId] = useState(courses[0]?.id ?? '');
  const [commuteMin, setCommuteMin] = useState(termConfig.personalSchedule?.commuteMin ?? 30);
  const [rawText, setRawText] = useState('');
  const [dragging, setDragging] = useState(false);
  const [status, setStatus] = useState<{ kind: 'ok' | 'error'; message: string; errors?: string[] } | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const selectedCourse = courses.find((c) => c.id === selectedCourseId) ?? courses[0];
  const schedulePrompt = useMemo(() => buildSchedulePrompt(), []);
  const skeletonPrompt = useMemo(() => buildSkeletonPrompt(), []);
  const chapterPrompt = useMemo(
    () => (selectedCourse ? buildChapterPrompt(selectedCourse) : ''),
    [selectedCourse]
  );
  const canCaptureLms = typeof window !== 'undefined' && typeof window.atelierInstaller?.openCapture === 'function';

  const copyText = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      setStatus({ kind: 'error', message: 'Clipboard access blocked. Copy the text manually.' });
    }
  };

  const applyImport = (text: string, fileName?: string) => {
    const trimmed = text.trim();
    const isIcs =
      /^BEGIN:VCALENDAR\b/i.test(trimmed) ||
      (Boolean(fileName && /\.ics$/i.test(fileName)) && !trimmed.startsWith('{'));
    const res = isIcs
      ? importIcsText(text, commuteMin)
      : importJsonText(text);
    if (res.ok) {
      setStatus({ kind: 'ok', message: res.message });
      setRawText('');
    } else {
      setStatus({ kind: 'error', message: 'Import validation failed:', errors: res.errors });
    }
  };

  const handleFile = (file: File | undefined) => {
    if (!file) return;
    file
      .text()
      .then((txt) => {
        setRawText(txt);
        applyImport(txt, file.name);
      })
      .catch(() => {
        setStatus({ kind: 'error', message: 'Could not read the selected file.' });
      });
  };

  const handleExport = () => {
    const blob = new Blob([exportCatalogJson()], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `kibo-catalog-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <div>
      <header style={{ marginBottom: 24 }}>
        <h1 className="page-title">Import Courses &amp; AI Prompts</h1>
        <p className="page-lead">
          Two-step workflow for ChatGPT, Claude, or Gemini — no coding, GitHub, or build step required. Markdown code fences around JSON are stripped automatically.
        </p>
        <div className="callout callout-tip" style={{ marginTop: 12 }}>
          <div className="callout-label">Tip: 10-file web AI limit &amp; recommended app</div>
          <div className="callout-body">
            Most web AI chats limit uploads to <strong>10 files per prompt</strong>. That is why Kibo bundles your sources into a single file (<code>PREPARED-FOR-AI.md</code> or <code>&lt;course&gt;-synthesis-pack-YYYY-MM-DD.md</code>). For large courses, we recommend using a <strong>dedicated desktop or mobile agent app</strong> (Claude Desktop, ChatGPT app, Gemini app, or a coding agent) instead of a browser tab.
          </div>
        </div>
      </header>

      {canCaptureLms && (
        <section className="panel" style={{ marginBottom: 20, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
          <div>
            <h2 style={{ margin: 0, fontSize: '1.05rem' }}>Gather &amp; preprocess from Moodle / LMS</h2>
            <p className="muted" style={{ margin: '4px 0 0', fontSize: '0.88rem' }}>
              Sign in yourself inside a temporary window, pick which PDFs/slides to download, and generate a clean <code>PREPARED-FOR-AI.md</code> digest locally.
            </p>
          </div>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={() => void window.atelierInstaller?.openCapture?.()}
          >
            <Globe size={14} /> Capture from Moodle / LMS
          </button>
        </section>
      )}

      <section className="panel" style={{ marginBottom: 20 }}>
        <h2 style={{ marginTop: 0, fontSize: '1.05rem' }}>1. Copy a prompt for your AI assistant</h2>
        <p className="muted" style={{ fontSize: '0.9rem' }}>
          Start with the short <strong>Term Skeleton</strong> once, then generate <strong>one chapter at a time</strong> so chat AIs never truncate your output.
        </p>

        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center', marginTop: 12 }}>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => void copyText('schedule', schedulePrompt)}>
            {copiedKey === 'schedule' ? <Check size={14} /> : <Copy size={14} />}
            <span>{copiedKey === 'schedule' ? 'Copied!' : 'Scan timetable + commute prompt'}</span>
          </button>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => void copyText('skeleton', skeletonPrompt)}>
            {copiedKey === 'skeleton' ? <Check size={14} /> : <Copy size={14} />}
            <span>{copiedKey === 'skeleton' ? 'Copied!' : 'Step 1: Copy term skeleton prompt'}</span>
          </button>
        </div>

        {selectedCourse && (
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center', marginTop: 14, paddingTop: 14, borderTop: '1px solid var(--border)' }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: '0.88rem' }}>
              <span className="muted">Target course:</span>
              <select
                value={selectedCourse.id}
                onChange={(e) => setSelectedCourseId(e.target.value)}
                style={{ padding: '5px 8px', borderRadius: 6, border: '1px solid var(--border-strong)', background: 'var(--bg-canvas)', color: 'var(--ink-primary)' }}
              >
                {courses.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.code} — {c.title}
                  </option>
                ))}
              </select>
            </label>
            <button type="button" className="btn btn-primary btn-sm" onClick={() => void copyText('chapter', chapterPrompt)}>
              {copiedKey === 'chapter' ? <Check size={14} /> : <Copy size={14} />}
              <span>{copiedKey === 'chapter' ? 'Copied!' : `Step 2: Copy next chapter prompt (${selectedCourse.code})`}</span>
            </button>
          </div>
        )}
      </section>

      <section className="panel" style={{ marginBottom: 20 }}>
        <h2 style={{ marginTop: 0, fontSize: '1.05rem' }}>2. Drop or paste JSON or a calendar (.ics)</h2>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 12, flexWrap: 'wrap' }}>
          <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: '0.86rem' }}>
            <span className="muted">Default one-way commute for <code>.ics</code> imports (min, fallback if campus not overridden):</span>
            <input
              type="number"
              min={0}
              max={240}
              step={5}
              value={commuteMin}
              onChange={(e) => setCommuteMin(Number(e.target.value || 0))}
              style={{ width: 78, padding: '4px 8px', borderRadius: 6, border: '1px solid var(--border-strong)', background: 'var(--bg-canvas)', color: 'var(--ink-primary)' }}
            />
          </label>
        </div>
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            handleFile(e.dataTransfer.files?.[0]);
          }}
          onClick={() => fileRef.current?.click()}
          style={{
            border: `2px dashed ${dragging ? 'var(--accent)' : 'var(--border-strong)'}`,
            borderRadius: 10,
            padding: '22px 16px',
            textAlign: 'center',
            cursor: 'pointer',
            marginBottom: 14,
            background: dragging ? 'var(--accent-soft)' : 'transparent',
          }}
        >
          <Upload size={18} style={{ marginBottom: 6 }} />
          <div style={{ fontWeight: 500 }}>Drop a <code>.json</code> or <code>.ics</code> file here, or click to browse</div>
          <div className="muted" style={{ fontSize: '0.82rem' }}>
            AI bundles (strips prose &amp; <code>```json</code> fences) or direct university calendars (ADE, Moodle, Google Calendar, Outlook)
          </div>
          <input
            ref={fileRef}
            type="file"
            accept="application/json,.json,text/calendar,.ics,.txt"
            hidden
            onChange={(e) => {
              handleFile(e.target.files?.[0]);
              e.target.value = '';
            }}
          />
        </div>

        <textarea
          value={rawText}
          onChange={(e) => setRawText(e.target.value)}
          placeholder="Or paste the AI reply (JSON) or raw .ics calendar text directly…"
          rows={6}
          className="mono"
          style={{ width: '100%', padding: 10, borderRadius: 6, border: '1px solid var(--border-strong)', background: 'var(--bg-canvas)', color: 'var(--ink-primary)', fontSize: '0.8rem' }}
        />

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 10 }}>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            disabled={!rawText.trim()}
            onClick={() => applyImport(rawText)}
          >
            Validate &amp; Import
          </button>
        </div>

        {status?.kind === 'ok' && (
          <div className="callout callout-tip" style={{ marginTop: 14 }}>
            <div className="callout-label">Imported</div>
            <div className="callout-body">{status.message}</div>
          </div>
        )}

        {status?.kind === 'error' && (
          <div className="callout callout-warn" style={{ marginTop: 14 }}>
            <div className="callout-label">{status.message}</div>
            <div className="callout-body">
              <ul style={{ margin: '6px 0 10px', paddingLeft: 18 }}>
                {status.errors?.map((e, i) => (
                  <li key={i} className="mono" style={{ fontSize: '0.82rem' }}>
                    {e}
                  </li>
                ))}
              </ul>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() =>
                  void copyText(
                    'err',
                    `Please fix these validation errors in the JSON you generated and output only valid raw JSON:\n${(status.errors ?? []).join('\n')}`
                  )
                }
              >
                {copiedKey === 'err' ? <Check size={14} /> : <Copy size={14} />}
                <span>{copiedKey === 'err' ? 'Copied errors!' : 'Copy errors for my AI'}</span>
              </button>
            </div>
          </div>
        )}
      </section>

      {selectedCourse && (
        <section className="panel" style={{ marginBottom: 20 }}>
          <h2 style={{ marginTop: 0, fontSize: '1.05rem' }}>3. Personalized Course Synthesis (1-file export)</h2>
          <p className="muted" style={{ fontSize: '0.88rem', margin: '4px 0 12px' }}>
            Exports <strong>{selectedCourse.code}</strong> into a single Markdown file with your live mastery, open quiz mistakes, failed exercises, personal notes, highlights, course digest, and an AI synthesis prompt — attach that <strong>one file</strong> in your AI app to get an exam-ready review guide tailored to your weak spots.
          </p>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => downloadSynthesisPack(selectedCourse, state)}
            >
              <Download size={14} /> Download synthesis pack (.md)
            </button>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => void copyText('synthesis', buildCourseSynthesisMarkdown(selectedCourse, state))}
            >
              {copiedKey === 'synthesis' ? <Check size={14} /> : <Copy size={14} />}
              <span>{copiedKey === 'synthesis' ? 'Copied!' : 'Copy synthesis pack'}</span>
            </button>
          </div>
        </section>
      )}

      <section className="panel">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
          <div>
            <h2 style={{ margin: 0, fontSize: '1.05rem' }}>Loaded catalog ({isCustom ? 'Custom' : 'Built-in'})</h2>
            <p className="muted" style={{ margin: '4px 0 0', fontSize: '0.86rem' }}>
              {termConfig.appName} · {termConfig.termBadge} · Rhythm: <strong>{termConfig.schedulePreset ?? 'blocus'}</strong> · {courses.length} course(s)
            </p>
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" className="btn btn-secondary btn-sm" onClick={handleExport}>
              <Download size={14} /> Export JSON
            </button>
            {isCustom && (
              <button type="button" className="btn btn-secondary btn-sm" onClick={resetToBuiltIn}>
                <RotateCcw size={14} /> Reset to built-in
              </button>
            )}
          </div>
        </div>
        <ul style={{ margin: '12px 0 0', paddingLeft: 18, fontSize: '0.9rem' }}>
          {courses.map((c) => (
            <li key={c.id}>
              <strong>{c.code}</strong> — {c.title} ({c.chapters.length} authored / {c.plannedChapters.length} planned)
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
