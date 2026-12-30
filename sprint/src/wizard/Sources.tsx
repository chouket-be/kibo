import { Busy } from '../components/Busy';
import { useState } from 'react';
import { get, post, upload } from '../sprint/api';
import type { ExamSetup, SourceFile } from '../types/setup';
import { Problem, useAction, usePoll } from './parts';

interface Gesture { site: string; need: 'signin' | 'access'; count: number; courses: number }
interface CourseScan { courseId: string; stage: 'waiting' | 'scanning' | 'done' | 'signin' | 'error'; added: string[]; missed: { title: string; url: string; dead?: boolean }[]; doing?: string; error?: string }
interface Scan { stage: 'idle' | 'signin' | 'scanning' | 'done' | 'error'; courses: CourseScan[]; doing: string; error?: string; step?: { value: number; max: number }; gestures?: Gesture[] }

const siteName = (site: string) => (site.endsWith('.sharepoint.com') ? 'SharePoint' : site === 'forge.uclouvain.be' ? 'la forge de l’université' : site);

export function Sources({ exams, onChange, onNext }: { exams: ExamSetup[]; onChange: (e: ExamSetup[]) => void; onNext: () => void }) {
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [typed, setTyped] = useState<Record<string, string>>({});
  const [scan, refreshScan] = usePoll<Scan>('/api/scan', 2000);
  const action = useAction();
  const ready = exams.every((e) => counts[e.id] || e.folders.length);
  const linkOf = (e: ExamSetup) => typed[e.id] ?? e.links[0] ?? '';
  const linked = exams.filter((e) => linkOf(e).trim());
  const scanning = scan?.stage === 'scanning';
  const left = scan?.courses.some((c) => c.courseId && c.stage !== 'done');
  const toStart = scan?.stage === 'signin' ? left : scan?.stage === 'done' && left;

  const answer = (site: string, what: 'open' | 'done' | 'skip') =>
    action.run(async () => {
      await post('/api/scan/gesture', { site, action: what });
      refreshScan();
    });

  const open = (chosen: ExamSetup[]) =>
    action.run(async () => {
      await post('/api/scan/open', { courses: chosen.map((e) => ({ courseId: e.id, link: linkOf(e).trim() })) });
      onChange(exams.map((e) => (chosen.some((c) => c.id === e.id) ? { ...e, links: [linkOf(e).trim()] } : e)));
      refreshScan();
    });

  return (
    <>
      <p>Pour chaque cours, donne ce que tu as : l’adresse de ton cours en ligne, un dossier de ton ordinateur ou de ton Drive, ou des fichiers. Tu peux les combiner.</p>
      {linked.length > 0 && (
        <section className="card">
          <h2>Télécharger depuis ton site de cours</h2>
          <p>Une fenêtre s’ouvre : connecte-toi une fois. Sprint lit ensuite chaque cours et télécharge ses documents.</p>
          <div className="row">
            <button type="button" className={toStart ? 'btn btn-sm btn-secondary' : 'btn'} disabled={action.busy || scanning} onClick={() => open(linked)}>
              {linked.length > 1 ? 'Télécharger tous mes cours' : 'Télécharger mon cours'}
            </button>
            {toStart && (
              <button type="button" className="btn" disabled={action.busy} onClick={() => action.run(async () => { await post('/api/scan/start', {}); refreshScan(); })}>Je suis connecté, télécharge</button>
            )}
          </div>
          {scanning && <Busy label={`${scan.doing}. Laisse la fenêtre ouverte.`} value={scan.step?.value} max={scan.step?.max} usual="quelques minutes" />}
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
                      : 'Connecte-toi avec ton compte dans la fenêtre. Sprint reprend seul.'}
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
          <Problem error={action.error} />
        </section>
      )}
      {exams.map((e) => (
        <Course
          key={e.id}
          exam={e}
          link={linkOf(e)}
          onLink={(link) => setTyped((t) => ({ ...t, [e.id]: link }))}
          scan={scan?.courses.find((c) => c.courseId === e.id)}
          busy={action.busy || scanning}
          onFetch={() => open([e])}
          onChange={(next) => onChange(exams.map((x) => (x.id === e.id ? next : x)))}
          onCount={(n) => setCounts((c) => (c[e.id] === n ? c : { ...c, [e.id]: n }))}
        />
      ))}
      <button
        type="button"
        className="btn"
        disabled={!ready || scanning}
        onClick={() => {
          void post('/api/scan/cancel', {}).catch(() => {});
          onNext();
        }}
      >
        Continuer
      </button>
      {!ready && <p className="muted">Il faut au moins un fichier ou un dossier par cours.</p>}
    </>
  );
}

function Course({ exam, link, onLink, scan, busy, onFetch, onChange, onCount }: {
  exam: ExamSetup; link: string; onLink: (link: string) => void; scan?: CourseScan; busy: boolean; onFetch: () => void;
  onChange: (e: ExamSetup) => void; onCount: (n: number) => void;
}) {
  const action = useAction();
  const [list] = usePoll<{ files: SourceFile[]; links: { title: string; url: string }[] }>(`/api/sources?course=${exam.id}`, 2500);
  const [over, setOver] = useState(false);
  const [sent, setSent] = useState<{ name: string; n: number; of: number; share: number } | null>(null);
  const files = list?.files ?? [];
  if (list) queueMicrotask(() => onCount(files.length));

  const add = (chosen: FileList | null) =>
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

  return (
    <section className="card">
      <h2>{exam.title}</h2>

      <label>Adresse de ton cours en ligne (ou d’un notebook)
        <span className="row">
          <input className="grow" type="url" value={link} onChange={(e) => onLink(e.target.value)} placeholder="https://…" />
          <button type="button" className="btn btn-sm btn-secondary" disabled={!link.trim() || busy} onClick={onFetch}>Seulement ce cours</button>
        </span>
      </label>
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

      <Folders exam={exam} onChange={onChange} />

      <div
        className={`drop ${over ? 'over' : ''}`}
        onDragOver={(e) => { e.preventDefault(); setOver(true); }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => { e.preventDefault(); setOver(false); void add(e.dataTransfer.files); }}
      >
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
