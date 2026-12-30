import { useState } from 'react';
import { post } from '../sprint/api';
import { Agent, Drive, Line, Problem, Quota, useAction, usePoll } from './parts';

export function Connectors() {
  const [status, refresh] = usePoll<{ voice: boolean }>('/api/status', 5000);
  const action = useAction();
  const [key, setKey] = useState('');
  const back = () => {
    window.location.hash = '';
    window.location.reload();
  };
  return (
    <main className="wizard">
      <h1>Connexions</h1>
      <section className="card">
        <h2>Tes agents</h2>
        <Agent />
        <Quota />
      </section>
      <section className="card">
        <h2>Google Drive</h2>
        <Drive />
        <p>Pour retrouver tes résumés dans Gemini sur le web : ouvre gemini.google.com, crée un notebook, puis « Ajouter des sources » → « Drive » et choisis le dossier « Sprint ».</p>
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => action.run(() => post('/api/drive/export', {}))}>Sauvegarder dans le Drive maintenant</button>
      </section>
      <section className="card">
        <h2>Navigateur</h2>
        <p>Pour lire ton site de cours, Sprint ouvre une fenêtre Chrome à part. Tu t’y connectes toi-même. Sprint n’y tape rien et n’envoie aucun formulaire.</p>
      </section>
      <section className="card">
        <h2>ElevenLabs (facultatif)</h2>
        <ul className="checks">
          <Line ok={!!status?.voice}>Voix : écouter les chapitres et dicter tes réponses</Line>
        </ul>
        {status?.voice ? (
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => action.run(async () => { await post('/api/connectors/voice/remove', {}); refresh(); })}>Déconnecter</button>
        ) : (
          <>
            <p>Crée un compte sur <a href="https://elevenlabs.io/app/settings/api-keys" target="_blank" rel="noreferrer">elevenlabs.io</a>, crée une clé et colle-la ici. Elle reste sur cet ordinateur.</p>
            <div className="row">
              <input className="grow" type="password" value={key} onChange={(e) => setKey(e.target.value)} placeholder="Clé ElevenLabs" />
              <button type="button" className="btn btn-sm" disabled={!key.trim() || action.busy} onClick={() => action.run(async () => { await post('/api/connectors/voice', { key }); setKey(''); refresh(); })}>Connecter</button>
            </div>
          </>
        )}
      </section>
      <Problem error={action.error} />
      <button type="button" className="btn" onClick={back}>Retour à l’étude</button>
    </main>
  );
}
