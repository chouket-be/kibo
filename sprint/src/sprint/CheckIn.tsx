import { useState } from 'react';
import { getChapter, getCourse } from '../data';
import { useStudyStore } from '../store/useStudyStore';
import type { StudyPlan } from '../utils/planner';

export function CheckIn({ plan, date }: { plan: StudyPlan; date: string }) {
  const { state, saveDayFeedback } = useStudyStore();
  const saved = state.dayFeedbacks[date];
  const planned = plan.days.find((d) => d.date === date)?.blocks.filter((b) => b.kind === 'study' && b.chapterId) ?? [];
  const keys = [...new Set([...planned.map((b) => `${b.courseId}:${b.chapterId}`), ...Object.keys(state.activity).filter((k) => state.activity[k][date])])];
  const [feeling, setFeeling] = useState(saved?.dayFeeling ?? 70);
  const [scores, setScores] = useState<Record<string, number>>(() => Object.fromEntries(Object.values(saved?.lessons ?? {}).map((l) => [l.key, l.score])));
  const [text, setText] = useState(saved?.note ?? '');

  const save = () =>
    saveDayFeedback(date, {
      date,
      dayFeeling: feeling,
      note: text,
      savedAt: Date.now(),
      lessons: Object.fromEntries(
        Object.entries(scores).map(([key, score]) => {
          const [courseId, chapterId] = key.split(':');
          return [key, { key, courseId, chapterId, chapterTitle: getChapter(courseId, chapterId)?.title ?? '', score }];
        })
      ),
    });

  return (
    <section className="card">
      <label className="row">Ta journée <input type="range" min={0} max={100} step={5} value={feeling} onChange={(e) => setFeeling(Number(e.target.value))} /> {feeling}%</label>
      {keys.map((key) => {
        const [c, ch] = key.split(':');
        return (
          <label key={key} className="row">
            <span className="grow">{getCourse(c)?.code} · {getChapter(c, ch)?.title}</span>
            {[25, 50, 75, 100].map((v) => (
              <button key={v} type="button" className={`btn btn-sm ${scores[key] === v ? '' : 'btn-secondary'}`} onClick={() => setScores((s) => ({ ...s, [key]: v }))}>{v}%</button>
            ))}
          </label>
        );
      })}
      <textarea value={text} onChange={(e) => setText(e.target.value)} placeholder="Quelque chose à retenir ?" rows={3} />
      <button type="button" className="btn" onClick={save}>{saved ? 'Mettre à jour' : 'Enregistrer le bilan'}</button>
      {saved && <p className="muted">Enregistré.</p>}
    </section>
  );
}
