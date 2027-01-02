import { useEffect, useRef, useState } from 'react';
import { Glyph } from '../components/Tiwi';
import { engineErrorMessage, get, post } from '../engine/api';
import { fmt, useI18n } from '../i18n';
import { useCourseCatalog } from '../store/courseStore';

export interface Received { pages?: string[]; text?: string }

/** The QR code that takes a page from the phone. The address lives as long as this panel. */
export function Phone({ onArrive, onClose }: { onArrive: (items: Received[]) => void; onClose: () => void }) {
  const { t, lang } = useI18n();
  const { courses, allChapters } = useCourseCatalog();
  const [qr, setQr] = useState('');
  const [count, setCount] = useState(0);
  const [error, setError] = useState('');
  // The timer outlives the render that started it
  const latest = useRef({ onArrive, onClose });
  latest.current = { onArrive, onClose };

  useEffect(() => {
    const [, courseId, chapterId] = window.location.hash.match(/^#\/course\/([^/?]+)(?:\/([^/?]+))?/) ?? [];
    const title = [courses.find((c) => c.id === courseId)?.title, allChapters.find((c) => c.courseId === courseId && c.id === chapterId)?.title].filter(Boolean).join(', ');
    let gone = false;
    let timer = 0;
    let seen = 0;
    const opened = post<{ id: string; qr: string }>('/api/phone/open', { title, lang });
    const look = async (id: string) => {
      try {
        const now = await get<{ open: boolean; items: Received[] }>(`/api/phone?id=${id}`);
        if (gone) return;
        setError('');
        if (now.items.length > seen) {
          latest.current.onArrive(now.items.slice(seen));
          seen = now.items.length;
          setCount(seen);
        }
        // Closed by time, or by another answer asking for its own
        if (!now.open) return latest.current.onClose();
      } catch (e) {
        if (!gone) setError(engineErrorMessage(e, t.common));
      }
      if (!gone) timer = window.setTimeout(() => void look(id), 1500);
    };
    opened.then(({ id, qr }) => {
      if (gone) return;
      setQr(qr);
      void look(id);
    }).catch((e: unknown) => !gone && setError(engineErrorMessage(e, t.common)));
    return () => {
      gone = true;
      window.clearTimeout(timer);
      void opened.then(({ id }) => post('/api/phone/close', { id })).catch(() => {});
    };
  }, []);

  return (
    <div className="tiwi-sheet kb-stack kb-tight">
      <h3 className="kb-heading">{t.pages.phoneScan}</h3>
      {qr && <img className="kb-qr" src={qr} alt={t.pages.phoneQr} />}
      {error ? (
        <div className="tiwi-error" role="alert">{error}</div>
      ) : (
        <p className="kb-caption" role="status">{!count ? t.pages.phoneWaiting : count === 1 ? t.pages.phoneOne : fmt(t.pages.phoneMany, { n: count })}</p>
      )}
      <p className="kb-caption">{t.pages.phoneNote}</p>
      <div>
        <button type="button" className="kb-link kb-tap" onClick={onClose}>
          <Glyph name="close" />
          <span>{t.common.close}</span>
        </button>
      </div>
    </div>
  );
}
