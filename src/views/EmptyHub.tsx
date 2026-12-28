import { useRef, useState } from 'react';
import { CalendarPlus, Plus } from 'lucide-react';
import { useI18n } from '../i18n';
import { useCourseCatalog } from '../store/courseStore';

/** Home of a workspace that has no course yet. */
export function EmptyHub() {
  const { t } = useI18n();
  const { termConfig, importIcsText } = useCourseCatalog();
  const fileRef = useRef<HTMLInputElement>(null);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);

  const importTimetable = async (file: File | undefined) => {
    if (!file) return;
    try {
      const res = await importIcsText(await file.text());
      setNotice(res.ok ? { ok: true, text: res.message } : { ok: false, text: 'errors' in res ? res.errors.join(' ') : t.importView.readError });
    } catch {
      setNotice({ ok: false, text: t.importView.readError });
    }
  };

  return (
    <div className="desk-hub">
      <header className="hub-header">
        <div className="desk-title-row">
          <h1 className="page-title">{termConfig.sessionTitle}</h1>
          <a className="desk-link" href="#/session">{t.hub.editSession}</a>
        </div>
      </header>
      <section className="hub-today-visit">
        <div style={{ minWidth: 0 }}>
          <div className="hub-visit-title">{t.hub.emptyTitle}</div>
        </div>
        <div className="hub-visit-actions">
          <a href="#/add-course" className="btn">
            <Plus size={16} aria-hidden="true" /> {t.hub.addCourse}
          </a>
          <button type="button" className="btn btn-plain" onClick={() => fileRef.current?.click()}>
            <CalendarPlus size={16} aria-hidden="true" /> {t.hub.emptyTimetable}
          </button>
          <input
            ref={fileRef}
            type="file"
            accept="text/calendar,.ics"
            hidden
            onChange={(e) => {
              void importTimetable(e.target.files?.[0]);
              e.target.value = '';
            }}
          />
          <a href="#/import" className="desk-link">{t.calendars.emptyHub}</a>
          <a href="#/import" className="desk-link">{t.hub.emptyAskAgent}</a>
        </div>
      </section>
      {notice && (
        <div className={`callout ${notice.ok ? 'callout-tip' : 'callout-warn'}`} role={notice.ok ? 'status' : 'alert'}>
          <div className="callout-body">{notice.text}</div>
        </div>
      )}
    </div>
  );
}
