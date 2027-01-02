import { useState } from 'react';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { Glyph } from '../components/Tiwi';
import { fmt, useI18n } from '../i18n';
import { useCourseCatalog } from '../store/courseStore';
import { post } from './api';
import { engineChanged } from './client';
import type { AppState } from './setup';
import { useAction } from './useAction';
import { usePoll } from './usePoll';
import { Estimate } from './Usage';

/** Looks for new documents and writes chapters again, after saying what it costs: one course, or all. */
export function Update({ courseId }: { courseId?: string }) {
  const { t } = useI18n();
  const { engine } = useCourseCatalog();
  const [app, reread] = usePoll<AppState>('/api/app', 5000);
  const action = useAction();
  const [asking, setAsking] = useState(false);
  const rows = app?.prepare.coverage?.filter((row) => !courseId || row.courseId === courseId) ?? [];
  // Writing chapters again needs the assistant
  if (!engine.connected || !app || !rows.length) return null;
  const count = courseId ? rows.length : rows.filter((row) => row.outdated).length;
  const label = courseId ? t.update.course : t.update.all;

  const update = () => {
    setAsking(false);
    void action.run(async () => {
      await post('/api/update', { courseId });
      reread();
      engineChanged();
    });
  };

  return (
    <>
      <div>
        <button type="button" className="tiwi-btn" disabled={action.busy || app.prepare.running} onClick={() => setAsking(true)}>
          <Glyph name="refresh" />
          <span>{label}</span>
        </button>
      </div>
      {action.error && <div className="tiwi-error" role="alert">{action.error}</div>}
      {asking && (
        <ConfirmDialog
          title={courseId ? fmt(t.update.courseTitle, { title: rows[0].course }) : t.update.allTitle}
          confirmLabel={label}
          onCancel={() => setAsking(false)}
          onConfirm={update}
        >
          <p>{t.update.search}</p>
          <p>{count ? fmt(t.update.rewrite, { n: count }) : t.update.none}</p>
          {count > 0 && <Estimate kind="chapter" count={count} />}
        </ConfirmDialog>
      )}
    </>
  );
}
