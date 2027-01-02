import { DragEvent, useId, useState } from 'react';
import { isPublic } from '../../sprint/server/links';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { ActivityGlyph, Glyph, PageHeader } from '../components/Tiwi';
import { cloudLogoFor, ServiceLogo } from '../components/ServiceLogo';
import { Downloads } from '../engine/Downloads';
import { Update } from '../engine/Update';
import { GoogleDocuments } from '../engine/GoogleDocuments';
import { CoverageDetails, WritingFailures } from '../engine/PreparationDetails';
import { NotionPages, notionTitle } from '../engine/NotionPages';
import { useAction } from '../engine/useAction';
import { writeExams } from '../engine/write';
import { get, post, upload } from '../engine/api';
import { engineChanged } from '../engine/client';
import { type AppState, type ExamSetup, type Watching, newCourse } from '../engine/setup';
import { usePoll } from '../engine/usePoll';
import { fmt, useI18n } from '../i18n';
import { useCourseCatalog } from '../store/courseStore';
import { routeToHash } from '../utils/router';
import { getTodayDateStr } from '../utils/scheduleEngine';

interface Sources {
  files: { id: string; name: string }[];
}
/** One course the assistant prepares: its exam and where its documents come from. */
export function CourseSetupView({ setupId }: { setupId: string }) {
  const { t, lang } = useI18n();
  const [app, reread] = usePoll<AppState>('/api/app', 3000);
  const [fresh] = useState(() => newCourse(lang));
  const [edited, setEdited] = useState<ExamSetup | null>(null);
  const [dateError, setDateError] = useState(false);
  const dateErrorId = useId();
  const action = useAction();
  if (!app) return null;

  const saved = app.settings.exams.find((e) => e.id === setupId);
  const isNew = setupId === 'new';
  if (!isNew && !saved) return (
    <div className="tiwi-empty">
      <p>{t.setup.courseNotFound}</p>
      <a className="kb-link kb-tap" href="#/courses">{t.setup.backToCourses}</a>
    </div>
  );
  const exam = edited ?? saved ?? fresh;
  const set = (patch: Partial<ExamSetup>) => setEdited({ ...exam, ...patch });

  const write = async (change: (all: ExamSetup[]) => ExamSetup[]) => {
    await writeExams(change);
    reread();
  };
  const save = async (next: ExamSetup) => {
    await write((all) => (all.some((e) => e.id === next.id) ? all.map((e) => (e.id === next.id ? next : e)) : [...all, next]));
    setEdited(null);
  };
  /** Folders and links are saved at once: what is being typed above stays, and does not undo them later. */
  const keep = async (change: Pick<ExamSetup, 'folders'> | Pick<ExamSetup, 'links'>) => {
    await write((all) => all.map((e) => (e.id === setupId ? { ...e, ...change } : e)));
    setEdited((now) => now && { ...now, ...change });
  };

  const canSave = !!exam.title.trim() && !!exam.time && exam.minutes > 0;

  return (
    <>
      <PageHeader title={isNew ? t.hub.addCourse : saved!.title} />
      <form
        className="tiwi-card"
        onSubmit={(e) => {
          e.preventDefault();
          if (exam.date && exam.date !== saved?.date && exam.date < getTodayDateStr()) {
            setDateError(true);
            e.currentTarget.querySelector<HTMLInputElement>('input[type=date]')?.focus();
            return;
          }
          void action.run(async () => {
            await save(exam);
            if (isNew) window.location.hash = routeToHash({ name: 'course-setup', setupId: exam.id });
          });
        }}
      >
        <label className="tiwi-field">
          {t.setup.name}
          <input className="tiwi-input" required value={exam.title} onChange={(e) => set({ title: e.target.value })} />
        </label>
        <div className="kb-row">
          <label className="tiwi-field">
            {t.setup.date}
            <input className="tiwi-input" type="date" value={exam.date} aria-invalid={dateError || undefined} aria-describedby={dateError ? dateErrorId : undefined} onChange={(e) => { setDateError(false); set({ date: e.target.value }); }} />
            {dateError && <span className="tiwi-field-error" id={dateErrorId} role="alert">{t.courseForm.datePast}</span>}
          </label>
          <label className="tiwi-field">
            {t.setup.time}
            <input className="tiwi-input" type="time" required value={exam.time} onChange={(e) => set({ time: e.target.value })} />
          </label>
        </div>
        <details className="tiwi-disclosure">
          <summary>{t.setup.details}</summary>
          <div className="kb-stack">
            <label className="tiwi-field">
              {t.setup.minutes}
              <input className="tiwi-input" type="number" min={10} max={360} step={5} value={exam.minutes} onChange={(e) => set({ minutes: Number(e.target.value) })} />
            </label>
            <div className="tiwi-filters">
              {([false, true] as const).map((oral) => (
                <button key={String(oral)} type="button" aria-pressed={exam.oral === oral} onClick={() => set({ oral })}>
                  {oral ? t.courseForm.oral : t.courseForm.written}
                </button>
              ))}
            </div>
            <label className="tiwi-field">
              {t.setup.conditions}
              <input className="tiwi-input" value={exam.conditions} onChange={(e) => set({ conditions: e.target.value })} />
            </label>
          </div>
        </details>
        {(isNew || edited) && (
          <div>
            <button type="submit" className="tiwi-btn tiwi-btn-primary" disabled={action.busy || !canSave}>{t.common.save}</button>
          </div>
        )}
      </form>
      {action.error && <div className="tiwi-error" role="alert">{action.error}</div>}

      {saved && (
        <>
          <Documents exam={saved} />
          <Folders exam={saved} onChange={(folders) => void action.run(async () => {
            await keep({ folders });
            // A Notion page is read now rather than at the next look
            if (folders.some((f) => notionTitle(f) !== null)) await post('/api/watch/check', {});
          })} />
          <Website exam={saved} save={(links) => keep({ links })} />
          <Prepare exam={saved} prepare={app.prepare} reread={reread} />
          <Remove title={saved.title} only={app.settings.exams.length === 1} onRemove={() => action.run(async () => {
            await write((all) => all.filter((e) => e.id !== saved.id));
            window.location.hash = '#/courses';
          })} />
        </>
      )}
    </>
  );
}

