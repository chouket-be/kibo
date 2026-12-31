import { useState } from 'react';
import { ASSISTANTS, type AssistantId, Handoff, keepAssistant, savedAssistant } from '../assistant/Handoff';
import { fmt, useI18n } from '../i18n';
import { useCourseCatalog } from '../store/courseStore';
import { addCourse, fillEmptyCourses, removeCourse } from '../store/catalogEdit';
import { loadProfile } from '../store/profile';
import { isOnHomeScreen, needsHomeScreen } from '../utils/device';
import { getTodayDateStr } from '../utils/scheduleEngine';
import { setupMessage } from '../utils/setupMessage';

export const WELCOMED = 'kibo:welcomed';

type Screen = 'assistant' | 'courses' | 'prepare';

/** The first setup in the browser: the same three screens as the desktop app, without its engine. */
export function WebStart() {
  const { t } = useI18n();
  const [screen, setScreen] = useState<Screen>('assistant');
  const [assistant, setAssistant] = useState<AssistantId | null>(savedAssistant);
  const leave = () => {
    localStorage.setItem(WELCOMED, '1');
    window.location.hash = '#/';
  };

  return (
    <div className="kb-stack">
      <h1 className="kb-heading">{screen === 'assistant' ? t.start.assistant : screen === 'courses' ? t.nav.courses : t.start.preparing}</h1>
      {screen === 'assistant' && (
        <>
          {needsHomeScreen(navigator, isOnHomeScreen()) && <p className="kibo-callout kibo-tip">{t.web.homeScreen}</p>}
          <p>{t.web.which}</p>
          <div className="kb-row">
            {(Object.keys(ASSISTANTS) as AssistantId[]).map((id) => (
              <button key={id} type="button" className="kibo-btn" aria-pressed={assistant === id} onClick={() => { setAssistant(id); keepAssistant(id); setScreen('courses'); }}>
                {ASSISTANTS[id].name}
              </button>
            ))}
          </div>
          <button type="button" className="kb-link kb-tap" onClick={() => { setAssistant(null); keepAssistant(null); setScreen('courses'); }}>{t.web.without}</button>
          <a className="kb-link kb-tap" href="#/profile" onClick={() => localStorage.setItem(WELCOMED, '1')}>{t.web.hasBackup}</a>
          <button type="button" className="kb-link kb-tap" onClick={leave}>{t.web.example}</button>
          <p className="kb-caption">{t.web.desktop} <a className="kb-link" href="https://kibo.chouket.be/" target="_blank" rel="noreferrer">{t.web.download}</a></p>
          <a className="kb-link kb-tap" href="https://kibo.chouket.be/confidentialite" target="_blank" rel="noreferrer">{t.about.privacy}</a>
        </>
      )}
      {screen === 'courses' && <Courses back={() => setScreen('assistant')} next={() => setScreen('prepare')} />}
      {screen === 'prepare' && <Prepare assistant={assistant} back={() => setScreen('courses')} done={leave} />}
    </div>
  );
}

function Courses({ back, next }: { back: () => void; next: () => void }) {
  const { lang, t } = useI18n();
  const { ownCourses, isCustom, editCatalog, importIcsText } = useCourseCatalog();
  const [title, setTitle] = useState('');
  const [date, setDate] = useState('');
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const mine = isCustom ? ownCourses : [];

  const add = async () => {
    const draft = { code: '', title, date, time: '', professor: '', room: '', format: 'Written' as const, chapters: [] };
    const res = await editCatalog((current) => addCourse(current, draft, getTodayDateStr(), lang, date || undefined));
    if (res.ok) {
      setTitle('');
      setDate('');
      setNotice(null);
    } else setNotice({ ok: false, text: res.errors.join(' ') });
  };
  const timetable = async (file: File | undefined) => {
    if (!file) return;
    const res = await importIcsText(await file.text());
    setNotice(res.ok ? { ok: true, text: res.message } : { ok: false, text: 'errors' in res ? res.errors.join(' ') : t.importView.readError });
  };

  return (
    <>
      <ul className="kibo-course-list">
        {mine.map((c) => (
          <li key={c.id} className="kb-row kb-split">
            <span><strong>{c.title}</strong> <span className="kb-caption">{c.exam.dateIso === 'TBA' ? '' : c.exam.dateLabel}</span></span>
            <button type="button" className="kb-link kb-tap" aria-label={fmt(t.web.removeNamed, { name: c.title })} onClick={() => void editCatalog((current) => removeCourse(current, c.id))}>{t.web.remove}</button>
          </li>
        ))}
      </ul>
      <form className="kb-stack kb-tight" onSubmit={(event) => { event.preventDefault(); void add(); }}>
        <label className="kibo-field">
          <span className="kibo-label">{t.start.courseName}</span>
          <input className="kibo-input" required value={title} onChange={(e) => setTitle(e.target.value)} />
        </label>
        <label className="kibo-field">
          <span className="kibo-label">{t.web.examDate}</span>
          <input className="kibo-input" type="date" min={getTodayDateStr()} value={date} onChange={(e) => setDate(e.target.value)} />
        </label>
        <div><button type="submit" className="kibo-btn">{t.hub.addCourse}</button></div>
      </form>
      {/* After a first course only: a timetable alone would turn the sample into the student's desk. */}
      {mine.length > 0 && (
        <label className="kibo-field">
          <span className="kibo-label">{t.web.timetable}</span>
          <input className="kibo-input" type="file" accept="text/calendar,.ics" onChange={(e) => { void timetable(e.target.files?.[0]); e.target.value = ''; }} />
        </label>
      )}
      {notice && <div className={notice.ok ? 'kibo-confirm' : 'kibo-error'} role={notice.ok ? 'status' : 'alert'}>{notice.text}</div>}
      <div className="kb-row kb-split">
        <button type="button" className="kb-link kb-tap" onClick={back}>{t.start.back}</button>
        <button type="button" className="kibo-btn kibo-btn-primary" disabled={!mine.length} onClick={next}>{t.web.next}</button>
      </div>
    </>
  );
}

function Prepare({ assistant, back, done }: { assistant: AssistantId | null; back: () => void; done: () => void }) {
  const { lang, t } = useI18n();
  const { ownCourses, termConfig, editCatalog, importSetupAnswer } = useCourseCatalog();

  const finish = async () => {
    await editCatalog((current) => fillEmptyCourses(current, (n) => fmt(t.web.chapter, { n })));
    // Asks the browser not to clear the courses when it lacks room.
    void navigator.storage?.persist?.();
    done();
  };
  const take = async (raw: string) => {
    const res = await importSetupAnswer(raw);
    if (!res.ok) return 'errors' in res ? res.errors : res.losses;
    await finish();
    return null;
  };

  return (
    <>
      {assistant ? (
        <Handoff
          assistant={assistant}
          message={setupMessage(ownCourses.map((c) => c.title), termConfig.period, loadProfile()?.blockMin ?? 60, lang)}
          onAnswer={take}
        />
      ) : (
        <p>{t.web.noAssistant}</p>
      )}
      <div className="kb-row kb-split">
        <button type="button" className="kb-link kb-tap" onClick={back}>{t.web.back}</button>
        <button type="button" className={assistant ? 'kb-link kb-tap' : 'kibo-btn kibo-btn-primary'} onClick={() => void finish()}>
          {assistant ? t.web.later : t.web.seeWeek}
        </button>
      </div>
    </>
  );
}
