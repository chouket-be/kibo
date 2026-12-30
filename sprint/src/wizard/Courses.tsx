import { Busy } from '../components/Busy';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { get, post, upload } from '../sprint/api';
import type { ExamSetup, Lang, SourceFile } from '../types/setup';
import { Calendar, CalendarHint, useCalendar } from './Calendar';
import { Discover, type Listed } from './Discover';
import { useConfirm } from './Confirm';
import { Matches, type Proposal } from './Matches';
import { accept, withDates, withPlatform, type PlatformCourse } from '../utils/platform';
import { ACCEPTED, DOCUMENTS } from '../utils/formats';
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

  // What waits its turn reads the cards as they are then, not as they were when asked
  const latest = useRef(list);
  latest.current = list;
  const [proposal, setProposal] = useState<Proposal | null>(null);
  const dates = useRef<Parameters<typeof withDates>[1]>([]);
  const [stray, setStray] = useState(false);
  const [confirm, dialog] = useConfirm();
  const hasFiles = (e: ExamSetup) => !!counts[e.id];
  const lacks = (e: ExamSetup) => counts[e.id] === 0 && !e.folders.length;

  /**
   * `saved`: the cards already carry the addresses found on the platform, whose window is signed in,
   * so their documents are taken at once. Without it the addresses are the ones on screen.
   */
  const open = (chosen: ExamSetup[], saved?: Promise<void>) =>
    action.queue(async () => {
      // A download already running is left to finish
      while ((await get<Scan>('/api/scan')).stage === 'scanning') await new Promise((r) => setTimeout(r, 2000));
      const links = new Map(chosen.map((e) => [e.id, (saved ? e.links[0] : linkOf(e)).trim()]));
      setTyped((t) => Object.fromEntries(Object.entries(t).filter(([id]) => !links.has(id))));
      // Saved first: the server refuses a course it does not know, and the documents are filed under it
      await (saved ?? onChange(latest.current.map((e) => (links.has(e.id) ? { ...e, links: [links.get(e.id)!] } : e))));
      await post('/api/scan/open', { courses: chosen.map((e) => ({ courseId: e.id, link: links.get(e.id)! })) });
      if (saved) await post('/api/scan/start', {});
      refreshScan();
    });

  const save = (next: ExamSetup[]) => {
    latest.current = next;
    return onChange(next);
  };

  const platformCourses = useRef<PlatformCourse[]>([]);
  const listed = (courses: Listed[]) => {
    platformCourses.current = courses.map((c) => ({ title: c.title, code: c.code, links: [c.link], date: '', time: '09:00', minutes: 120, oral: false, conditions: '', language: 'fr' }));
    dates.current = [];
    const { all, fetch, doubts, others } = withPlatform(latest.current, platformCourses.current, blank, hasFiles);
    setProposal(doubts.length || others.length ? { doubts, others } : null);
    const saved = save(all);
    saved.catch(() => {});
    if (fetch.length) void open(fetch, saved);
    const undated = all.filter((e) => !e.date).flatMap((e) => e.links);
    return [...new Set([...undated, ...doubts.map((d) => d.link)])];
  };
  const onDates = (found: Parameters<typeof withDates>[1]) => {
    dates.current = found;
    void save(withDates(latest.current, found)).catch(() => {});
  };
  const take = (ticked: { card: string | null; link: string }[]) => {
    const { all, fetch } = accept(latest.current, platformCourses.current, ticked, blank);
    setProposal(null);
    const known = withDates(all, dates.current);
    const saved = save(known);
    saved.catch(() => {});
    if (fetch.length) void open(known.filter((e) => fetch.some((f) => f.id === e.id)), saved);
  };
  const waitingFiles = list.filter((e) => linkOf(e).trim() && lacks(e));

  // A file dropped beside the cards would otherwise vanish without a word
  useEffect(() => {
    const over = (e: globalThis.DragEvent) => e.dataTransfer?.types.includes('Files') && e.preventDefault();
    const drop = (e: globalThis.DragEvent) => {
      if (!e.dataTransfer?.files.length) return;
      setStray(!e.defaultPrevented);
      e.preventDefault();
    };
    window.addEventListener('dragover', over);
    window.addEventListener('drop', drop);
    return () => {
      window.removeEventListener('dragover', over);
      window.removeEventListener('drop', drop);
    };
  }, []);

  return (
    <>
      {dialog}
      <Discover onListed={listed} onDated={onDates} missing={list.filter((e) => e.title.trim() && lacks(e)).length} />
      {proposal && <Matches proposal={proposal} cards={list} busy={scanning} onTake={take} onClose={() => setProposal(null)} />}
      {waitingFiles.length > 1 && (
        <button type="button" className="btn" disabled={action.busy || scanning} onClick={() => open(waitingFiles)}>Tout télécharger ({waitingFiles.length} cours)</button>
      )}
      {stray && <p className="problem" role="alert">Ce fichier n’a pas été ajouté : dépose-le sur la carte d’un cours.</p>}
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
          onRemove={list.length > 1 ? () => confirm({
            title: `Retirer « ${e.title || 'ce cours'} » ?`,
            detail: `Sa date, ses réglages et ${counts[e.id] > 1 ? `ses ${counts[e.id]} fichiers` : counts[e.id] ? 'son fichier' : 'ses documents'} ne seront plus utilisés.`,
            yes: 'Retirer',
            act: () => void onChange(latest.current.filter((x) => x.id !== e.id)),
          }) : undefined}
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
  const [list, refresh] = usePoll<{ files: SourceFile[]; links: { title: string; url: string }[] }>(`/api/sources?course=${exam.id}`, 2500);
  const [done, setDone] = useState<{ name: string; known?: boolean; why?: string }[]>([]);
  const [confirm, dialog] = useConfirm();
  const [sent, setSent] = useState<{ name: string; n: number; of: number; share: number } | null>(null);
  const files = list?.files ?? [];
  if (list) queueMicrotask(() => onCount(files.length));

  const add = (chosen: FileList | File[] | null) => {
    // Copied at once: the list of a file input is emptied while this waits its turn
    const batch = [...(chosen ?? [])];
    return action.queue(async () => {
      setDone([]);
      for (const [i, f] of batch.entries()) {
        const at = { name: f.name, n: i + 1, of: batch.length };
        setSent({ ...at, share: 0 });
        const result = await upload<{ known?: boolean }>(`/api/sources/upload?course=${exam.id}&name=${encodeURIComponent(f.name)}`, f, (share) => setSent({ ...at, share }))
          .then((r) => ({ name: f.name, known: r.known }), (e: Error) => ({ name: f.name, why: e.message }));
        setDone((d) => [...d, result]);
        refresh();
      }
      setSent(null);
    });
  };
  const added = done.filter((d) => !d.why && !d.known).length;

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
        {sent ? <Busy label={`Ajout ${sent.n} sur ${sent.of} : ${sent.name}`} value={sent.share} max={1} /> : <p>{drop.over ? `Dépose dans ${exam.title || 'ce cours'}` : `Glisse tes fichiers ici : ${ACCEPTED}`}</p>}
        <input type="file" multiple accept={DOCUMENTS.map((x) => `.${x}`).join()} aria-label={`Fichiers pour ${exam.title}`} onChange={(e) => { void add(e.target.files); e.target.value = ''; }} />
      </div>
      {done.length > 0 && !sent && (
        <div role="status">
          {added > 0 && <p><strong>{added} fichier{added > 1 ? 's ajoutés' : ' ajouté'}.</strong></p>}
          <ul className="files">
            {done.filter((d) => d.known || d.why).map((d, i) => <li key={i} className={d.why ? 'refused' : 'muted'}>{d.name} : {d.why ?? 'déjà là'}</li>)}
          </ul>
        </div>
      )}

      {files.length > 0 && (
        <ul className="files">
          {files.map((f) => (
            <li key={f.id}>
              <span className="grow">{f.name}</span>
              <button type="button" className="link-btn" onClick={() => confirm({ title: `Retirer « ${f.name} » ?`, detail: 'Ce fichier ne servira plus à préparer ce cours.', yes: 'Retirer', act: () => void action.queue(async () => { await post('/api/sources/remove', { courseId: exam.id, id: f.id }); refresh(); }) })}>Retirer</button>
            </li>
          ))}
        </ul>
      )}
      <Problem error={action.error} />
      {dialog}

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
