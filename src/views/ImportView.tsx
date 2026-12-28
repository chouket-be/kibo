import { useRef, useState } from 'react';
import { Check, Copy, Download, RotateCcw, Upload } from 'lucide-react';
import { useCourseCatalog } from '../store/courseStore';

const PROMPT_TERM = `You are generating a valid JSON bundle for Study Atelier (my interactive study app).
Analyze the lecture files I attach and output ONLY raw JSON (no markdown fences) matching this schema:

{
  "kind": "term-bundle",
  "term": {
    "appName": "Atelier",
    "termBadge": "Spring 2027",
    "sessionTitle": "Spring 2027 Exam Session",
    "sessionSubtitle": "Focused study desk",
    "storageKey": "my-term-spring-2027:v1",
    "schedulePreset": "semester",
    "period": { "start": "2027-01-15", "end": "2027-05-30", "label": "Study schedule" }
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
        "dateIso": "2027-05-20T09:00:00+02:00",
        "dateLabel": "Thu 20 May 2027",
        "timeLabel": "09:00 – 12:00",
        "durationLabel": "3h",
        "format": "Written",
        "room": "Room A.01",
        "conditions": "Closed book",
        "weightSummary": "100% written"
      },
      "professorAdviceMarkdown": "Key exam tips.",
      "plannedChapters": [{ "id": "ch00", "num": 0, "title": "Chapter Title", "sourceLabel": "Lecture 0", "description": "Short summary" }],
      "chapters": [
        {
          "id": "ch00",
          "courseId": "cs101",
          "num": 0,
          "title": "Chapter Title",
          "sources": ["Lecture 0.pdf"],
          "summary": "Concise summary",
          "estimatedMinutes": 45,
          "sections": [{ "id": "s1", "title": "Section Title", "markdown": "Markdown with $inline$ and $$display$$ math.", "keyPoints": ["Key point"] }],
          "glossary": [{ "id": "g1", "term": "Term", "def": "Definition" }],
          "flashcards": [{ "id": "fc1", "q": "Question?", "a": "Answer.", "tag": "Core" }],
          "quiz": [
            { "id": "q1", "type": "mcq", "q": "Question?", "options": ["A", "B", "C", "D"], "answer": 1, "explain": "Why B is right." },
            { "id": "q2", "type": "tf", "q": "Statement.", "answer": true, "explain": "Why." }
          ],
          "exercises": [{ "id": "ex1", "title": "Exercise 1", "source": "TD1", "difficulty": "medium", "statement": "...", "hints": ["Hint 1"], "solution": "..." }]
        }
      ]
    }
  ]
}

Rules: use "TBA" for unknown exam dates, keep all IDs unique, balance all $ and $$ delimiters, and use 0-based MCQ answer indices.`;

const PROMPT_CHAPTER = `Add this new lecture to my existing Study Atelier course WITHOUT resetting my progress.
Output ONLY raw JSON matching this schema:

{
  "kind": "chapter-bundle",
  "courseId": "<EXISTING_COURSE_ID>",
  "chapter": {
    "id": "ch01",
    "courseId": "<EXISTING_COURSE_ID>",
    "num": 1,
    "title": "New Chapter Title",
    "sources": ["Lecture 1.pdf"],
    "summary": "Concise summary",
    "estimatedMinutes": 45,
    "sections": [{ "id": "s1", "title": "Section Title", "markdown": "Markdown + LaTeX ($...$, $$...$$).", "keyPoints": ["..."] }],
    "glossary": [{ "id": "g1", "term": "Term", "def": "Definition" }],
    "flashcards": [{ "id": "fc1", "q": "Question?", "a": "Answer.", "tag": "Core" }],
    "quiz": [{ "id": "q1", "type": "mcq", "q": "Question?", "options": ["A", "B", "C"], "answer": 0, "explain": "Why." }],
    "exercises": [{ "id": "ex1", "title": "Exercise", "source": "Sheet 1", "difficulty": "easy", "statement": "...", "hints": ["..."], "solution": "..." }]
  }
}

Rules: use unique IDs, balance all $ and $$ delimiters, and keep existing chapter/item IDs unchanged.`;

export function ImportView() {
  const { courses, termConfig, isCustom, importJsonText, resetToBuiltIn, exportCatalogJson } = useCourseCatalog();
  const [rawText, setRawText] = useState('');
  const [dragging, setDragging] = useState(false);
  const [status, setStatus] = useState<{ kind: 'ok' | 'error'; message: string; errors?: string[] } | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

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
          Drop a <code>.json</code> file generated by ChatGPT, Claude, or Gemini — no coding, GitHub, or build step required. Everything stays locally in your browser.
        </p>
      </header>

      <section className="panel" style={{ marginBottom: 20 }}>
        <h2 style={{ marginTop: 0, fontSize: '1.05rem' }}>1. Copy a prompt for your AI assistant</h2>
        <p className="muted" style={{ fontSize: '0.9rem' }}>
          Attach your lecture PDFs or notes in ChatGPT / Claude / Gemini along with one of these prompts:
        </p>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginTop: 12 }}>
          <button type="button" className="btn btn-primary btn-sm" onClick={() => void copyText('term', PROMPT_TERM)}>
            {copiedKey === 'term' ? <Check size={14} /> : <Copy size={14} />}
            <span>{copiedKey === 'term' ? 'Copied!' : 'Copy full term prompt'}</span>
          </button>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => void copyText('chapter', PROMPT_CHAPTER)}>
            {copiedKey === 'chapter' ? <Check size={14} /> : <Copy size={14} />}
            <span>{copiedKey === 'chapter' ? 'Copied!' : 'Copy weekly chapter prompt'}</span>
          </button>
        </div>
      </section>

      <section className="panel" style={{ marginBottom: 20 }}>
        <h2 style={{ marginTop: 0, fontSize: '1.05rem' }}>2. Drop or paste the JSON output</h2>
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
            Supports full <code>term-bundle</code> and incremental <code>chapter-bundle</code> files
          </div>
          <input
            ref={fileRef}
            type="file"
            accept="application/json,.json"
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
          placeholder="Or paste raw JSON from your AI here…"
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
