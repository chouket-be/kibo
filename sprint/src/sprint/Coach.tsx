import { Busy } from '../components/Busy';
import { useEffect, useRef, useState } from 'react';
import { RichContent } from '../components/RichContent';
import { post, speak } from './api';
import { useScreen } from './context';
import { MicButton, useVoice } from './Inputs';

interface Msg { who: 'me' | 'coach'; text: string }

export function Coach({ title = 'Coach', opening }: { title?: string; opening?: string }) {
  const { screen } = useScreen();
  const hasVoice = useVoice();
  const [messages, setMessages] = useState<Msg[]>(opening ? [{ who: 'coach', text: opening }] : []);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [aloud, setAloud] = useState(false);
  const end = useRef<HTMLDivElement>(null);

  useEffect(() => {
    end.current?.scrollIntoView({ block: 'nearest' });
  }, [messages, busy]);

  const send = async (text: string) => {
    if (!text.trim() || busy) return;
    const history = messages;
    setMessages([...history, { who: 'me', text }]);
    setDraft('');
    setBusy(true);
    setError('');
    try {
      const { reply } = await post<{ reply: string }>('/api/chat', { mode: screen.mode, ref: screen.ref, exerciseId: screen.exerciseId, screen: screen.note, message: text, history });
      setMessages((m) => [...m, { who: 'coach', text: reply }]);
      if (aloud) void speak(reply);
    } catch (e) {
      setError((e as Error).message);
    }
    setBusy(false);
  };

  if (screen.mode === 'off')
    return (
      <aside className="coach">
        <h2>{title}</h2>
        <p className="muted">Coupé pendant un examen blanc.</p>
      </aside>
    );

  return (
    <aside className="coach">
      <h2>
        {title}
        {hasVoice && <label className="muted"><input type="checkbox" checked={aloud} onChange={(e) => setAloud(e.target.checked)} /> lire à voix haute</label>}
      </h2>
      {screen.mode === 'hints-only' && <p className="muted">Indices seulement : demander compte l’exercice « avec aide ».</p>}
      <div className="messages">
        {messages.map((m, i) => (
          <div key={i} className={`msg ${m.who}`}><RichContent markdown={m.text} /></div>
        ))}
        {busy && <Busy label="Le coach réfléchit" />}
        <div ref={end} />
      </div>
      {error && <p className="error">{error}</p>}
      <textarea
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            void send(draft);
          }
        }}
        placeholder="Pose ta question (Entrée pour envoyer)"
        rows={3}
      />
      <div className="row">
        <MicButton onText={send} onError={setError} />
        <span className="grow" />
        <button type="button" className="btn btn-sm" disabled={busy} onClick={() => send(draft)}>Envoyer</button>
      </div>
    </aside>
  );
}
