import { useEffect, useState } from 'react';
import type { CalendarExam } from '../../sprint/src/types/setup';
import { cardFor, fillExams, groupExams } from '../../sprint/src/utils/calendarFill';
import { accept, type PlatformCourse, withDates, withPlatform } from '../../sprint/src/utils/platform';
import { type Guess, type Reading, withReadings } from '../../sprint/src/utils/readings';
import { Glyph } from '../components/Tiwi';
import { fmt, useI18n } from '../i18n';
import { addCourse, draftOf, updateCourse } from '../store/catalogEdit';
import { useCourseCatalog } from '../store/courseStore';
import { reviewExamDates } from '../utils/examDateReview';
import { getTodayDateStr } from '../utils/scheduleEngine';
import { get, post, sendFile } from './api';
import { Downloads } from './Downloads';
import { type AppState, type ExamSetup, newCourse } from './setup';
import { useAction } from './useAction';
import { usePoll } from './usePoll';
import { writeExams } from './write';

interface Found { title: string; code: string; link: string }
interface Discovery {
  stage: 'idle' | 'working' | 'done' | 'error';
  doing: string;
  courses: Found[];
  error?: string;
  dating: boolean;
  dates: Parameters<typeof withDates>[1];
  dateError?: string;
}
type CalendarState = NonNullable<Reading['calendar']> & { following: boolean; failing: boolean };

/** Courses found on the school's site, and exam dates read from a calendar. */
export function Find() {
  const { t } = useI18n();
  return (
    <details className="tiwi-disclosure">
      <summary>
        <span className="kb-row">
          <Glyph name="search" />
          <span>{t.find.title}</span>
        </span>
      </summary>
      <div className="kb-stack">
        <Site />
        <Timetable />
      </div>
    </details>
  );
}

/** A search outlives the screen: the student may look elsewhere while the site is read. */
const search: {
  /** Only a search started here adds its courses: an old result would bring back removed ones. */
  asked: boolean;
  dating: boolean;
  found: PlatformCourse[];
  doubts: { card: string; link: string; title: string; mine: string }[];
  others: PlatformCourse[];
} = { asked: false, dating: false, found: [], doubts: [], others: [] };

