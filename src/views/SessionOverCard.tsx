import { fmt, useI18n } from '../i18n';
import type { CourseMeta } from '../types/course';
import { formatCountdown } from '../utils/examTime';

interface SessionOverCardProps {
  /** Course whose exam is still ahead, when the period ended before it. */
  ahead?: CourseMeta;
  resume?: { label: string; href: string };
}

/** Main card of the home once the session is over. */
export function SessionOverCard({ ahead, resume }: SessionOverCardProps) {
  const { t } = useI18n();
  return (
    <section className="tiwi-home-primary" aria-label={t.hub.sessionOver}>
      <div className="kb-stack" style={{ gap: 'var(--cq-space-2)' }}>
        <h2 className="tiwi-page-title">{t.hub.sessionOver}</h2>
        {ahead && (
          <p className="tiwi-page-lead">
            {fmt(t.hub.examAhead, {
              course: ahead.shortTitle || ahead.title,
              when: formatCountdown(ahead.exam.dateIso, new Date(), t.common),
            })}
          </p>
        )}
      </div>
      <div className="kb-row">
        <a href="#/session" className="tiwi-btn tiwi-btn-primary">{ahead ? t.hub.extendSession : t.hub.nextSession}</a>
        {resume && (
          <a href={resume.href} className="tiwi-btn">
            {t.hub.continueStudying} : {resume.label}
          </a>
        )}
      </div>
    </section>
  );
}
