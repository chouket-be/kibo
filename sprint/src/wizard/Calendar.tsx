/** The student's calendar: a link or a file, and the cards of the exams fill themselves. */
import { useConfirm } from './Confirm';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Busy } from '../components/Busy';
import { post, sendFile } from '../sprint/api';
import type { CalendarExam, CalendarState, ExamSetup } from '../types/setup';
import { cardFor, fillExams, groupExams } from '../utils/calendarFill';
import { dayLabel, hourLabel } from '../utils/calendarText';
import { type Guess, type Reading, withReadings } from '../utils/readings';
import { Problem, useAction, useDrop, usePoll } from './parts';

interface Received extends Reading { page: boolean; calendar: CalendarState; exams: Guess[] }
type PageRead = Pick<Reading, 'exams' | 'found'>;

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

  const [at, setAt] = useState<{ name: string; n: number; of: number } | null>(null);

  /** The cards filled with what was read, and the student told how much of it there was. */
  const apply = (readings: Reading[], from: string) => {
    const next = withReadings(exams, readings, blank);
    const dated = next.filter((e) => e.date && !exams.some((x) => x.id === e.id && x.date)).length;
    if (next !== exams) onChange(next);
    setMessage(dated ? `${dated} date${dated > 1 ? 's' : ''} lue${dated > 1 ? 's' : ''} ${from}. Vérifie les cartes ci-dessous.` : `Aucune nouvelle date lue ${from}.`);
  };

  const received = (r: Received) => {
    calendar.refresh();
    apply([r], 'dans ton calendrier');
  };

  /** Several files are read one after the other: one that fails does not lose the others. */
  const take = (chosen: File[]) =>
    action.run(async () => {
      setMessage('');
      const readings: Reading[] = [];
      const refused: string[] = [];
      for (const [i, file] of chosen.entries()) {
        setAt({ name: file.name, n: i + 1, of: chosen.length });
        const query = new URLSearchParams([['name', file.name], ...titles.map((t) => ['title', t])]);
        await sendFile<Reading>(`/api/discover/timetable?${query}`, file).then((r) => readings.push(r), (e: Error) => refused.push(chosen.length > 1 ? `${file.name} : ${e.message}` : e.message));
      }
      setAt(null);
      if (readings.length) {
        calendar.refresh();
        apply(readings, chosen.length > 1 ? 'dans tes documents' : 'dans ton document');
      }
      if (refused.length) throw new Error(refused.join(' '));
    });
  const drop = useDrop((files) => void take(files));
  const [confirm, dialog] = useConfirm();

  const openSite = async () => {
    await post('/api/discover/open', { link: link.trim() });
    setPage(true);
  };
  const read = () =>
    action.run(async () => {
      setMessage('');
      setPage(false);
      const r = await post<Partial<Received> & { page: boolean }>('/api/calendar/link', { link: link.trim(), titles });
      if (!r.page) return received(r as Received);
      await openSite();
    });
  const readPage = () =>
    action.run(async () => {
      setMessage('');
      apply([await post<PageRead>('/api/discover/timetable-page', { titles })], 'sur cette page');
    });

  return (
    <details {...drop.props}>
      {dialog}
      <summary>J’ai mon horaire (lien, site, PDF ou capture d’écran)</summary>
      <section className={drop.over ? 'card over' : 'card'}>
      <p>Le plus simple : le lien de ton calendrier d’étudiant (il finit souvent par .ics, ou commence par webcal). Sinon ton horaire sur le site de ton école, ou un fichier : calendrier, PDF ou capture d’écran. Ton horaire de cours suffit : Kibo n’en garde que les examens.</p>
      <div className="row">
        <input className="grow" type="url" aria-label="Lien de ton calendrier ou de ton horaire" placeholder="https://… ou webcal://…" value={link} onChange={(e) => setLink(e.target.value)} />
        <button type="button" className="btn btn-sm" disabled={!link.trim() || action.busy} onClick={read}>Lire mon calendrier</button>
        <button type="button" className="btn btn-sm btn-secondary" disabled={!link.trim() || action.busy} onClick={() => action.run(async () => { setMessage(''); await openSite(); })}>Mon horaire est sur un site</button>
      </div>
      <input type="file" multiple accept=".ics,.pdf,.png,.jpg,.jpeg,.docx,.html,.txt,.csv" aria-label="Calendrier ou horaire d’examens" disabled={action.busy} onChange={(e) => {
        void take([...(e.target.files ?? [])]);
        e.target.value = '';
      }} />
      <p className="muted">Tu peux en choisir plusieurs à la fois, ou les glisser ici (une page par semaine, par exemple).</p>
      {page && (
        <>
          <p>Dans la fenêtre : connecte-toi et affiche ton horaire. Lis la page, passe à la semaine de tes examens suivante, puis lis-la aussi.</p>
          <div className="row">
            <button type="button" className="btn" disabled={action.busy} onClick={readPage}>Lis cette page</button>
            <button type="button" className="btn btn-secondary" disabled={action.busy} onClick={() => action.run(async () => { await post('/api/scan/cancel', {}); setPage(false); })}>J’ai fini</button>
          </div>
        </>
      )}
      {action.busy && <Busy label={at && at.of > 1 ? `Lecture de « ${at.name} », ${at.n} sur ${at.of}` : 'Lecture de ton horaire'} value={at && at.of > 1 ? at.n - 1 : undefined} max={at && at.of > 1 ? at.of : undefined} usual="moins d’une minute par fichier" />}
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
          <button type="button" className="link-btn" onClick={() => confirm({ title: 'Ne plus suivre ce calendrier ?', detail: 'Kibo ne le relira plus. Les dates déjà sur tes cours restent.', yes: 'Ne plus suivre', act: () => void post('/api/calendar/forget', {}).then(calendar.refresh) })}>Ne plus suivre ce calendrier</button>
        </p>
      )}
      <Problem error={action.error} />
      </section>
    </details>
  );
}