function Site() {
  const { t, lang } = useI18n();
  const [state, refresh] = usePoll<Discovery>('/api/discover', 2000);
  const [link, setLink] = useState('');
  const [opened, setOpened] = useState(false);
  const [doubts, showDoubts] = useState(search.doubts);
  const [others, showOthers] = useState(search.others);
  const setDoubts = (list: typeof search.doubts) => showDoubts((search.doubts = list));
  const setOthers = (list: PlatformCourse[]) => showOthers((search.others = list));
  const [ticked, setTicked] = useState<Record<string, boolean>>({});
  const action = useAction();

  const download = async (courses: ExamSetup[]) => {
    if (!courses.length) return;
    await post('/api/scan/open', { courses: courses.map((e) => ({ courseId: e.id, link: e.links[0] })) });
    await post('/api/scan/start', {});
  };

  /** The courses of the site go on the student's courses; what is not sure waits for a tick. */
  const listed = async (courses: Found[]) => {
    search.found = courses.map((c) => ({ title: c.title, code: c.code, links: [c.link], date: '', time: '09:00', minutes: 120, oral: false, conditions: '', language: lang }));
    const before = (await get<AppState>('/api/app')).settings.exams;
    const counts = await Promise.all(before.map((e) => get<{ files: unknown[] }>(`/api/sources?course=${e.id}`).then((s) => s.files.length)));
    const result = withPlatform(before, search.found, () => newCourse(lang), (e) => !!counts[before.findIndex((x) => x.id === e.id)]);
    await writeExams(() => result.all);
    setDoubts(result.doubts.map((d) => ({ ...d, mine: result.all.find((e) => e.id === d.card)!.title, title: search.found.find((c) => c.links[0] === d.link)!.title })));
    setOthers(result.others.filter((c) => !result.doubts.some((d) => d.link === c.links[0])));
    await download(result.fetch);
    // Asked even for none, so that the window is let go
    await post('/api/discover/dates', { links: [...new Set([...result.all.filter((e) => !e.date).flatMap((e) => e.links), ...result.doubts.map((d) => d.link)])] });
    search.dating = true;
    refresh();
  };

  useEffect(() => {
    if (search.asked && state?.stage === 'done') {
      search.asked = false;
      void action.run(() => listed(state.courses));
    } else if (search.dating && state && !state.dating) {
      search.dating = false;
      void action.run(() => writeExams((all) => withDates(all, state.dates)));
    }
  }, [state]);

  const take = () =>
    void action.run(async () => {
      const chosen = [
        ...doubts.filter((d) => ticked[d.link]).map((d) => ({ card: d.card, link: d.link })),
        ...others.filter((c) => ticked[c.links[0]]).map((c) => ({ card: null, link: c.links[0] })),
      ];
      let fetch: ExamSetup[] = [];
      await writeExams((all) => {
        const result = accept(all, search.found, chosen, () => newCourse(lang));
        fetch = result.fetch;
        return withDates(result.all, state?.dates ?? []);
      });
      setDoubts([]);
      setOthers([]);
      await download(fetch);
    });

  const tick = (key: string, label: string) => (
    <label key={key} className="kb-row">
      <input type="checkbox" checked={!!ticked[key]} onChange={(e) => setTicked((now) => ({ ...now, [key]: e.target.checked }))} />
      {label}
    </label>
  );

  return (
    <section className="kb-stack kb-tight">
      <h2 className="kb-heading">{t.find.site}</h2>
      <form
        className="kb-row"
        onSubmit={(e) => {
          e.preventDefault();
          void action.run(async () => {
            await post('/api/discover/open', { link: link.trim() });
            setOpened(true);
          });
        }}
      >
        <input className="tiwi-input kb-grow" type="url" required value={link} onChange={(e) => setLink(e.target.value)} placeholder="https://moodle.…" aria-label={t.find.siteAddress} />
        <button type="submit" className="tiwi-btn" disabled={action.busy || state?.stage === 'working'}>{t.find.open}</button>
      </form>
      {opened && state?.stage !== 'working' && (
        <>
          <p>{t.find.goToCourses}</p>
          <div>
            <button type="button" className="tiwi-btn tiwi-btn-primary" onClick={() => void action.run(async () => { await post('/api/discover/start', {}); search.asked = true; setOpened(false); refresh(); })}>
              <Glyph name="search" />
              <span>{t.find.search}</span>
            </button>
          </div>
        </>
      )}
      {(state?.stage === 'working' || state?.dating) && <p className="kb-caption" role="status">{state.doing || t.assistant.thinking}</p>}
      {state?.dateError && <p className="kb-caption">{t.find.datesMissing}</p>}
      {(doubts.length > 0 || others.length > 0) && (
        <>
          {doubts.map((d) => tick(d.link, `${d.mine} → ${d.title}`))}
          {others.map((c) => tick(c.links[0], c.title))}
          <div>
            <button type="button" className="tiwi-btn tiwi-btn-primary" disabled={action.busy || !Object.values(ticked).some(Boolean)} onClick={take}>{t.find.take}</button>
          </div>
        </>
      )}
      <Downloads />
      {(action.error || state?.error) && <div className="tiwi-error" role="alert">{action.error || state?.error}</div>}
    </section>
  );
}

/** Dates the student chose not to take: they stay away while the window is open. */
const declined = new Set<string>();

