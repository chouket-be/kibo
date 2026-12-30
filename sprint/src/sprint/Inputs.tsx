import { createContext, useContext, useRef, useState } from 'react';
import { sendFile } from './api';

/** True when ElevenLabs is connected: the only way to dictate or to listen. */
export const VoiceContext = createContext(false);
export const useVoice = () => useContext(VoiceContext);

/** Records the microphone and gives back the text. */
export function MicButton({ onText, onError }: { onText: (t: string) => void; onError: (m: string) => void }) {
  const voice = useVoice();
  const [state, setState] = useState<'idle' | 'on' | 'busy'>('idle');
  const rec = useRef<MediaRecorder | null>(null);
  if (!voice) return null;
  const toggle = async () => {
    if (state === 'on') return rec.current?.stop();
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const chunks: Blob[] = [];
      const r = new MediaRecorder(stream);
      r.ondataavailable = (e) => chunks.push(e.data);
      r.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        setState('busy');
        try {
          onText((await sendFile<{ text: string }>('/api/voice/stt', new Blob(chunks, { type: r.mimeType }))).text);
        } catch (e) {
          onError((e as Error).message);
        }
        setState('idle');
      };
      rec.current = r;
      r.start();
      setState('on');
    } catch {
      onError('Le micro n’est pas accessible.');
    }
  };
  return (
    <button type="button" className={`btn btn-sm ${state === 'on' ? 'btn-danger' : 'btn-secondary'}`} onClick={toggle} disabled={state === 'busy'}>
      {state === 'on' ? '■ Stop' : state === 'busy' ? 'Transcription…' : '🎙 Dicter'}
    </button>
  );
}
