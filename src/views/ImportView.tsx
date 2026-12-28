import { useMemo, useRef, useState } from 'react';
import { Check, Copy, Download, Globe, RotateCcw, Upload } from 'lucide-react';
import { useCourseCatalog } from '../store/courseStore';
import type { CourseMeta } from '../types/course';

function buildSkeletonPrompt(): string {
  return `You are creating the SHORT term skeleton for Study Atelier (my interactive study app).
Keep this response compact (NO full chapter bodies yet — we will add one chapter at a time next).
Output ONLY raw JSON matching this schema:

{
  "kind": "term-bundle",
  "term": {
    "appName": "Atelier",
    "termBadge": "Spring 2027",
    "sessionTitle": "Spring 2027 Exam Session",
    "sessionSubtitle": "Focused study desk",
    "storageKey": "my-term-spring-2027:v1",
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

  return `Add ONE complete chapter to my existing Study Atelier course WITHOUT resetting my progress.
Course: ${course.code} — ${course.title} (courseId: "${course.id}")
Already authored chapter IDs (DO NOT overwrite unless asked): ${existingIds.length ? existingIds.join(', ') : 'none yet'}
Target chapter: id="${targetId}", num=${targetNum}, title="${targetTitle}"

Output ONLY raw JSON matching this schema (using the lecture PDF / PREPARED-FOR-AI.md I attach):

{
  "kind": "chapter-bundle",
  "courseId": "${course.id}",
  "chapter": {
    "id": "${targetId}",
    "courseId": "${course.id}",
    "num": ${targetNum},
    "title": "${targetTitle}",
    "sources": ["Lecture filename.pdf"],
    "summary": "Concise 1-2 sentence summary.",
    "estimatedMinutes": 45,
    "sections": [
      {
        "id": "${targetId}-s1",
        "title": "Section Title",
        "markdown": "Clear study notes with **bold**, lists, $inline$ and $$display$$ LaTeX, and :::callout tip ... ::: blocks.",
        "keyPoints": ["Key takeaway 1"]
      }
    ],
    "glossary": [{ "id": "${targetId}-g1", "term": "Term", "def": "Concise definition." }],
    "flashcards": [{ "id": "${targetId}-fc1", "q": "Question?", "a": "Answer.", "tag": "Core" }],
    "quiz": [
      { "id": "${targetId}-q1", "type": "mcq", "q": "Question?", "options": ["A", "B", "C", "D"], "answer": 0, "explain": "Why A is correct." },
      { "id": "${targetId}-q2", "type": "tf", "q": "Statement.", "answer": true, "explain": "Why." }
    ],
    "exercises": [
      { "id": "${targetId}-ex1", "title": "Exercise 1", "source": "TD / Lecture", "difficulty": "medium", "statement": "...", "hints": ["Hint 1"], "solution": "Step-by-step solution." }
    ]
  }
}

Rules: keep all IDs unique, balance all $ and $$ math delimiters, and use 0-based MCQ answer indices.`;
}

export function ImportView() {
  const { courses, termConfig, isCustom, importJsonText, resetToBuiltIn, exportCatalogJson } = useCourseCatalog();
  const [selectedCourseId, setSelectedCourseId] = useState(courses[0]?.id ?? '');
  const [rawText, setRawText] = useState('');
  const [dragging, setDragging] = useState(false);
  const [status, setStatus] = useState<{ kind: 'ok' | 'error'; message: string; errors?: string[] } | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const selectedCourse = courses.find((c) => c.id === selectedCourseId) ?? courses[0];
  const skeletonPrompt = useMemo(() => buildSkeletonPrompt(), []);
  const chapterPrompt = useMemo(
    () => (selectedCourse ? buildChapterPrompt(selectedCourse) : ''),
    [selectedCourse]
  );
  const canCaptureLms = typeof window !== 'undefined' && typeof window.atelierInstaller?.openCapture === 'function';

  const copyText = async (key: string, text: string) => {
    await navigator.clipboard.writeText(text);
    setCopiedKey(key);
    window.setTimeout(() => setCopiedKey(null), 1800);
  };

  const applyImport = (text: string) => {
    const res = importJsonText(text);
    if (res.ok) {
      setStatus({ kind: 'ok', message: res.message });
      setRawText('');
    } else {
      setStatus({ kind: 'error', message: 'Import validation failed:', errors: res.errors });
    }
  };

  const handleFile = (file: File | undefined) => {
    if (!file) return;
    file.text().then((txt) => {
      setRawText(txt);
      applyImport(txt);
    });
  };

  const handleExport = () => {
    const blob = new Blob([exportCatalogJson()], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `atelier-catalog-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div>
      <header style={{ marginBottom: 24 }}>
        <h1 className="page-title">Import Courses &amp; AI Prompts</h1>
        <p className="page-lead">
          Two-step workflow for ChatGPT, Claude, or Gemini — no coding, GitHub, or build step required. Markdown code fences around JSON are stripped automatically.
        </p>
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
        <h2 style={{ marginTop: 0, fontSize: '1.05rem' }}>2. Drop or paste the AI response</h2>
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
          <div style={{ fontWeight: 500 }}>Drop a .json file here, or click to browse</div>
          <div className="muted" style={{ fontSize: '0.82rem' }}>
            Automatically strips surrounding prose and <code>```json</code> fences
          </div>
          <input
            ref={fileRef}
            type="file"
            accept="application/json,.json,.txt"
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
          placeholder="Or paste the AI reply directly (prose + ```json fences are fine)…"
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
            Validate &amp; Import JSON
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