function Timetable() {
  const { t, lang } = useI18n();
  const [calendar, refresh] = usePoll<CalendarState>('/api/calendar', 5000);
  const [app, reread] = usePoll<AppState>('/api/app', 5000);
  const [link, setLink] = useState('');
  const [page, setPage] = useState(false);
  const [message, setMessage] = useState('');
  /** Dates read in a document: unlike a calendar's, the engine does not keep them. */
  const [listed, setListed] = useState<CalendarExam[]>([]);
  const action = useAction();
  // Without an assistant, only a calendar can be read
  const { engine, ownCourses, isCustom, editCatalog } = useCourseCatalog();
  const [, setDeclined] = useState(0);
  const exams = app?.settings.exams ?? [];
  const titles = engine.connected ? exams.map((e) => e.title).filter(Boolean) : [];
  const blank = () => newCourse(lang);

  // The student's own courses: the sample is not theirs, and a course of the engine has its card
  const own = (isCustom ? ownCourses.filter((c) => !c.ofEngine) : []).map((c) => {
    const { code, title, date, time } = draftOf(c);
    return { id: c.id, code, title, date, time };
  });
  const cards = exams.filter((e) => !own.some((c) => c.id === e.id));
  const dated = [...cards, ...own];
  const { matches, others } = reviewExamDates(calendar?.exams ?? [], dated);
  // One line when the calendar and a document give a course the same dates
  const offers = [...new Map([...matches, ...reviewExamDates(listed, own).matches]
    .map((m) => {
      const course = dated.find((c) => c.id === m.id)!;
      const key = `${m.id} ${course.date} ${course.time} ${m.dates.map((d) => `${d.date} ${d.time}`).join()}`;
      return [key, { ...m, course, key }] as const;
    })).values()]
    .filter((o) => !declined.has(o.key));

  /** The date of the calendar replaces the course's, on the student's word only. */
  const take = (id: string, exam: CalendarExam) =>
    void action.run(async () => {
      if (cards.some((e) => e.id === id)) {
        await writeExams((all) => all.map((e) => (e.id === id
          ? { ...e, date: exam.date, time: exam.time || e.time, minutes: exam.minutes ?? e.minutes, oral: exam.oral ?? e.oral, code: e.code || exam.code }
          : e)));
        setMessage(t.schedule.savedUpdated);
        return reread();
      }
      const res = await editCatalog((current) => {
        const course = current.courses.find((c) => c.id === id);
        if (!course) return null;
        const before = draftOf(course);
        const format = exam.oral === null ? before.format : exam.oral ? 'Oral' : 'Written';
        return updateCourse(current, id, before, { ...before, date: exam.date, time: exam.time || before.time, format }, lang, exam.date);
      });
      if (!res.ok) throw new Error(res.errors.join(' '));
      // "Dates applied: 0" would now be wrong
      setMessage(t.schedule.savedUpdated);
    });

  /** A card of the engine waits for an assistant: without one, the course is the student's own, with its date. */
  const addByHand = (g: (typeof others)[number], exam: CalendarExam) =>
    void action.run(async () => {
      const draft = {
        code: g.code, title: g.title, date: exam.date, time: exam.time, professor: '', room: '',
        format: exam.oral ? ('Oral' as const) : ('Written' as const),
        chapters: Array.from({ length: 8 }, (_, i) => ({ title: fmt(t.web.chapter, { n: i + 1 }) })),
      };
      const res = await editCatalog((current) => addCourse(current, draft, getTodayDateStr(), lang, exam.date, engine.courses.length > 0));
      if (!res.ok) throw new Error(res.errors.join(' '));
    });

  /** Fills the cards that had no date, and says how many dates were read and how many of them that took. */
  const apply = async (readings: Reading[]) => {
    const read = readings.reduce((n, r) => n + (r.calendar?.exams.length || (r.exams?.length ?? 0) + (r.found?.length ?? 0)), 0);
    let applied = 0;
    setListed(readings.flatMap((r) => r.found ?? []).filter((f) => f.date).map((f) => ({ ...f, window: null })));
    await writeExams((all) => {
      // A course of the student's own takes no second card: its date is offered below
      const named = all.some((e) => e.title.trim());
      const fresh = readings.map((r) => ({
        ...r,
        found: r.found?.filter((f) => reviewExamDates([{ ...f, window: null }], own).others.length),
        calendar: r.calendar && !named ? { ...r.calendar, exams: reviewExamDates(r.calendar.exams, own).others.flatMap((g) => g.dates) } : r.calendar,
      }));
      // Without an assistant a new card would wait for ever: only the cards there are get their dates
      const next = !engine.connected
        ? readings.reduce((now, r) => fillExams(now, groupExams(r.calendar?.exams ?? [])).exams, all)
        : withReadings(all, fresh, blank);
      applied = next.filter((e) => e.date && !all.some((x) => x.id === e.id && x.date)).length;
      return next;
    });
    reread();
    refresh();
    setMessage(fmt(t.find.dated, { n: read, applied }));
  };
  const openSite = async () => {
    await post('/api/discover/open', { link: link.trim() });
    setPage(true);
  };
  const readLink = () =>
    void action.run(async () => {
      setMessage('');
      const r = await post<Reading & { page: boolean; exams: Guess[] }>('/api/calendar/link', { link: link.trim(), titles });
      if (r.page && !engine.connected) throw new Error(t.find.needsAssistant);
      if (r.page) return openSite();
      await apply([r]);
    });
  const readFiles = (files: File[]) =>
    void action.run(async () => {
      setMessage('');
      const readings: Reading[] = [];
      const refused: string[] = [];
      for (const file of files) {
        if (!engine.connected && !/\.ics$/i.test(file.name)) {
          refused.push(`${file.name} : ${t.find.needsAssistant}`);
          continue;
        }
        const query = new URLSearchParams([['name', file.name], ...titles.map((title) => ['title', title])]);
        await sendFile<Reading>(`/api/discover/timetable?${query}`, file).then((r) => readings.push(r), (e: Error) => refused.push(`${file.name} : ${e.message}`));
      }
      if (readings.length) await apply(readings);
      if (refused.length) throw new Error(refused.join(' '));
    });
  const save = (change: (all: ExamSetup[]) => ExamSetup[]) => void action.run(async () => { await writeExams(change); reread(); });
  const day = (date: string) => new Intl.DateTimeFormat(t.locale, { weekday: 'short', day: 'numeric', month: 'long' }).format(new Date(`${date}T12:00:00`));
  const when = (x: { date: string; time: string }) => (x.time ? `${day(x.date)} ${x.time}` : day(x.date));

  return (
    <section className="kb-stack kb-tight">
      <h2 className="kb-heading kb-row">
        <Glyph name="planning" />
        <span>{t.find.timetable}</span>
      </h2>
      <form
        className="kb-row"
        onSubmit={(e) => {
          e.preventDefault();
          readLink();
        }}
      >
        <input className="tiwi-input kb-grow" type="url" required value={link} onChange={(e) => setLink(e.target.value)} placeholder="https://… / webcal://…" aria-label={t.find.calendarLink} />
        <button type="submit" className="tiwi-btn" disabled={action.busy}>{t.find.read}</button>
      </form>
      <label
        className="tiwi-drop"
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          readFiles([...e.dataTransfer.files]);
        }}
      >
        <Glyph name="upload" />
        <span>{engine.connected ? t.find.file : t.find.calendarFile}</span>
        {/* Out of sight, not hidden: the keyboard reaches it */}
        <input type="file" multiple className="kb-sr" accept={engine.connected ? '.ics,.pdf,.png,.jpg,.jpeg,.docx,.html,.txt,.csv' : '.ics'} onChange={(e) => { readFiles([...(e.target.files ?? [])]); e.target.value = ''; }} />
      </label>
      {/* Also when reading failed, a used-up quota included: the date can always be typed */}
      {(!engine.connected || action.error) && (
        <p className="kb-caption">
          {!engine.connected && `${t.find.needsAssistant} `}
          <a className="kb-link" href="#/add-course">{t.hub.addByHand}</a>
        </p>
      )}
      {page && (
        <>
          <p>{t.find.showTimetable}</p>
          <div className="kb-row">
            <button type="button" className="tiwi-btn tiwi-btn-primary" disabled={action.busy} onClick={() => void action.run(async () => apply([await post<Reading>('/api/discover/timetable-page', { titles })]))}>{t.find.readPage}</button>
            <button type="button" className="kb-link kb-tap" onClick={() => void action.run(async () => { await post('/api/scan/cancel', {}); setPage(false); })}>{t.setup.gesture.done}</button>
          </div>
        </>
      )}
      {action.busy && <p className="kb-caption" role="status">{t.find.reading}</p>}
      {message && <p>{message}</p>}
      {/* Another date than the course's, or several: only the student knows theirs */}
      {offers.map(({ key, id, course, dates }) => (
        <div key={key} className="kb-row">
          <span>{course.date ? fmt(t.find.differs, { title: course.title, date: when(course) }) : fmt(t.find.whichDate, { title: course.title })}</span>
          {dates.map((d) => (
            <button key={`${d.date}${d.time}`} type="button" className="tiwi-btn" disabled={action.busy} onClick={() => take(id, d)}>
              {fmt(t.find.takeDate, { date: when(d) })}
            </button>
          ))}
          {course.date && (
            <button type="button" className="kb-link kb-tap" onClick={() => { declined.add(key); setDeclined((n) => n + 1); }}>
              {fmt(t.find.keepDate, { date: when(course) })}
            </button>
          )}
        </div>
      ))}
      {(titles.length > 0 || !engine.connected) && others.map((g) => (
        <div key={g.key} className="kb-row kb-split">
          <span>{g.title} <span className="kb-caption">· {g.dates.map(when).join(' / ')}</span></span>
          {/* A card asks which date afterwards; a course of the student's own is added with the one clicked */}
          {(engine.connected ? g.dates.slice(0, 1) : g.dates).map((d) => (
            <button key={`${d.date}${d.time}`} type="button" className="kb-link kb-tap" disabled={action.busy} onClick={() => (engine.connected ? save((all) => [...all, cardFor(g, blank())]) : addByHand(g, d))}>
              <Glyph name="plus" />
              <span>{!engine.connected && g.dates.length > 1 ? `${t.hub.addCourse} · ${when(d)}` : t.hub.addCourse}</span>
            </button>
          ))}
        </div>
      ))}
      {calendar?.following && (
        <div>
          <button type="button" className="kb-link kb-tap" onClick={() => void action.run(async () => { await post('/api/calendar/forget', {}); refresh(); })}>{t.find.unfollow}</button>
        </div>
      )}
      {action.error && <div className="tiwi-error" role="alert">{action.error}</div>}
    </section>
  );
}
