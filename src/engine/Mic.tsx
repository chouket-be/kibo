import { useEffect, useRef, useState } from 'react';
import { useI18n } from '../i18n';
import { sendFile } from './api';

/** Records the microphone and gives back the text. Only shown where a voice service is connected. */
export function Mic({ onText, onError }: { onText: (text: string) => void; onError: (message: string) => void }) {
  const { t } = useI18n();
  const [state, setState] = useState<'idle' | 'on' | 'busy'>('idle');
  const rec = useRef<MediaRecorder | null>(null);

  // Leaving the screen ends the recording, and drops it: nothing keeps listening out of sight
  const gone = useRef(false);
  useEffect(() => {
    gone.current = false;
    return () => {
      gone.current = true;
      if (rec.current?.state === 'recording') rec.current.stop();
    };
  }, []);

  const toggle = async () => {
    if (state === 'on') return rec.current?.stop();
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      // Left while the microphone was being asked for
      if (gone.current) return stream.getTracks().forEach((track) => track.stop());
      const chunks: Blob[] = [];
      const r = new MediaRecorder(stream);
      r.ondataavailable = (e) => chunks.push(e.data);
      r.onstop = async () => {
        stream.getTracks().forEach((track) => track.stop());
        if (gone.current) return;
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
      onError(t.exercise.noMic);
    }
  };

  return (
    <button type="button" className="tiwi-btn" aria-pressed={state === 'on'} disabled={state === 'busy'} onClick={() => void toggle()}>
      {state === 'on' ? t.exercise.stop : state === 'busy' ? t.exercise.transcribing : t.exercise.dictate}
    </button>
  );
}
