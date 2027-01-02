import { type ClipboardEvent, type DragEvent, useEffect, useRef, useState } from 'react';
import { Glyph } from '../components/Tiwi';
import { post, sendFile } from '../engine/api';
import { Mic } from '../engine/Mic';
import { fmt, useI18n } from '../i18n';
import { useCourseCatalog } from '../store/courseStore';
import { acceptPageRead, answerPages, answerText, emptyDraft, excludeUnreadablePage, hasPageText, readAnswerPages, unreadPages, type Draft, type DraftChange } from './answerDraft';
import { Phone, type Received } from './Phone';
import { Transcript } from './Transcript';
import { useNotebook } from './useNotebook';
import { Writing } from './Writing';

const ACCEPT = 'image/png,image/jpeg,.pdf,.docx,.pptx,.txt,.md,.ipynb,.csv,.html';

/**
 * An answer by keyboard, dictated, or on pages. A page is first read back as text, so that the student can correct
 * what was seen before it is marked.
 */
export function Answer({ busy, action, submitError, onSubmit, onDraft, draft, editable = true, canEdit, active = true, onPageWork, allowExclusion = false }: {
  busy: boolean;
  action: string;
  submitError?: string;
  onSubmit: (text: string, pages: string[]) => void;
  onDraft?: (update: (draft: Draft) => Draft, source: DraftChange) => void;
  onPageWork?: (kind: 'upload' | 'read', startedAt: number) => (() => void) | undefined;
  allowExclusion?: boolean;
  draft?: Draft;
  editable?: boolean;
  canEdit?: () => boolean;
  /** False while the answer is kept but not on screen. */
  active?: boolean;
}) {
  const { t } = useI18n();
  const { engine } = useCourseCatalog();
  const [local, setLocal] = useState(emptyDraft);
  const [error, setError] = useState('');
  const [working, setWorking] = useState('');
  const workingNow = useRef(false);
  const [phone, setPhone] = useState(false);
  useEffect(() => {
    if (!active || !editable) setPhone(false);
  }, [active, editable]);
  const input = useRef<HTMLInputElement>(null);
  const shown = draft ?? local;
  const { typed, read, pageIds } = shown;
  const done = pageIds.filter((id) => read[id]);
  const fresh = unreadPages(shown);
  const answer = answerText(shown);
  const editAllowed = () => editable && !busy && (canEdit?.() ?? true);
  const change = (update: (draft: Draft) => Draft, source: DraftChange = 'edit') => {
    if (source === 'edit' && !editAllowed()) return;
    if (onDraft) onDraft(update, source);
    else setLocal(update);
  };

  const during = async (label: string, job: () => Promise<void>, kind?: 'upload' | 'read', startedAt = Date.now()) => {
    if (workingNow.current) return;
    const done = kind ? onPageWork?.(kind, startedAt) : undefined;
    if (kind && onPageWork && !done) return;
    workingNow.current = true;
    setWorking(label);
    setError('');
    try {
      await job();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      workingNow.current = false;
      done?.();
      setWorking('');
    }
  };

  const take = ({ pages, text }: Received, source: DraftChange = 'edit') => {
    if (!pages?.length && !text) return;
    change((now) => ({
      ...now,
      pageIds: pages?.length ? [...new Set([...now.pageIds, ...pages])] : now.pageIds,
      typed: text ? (now.typed ? `${now.typed}\n\n${text}` : text) : now.typed,
    }), source);
  };

  const add = (files: Iterable<File>) => {
    const uploadStartedAt = Date.now();
    const list = [...files];
    if (!list.length || !editable || busy || (!onPageWork && !editAllowed())) return;
    void during(t.pages.adding, async () => {
      for (const file of list) {
        if (!onPageWork && !editAllowed()) break;
        take(await sendFile<Received>(`/api/pages/add?name=${encodeURIComponent(file.name)}`, file), onPageWork ? { uploadStartedAt } : 'edit');
      }
    }, 'upload', uploadStartedAt);
  };

  const readPages = () =>
    during(t.pages.reading, async () => {
      const texts = onPageWork
        ? await readAnswerPages(fresh, async (id) => (await post<{ pages: string[] }>('/api/pages/read', { pages: [id] })).pages?.[0])
        : (await post<{ pages: string[] }>('/api/pages/read', { pages: fresh })).pages ?? [];
      if (fresh.some((_, i) => !hasPageText(texts[i]))) setError(t.exercise.mockPageUnreadable);
      change((now) => acceptPageRead(now, fresh, texts), 'read');
    }, 'read');

  // A page removed here does not come back from the notebook
  const removed = useRef(new Set<string>());
  const remove = (id: string) => {
    if (!editAllowed()) return;
    removed.current.add(id);
    change((now) => ({ ...now, pageIds: now.pageIds.filter((x) => x !== id) }));
  };
  // A page written further takes the place of its earlier picture, and is read again
  const notebook = useNotebook((arrived, replaced) => {
    if (!active) return;
    change((now) => {
      const pageIds = [...new Set([...now.pageIds.map((id) => replaced[id] ?? id), ...arrived])].filter((id) => !removed.current.has(id));
      return pageIds.length === now.pageIds.length && pageIds.every((id, i) => id === now.pageIds[i]) ? now : { ...now, pageIds };
    });
  }, active && editable && !busy);

  const submit = () => {
    if (!editAllowed() || fresh.length || workingNow.current) return;
    // What was corrected teaches the next reading
    for (const id of done) if (read[id].seen !== read[id].text) void post('/api/pages/correction', { read: read[id].seen, text: read[id].text }).catch(() => {});
    onSubmit(answer, answerPages(shown));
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
              {editable && <button type="button" className="kb-link kb-tap" onClick={() => remove(id)}>
                <Glyph name="delete" />
                <span>{t.pages.remove}</span>
              </button>}
              {allowExclusion && shown.unreadable?.includes(id) && (
                <button type="button" className="kb-link kb-tap" disabled={busy || !!working} onClick={() => {
                  if (workingNow.current) return;
                  const confirmed = window.confirm(t.exercise.mockExcludeConfirm);
                  if (confirmed) setError('');
                  change((now) => excludeUnreadablePage(now, id, confirmed), 'exclude');
                }}>{t.exercise.mockExcludePage}</button>
              )}
            </li>
          ))}
        </ul>
      )}
      {editable && done.length > 0 && (
        <Transcript
          ids={done}
          texts={done.map((id) => read[id].text)}
          onRemove={remove}
          onChange={(texts) => change((now) => ({
            ...now, read: { ...now.read, ...Object.fromEntries(done.map((id, i) => [id, { ...now.read[id], text: texts[i] }])) },
          }))}
        />
      )}
      {editable
        ? <textarea className="tiwi-input" rows={done.length ? 2 : 6} value={typed} onChange={(e) => {
            const text = e.target.value;
            change((now) => ({ ...now, typed: text }));
          }} placeholder={done.length ? t.pages.more : t.exercise.yourAnswer} aria-label={t.exercise.yourAnswer} />
        : answer && <p className="tiwi-callout tiwi-note kb-note">{answer}</p>}
      {working && <p className="kb-caption" role="status">{working}</p>}
      {(error || submitError) && <div className="tiwi-error" role="alert">{error || submitError}</div>}
      {(fresh.length > 0 || editable) && (
        <div className="kb-row">
          {fresh.length > 0 ? (
            <button type="button" className="tiwi-btn tiwi-btn-primary" disabled={busy || !!working} onClick={() => void readPages()}>{t.pages.read}</button>
          ) : (
            <button type="button" className="tiwi-btn tiwi-btn-primary" disabled={busy || !!working || !answer.trim()} onClick={submit}>{action}</button>
          )}
          {editable && <>
            <button type="button" className="tiwi-btn" disabled={!!working} onClick={() => input.current?.click()}>
              <Glyph name="upload" />
              <span>{t.pages.add}</span>
            </button>
            <button type="button" className="tiwi-btn" aria-pressed={phone} onClick={() => setPhone((now) => !now)}>{t.pages.phone}</button>
            {engine.voice && <Mic onText={(text) => change((now) => ({ ...now, typed: now.typed ? `${now.typed}\n${text}` : text }))} onError={setError} />}
            <input ref={input} type="file" hidden multiple accept={ACCEPT} onChange={(e) => { add(e.target.files ?? []); e.target.value = ''; }} />
          </>}
        </div>
      )}
      {editable && <>
        {phone && <Phone onArrive={(items) => items.forEach((item) => take(item))} onClose={() => setPhone(false)} />}
        <p className="kb-caption">{t.pages.sent}</p>
        {notebook.state === 'found' && (
          <p className="kb-caption">
            {t.pages.followed}{' '}
            <button type="button" className="kb-link kb-tap" disabled={!!working} onClick={() => void during(t.pages.looking, notebook.look)}>{t.pages.lookNow}</button>
          </p>
        )}
        {notebook.state === 'missing' && <p className="kb-caption">{t.pages.noNotebook}</p>}
        <Writing />
      </>}
    </div>
  );
}
