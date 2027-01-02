import { Glyph } from '../components/Tiwi';
import { useI18n } from '../i18n';
import { post } from './api';
import type { Preparing } from './setup';
import { useAction } from './useAction';

export function WritingFailures({ errors, running, courseId, reread }: {
  errors: Preparing['errors']; running: boolean; courseId?: string; reread: () => void;
}) {
  const { t } = useI18n();
  const action = useAction();
  if (!errors.length) return null;
  return (
    <div>
      <h2 className="kb-heading">{t.news.prepareFailed}</h2>
      <ul className="tiwi-error" aria-live="polite">
        {errors.map((error) => (
          <li key={`${error.courseId}/${error.chapterId ?? ''}`}>
            <strong>{!courseId && error.course && `${error.course} · `}{error.title}</strong> — {error.message}
          </li>
        ))}
      </ul>
      {action.error && <div className="tiwi-error" role="alert">{action.error}</div>}
      <button type="button" className="tiwi-btn" disabled={running || action.busy} onClick={() => void action.run(async () => {
        await post('/api/prepare/retry', { failures: true, courseId });
        reread();
      })}>
        <Glyph name="refresh" />
        <span>{t.news.retryWriting}</span>
      </button>
    </div>
  );
}

export function CoverageDetails({ rows, courseId: only }: { rows: NonNullable<Preparing['coverage']>; courseId?: string }) {
  const { t } = useI18n();
  const status = { planned: t.news.sourcePlanned, partial: t.news.sourcePartial, sent: t.news.sourceSent };
  const reason = { budget: t.news.sourceBudget, deferred: t.news.sourceDeferred, missing: t.news.sourceMissing };
  return rows.map(({ courseId, course, chapterId, title, coverage }) => (
    <details key={`${courseId}/${chapterId}`} className="tiwi-disclosure">
      <summary>{t.news.sourceCoverage} · {!only && `${course} · `}{title}</summary>
      {coverage ? (
        <>
          <p className="kb-caption">{t.news.sourceCoverageNote}</p>
          <ul>
            {coverage.files.map((file, i) => <li key={`${file.id}/${i}`}>{file.name} — {status[file.status]}{file.reason && `. ${reason[file.reason]}`}</li>)}
          </ul>
          {coverage.warnings.map((line) => <p key={line} className="kb-caption">{line}</p>)}
        </>
      ) : <p className="kb-caption">{t.news.sourceUnknown}</p>}
    </details>
  ));
}
