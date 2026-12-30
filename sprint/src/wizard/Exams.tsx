import type { ExamSetup, Lang, Settings } from '../types/setup';
import { Calendar, CalendarHint, useCalendar } from './Calendar';
import { Discover } from './Discover';

const blank = (): ExamSetup => ({
  id: `c${Math.random().toString(36).slice(2, 9)}`,
  code: '',
  title: '',
  date: '',
  time: '09:00',
  minutes: 120,
  oral: false,
  conditions: '',
  language: 'fr',
  links: [],
  folders: [],
});

export function Exams({ exams, day, onChange, onDay, onNext }: {
  exams: ExamSetup[];
  day: Settings['day'];
  onChange: (e: ExamSetup[]) => void;
  onDay: (d: Settings['day']) => void;
  onNext: () => void;
}) {
  const list = exams.length ? exams : [blank()];
  const set = (i: number, patch: Partial<ExamSetup>) => onChange(list.map((e, j) => (j === i ? { ...e, ...patch } : e)));
  const calendar = useCalendar(list, onChange);
  const complete = list.every((e) => e.title.trim() && e.date && e.time && e.minutes > 0) && day.start < day.end;
  return (
    <>
      <Calendar exams={list} calendar={calendar} blank={blank} onChange={onChange} />
      <Discover
        onAdd={(found) => {
          const known = new Set(list.flatMap((e) => e.links));
          onChange([...list.filter((e) => e.title.trim()), ...found.filter((f) => !known.has(f.links[0])).map((f) => ({ ...blank(), ...f }))]);
        }}
      />
      {list.map((e, i) => (
        <section key={e.id} className="card">
          <div className="row">
            <label className="grow">Nom du cours<input value={e.title} onChange={(x) => set(i, { title: x.target.value })} placeholder="Droit des contrats" /></label>
            <label>Code (facultatif)<input value={e.code} size={10} onChange={(x) => set(i, { code: x.target.value })} /></label>
          </div>
          <div className="row">
            <label>Date de l’examen<input type="date" value={e.date} onChange={(x) => set(i, { date: x.target.value })} /></label>
            <label>Heure<input type="time" value={e.time} onChange={(x) => set(i, { time: x.target.value })} /></label>
            <label>Durée (minutes)<input type="number" min={10} max={360} step={5} value={e.minutes} onChange={(x) => set(i, { minutes: Number(x.target.value) })} /></label>
            <label>Type
              <select value={e.oral ? 'oral' : 'written'} onChange={(x) => set(i, { oral: x.target.value === 'oral' })}>
                <option value="written">Écrit</option>
                <option value="oral">Oral</option>
              </select>
            </label>
            <label>Langue
              <select value={e.language} onChange={(x) => set(i, { language: x.target.value as Lang, languageChosen: true })}>
                <option value="fr">Français</option>
                <option value="en">Anglais</option>
                <option value="nl">Néerlandais</option>
              </select>
            </label>
          </div>
          <CalendarHint exam={e} choices={calendar.choices[e.id]} groups={calendar.groups} onPick={(next) => set(i, next)} />
          <label>Conditions (facultatif)<input value={e.conditions} onChange={(x) => set(i, { conditions: x.target.value })} placeholder="livre fermé, une feuille de notes, calculatrice…" /></label>
          {list.length > 1 && <button type="button" className="link-btn" onClick={() => onChange(list.filter((_, j) => j !== i))}>Retirer ce cours</button>}
        </section>
      ))}
      <button type="button" className="btn btn-secondary" onClick={() => onChange([...list, blank()])}>Ajouter un cours</button>
      <section className="card">
        <h2>Quand peux-tu travailler ?</h2>
        <div className="row">
          <label>À partir de<input type="time" value={day.start} onChange={(x) => onDay({ ...day, start: x.target.value })} /></label>
          <label>Jusqu’à<input type="time" value={day.end} onChange={(x) => onDay({ ...day, end: x.target.value })} /></label>
        </div>
        <p className="muted">Sprint laisse les repas et des pauses.</p>
      </section>
      <button type="button" className="btn" disabled={!complete} onClick={onNext}>Continuer</button>
    </>
  );
}
