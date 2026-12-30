import { serial } from '../utils/queue';
import { Busy } from '../components/Busy';
import { ServiceLogo } from '../components/ServiceLogo';
import { type DragEvent, type ReactNode, useEffect, useRef, useState } from 'react';
import { get, post } from '../sprint/api';

/** Files dragged onto an element and everything in it. */
export function useDrop(take: (files: File[]) => void) {
  const [over, setOver] = useState(false);
  const props = {
    onDragOver: (e: DragEvent) => {
      if (!e.dataTransfer.types.includes('Files')) return;
      e.preventDefault();
      setOver(true);
    },
    onDragLeave: (e: DragEvent) => {
      if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(false);
    },
    onDrop: (e: DragEvent) => {
      e.preventDefault();
      setOver(false);
      take([...e.dataTransfer.files]);
    },
  };
  return { over, props };
}

/** Asks again every few seconds, so that a screen turns green by itself. */
export function usePoll<T>(path: string, ms = 2000): [T | null, () => void] {
  const [value, setValue] = useState<T | null>(null);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    let live = true;
    let timer = 0;
    const look = () =>
      get<T>(path)
        .then((v) => live && setValue(v))
        .catch(() => {})
        .finally(() => {
          if (live) timer = window.setTimeout(look, ms);
        });
    void look();
    return () => {
      live = false;
      window.clearTimeout(timer);
    };
  }, [path, ms, tick]);
  return [value, () => setTick((t) => t + 1)];
}

/** One action at a time, with its error in words and a way to report it. */
export function useAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const pending = useRef(0);
  const line = useRef(serial());
  /** Waits for what is already running: for what must never be dropped, such as a file or a found course. */
  const queue = (f: () => Promise<unknown>): Promise<boolean> => {
    pending.current++;
    setBusy(true);
    return line.current(async () => {
      setError('');
      try {
        await f();
        return true;
      } catch (e) {
        setError((e as Error).message);
        return false;
      } finally {
        if (--pending.current === 0) setBusy(false);
      }
    });
  };
  /** For a button: a second click while the first one works does nothing. */
  const run = (f: () => Promise<unknown>): Promise<boolean> => (pending.current ? Promise.resolve(false) : queue(f));
  return { busy, error, run, queue };
}

export function Problem({ error }: { error: string }) {
  const [copied, setCopied] = useState(false);
  if (!error) return null;
  return (
    <div className="card problem" role="alert">
      <p>{error}</p>
      <button
        type="button"
        className="btn btn-sm btn-secondary"
        onClick={async () => {
          const { text } = await get<{ text: string }>('/api/diagnostic');
          await navigator.clipboard.writeText(`${error}\n${text}`);
          setCopied(true);
        }}
      >
        {copied ? 'Copié, envoie-le par message' : 'Copier le diagnostic'}
      </button>
    </div>
  );
}

/** What is left of the subscription, when the provider tells it, so that nobody starts a long job blind. */
export function Quota() {
  const [q] = usePoll<{ window: number | null; week: number | null; missing: boolean }>('/api/quota', 60_000);
  if (!q || q.window === null) return null;
  return (
    <p className="muted">
      Il te reste {q.window} % de ta limite sur 5 heures{q.week !== null && ` et ${q.week} % sur la semaine`}.
      Un chapitre en demande quelques pourcents, une heure d’enregistrement aussi. Si la limite est atteinte, la préparation attend puis reprend seule.
      {q.missing && ' Ton abonnement ne propose pas tous les modèles habituels : Kibo prendra celui par défaut.'}
    </p>
  );
}

export function Line({ ok, children }: { ok: boolean; children: ReactNode }) {
  return (
    <li className={ok ? 'ok' : 'todo'}>
      <span aria-hidden>{ok ? '✓' : '○'}</span> {children}
    </li>
  );
}

export interface SetupStatus { id: string; running: 'install' | 'signin' | null; url: string | null; needsCode: boolean; error: string | null; installed: boolean; signedIn: boolean; plan?: 'free' | 'api' | null }

