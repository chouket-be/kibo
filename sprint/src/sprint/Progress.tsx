import { COURSES, getCourse } from '../data';
import { useStudyStore } from '../store/useStudyStore';
import type { StudyPlan } from '../utils/planner';
import { levelLabel } from '../utils/mastery';
import type { Ref } from './api';

export function Progress({ plan, onStudy }: { plan: StudyPlan; onStudy: (r: Ref) => void }) {
  const { state } = useStudyStore();
  const attempts = Object.values(state.attempts).sort((a, b) => a.at - b.at);
  const byDay = new Map<string, number[]>();
  for (const a of attempts.filter((x) => !x.help)) {
    const d = new Date(a.at).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
    byDay.set(d, [...(byDay.get(d) ?? []), a.score]);
  }
  const mistakes = new Map<string, number>();
  for (const a of attempts) if (a.mistake && a.mistake !== 'none') mistakes.set(a.mistake, (mistakes.get(a.mistake) ?? 0) + 1);
  const sessions = plan.days.flatMap((d) => d.blocks.filter((b) => b.kind === 'study' && (b.done || b.missed)));
  const done = sessions.filter((b) => b.done).reduce((a, b) => a + b.durationMin, 0);
  const planned = sessions.reduce((a, b) => a + b.durationMin, 0);

  return (
    <>
      {plan.courses.map((c) => (
        <section key={c.courseId} className="card" data-course={c.courseId}>
          <div className="row">
            <strong>{getCourse(c.courseId).code}</strong>
            <span className={`status-tag ${c.status === 'late' ? 'bad' : c.status === 'tight' ? 'warn' : 'ok'}`}>{{ late: 'en retard', tight: 'juste' }[c.status as 'late'] ?? 'dans les temps'}</span>
            <span className="grow" />
            <span>aujourd’hui {c.level}% → jour de l’examen {c.projected}% (estimation) · {c.daysLeft} j</span>
          </div>
          <div className="heat">
            {plan.chapters.filter((x) => x.courseId === c.courseId).map((x) => (
              <button key={x.key} type="button" className={`cell ${levelLabel(x.mastery).cls}`} title={`${x.chapter.title}: ${x.mastery.level}%, expected ${x.projected}%`} onClick={() => onStudy({ courseId: x.courseId, chapterId: x.chapter.id })}>
                {x.chapter.id.slice(2)}<small>{x.mastery.level}</small>
              </button>
            ))}
          </div>
        </section>
      ))}
      <section className="card">
        <strong>Score sans aide par jour</strong>
        {!byDay.size && <p className="muted">Aucune réponse sans aide pour l’instant.</p>}
        <div className="bars">
          {[...byDay].map(([d, s]) => {
            const pct = Math.round((100 * s.reduce((a, b) => a + b, 0)) / s.length);
            return (
              <div key={d} title={`${s.length} réponses`}>
                <span>{pct}%</span>
                <i style={{ height: `${Math.max(3, pct)}px` }} />
                <small>{d}</small>
              </div>
            );
          })}
        </div>
      </section>
      <section className="card">
        <p><strong>Erreurs :</strong> {[...mistakes].sort((a, b) => b[1] - a[1]).map(([m, n]) => `${m} ${n}`).join(' · ') || 'aucune pour l’instant'}</p>
        <p><strong>Étude :</strong> {(done / 60).toFixed(1)} h faites sur {(planned / 60).toFixed(1)} h prévues jusqu’ici · {attempts.length} réponses corrigées</p>
        <p className="muted">{COURSES.reduce((a, c) => a + c.chapters.length, 0)} chapitre(s) au total. Clique sur une case pour l’étudier.</p>
      </section>
    </>
  );
}