export function Documents({ exam }: { exam: ExamSetup }) {
  const { t } = useI18n();
  const [list, refresh] = usePoll<Sources>(`/api/sources?course=${exam.id}`, 3000);
  const [sending, setSending] = useState('');
  const [refused, setRefused] = useState<string[]>([]);
  const [toRemove, setToRemove] = useState<Sources['files'][number] | null>(null);
  const action = useAction();

  const add = async (files: File[]) => {
    const failed: string[] = [];
    for (const file of files) {
      setSending(file.name);
      await upload(`/api/sources/upload?course=${exam.id}&name=${encodeURIComponent(file.name)}`, file, (share) => setSending(`${file.name} · ${Math.round(share * 100)} %`))
        .catch((e: Error) => failed.push(`${file.name} : ${e.message}`));
      refresh();
    }
    setSending('');
    setRefused(failed);
  };

  return (
    <section
      className="tiwi-card"
      onDragOver={(e: DragEvent) => e.preventDefault()}
      onDrop={(e: DragEvent) => {
        e.preventDefault();
        void add([...e.dataTransfer.files]);
      }}
    >
      <h2 className="kb-heading">{t.setup.documents}</h2>
      <label className="tiwi-drop">
        <Glyph name="upload" />
        <span>{sending || t.setup.drop}</span>
        {/* Out of sight, not hidden: the keyboard reaches it */}
        <input type="file" multiple className="kb-sr" onChange={(e) => { void add([...(e.target.files ?? [])]); e.target.value = ''; }} />
      </label>
      {refused.map((line) => <div key={line} className="tiwi-error" role="alert">{line}</div>)}
      {list?.files.map((f) => (
        <div key={f.id} className="kb-row kb-split">
          <span className="kb-break">{f.name}</span>
          <button type="button" className="kb-link kb-tap" disabled={action.busy} onClick={() => setToRemove(f)}>
            <Glyph name="delete" />
            <span>{t.common.remove}</span>
          </button>
        </div>
      ))}
      {toRemove && (
        <ConfirmDialog title={fmt(t.setup.removeDocumentTitle, { name: toRemove.name })} confirmLabel={t.common.remove} onCancel={() => setToRemove(null)} onConfirm={() => {
          setToRemove(null);
          void action.run(async () => { await post('/api/sources/remove', { courseId: exam.id, id: toRemove.id }); refresh(); });
        }}>
          <p>{t.setup.removeDocumentBody}</p>
        </ConfirmDialog>
      )}
      {action.error && <div className="tiwi-error" role="alert">{action.error}</div>}
    </section>
  );
}