/** What the student reads about each provider of agents. */
const AGENTS: { id: 'gemini' | 'chatgpt' | 'claude'; name: string; company: string; needs: string; warning: string }[] = [
  { id: 'gemini', name: 'Gemini', company: 'Google', needs: 'Un compte Google, même gratuit. Il sait aussi écouter les cours enregistrés. En gratuit, beaucoup de chapitres demandent plusieurs pauses.', warning: '' },
  { id: 'chatgpt', name: 'ChatGPT', company: 'OpenAI', needs: 'Un abonnement ChatGPT Plus ou Pro.', warning: '' },
  {
    id: 'claude',
    name: 'Claude',
    company: 'Anthropic',
    needs: 'Un abonnement Claude Pro ou Max. Un compte gratuit ne suffit pas.',
    warning: 'Kibo lance le programme officiel de Claude, où tu te connectes toi-même. Anthropic ne dit pas clairement si une autre application peut s’en servir avec un abonnement : c’est à toi de l’accepter.',
  },
];

/** Which agents prepare the courses, and the connection to their provider. */
export function Agent({ onReady }: { onReady?: () => void }) {
  const [s, refresh] = usePoll<SetupStatus>('/api/setup', 3000);
  const action = useAction();
  const [code, setCode] = useState('');
  const call = (path: string, body: unknown = {}) => action.run(async () => { await post(path, body); refresh(); });
  // One click: the sign-in follows the installation by itself
  const wanted = useRef(false);
  useEffect(() => {
    if (!wanted.current || !s?.installed || s.signedIn || s.running) return;
    wanted.current = false;
    void call('/api/setup/signin');
  }, [s]);
  if (!s) return <Busy label="Vérification de ton assistant" />;
  const { name, company, warning } = AGENTS.find((a) => a.id === s.id) ?? AGENTS[0];
  return (
    <>
      <div className="choices" role="radiogroup" aria-label="Ton assistant">
        {AGENTS.map((a) => (
          <label key={a.id} className={a.id === s.id ? 'choice chosen' : 'choice'}>
            <input type="radio" name="agent" checked={a.id === s.id} disabled={action.busy || !!s.running} onChange={() => { wanted.current = false; void call('/api/settings', { agent: a.id }); }} />
            <span><ServiceLogo name={a.id} /> <strong>{a.name}</strong> <small>{a.needs}</small></span>
          </label>
        ))}
      </div>
      {warning && <p className="muted">{warning}</p>}
      <ul className="checks">
        <Line ok={s.installed}>{name} est installé sur cet ordinateur</Line>
        <Line ok={s.signedIn}>Tu es connecté avec ton compte {company}</Line>
      </ul>
      {!s.installed && (
        <button type="button" className="btn" disabled={s.running === 'install'} onClick={() => { wanted.current = true; void call('/api/setup/install'); }}>
          Installer {name} et me connecter
        </button>
      )}
      {s.running === 'install' && <Busy label={`Installation de ${name}`} usual="2 à 5 minutes" />}
      {s.running === 'signin' && <Busy label={`En attente de ta connexion dans la page ${company}`} />}
      {s.installed && !s.signedIn && (
        <>
          <p>Une page {company} va s’ouvrir. Connecte-toi avec ton compte, puis accepte. Kibo ne voit jamais ton mot de passe.</p>
          <button type="button" className="btn" onClick={() => call('/api/setup/signin')}>
            {s.running === 'signin' ? 'Recommencer la connexion' : `Me connecter à ${company}`}
          </button>
          {s.running === 'signin' && s.url && (
            <p><a href={s.url} target="_blank" rel="noreferrer">La page ne s’est pas ouverte ? Ouvre-la ici.</a></p>
          )}
          {s.needsCode && (
            <div className="row">
              <input className="grow" value={code} onChange={(e) => setCode(e.target.value)} placeholder={`Colle ici le code affiché par ${company}`} />
              <button type="button" className="btn btn-sm" disabled={!code.trim()} onClick={() => call('/api/setup/code', { code })}>Valider</button>
            </div>
          )}
        </>
      )}
      {s.signedIn && s.plan && (
        <div className="card">
          <p>
            {s.plan === 'free'
              ? `Ce compte ${name} est gratuit ou d’entrée de gamme : la préparation de tes cours risque de s’arrêter souvent.`
              : `Ce compte ${company} n’a pas d’abonnement : chaque utilisation de Kibo sera facturée.`}
          </p>
          <button type="button" className="btn btn-secondary" onClick={() => call('/api/settings', { agent: 'gemini' })}>Utiliser Gemini, qui marche avec un compte gratuit</button>
        </div>
      )}
      {s.signedIn && onReady && <button type="button" className="btn" onClick={onReady}>Continuer</button>}
      <Problem error={s.error ?? action.error} />
    </>
  );
}

