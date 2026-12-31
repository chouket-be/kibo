import { useMemo, useRef, useState } from 'react';
import { CalendarLinks } from '../components/CalendarLinks';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { CopyErrorsButton } from '../components/CopyErrorsButton';
import { Glyph, PageHeader, StatusIcon } from '../components/Kibo';
import { ServiceLogo } from '../components/ServiceLogo';
import { fmt, useI18n } from '../i18n';
import { useCourseCatalog } from '../store/courseStore';
import { useStudyStore } from '../store/useStudyStore';
import type { CourseMeta } from '../types/course';
import { buildCourseSynthesisMarkdown, downloadSynthesisPack } from '../utils/synthesisExport';

function buildChapterPromptText(template: string, noneYet: string, course: CourseMeta): string {
  const existingIds = course.chapters.map((ch) => ch.id);
  const nextNum = course.chapters.length ? Math.max(...course.chapters.map((c) => c.num)) + 1 : 0;
  const nextId = `ch${String(nextNum).padStart(2, '0')}`;
  const queued = course.plannedChapters.find((p) => !existingIds.includes(p.id));
  const targetId = queued ? queued.id : nextId;
  const targetNum = queued ? queued.num : nextNum;
  const targetTitle = queued ? queued.title : `Lecture ${targetNum}`;

  return fmt(template, {
    code: course.code,
    title: course.title,
    courseId: course.id,
    existingIds: existingIds.length ? existingIds.join(', ') : noneYet,
    targetId,
    targetNum,
    targetTitle,
  });
}

function Manual({ closed, label, children }: { closed: boolean; label: string; children: React.ReactNode }) {
  if (!closed) return <>{children}</>;
  return (
    <details className="kibo-disclosure">
      <summary>{label}</summary>
      <div className="kb-stack">{children}</div>
    </details>
  );
}