/** Folders the engine watches: what arrives there is added to the course. */
function Folders({ exam, onChange }: { exam: ExamSetup; onChange: (folders: string[]) => void }) {
  const { t } = useI18n();
  const [drive] = usePoll<{ connected: string | null; google: { connected: boolean } | null }>('/api/drive', 30_000);
  const [from, setFrom] = useState<'' | 'folders' | 'drive/folders'>('');
  const [places] = usePoll<{ clouds: { name: string; path: string }[]; vaults: { name: string; path: string }[] }>('/api/folders/places', 30_000);
  const [obsidian, setObsidian] = useState(false);
  const follow = (folder: string) => onChange([...new Set([...exam.folders, folder])]);
  const [notion, setNotion] = useState(false);
  const [at, setAt] = useState({ path: '', folder: '', folders: [] as string[] });
  const action = useAction();
  const open = (source: 'folders' | 'drive/folders', path: string) =>
    action.run(async () => {
      const found = await get<{ folder?: string; folders: string[] }>(`/api/${source}?path=${encodeURIComponent(path)}`);
      setAt({ path, folder: found.folder ?? path, folders: found.folders });
      setFrom(source);
    });

  return (
    <details className="tiwi-disclosure">
      <summary>{t.setup.folders}{exam.folders.length > 0 && ` (${exam.folders.length})`}</summary>
      <div className="kb-stack">
        {exam.folders.map((f) => (
          <div key={f} className="kb-row kb-split">
            <span className="kb-row">
              {notionTitle(f) !== null && <ServiceLogo name="notion" />}
              <span>{notionTitle(f) === null ? f : `Notion : ${notionTitle(f)}`}</span>
            </span>
            <button type="button" className="kb-link kb-tap" onClick={() => onChange(exam.folders.filter((x) => x !== f))}>
              <Glyph name="delete" />
              <span>{t.common.remove}</span>
            </button>
          </div>
        ))}
        {!from ? (
          <div className="kb-row">
            <button type="button" className="tiwi-btn" onClick={() => void open('folders', '')}>{t.setup.fromComputer}</button>
            {drive?.connected && !drive.google?.connected && (
              <button type="button" className="tiwi-btn" onClick={() => void open('drive/folders', '')}>
                <ServiceLogo name="drive" />
                <span>{t.setup.fromDrive}</span>
              </button>
            )}
            {places?.clouds.map((c) => {
              const logo = cloudLogoFor(c.name);
              return (
                <button key={c.path} type="button" className="tiwi-btn" onClick={() => void open('folders', c.path)}>
                  {logo && <ServiceLogo name={logo} />}
                  <span>{c.name}</span>
                </button>
              );
            })}
            {!!places?.vaults.length && (
              <button type="button" className="tiwi-btn" aria-pressed={obsidian} onClick={() => setObsidian((now) => !now)}>
                <ServiceLogo name="obsidian" />
                <span>Obsidian</span>
              </button>
            )}
            <button type="button" className="tiwi-btn" aria-pressed={notion} onClick={() => setNotion((now) => !now)}>
              <ServiceLogo name="notion" />
              <span>Notion</span>
            </button>
          </div>
        ) : (
          <>
            {(at.path || at.folders.length > 0) && <strong>{at.path || '/'}</strong>}
            {!at.folders.length && <p className="kb-caption">{at.path ? t.setup.noSubfolders : t.setup.noFolders}</p>}
            <div className="kb-row">
              {at.path && (
                <>
                  <button type="button" className="tiwi-btn tiwi-btn-primary" onClick={() => { follow(at.folder); setFrom(''); }}>{t.setup.take}</button>
                  <button type="button" className="kb-link kb-tap" onClick={() => void open(from, at.path.split('/').slice(0, -1).join('/'))}>
                    <Glyph name="back" />
                    <span>{t.common.back}</span>
                  </button>
                </>
              )}
              <button type="button" className="kb-link kb-tap" onClick={() => setFrom('')}>
                <Glyph name="close" />
                <span>{t.common.close}</span>
              </button>
            </div>
            {at.folders.map((f) => (
              <div key={f}>
                <button type="button" className="kb-link kb-tap" onClick={() => void open(from, at.path ? `${at.path}/${f}` : f)}>{f}</button>
              </div>
            ))}
          </>
        )}
        {!from && obsidian && (
          <div className="kb-stack kb-tight">
            <span className="kb-caption">{t.setup.vaults}</span>
            {places?.vaults.filter((x) => !exam.folders.includes(x.path)).map((x) => (
              <div key={x.path} className="kb-row kb-split">
                <span>{x.name}</span>
                <button type="button" className="tiwi-btn" onClick={() => follow(x.path)}>{t.setup.follow}</button>
              </div>
            ))}
          </div>
        )}
        {!from && notion && <NotionPages search={exam.title} taken={exam.folders} onFollow={(f) => onChange([...exam.folders, f])} onClose={() => setNotion(false)} />}
        {action.error && <div className="tiwi-error" role="alert">{action.error}</div>}
      </div>
    </details>
  );
}

