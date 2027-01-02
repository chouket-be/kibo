import { useState } from 'react';
import { AssistantChoice, type AssistantId, Handoff, keepAssistant, savedAssistant } from '../assistant/Handoff';
import { Glyph, StatusIcon } from '../components/Tiwi';
import { TiwiMark } from '../components/TiwiMark';
import { fmt, useI18n } from '../i18n';
import { useCourseCatalog } from '../store/courseStore';
import { addCourse, fillEmptyCourses, removeCourse } from '../store/catalogEdit';
import { loadProfile } from '../store/profile';
import { isOnHomeScreen, needsHomeScreen } from '../utils/device';
import { getTodayDateStr } from '../utils/scheduleEngine';
import { setupMessage } from '../utils/setupMessage';

export const WELCOMED = 'kibo:welcomed';

type Screen = 'welcome' | 'assistant' | 'courses' | 'prepare';

export function WebStart() {
  const { t } = useI18n();
  const { isSample } = useCourseCatalog();
  const [screen, setScreen] = useState<Screen>(() => isSample && !localStorage.getItem(WELCOMED) ? 'welcome' : 'assistant');
  const heading = { welcome: t.web.welcome, assistant: t.start.assistant, courses: t.nav.courses, prepare: t.start.preparing };
  const [assistant, setAssistant] = useState<AssistantId | null>(savedAssistant);
  const leave = () => {
    localStorage.setItem(WELCOMED, '1');
    window.location.hash = '#/';
  };

  return (
    <div className="kb-stack">
      <div className="tiwi-brand-bar">
        <TiwiMark height={26} label="" />
        <span className="tiwi-wordmark">Tiwi</span>
      </div>
      <h1 className="kb-heading">{heading[screen]}</h1>
      {screen === 'welcome' && (
        <>
          {needsHomeScreen(navigator, isOnHomeScreen()) && (
            <p className="tiwi-callout tiwi-tip">
              <StatusIcon name="tip" />
              <span>{t.web.homeScreen}</span>
            </p>
          )}
          <div className="kb-stack kb-tight">
            <button type="button" className="tiwi-btn tiwi-btn-primary" aria-describedby="sample-hint" onClick={leave}>{t.web.example}</button>
            <span id="sample-hint">{t.web.exampleHint}</span>
          </div>
          <div className="kb-stack kb-tight">
            <button type="button" className="tiwi-btn" aria-describedby="create-hint" onClick={() => setScreen('assistant')}>{t.web.create}</button>
            <span id="create-hint">{t.web.createHint}</span>
          </div>
        </>
      )}
      {screen === 'assistant' && (
        <>
          <p>{t.web.which}</p>
          <AssistantChoice chosen={assistant} onChoose={(id) => { setAssistant(id); setScreen('courses'); }} />
          <button type="button" className="kb-link kb-tap" onClick={() => { setAssistant(null); keepAssistant(null); setScreen('courses'); }}>{t.web.without}</button>
          <button type="button" className="kb-link kb-tap" onClick={isSample ? () => setScreen('welcome') : leave}>{t.web.back}</button>
        </>
      )}
      {(screen === 'welcome' || screen === 'assistant') && (
        <>
          <a className="kb-link kb-tap" href="#/profile?restore">{t.web.hasBackup}</a>
          <p className="kb-caption">{t.web.desktop} <a className="kb-link" href="https://tiwi.chouket.be/" target="_blank" rel="noreferrer"><Glyph name="download" /><span>{t.web.download}</span></a></p>
          <a className="kb-link kb-tap" href="https://tiwi.chouket.be/confidentialite" target="_blank" rel="noreferrer">{t.about.privacy}</a>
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
    return res.ok;
  };
  const remove = async (course: (typeof mine)[number]) => {
    const ask = course.chapters.some((ch) => ch.handWritten) ? t.courseForm.removeTyped : t.courseForm.removeAsk;
    if (!window.confirm(fmt(ask, { title: course.title }))) return;
    const res = await editCatalog((current) => removeCourse(current, course.id));
    setNotice(res.ok ? null : { ok: false, text: res.errors.join(' ') });
  };
  const timetable = async (file: File | undefined) => {
    if (!file) return;
    const res = await importIcsText(await file.text());
    setNotice(res.ok ? { ok: true, text: res.message } : { ok: false, text: 'errors' in res ? res.errors.join(' ') : t.importView.readError });
  };

  return (
    <>
      <ul className="tiwi-course-list">
        {mine.map((c) => (
          <li key={c.id} className="kb-row kb-split">
            <span><strong>{c.title}</strong> <span className="kb-caption">{c.exam.dateIso === 'TBA' ? '' : c.exam.dateLabel}</span></span>
            <button type="button" className="kb-link kb-tap" aria-label={fmt(t.web.removeNamed, { name: c.title })} onClick={() => void remove(c)}>
              <Glyph name="delete" />
              <span>{t.web.remove}</span>
            </button>
          </li>
        ))}
      </ul>
      <form className="kb-stack kb-tight" onSubmit={(event) => { event.preventDefault(); void add(); }}>
        <label className="tiwi-field">
          <span className="tiwi-label">{t.start.courseName}</span>
          <input className="tiwi-input" required value={title} onChange={(e) => setTitle(e.target.value)} />
        </label>
        <label className="tiwi-field">
          <span className="tiwi-label">{t.web.examDate}</span>
          <input className="tiwi-input" type="date" min={getTodayDateStr()} value={date} onChange={(e) => setDate(e.target.value)} />
        </label>
        <div>
          <button type="submit" className="tiwi-btn">
            <Glyph name="plus" />
            <span>{t.hub.addCourse}</span>
          </button>
        </div>
      </form>
      {/* After a first course only: a timetable alone would turn the sample into the student's desk. */}
      {mine.length > 0 && (
        <label className="tiwi-field">
          <span className="tiwi-label">{t.web.timetable}</span>
          <input className="tiwi-input" type="file" accept="text/calendar,.ics" onChange={(e) => { void timetable(e.target.files?.[0]); e.target.value = ''; }} />
        </label>
      )}
      {notice && <div className={notice.ok ? 'tiwi-confirm' : 'tiwi-error'} role={notice.ok ? 'status' : 'alert'}>{notice.text}</div>}
      <div className="kb-row kb-split">
        <button type="button" className="kb-link kb-tap" onClick={back}>
          <Glyph name="back" />
          <span>{t.start.back}</span>
        </button>
        {/* A course typed and not added yet is added on the way */}
        <button type="button" className="tiwi-btn tiwi-btn-primary" disabled={!mine.length && !title.trim()} aria-describedby={!mine.length && !title.trim() ? 'start-needs-course' : undefined}
          onClick={() => void (title.trim() ? add().then((added) => { if (added) next(); }) : next())}>
          <span>{t.web.next}</span>
          <Glyph name="next" />
        </button>
      </div>
      {!mine.length && !title.trim() && <p id="start-needs-course" className="kb-caption">{t.web.needsCourse}</p>}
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
          documents
          message={setupMessage(ownCourses.map((c) => c.title), termConfig.period, loadProfile()?.blockMin ?? 60, lang)}
          onAnswer={take}
        />
      ) : (
        <p>{t.web.noAssistant}</p>
      )}
      <div className="kb-row kb-split">
        <button type="button" className="kb-link kb-tap" onClick={back}>
          <Glyph name="back" />
          <span>{t.web.back}</span>
        </button>
        <button type="button" className={assistant ? 'kb-link kb-tap' : 'tiwi-btn tiwi-btn-primary'} onClick={() => void finish()}>
          {assistant ? t.web.later : t.web.seeWeek}
        </button>
      </div>
    </>
  );
}
