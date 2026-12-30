/** The student's calendar: a link or a file, and the cards of the exams fill themselves. */
import { useEffect, useMemo, useRef, useState } from 'react';
import { Busy } from '../components/Busy';
import { post, sendFile } from '../sprint/api';
import type { CalendarExam, CalendarState, ExamSetup } from '../types/setup';
import { cardFor, fillExams, groupExams } from '../utils/calendarFill';
import { dayLabel, hourLabel } from '../utils/calendarText';
import { Problem, useAction, usePoll } from './parts';

interface Guess { course: number; date: string; time: string; minutes: number | null }
/** An exam read in a document when no course was typed yet. */
interface Listed { title: string; code: string; date: string; time: string; minutes: number | null; oral: boolean | null }
interface Received { page: boolean; calendar: CalendarState; exams: Guess[] }

/** Fills the cards as soon as a course is there, and offers what the calendar knows besides. */
export function useCalendar(exams: ExamSetup[], onChange: (e: ExamSetup[]) => void) {
  const [state, refresh] = usePoll<CalendarState>('/api/calendar', 5000);
  const groups = useMemo(() => groupExams(state?.exams ?? []), [state?.exams]);
  const filled = useMemo(() => fillExams(exams, groups), [exams, groups]);
  // Once per card: a date the student empties afterwards is not put back under their fingers
  const done = useRef(new Set<string>());
  useEffect(() => {
    let changed = false;
    const next = exams.map((e, i) => {
      const found = filled.exams[i];
      if (e.date || done.current.has(e.id) || JSON.stringify(found) === JSON.stringify(e)) return e;
      done.current.add(e.id);
      changed = true;
      return found;
    });
    if (changed) onChange(next);
  }, [filled]);
  return { state, refresh, groups, choices: filled.choices, others: filled.others };
}

/** What the calendar says under the date of a card. */
export function CalendarHint({ exam, choices, groups, onPick }: {
  exam: ExamSetup;
  choices: CalendarExam[] | undefined;
  groups: ReturnType<typeof groupExams>;
  onPick: (e: ExamSetup) => void;
}) {
  if (!exam.date && choices)
    return (
      <div className="row">
        <span>Ton calendrier donne plusieurs dates. Quelle est la tienne ?</span>
        {choices.map((c) => (
          <button key={`${c.date}${c.time}`} type="button" className="btn btn-sm btn-secondary" onClick={() => onPick(fillExams([{ ...exam, date: c.date }], groups).exams[0])}>
            {dayLabel(c.date)}
          </button>
        ))}
      </div>
    );
  const window = groups.flatMap((g) => g.dates).find((d) => d.date === exam.date && d.window && d.time === exam.time)?.window;
  return window ? <p className="muted">Passage entre {hourLabel(window[0])} et {hourLabel(window[1])} : mets ton heure exacte.</p> : null;
}

