import { Busy } from '../components/Busy';
import { useEffect, useState, type ReactNode } from 'react';
import { get, post, upload } from '../sprint/api';
import type { ExamSetup, Lang, SourceFile } from '../types/setup';
import { Calendar, CalendarHint, useCalendar } from './Calendar';
import { Discover } from './Discover';
import { withPlatform } from '../utils/platform';
import { Problem, useAction, useDrop, usePoll } from './parts';

interface Gesture { site: string; need: 'signin' | 'access'; count: number; courses: number }
interface CourseScan { courseId: string; stage: 'waiting' | 'scanning' | 'done' | 'signin' | 'error'; added: string[]; missed: { title: string; url: string; dead?: boolean }[]; doing?: string; error?: string }
interface Scan { stage: 'idle' | 'signin' | 'scanning' | 'done' | 'error'; courses: CourseScan[]; doing: string; error?: string; step?: { value: number; max: number }; gestures?: Gesture[] }

const siteName = (site: string) => (site.endsWith('.sharepoint.com') ? 'SharePoint' : site === 'forge.uclouvain.be' ? 'la forge de l’université' : site);

const blank = (): ExamSetup => ({
  id: `c${Math.random().toString(36).slice(2, 9)}`,
  code: '',
  title: '',
  date: '',
  time: '09:00',
  minutes: 120,
  oral: false,
  conditions: '',
  language: 'fr',
  links: [],
  folders: [],
});