export function ImportView() {
  const { t } = useI18n();
  const { engine, ownCourses: courses, termConfig, isCustom, importJsonText, importIcsText, undoImport, canShowSample, showSample, exportCatalogJson } = useCourseCatalog();
  const { state } = useStudyStore();
  const [selectedCourseId, setSelectedCourseId] = useState(courses[0]?.id ?? '');
  const [commuteMin, setCommuteMin] = useState(termConfig.personalSchedule?.commuteMin ?? 30);
  const [rawText, setRawText] = useState('');
  const [dragging, setDragging] = useState(false);
  const [status, setStatus] = useState<{ kind: 'ok' | 'error'; message: string; errors?: string[] } | null>(null);
  const [atRisk, setAtRisk] = useState<{ text: string; losses: string[] } | null>(null);
  const [askSample, setAskSample] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const selectedCourse = courses.find((c) => c.id === selectedCourseId) ?? courses[0];
  const schedulePrompt = t.importView.promptSchedule;
  // A new key would hide the progress already made: an existing desk keeps its own.
  const skeletonPrompt = isCustom
    ? t.importView.promptSkeleton.replace(/"storageKey": "[^"]*"/, () => `"storageKey": ${JSON.stringify(termConfig.storageKey)}`)
    : t.importView.promptSkeleton;
  const chapterPrompt = useMemo(
    () => (selectedCourse ? buildChapterPromptText(t.importView.promptChapter, t.importView.noneYet, selectedCourse) : ''),
    [selectedCourse, t.importView.promptChapter, t.importView.noneYet]
  );
  const canCaptureLms = typeof window !== 'undefined' && typeof window.atelierInstaller?.openCapture === 'function';

  const copyText = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      setStatus({ kind: 'error', message: t.importView.clipboardError });
    }
  };

  const applyImport = async (text: string, fileName?: string, acceptedLosses: string[] = []) => {
    const trimmed = text.trim();
    const isIcs =
      /^BEGIN:VCALENDAR\b/i.test(trimmed) ||
      (Boolean(fileName && /\.ics$/i.test(fileName)) && !trimmed.startsWith('{'));
    const res = isIcs
      ? await importIcsText(text, commuteMin)
      : await importJsonText(text, acceptedLosses);
    if (res.ok) {
      setStatus({ kind: 'ok', message: res.message });
      setRawText('');
    } else if ('losses' in res) {
      setStatus(null);
      setAtRisk({ text, losses: res.losses });
    } else {
      setStatus({ kind: 'error', message: t.importView.validationFailed, errors: res.errors });
    }
  };

  const handleFile = (file: File | undefined) => {
    if (!file) return;
    file
      .text()
      .then((txt) => {
        setRawText(txt);
        return applyImport(txt, file.name);
      })
      .catch(() => {
        setStatus({ kind: 'error', message: t.importView.readError });
      });
  };

  const handleExport = () => {
    const blob = new Blob([exportCatalogJson()], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `kibo-catalog-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <>
      <PageHeader title={t.importView.title} lead={engine.present ? t.importView.lead : t.web.importLead} />
      {!engine.present && (
        <div><a className="kibo-btn kibo-btn-primary" href="#/start">{t.web.setup}</a></div>
      )}
      <Manual closed={!engine.present} label={t.web.advanced}>
      <div className="kb-row">
        {([['claude', 'Claude'], ['chatgpt', 'ChatGPT'], ['gemini', 'Gemini']] as const).map(([id, name]) => (
          <span key={id} className="kb-caption">
            <ServiceLogo name={id} /> {name}
          </span>
        ))}
      </div>
      <div className="kibo-callout kibo-tip">
        <span className="kibo-callout-label">
          <StatusIcon name="tip" />
          {t.importView.tipLabel}
        </span>
        <span>{t.importView.tipBody}</span>
      </div>

      {canCaptureLms && (
        <section className="kibo-card">
          <h2 className="kb-heading">{t.importView.lmsTitle}</h2>
          <p className="kibo-page-lead">{t.importView.lmsDesc}</p>
          <div>
            <button type="button" className="kibo-btn kibo-btn-primary" onClick={() => void window.atelierInstaller?.openCapture?.()}>
              {t.importView.lmsBtn}
            </button>
          </div>
        </section>
      )}

      <section className="kibo-card">
        <h2 className="kb-heading">{t.importView.step1Title}</h2>
        <p className="kibo-page-lead">{t.importView.step1Lead}</p>

        <div className="kb-row">
          <button type="button" className="kibo-btn" onClick={() => void copyText('schedule', schedulePrompt)}>
            <Glyph name="copy" />
            <span>{copiedKey === 'schedule' ? t.common.copied : t.importView.btnSchedulePrompt}</span>
          </button>
          <button type="button" className={selectedCourse ? 'kibo-btn' : 'kibo-btn kibo-btn-primary'} onClick={() => void copyText('skeleton', skeletonPrompt)}>
            <Glyph name="copy" />
            <span>{copiedKey === 'skeleton' ? t.common.copied : t.importView.btnSkeletonPrompt}</span>
          </button>
        </div>

        {selectedCourse && (
          <>
            <label className="kibo-field">
              <span className="kibo-label">{t.importView.targetCourse}</span>
              <select className="kibo-input" value={selectedCourse.id} onChange={(e) => setSelectedCourseId(e.target.value)}>
                {courses.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.code} — {c.title}
                  </option>
                ))}
              </select>
            </label>
            <div>
              <button type="button" className="kibo-btn kibo-btn-primary" onClick={() => void copyText('chapter', chapterPrompt)}>
                <Glyph name="copy" />
                <span>{copiedKey === 'chapter' ? t.common.copied : fmt(t.importView.btnChapterPrompt, { code: selectedCourse.code })}</span>
              </button>
            </div>
          </>
        )}
      </section>

      <CalendarLinks commuteMin={commuteMin} />

      <section className="kibo-card">
        <h2 className="kb-heading">{t.importView.step2Title}</h2>
        <label className="kibo-field">
          <span className="kibo-label">{t.importView.commuteLabel}</span>
          <input
            type="number"
            className="kibo-input kb-count"
            min={0}
            max={240}
            step={5}
            value={commuteMin}
            onChange={(e) => setCommuteMin(Number(e.target.value || 0))}
          />
        </label>
        <div
          className="kibo-drop"
          data-state={dragging ? 'over' : undefined}
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            handleFile(e.dataTransfer.files?.[0]);
          }}
          onClick={() => fileRef.current?.click()}
        >
          <Glyph name="upload" />
          <strong>{t.importView.dropTitle}</strong>
          <span className="kb-caption">{t.importView.dropSub}</span>
          <input
            ref={fileRef}
            type="file"
            accept="application/json,.json,text/calendar,.ics,.txt"
            hidden
            onChange={(e) => {
              handleFile(e.target.files?.[0]);
              e.target.value = '';
            }}
          />
        </div>

        <textarea
          className="kibo-input kb-paste"
          value={rawText}
          onChange={(e) => setRawText(e.target.value)}
          placeholder={t.importView.pastePlaceholder}
          rows={6}
        />

        <div>
          <button type="button" className="kibo-btn kibo-btn-primary" disabled={!rawText.trim()} onClick={() => void applyImport(rawText)}>
            {t.importView.validateBtn}
          </button>
        </div>

        {status?.kind === 'ok' && (
          <div className="kibo-confirm">
            <strong className="kb-row">
              <StatusIcon name="mastered" />
              {t.importView.importedLabel}
            </strong>
            <span>{status.message}</span>
            {undoImport && (
              <div>
                <button
                  type="button"
                  className="kibo-btn"
                  onClick={() => void undoImport().then((done) =>
                    setStatus(done ? { kind: 'ok', message: t.importView.undone } : { kind: 'error', message: t.importView.notUndone })
                  )}
                >
                  {t.importView.undo}
                </button>
              </div>
            )}
          </div>
        )}

        {status?.kind === 'error' && (
          <div className="kibo-error">
            <strong className="kb-row">
              <StatusIcon name="error" />
              {status.message}
            </strong>
            <ul className="kb-errors">
              {status.errors?.map((e, i) => (
                <li key={i}>{e}</li>
              ))}
            </ul>
            <div>
              <CopyErrorsButton errors={status.errors ?? []} />
            </div>
          </div>
        )}
      </section>

      {selectedCourse && (
        <section className="kibo-card">
          <h2 className="kb-heading">{t.importView.step3Title}</h2>
          <p className="kibo-page-lead">{fmt(t.importView.step3Desc, { code: selectedCourse.code })}</p>
          <div className="kb-row">
            <button type="button" className="kibo-btn kibo-btn-primary" onClick={() => downloadSynthesisPack(selectedCourse, state)}>
              <Glyph name="download" />
              <span>{t.importView.downloadSynthesis}</span>
            </button>
            <button type="button" className="kibo-btn" onClick={() => void copyText('synthesis', buildCourseSynthesisMarkdown(selectedCourse, state))}>
              <Glyph name="copy" />
              <span>{copiedKey === 'synthesis' ? t.common.copied : t.importView.copySynthesis}</span>
            </button>
          </div>
        </section>
      )}

      <section className="kibo-card">
        <h2 className="kb-heading">
          {fmt(t.importView.catalogTitle, { mode: isCustom ? t.importView.catalogCustom : t.importView.catalogBuiltIn })}
        </h2>
        <p className="kibo-page-lead">
          {fmt(t.importView.catalogMeta, {
            appName: termConfig.appName,
            termBadge: termConfig.termBadge,
            preset: termConfig.schedulePreset ?? 'blocus',
            count: courses.length,
          })}
        </p>
        <ul className="kb-catalog">
          {courses.map((c) => (
            <li key={c.id}>
              <strong>{c.code}</strong> — {c.title} {fmt(t.importView.courseListMeta, { authored: c.chapters.length, planned: c.plannedChapters.length })}
            </li>
          ))}
        </ul>
        <div className="kb-row">
          <button type="button" className="kibo-btn" onClick={handleExport}>
            <Glyph name="export" />
            <span>{t.importView.exportJson}</span>
          </button>
          {canShowSample && (
            <button type="button" className="kibo-btn" onClick={() => setAskSample(true)}>
              {t.importView.resetBuiltIn}
            </button>
          )}
        </div>
      </section>

      </Manual>

      {atRisk && (
        <ConfirmDialog
          title={t.importView.lossTitle}
          confirmLabel={t.importView.lossConfirm}
          onCancel={() => setAtRisk(null)}
          onConfirm={() => {
            setAtRisk(null);
            void applyImport(atRisk.text, undefined, atRisk.losses);
          }}
        >
          <p>{t.importView.lossBody}</p>
          <ul>
            {atRisk.losses.map((loss) => (
              <li key={loss}>{loss}</li>
            ))}
          </ul>
        </ConfirmDialog>
      )}
      {askSample && (
        <ConfirmDialog
          title={t.importView.sampleTitle}
          confirmLabel={t.importView.resetBuiltIn}
          onCancel={() => setAskSample(false)}
          onConfirm={() => {
            setAskSample(false);
            void showSample().then(() => setStatus({ kind: 'ok', message: t.importView.sampleShown }));
          }}
        >
          <p>{t.importView.sampleBody}</p>
        </ConfirmDialog>
      )}
    </>
  );
}