export function Calendar({ exams, calendar, blank, onChange }: {
  exams: ExamSetup[];
  calendar: ReturnType<typeof useCalendar>;
  blank: () => ExamSetup;
  onChange: (e: ExamSetup[]) => void;
}) {
  const action = useAction();
  const [message, setMessage] = useState('');
  const [link, setLink] = useState('');
  const [page, setPage] = useState(false);
  const named = exams.filter((e) => e.title.trim());
  const titles = named.map((e) => e.title);

  const guessed = (found: Guess[]) => {
    const by = new Map(found.map((f) => [named[f.course]?.id, f]));
    onChange(exams.map((e) => {
      const f = by.get(e.id);
      return f && !e.date ? { ...e, date: f.date, time: f.time || e.time, minutes: f.minutes ?? e.minutes } : e;
    }));
    setMessage(found.length ? `${found.length} date${found.length > 1 ? 's' : ''} remplie${found.length > 1 ? 's' : ''}. Vérifie-les.` : 'Aucune date de tes cours trouvée dans ce document.');
  };

  const listed = (found: Listed[]) => {
    if (!found.length) return setMessage('Aucun examen lu dans ce document. Ajoute tes cours à la main.');
    onChange(found.map((f) => ({ ...blank(), title: f.title, code: f.code, date: f.date, time: f.time || '09:00', minutes: f.minutes ?? 120, oral: !!f.oral })));
    setMessage(`${found.length} examen${found.length > 1 ? 's' : ''} lu${found.length > 1 ? 's' : ''} dans ton document. Vérifie les cartes ci-dessous.`);
  };

  const received = (r: Received) => {
    const groups = groupExams(r.calendar.exams);
    calendar.refresh();
    if (!groups.length) return guessed(r.exams);
    // No course yet: the calendar gives them
    const next = named.length ? fillExams(exams, groups).exams : groups.map((g) => cardFor(g, blank()));
    onChange(next);
    setMessage(`${groups.length} examen${groups.length > 1 ? 's' : ''} trouvé${groups.length > 1 ? 's' : ''} dans ton calendrier. Vérifie les cartes ci-dessous.`);
  };

  const read = () =>
    action.run(async () => {
      setMessage('');
      setPage(false);
      const r = await post<Partial<Received> & { page: boolean }>('/api/calendar/link', { link: link.trim(), titles });
      if (!r.page) return received(r as Received);
      if (!named.length) throw new Error('Cette adresse montre une page, pas un calendrier. Ajoute d’abord tes cours, puis redonne-la.');
      await post('/api/discover/open', { link: link.trim() });
      setPage(true);
    });

  return (
    <section className="card">
      <h2>Mon horaire d’examens</h2>
      <p>Le plus simple : le lien de ton calendrier d’étudiant (il finit souvent par .ics, ou commence par webcal). Sinon un fichier : calendrier, PDF ou capture d’écran.</p>
      <div className="row">
        <input className="grow" type="url" aria-label="Lien de ton calendrier ou de ton horaire" placeholder="https://… ou webcal://…" value={link} onChange={(e) => setLink(e.target.value)} />
        <button type="button" className="btn btn-sm" disabled={!link.trim() || action.busy} onClick={read}>Lire mon calendrier</button>
      </div>
      <input type="file" accept=".ics,.pdf,.png,.jpg,.jpeg,.docx,.html,.txt,.csv" aria-label="Calendrier ou horaire d’examens" disabled={action.busy} onChange={(e) => {
        const file = e.target.files?.[0];
        if (!file) return;
        const query = new URLSearchParams([['name', file.name], ...titles.map((t) => ['title', t])]);
        setMessage('');
        void action.run(async () => {
          const r = await sendFile<Partial<Received> & { exams: Guess[]; found?: Listed[] }>(`/api/discover/timetable?${query}`, file);
          if (r.found) listed(r.found);
          else if (r.calendar) received(r as Received);
          else guessed(r.exams);
        });
        e.target.value = '';
      }} />
      {page && <button type="button" className="btn" disabled={action.busy} onClick={() => action.run(async () => { guessed((await post<{ exams: Guess[] }>('/api/discover/timetable-page', { titles })).exams); await post('/api/scan/cancel', {}); setPage(false); })}>Mon horaire est affiché, lis-le</button>}
      {action.busy && <Busy label="Lecture de ton horaire" usual="moins d’une minute" />}
      {message && <p>{message}</p>}
      {named.length > 0 && calendar.others.map((g) => (
        <div key={g.key} className="row">
          <span className="grow">Aussi dans ton calendrier : {g.title} <span className="muted">· {g.dates.map((d) => dayLabel(d.date)).join(' ou ')}</span></span>
          <button type="button" className="link-btn" onClick={() => onChange([...named, cardFor(g, blank())])}>Ajouter</button>
        </div>
      ))}
      {calendar.state?.following && (
        <p className="muted">
          Kibo relit ce calendrier chaque jour et te prévient si un examen bouge.{' '}
          <button type="button" className="link-btn" onClick={() => void post('/api/calendar/forget', {}).then(calendar.refresh)}>Ne plus suivre ce calendrier</button>
        </p>
      )}
      <Problem error={action.error} />
    </section>
  );
}