/** Every course on one screen: where it comes from, its exam date and its documents. */
export function Courses({ exams, onChange, onStart }: { exams: ExamSetup[]; onChange: (e: ExamSetup[]) => Promise<void>; onStart: () => void }) {
  const [empty] = useState(blank);
  const list = exams.length ? exams : [empty];
  // The first card is saved at once: a file may be dropped on it before anything is typed
  useEffect(() => {
    if (!exams.length) onChange([empty]);
  }, [exams.length]);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [typed, setTyped] = useState<Record<string, string>>({});
  const [scan, refreshScan] = usePoll<Scan>('/api/scan', 2000);
  const action = useAction();
  const calendar = useCalendar(list, onChange);
  const linkOf = (e: ExamSetup) => typed[e.id] ?? e.links[0] ?? '';
  const scanning = scan?.stage === 'scanning';
  const left = scan?.courses.some((c) => c.courseId && c.stage !== 'done');
  const toStart = scan?.stage === 'signin' ? left : scan?.stage === 'done' && left;
  const dated = list.every((e) => e.title.trim() && e.date && e.time && e.minutes > 0);
  const filled = list.every((e) => counts[e.id] || e.folders.length);

  const answer = (site: string, what: 'open' | 'done' | 'skip') =>
    action.run(async () => {
      await post('/api/scan/gesture', { site, action: what });
      refreshScan();
    });
  const download = () => action.run(async () => { await post('/api/scan/start', {}); refreshScan(); });

  const open = (chosen: ExamSetup[], all: ExamSetup[] = list) =>
    action.run(async () => {
      // Saved first: the server refuses a course it does not know, and the documents are filed under it
      await onChange(all.map((e) => (chosen.some((c) => c.id === e.id) ? { ...e, links: [linkOf(e).trim()] } : e)));
      await post('/api/scan/open', { courses: chosen.map((e) => ({ courseId: e.id, link: linkOf(e).trim() })) });
      refreshScan();
    });

  /** The window the courses were found in is still signed in: their documents are taken at once. */
  const found = (courses: (Omit<ExamSetup, 'id' | 'language' | 'folders'> & Partial<Pick<ExamSetup, 'language'>>)[]) => {
    const { all, fetch } = withPlatform(list, courses.map((c) => ({ ...c, language: c.language ?? 'fr' })), blank);
    if (!fetch.length) return;
    void open(fetch, all).then((opened) => opened && download());
  };

  return (
    <>
      <Discover onFound={found} missing={list.filter((e) => e.title.trim() && !e.links.length && !e.folders.length && counts[e.id] === 0).length} />
      {(scanning || toStart || !!scan?.gestures?.length || scan?.stage === 'error') && (
        <section className="card">
          <h2>Téléchargement de tes documents</h2>
          {toStart && (
            <>
              <p>Si une fenêtre te demande de te connecter, fais-le, puis :</p>
              <button type="button" className="btn" disabled={action.busy} onClick={download}>Je suis connecté, télécharge</button>
            </>
          )}
          {scanning && <Busy label={`${scan.doing}. Kibo travaille en arrière-plan.`} value={scan.step?.value} max={scan.step?.max} usual="quelques minutes" />}
          {scan?.stage === 'error' && <Problem error={`La lecture du site s’est arrêtée. ${scan.error ?? ''}`} />}
          {!scanning && !!scan?.gestures?.length && (
            <div className="card">
              <h3>{scan.gestures.length > 1 ? `Il reste ${scan.gestures.length} étapes` : 'Il reste une étape'}</h3>
              {scan.gestures.map((g) => (
                <div key={g.site} className="step">
                  <p>
                    <strong>{siteName(g.site).replace(/^./, (c) => c.toUpperCase())}</strong> · {g.count} document{g.count > 1 ? 's' : ''}{g.courses > 1 && ` de ${g.courses} cours`}<br />
                    {g.need === 'access'
                      ? 'Ouvre le site et clique sur « Demander l’accès ». Dès que c’est accepté, clique sur « J’ai fini ».'
                      : 'Connecte-toi avec ton compte dans la fenêtre. Kibo reprend seul.'}
                  </p>
                  <div className="row">
                    <button type="button" className="btn btn-sm" disabled={action.busy} onClick={() => answer(g.site, 'open')}>Ouvrir {siteName(g.site)}</button>
                    <button type="button" className="btn btn-sm btn-secondary" disabled={action.busy} onClick={() => answer(g.site, 'done')}>J’ai fini</button>
                    <button type="button" className="link-btn" disabled={action.busy} onClick={() => answer(g.site, 'skip')}>Passer</button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}
      <Problem error={action.error} />
      <Calendar exams={list} calendar={calendar} blank={blank} onChange={onChange} />
      {list.map((e) => (
        <Course
          key={e.id}
          exam={e}
          link={linkOf(e)}
          onLink={(link) => setTyped((t) => ({ ...t, [e.id]: link }))}
          scan={scan?.courses.find((c) => c.courseId === e.id)}
          busy={action.busy || scanning}
          onFetch={() => open([e])}
          onChange={(next) => onChange(list.map((x) => (x.id === e.id ? next : x)))}
          onCount={(n) => setCounts((c) => (c[e.id] === n ? c : { ...c, [e.id]: n }))}
          onRemove={list.length > 1 ? () => onChange(list.filter((x) => x.id !== e.id)) : undefined}
          hint={<CalendarHint exam={e} choices={calendar.choices[e.id]} groups={calendar.groups} onPick={(next) => onChange(list.map((x) => (x.id === e.id ? next : x)))} />}
        />
      ))}
      <button type="button" className="btn btn-secondary" onClick={() => onChange([...list, blank()])}>Ajouter un cours</button>
      <button
        type="button"
        className="btn"
        disabled={!dated || !filled || scanning}
        onClick={() => {
          void post('/api/scan/cancel', {}).catch(() => {});
          onStart();
        }}
      >
        Commencer
      </button>
      {!dated && <p className="muted">Il manque le nom ou la date d’un examen.</p>}
      {dated && !filled && <p className="muted">Il faut au moins un fichier par cours.</p>}
    </>
  );
}

function Course({ exam, link, onLink, scan, busy, onFetch, onChange, onCount, onRemove, hint }: {
  exam: ExamSetup; link: string; onLink: (link: string) => void; scan?: CourseScan; busy: boolean; onFetch: () => void;
  onChange: (e: ExamSetup) => void; onCount: (n: number) => void; onRemove?: () => void; hint: ReactNode;
}) {
  const set = (patch: Partial<ExamSetup>) => onChange({ ...exam, ...patch });
  const action = useAction();
  const [list] = usePoll<{ files: SourceFile[]; links: { title: string; url: string }[] }>(`/api/sources?course=${exam.id}`, 2500);
  const [sent, setSent] = useState<{ name: string; n: number; of: number; share: number } | null>(null);
  const files = list?.files ?? [];
  if (list) queueMicrotask(() => onCount(files.length));

  const add = (chosen: FileList | File[] | null) =>
    action.run(async () => {
      const refused: string[] = [];
      for (const [i, f] of [...(chosen ?? [])].entries()) {
        const at = { name: f.name, n: i + 1, of: chosen!.length };
        setSent({ ...at, share: 0 });
        await upload(`/api/sources/upload?course=${exam.id}&name=${encodeURIComponent(f.name)}`, f, (share) => setSent({ ...at, share })).catch((e: Error) => refused.push(`${f.name} : ${e.message}`));
      }
      setSent(null);
      if (refused.length) throw new Error(refused.join(' '));
    });

  // The whole card takes a drop, not only the dotted frame
  const drop = useDrop((files) => void add(files));

  return (
    <section className="card" {...drop.props}>
      <div className="row">
        <label className="grow">Nom du cours<input value={exam.title} onChange={(x) => set({ title: x.target.value })} placeholder="Droit des contrats" /></label>
        <label>Date de l’examen<input type="date" value={exam.date} onChange={(x) => set({ date: x.target.value })} /></label>
      </div>
      {hint}
      {scan?.stage === 'waiting' && <p className="muted">En attente.</p>}
      {scan?.stage === 'scanning' && <p className="muted">En cours : {scan.doing}.</p>}
      {scan?.stage === 'signin' && <Problem error="La connexion à ton site manque. Connecte-toi dans la fenêtre, puis clique sur « Je suis connecté »." />}
      {scan?.stage === 'error' && <Problem error={`Lecture incomplète (${scan.added.length} fichiers récupérés). ${scan.error ?? ''}`} />}
      {scan?.stage === 'done' && <p>Terminé : {scan.added.length} fichiers récupérés.</p>}
      {!!scan?.missed.length && (
        <>
          <p className="muted">{scan.missed.length} non récupérés. Ouvre ceux qui te manquent et ajoute-les à la main.</p>
          <ul className="files">
            {scan.missed.map((m) => (
              <li key={m.url + m.title}>
                {m.dead
                  ? <span className="grow muted">{m.title} (introuvable : page supprimée ou privée)</span>
                  : <a className="grow" href={m.url} target="_blank" rel="noreferrer">{m.title || m.url}</a>}
              </li>
            ))}
          </ul>
        </>
      )}

      <div className={drop.over ? 'drop over' : 'drop'}>
        {sent ? <Busy label={`Ajout ${sent.n} sur ${sent.of} : ${sent.name}`} value={sent.share} max={1} /> : <p>Glisse tes fichiers ici (PDF, Word, PowerPoint, images, texte, cours enregistrés en vidéo ou audio)</p>}
        <input type="file" multiple aria-label={`Fichiers pour ${exam.title}`} onChange={(e) => void add(e.target.files).then(() => { e.target.value = ''; })} />
      </div>

      {files.length > 0 && (
        <ul className="files">
          {files.map((f) => (
            <li key={f.id}>
              <span className="grow">{f.name}</span>
              <button type="button" className="link-btn" onClick={() => action.run(() => post('/api/sources/remove', { courseId: exam.id, id: f.id }))}>Retirer</button>
            </li>
          ))}
        </ul>
      )}
      <Problem error={action.error} />

      <details>
        <summary>Détails</summary>
        <div className="row">
          <label>Heure<input type="time" value={exam.time} onChange={(x) => set({ time: x.target.value })} /></label>
          <label>Durée (minutes)<input type="number" min={10} max={360} step={5} value={exam.minutes} onChange={(x) => set({ minutes: Number(x.target.value) })} /></label>
          <label>Type
            <select value={exam.oral ? 'oral' : 'written'} onChange={(x) => set({ oral: x.target.value === 'oral' })}>
              <option value="written">Écrit</option>
              <option value="oral">Oral</option>
            </select>
          </label>
          <label>Langue
            <select value={exam.language} onChange={(x) => set({ language: x.target.value as Lang, languageChosen: true })}>
              <option value="fr">Français</option>
              <option value="en">Anglais</option>
              <option value="nl">Néerlandais</option>
            </select>
          </label>
          <label>Code<input value={exam.code} size={10} onChange={(x) => set({ code: x.target.value })} /></label>
        </div>
        <label>Conditions<input value={exam.conditions} onChange={(x) => set({ conditions: x.target.value })} placeholder="livre fermé, une feuille de notes, calculatrice…" /></label>
        <label>Adresse du cours en ligne (ou d’un notebook)
          <span className="row">
            <input className="grow" type="url" value={link} onChange={(e) => onLink(e.target.value)} placeholder="https://…" />
            <button type="button" className="btn btn-sm btn-secondary" disabled={!link.trim() || busy} onClick={onFetch}>Télécharger</button>
          </span>
        </label>
        <Folders exam={exam} onChange={onChange} />
      </details>
      {onRemove && <button type="button" className="link-btn" onClick={onRemove}>Retirer ce cours</button>}
    </section>
  );
}

function Folders({ exam, onChange }: { exam: ExamSetup; onChange: (e: ExamSetup) => void }) {
  const [drive] = usePoll<{ connected: string | null }>('/api/drive', 30_000);
  const [from, setFrom] = useState<'computer' | 'drive' | null>(null);
  const [at, setAt] = useState({ path: '', folder: '', folders: [] as string[] });
  const action = useAction();
  const open = (source: 'computer' | 'drive', path: string) =>
    action.run(async () => {
      const q = encodeURIComponent(path);
      const found = await get<{ folder?: string; folders: string[] }>(source === 'drive' ? `/api/drive/folders?path=${q}` : `/api/folders?path=${q}`);
      setAt({ path, folder: found.folder ?? path, folders: found.folders });
      setFrom(source);
    });
  const root = from === 'drive' ? 'Mon Drive' : 'Mon ordinateur';
  return (
    <div>
      {exam.folders.map((f) => (
        <div key={f} className="row">
          <span className="grow">📁 {f}</span>
          <button type="button" className="link-btn" onClick={() => onChange({ ...exam, folders: exam.folders.filter((x) => x !== f) })}>Retirer</button>
        </div>
      ))}
      {from === null ? (
        <div className="row">
          <button type="button" className="btn btn-sm btn-secondary" onClick={() => open('computer', '')}>Choisir un dossier de mon ordinateur</button>
          {drive?.connected && <button type="button" className="btn btn-sm btn-secondary" onClick={() => open('drive', '')}>Choisir un dossier de mon Drive</button>}
        </div>
      ) : (
        <div className="card">
          <div className="row">
            <strong className="grow">{root}{at.path && ` / ${at.path}`}</strong>
            {at.path && <button type="button" className="link-btn" onClick={() => open(from, at.path.split('/').slice(0, -1).join('/'))}>Remonter</button>}
            {at.path && (
              <button type="button" className="btn btn-sm" onClick={() => { onChange({ ...exam, folders: [...new Set([...exam.folders, at.folder])] }); setFrom(null); }}>Prendre ce dossier</button>
            )}
            <button type="button" className="link-btn" onClick={() => setFrom(null)}>Fermer</button>
          </div>
          <ul className="files">
            {at.folders.map((f) => (
              <li key={f}><button type="button" className="link-btn" onClick={() => open(from, at.path ? `${at.path}/${f}` : f)}>📁 {f}</button></li>
            ))}
            {!at.folders.length && <li className="muted">Pas de sous-dossier.</li>}
          </ul>
        </div>
      )}
      <Problem error={action.error} />
    </div>
  );
}
