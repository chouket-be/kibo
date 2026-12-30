import { fmt, useI18n } from '../i18n';
import { routeToHash } from '../utils/router';
import { setSession } from './current';
import { stepAfter, type SessionStep, type StepId } from './steps';
import type { useSteps } from './useSteps';

type Running = NonNullable<ReturnType<typeof useSteps>>;

const hrefOf = ({ session }: Running, step: SessionStep) =>
  routeToHash({ name: 'chapter', courseId: session.courseId, chapterId: session.chapterId, tab: step.tab });

/** Steps of the session, above the chapter. Each one can be picked; nothing is imposed. */
export function SessionBar({ running, onPick }: { running: Running; onPick: (step: StepId) => void }) {
  const { t } = useI18n();
  return (
    <nav className="kb-row kb-split" aria-label={t.session.steps}>
      <ol className="kibo-steps">
        {running.steps.map((s) => (
          <li key={s.id}>
            <a
              className="kibo-step kb-tap"
              href={hrefOf(running, s)}
              data-state={running.current?.id === s.id ? 'current' : s.done ? 'done' : 'upcoming'}
              aria-current={running.current?.id === s.id ? 'step' : undefined}
              onClick={() => onPick(s.id)}
            >
              {s.done ? '✓ ' : ''}
              {t.session[s.id]}
            </a>
          </li>
        ))}
      </ol>
      <a className="kb-link" href="#/" onClick={() => setSession(null)}>
        {t.session.quit}
      </a>
    </nav>
  );
}

/** Below the chapter: on to the next step, or the end of the session. */
export function SessionNext({ running, onPick }: { running: Running; onPick: (step: StepId) => void }) {
  const { t } = useI18n();
  const { session, steps, current } = running;
  if (!current) return null;
  const next = stepAfter(steps, current.id);
  return (
    <div>
      <a
        className="kibo-btn kibo-btn-primary"
        href={next ? hrefOf(running, next) : '#/'}
        onClick={() => {
          if (!next) return setSession(null);
          setSession({ ...session, step: next.id, passed: [...session.passed, current.id] });
          onPick(next.id);
        }}
      >
        {next ? fmt(t.session.next, { step: t.session[next.id].toLowerCase() }) : t.session.finish}
      </a>
    </div>
  );
}