/** Documents taken from the course page, in a window where the student signs in. */
function Website({ exam, save }: { exam: ExamSetup; save: (links: string[]) => Promise<void> }) {
  const { t } = useI18n();
  const [link, setLink] = useState(exam.links[0] ?? '');
  const action = useAction();
  const errorId = useId();

  return (
    <details className="tiwi-disclosure">
      <summary>{t.setup.website}</summary>
      <div className="kb-stack">
        <form
          className="kb-row"
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            void action.run(async () => {
              const address = link.trim();
              if (!isPublic(address)) throw new Error(t.setup.websiteInvalid);
              await post('/api/scan/open', { courses: [{ courseId: exam.id, link: address }] });
              await save([address]);
            });
          }}
        >
          <input className="tiwi-input kb-grow" type="url" required value={link} onChange={(e) => setLink(e.target.value)} placeholder="https://…" aria-label={t.setup.website} aria-describedby={action.error ? errorId : undefined} />
          <button type="submit" className="tiwi-btn" disabled={action.busy}>
            <Glyph name="download" />
            <span>{t.setup.fetch}</span>
          </button>
        </form>
        {action.error && <div className="tiwi-error" id={errorId} role="alert">{action.error}</div>}
        <Downloads courseId={exam.id} />
      </div>
    </details>
  );
}

function Prepare({ exam, prepare, reread }: { exam: ExamSetup; prepare: AppState['prepare']; reread: () => void }) {
  const { t } = useI18n();
  const dateHint = useId();
  const { engine, courses } = useCourseCatalog();
  // A course with no written chapter has no page yet
  const listed = courses.some((c) => c.id === exam.id);
  const action = useAction();
  const [watch, rewatch] = usePoll<Watching>('/api/watch', 10_000);
  const errors = prepare.errors.filter((e) => e.courseId === exam.id);
  const coverage = prepare.coverage?.filter((row) => row.courseId === exam.id) ?? [];
  return (
    <section className="tiwi-card">
      {prepare.running && <p role="status">{prepare.doing}</p>}
      {prepare.pausedUntil && (
        <p>{fmt(t.setup.paused, { time: new Date(prepare.pausedUntil).toLocaleTimeString(t.locale, { hour: '2-digit', minute: '2-digit' }) })}</p>
      )}
      {/* Without an assistant there is nothing to try again */}
      {engine.connected && <WritingFailures errors={errors} running={prepare.running} courseId={exam.id} reread={reread} />}
      <CoverageDetails rows={coverage} courseId={exam.id} />
      <GoogleDocuments courses={watch?.google.filter((g) => g.courseId === exam.id) ?? []} reread={rewatch} />
      {action.error && <div className="tiwi-error" role="alert">{action.error}</div>}
      <div className="kb-row">
        {engine.connected ? (
          <button type="button" className="tiwi-btn tiwi-btn-primary" disabled={!exam.date || action.busy || prepare.running} aria-describedby={!exam.date ? dateHint : undefined} onClick={() => void action.run(async () => { await post('/api/start', {}); engineChanged(); reread(); })}>
            <ActivityGlyph name="play" />
            <span>{t.setup.prepare}</span>
          </button>
        ) : (
          <>
            <a className="kb-link kb-tap" href="#/profile">{t.setup.connectFirst}</a>
            {!listed && <a className="kb-link kb-tap" href="#/add-course">{t.hub.addByHand}</a>}
          </>
        )}
        {listed && <a className="kb-link kb-tap" href={routeToHash({ name: 'course', courseId: exam.id })}>{t.common.open}</a>}
      </div>
      {!exam.date && <p className="kb-caption" id={dateHint}>{t.setup.prepareNeedsDate}</p>}
      <Update courseId={exam.id} />
    </section>
  );
}

export function Remove({ title, only, onRemove }: { title: string; only: boolean; onRemove: () => void }) {
  const { t } = useI18n();
  const [asking, setAsking] = useState(false);
  // The engine keeps at least one course
  if (only) return null;
  return (
    <div>
      <button type="button" className="kb-link kb-tap" onClick={() => setAsking(true)}>
        <Glyph name="delete" />
        <span>{t.setup.remove}</span>
      </button>
      {asking && (
        <ConfirmDialog title={fmt(t.setup.removeTitle, { title })} confirmLabel={t.common.remove} onCancel={() => setAsking(false)} onConfirm={onRemove}>
          <p>{t.setup.removeBody}</p>
        </ConfirmDialog>
      )}
    </div>
  );
}
