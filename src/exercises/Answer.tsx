import { type ClipboardEvent, type DragEvent, useEffect, useRef, useState } from 'react';
import { Glyph } from '../components/Tiwi';
import { post, sendFile } from '../engine/api';
import { Mic } from '../engine/Mic';
import { fmt, useI18n } from '../i18n';
import { useCourseCatalog } from '../store/courseStore';
import { Phone, type Received } from './Phone';
import { Transcript } from './Transcript';
import { useNotebook } from './useNotebook';
import { Writing } from './Writing';

const ACCEPT = 'image/png,image/jpeg,.pdf,.docx,.pptx,.txt,.md,.ipynb,.csv,.html';

/**
 * An answer by keyboard, dictated, or on pages. A page is first read back as text, so that the student can correct
 * what was seen before it is marked.
 */
export interface Draft { text: string; pages: string[]; unread: number }

export function Answer({ busy, action, onSubmit, onDraft, initial, active = true }: {
  busy: boolean;
  action: string;
  onSubmit: (text: string, pages: string[]) => void;
  /** What is written but not sent yet. */
  onDraft?: (draft: Draft) => void;
  /** A draft kept from before: its text comes back, pages are added again. */
  initial?: Draft;
  /** False while the answer is kept but not on screen. */
  active?: boolean;
}) {
  const { t } = useI18n();
  const { engine } = useCourseCatalog();
  const [text, setText] = useState(initial?.text ?? '');
  const [error, setError] = useState('');
  const [working, setWorking] = useState('');
  const [pages, setPages] = useState<string[]>([]);
  const [phone, setPhone] = useState(false);
  useEffect(() => {
    if (!active) setPhone(false);
  }, [active]);
  // What was read from each page, and what it is after the student's corrections
  const [read, setRead] = useState<Record<string, { seen: string; text: string }>>({});
  const input = useRef<HTMLInputElement>(null);
  const done = pages.filter((id) => read[id]);
  const fresh = pages.filter((id) => !read[id]);
  const answer = [...done.map((id) => read[id].text), text].filter((x) => x.trim()).join('\n\n');

  const during = async (label: string, job: () => Promise<void>) => {
    setWorking(label);
    setError('');
    try {
      await job();
    } catch (e) {
      setError((e as Error).message);
    }
    setWorking('');
  };

  const take = (got: Received) => {
    if (got.pages) setPages((now) => [...now, ...got.pages!]);
    if (got.text) setText((now) => (now ? `${now}\n\n${got.text}` : got.text!));
  };

  const add = (files: Iterable<File>) => {
    const list = [...files];
    if (!list.length) return;
    void during(t.pages.adding, async () => {
      for (const file of list) {
        take(await sendFile<Received>(`/api/pages/add?name=${encodeURIComponent(file.name)}`, file));
      }
    });
  };

  const readPages = () =>
    during(t.pages.reading, async () => {
      const ids = fresh;
      const got = await post<{ pages: string[] }>('/api/pages/read', { pages: ids });
      setRead((old) => ({ ...old, ...Object.fromEntries(ids.map((id, i) => [id, { seen: got.pages[i], text: got.pages[i] }])) }));
    });

  // A page removed here does not come back from the notebook
  const removed = useRef(new Set<string>());
  const remove = (id: string) => {
    removed.current.add(id);
    setPages((now) => now.filter((x) => x !== id));
  };
  // A page written further takes the place of its earlier picture, and is read again
  const notebook = useNotebook((arrived, replaced) =>
    setPages((now) => {
      const next = [...new Set([...now.map((id) => replaced[id] ?? id), ...arrived])].filter((id) => !removed.current.has(id));
      return next.join() === now.join() ? now : next;
    }),
    active
  );
  // In braces: what onDraft gives back must not be taken by React for a cleanup
  useEffect(() => {
    onDraft?.({ text: answer, pages: done, unread: fresh.length });
  }, [answer, done.join(), fresh.length]);

  const submit = () => {
    // What was corrected teaches the next reading
    for (const id of done) if (read[id].seen !== read[id].text) void post('/api/pages/correction', { read: read[id].seen, text: read[id].text }).catch(() => {});
    onSubmit(answer, done);
  };

  const drop = (e: DragEvent) => {
    if (!e.dataTransfer.files.length) return;
    e.preventDefault();
    add(e.dataTransfer.files);
  };
  const paste = (e: ClipboardEvent) => {
    if (!e.clipboardData.files.length) return;
    e.preventDefault();
    add(e.clipboardData.files);
  };

  return (
    <div className="kb-stack kb-tight" onDragOver={(e) => e.preventDefault()} onDrop={drop} onPaste={paste}>
      {fresh.length > 0 && (
        <ul className="kb-thumbs">
          {fresh.map((id, i) => (
            <li key={id}>
              <img src={`/api/pages/image/${id}`} alt={fmt(t.pages.page, { i: i + 1, n: fresh.length })} />
              <button type="button" className="kb-link kb-tap" onClick={() => remove(id)}>
                <Glyph name="delete" />
                <span>{t.pages.remove}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {done.length > 0 && (
        <Transcript
          ids={done}
          texts={done.map((id) => read[id].text)}
          onRemove={remove}
          onChange={(texts) => setRead((old) => ({ ...old, ...Object.fromEntries(done.map((id, i) => [id, { ...old[id], text: texts[i] }])) }))}
        />
      )}
      <textarea className="tiwi-input" rows={done.length ? 2 : 6} value={text} onChange={(e) => setText(e.target.value)} placeholder={done.length ? t.pages.more : t.exercise.yourAnswer} aria-label={t.exercise.yourAnswer} />
      {error && <div className="tiwi-error" role="alert">{error}</div>}
      {working && <p className="kb-caption" role="status">{working}</p>}
      <div className="kb-row">
        {fresh.length ? (
          <button type="button" className="tiwi-btn tiwi-btn-primary" disabled={!!working} onClick={() => void readPages()}>{t.pages.read}</button>
        ) : (
          <button type="button" className="tiwi-btn tiwi-btn-primary" disabled={busy || !!working || !answer.trim()} onClick={submit}>{action}</button>
        )}
        <button type="button" className="tiwi-btn" disabled={!!working} onClick={() => input.current?.click()}>
          <Glyph name="upload" />
          <span>{t.pages.add}</span>
        </button>
        <button type="button" className="tiwi-btn" aria-pressed={phone} onClick={() => setPhone((now) => !now)}>{t.pages.phone}</button>
        {engine.voice && <Mic onText={(x) => setText((now) => (now ? `${now}\n${x}` : x))} onError={setError} />}
        <input ref={input} type="file" hidden multiple accept={ACCEPT} onChange={(e) => { add(e.target.files ?? []); e.target.value = ''; }} />
      </div>
      {phone && <Phone onArrive={(items) => items.forEach(take)} onClose={() => setPhone(false)} />}
      <p className="kb-caption">{t.pages.sent}</p>
      {notebook.state === 'found' && (
        <p className="kb-caption">
          {t.pages.followed}{' '}
          <button type="button" className="kb-link kb-tap" disabled={!!working} onClick={() => void during(t.pages.looking, notebook.look)}>{t.pages.lookNow}</button>
        </p>
      )}
      {notebook.state === 'missing' && <p className="kb-caption">{t.pages.noNotebook}</p>}
      <Writing />
    </div>
  );
}
