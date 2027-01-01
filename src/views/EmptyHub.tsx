import { useRef, useState } from 'react';
import { Glyph, PageHeader } from '../components/Tiwi';
import { TiwiMark } from '../components/TiwiMark';
import { useI18n } from '../i18n';
import { useCourseCatalog } from '../store/courseStore';
import { useLinkReader } from '../store/useCalendarLinks';

/** Home of a workspace that has no course yet. */
export function EmptyHub() {
  const { t } = useI18n();
  const { termConfig, importIcsText, calendars } = useCourseCatalog();
  // Offered only once known to work.
  const readable = useLinkReader(calendars.canRead, false);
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
    <>
      <PageHeader title={termConfig.sessionTitle} actions={<a className="kb-link" href="#/session">{t.hub.editSession}</a>} />
      <section className="tiwi-home-primary">
        <TiwiMark height={28} label="" />
        <h2 className="tiwi-page-title">{t.hub.emptyTitle}</h2>
        <div className="kb-row">
          <a href="#/add-course" className="tiwi-btn tiwi-btn-primary">
            <Glyph name="plus" />
            <span>{t.hub.addCourse}</span>
          </a>
          <button type="button" className="tiwi-btn" onClick={() => fileRef.current?.click()}>
            <Glyph name="planning" /> {t.hub.emptyTimetable}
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
        </div>
        <div className="kb-row">
          {readable && (
            <a href="#/import" className="kb-link">
              <Glyph name="import" />
              <span>{t.calendars.emptyHub}</span>
            </a>
          )}
          <a href="#/import" className="kb-link">
            <Glyph name="assistant" />
            <span>{t.hub.emptyAskAgent}</span>
          </a>
        </div>
      </section>
      {notice && (
        <div className={notice.ok ? 'tiwi-confirm' : 'tiwi-error'} role={notice.ok ? 'status' : 'alert'}>
          {notice.text}
        </div>
      )}
    </>
  );
}