/** A session left in the Drive by another of the student's computers. */
function Resume() {
  const [found] = usePoll<{ session: { courses: string[] } | null }>('/api/drive/session', 5000);
  const action = useAction();
  if (!found?.session) return null;
  return (
    <div className="card">
      <p>Ton Drive contient une session : {found.session.courses.join(', ')}.</p>
      <button
        type="button"
        className="btn"
        disabled={action.busy}
        onClick={() => action.run(async () => {
          await post('/api/drive/restore', {});
          window.location.reload();
        })}
      >
        Reprendre ma session
      </button>
      <Problem error={action.error} />
    </div>
  );
}

export function Drive({ onDone, doneLabel }: { onDone?: () => void; doneLabel?: string }) {
  const [d, refresh] = usePoll<{ detected: string | null; connected: string | null; os: string }>('/api/drive', 3000);
  const [folder, setFolder] = useState('');
  const action = useAction();
  const connect = (on: boolean) => action.run(async () => { await post('/api/settings', { drive: on }); refresh(); });
  if (!d) return <Busy label="Recherche de Google Drive" />;
  return (
    <>
      <ul className="checks">
        {d.os !== 'linux' && <Line ok={!!d.detected}>L’application Google Drive est installée et connectée</Line>}
        <Line ok={!!d.connected}>{d.connected ? `Kibo utilise le dossier ${d.connected}` : 'Kibo utilise ton Drive'}</Line>
      </ul>
      {!d.detected && !d.connected && d.os !== 'linux' && (
        <>
          <p>Installe l’application officielle « Google Drive pour ordinateur », ouvre-la et connecte-toi. Cet écran passe au vert tout seul.</p>
          <p><a className="btn btn-secondary" href="https://www.google.com/drive/download/" target="_blank" rel="noreferrer">Télécharger Google Drive</a></p>
        </>
      )}
      {d.os === 'linux' && !d.connected && (
        <>
          <p>Google ne propose pas d’application Drive pour Linux. Tu peux passer cette étape, ou indiquer un dossier que tu synchronises autrement.</p>
          <div className="row">
            <input className="grow" aria-label="Chemin du dossier" value={folder} onChange={(e) => setFolder(e.target.value)} placeholder="~/GoogleDrive" />
            <button type="button" className="btn btn-sm btn-secondary" disabled={!folder.trim()} onClick={() => action.run(async () => { await post('/api/settings', { folder: folder.trim() }); refresh(); })}>Utiliser ce dossier</button>
          </div>
        </>
      )}
      {d.connected && onDone && <Resume />}
      <p className="muted">Kibo y garde une sauvegarde de ta session, pour la retrouver sur tes autres ordinateurs. Ta clé ElevenLabs et tes connexions n’y vont pas.</p>
      <p className="muted">Kibo lit seulement les dossiers que tu choisis, et écrit seulement dans un dossier « Kibo ».</p>
      <div className="row">
        {d.detected && !d.connected && <button type="button" className="btn" onClick={() => connect(true)}>Utiliser mon Drive</button>}
        {d.connected && <button type="button" className="btn btn-secondary" onClick={() => connect(false)}>Ne plus utiliser le Drive</button>}
        <span className="grow" />
        {onDone && <button type="button" className={d.connected ? 'btn' : 'btn btn-secondary'} onClick={onDone}>{d.connected ? doneLabel ?? 'Continuer' : 'Passer cette étape'}</button>}
      </div>
      <Problem error={action.error} />
    </>
  );
}
