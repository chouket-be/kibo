import { useMemo, useRef, useState } from 'react';
import type { CalendarExam } from '../../sprint/src/types/setup';
import { CalendarLinks } from '../components/CalendarLinks';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { CopyErrorsButton } from '../components/CopyErrorsButton';
import { ExamDateOffers } from '../components/ExamDateOffers';
import { ActivityGlyph, Glyph, PageHeader, StatusIcon } from '../components/Tiwi';
import { ServiceLogo } from '../components/ServiceLogo';
import { fmt, useI18n } from '../i18n';
import { chapterMessage } from '../utils/assistantMessages';
import { useCourseCatalog } from '../store/courseStore';
import { useStudyStore } from '../store/useStudyStore';
import { datedCourses, examsInCalendar, reviewExamDates, withExamDate } from '../utils/examDateReview';
import { importDiagnosticMessage, PASTED_REQUEST } from '../utils/importValidation';
import { getTodayDateStr } from '../utils/scheduleEngine';
import { buildCourseSynthesisMarkdown, downloadSynthesisPack } from '../utils/synthesisExport';

function Manual({ closed, label, children }: { closed: boolean; label: string; children: React.ReactNode }) {
  if (!closed) return <>{children}</>;
  return (
    <details className="tiwi-disclosure">
      <summary>{label}</summary>
      <div className="kb-stack">{children}</div>
    </details>
  );
}

export function ImportView() {
  const { lang, t } = useI18n();
  const { engine, ownCourses: courses, termConfig, isCustom, importJsonText, importIcsText, undoImport, canShowSample, showSample, exportCatalogJson, editCatalog } = useCourseCatalog();
  const { state } = useStudyStore();
  const calendarsOnly = window.location.hash === '#/import?calendars';
  const manualFirst = window.location.hash === '#/import?manual' || !engine.connected;
  const [selectedCourseId, setSelectedCourseId] = useState(courses[0]?.id ?? '');
  const [commute, setCommute] = useState(String(termConfig.personalSchedule?.commuteMin ?? 30));
  const minutes = Number(commute);
  const commuteMin = commute && Number.isInteger(minutes) && minutes >= 0 && minutes <= 240 ? minutes : null;
  const commuteRef = useRef<HTMLInputElement>(null);
  const [rawText, setRawText] = useState('');
  const [dragging, setDragging] = useState(false);
  const [status, setStatus] = useState<{ kind: 'ok' | 'undone' | 'error'; message: string; errors?: string[] } | null>(null);
  const [atRisk, setAtRisk] = useState<{ text: string; losses: string[] } | null>(null);
  const [askSample, setAskSample] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  /** Exams named by the last calendar imported: as classes alone, a moved exam would go unseen. */
  const [calendarExams, setCalendarExams] = useState<CalendarExam[]>([]);
  const own = isCustom ? datedCourses(courses) : [];
  const takeDate = async (id: string, exam: CalendarExam) => {
    const res = await editCatalog((current) => withExamDate(current, id, exam, lang));
    if (!res.ok) setStatus({ kind: 'error', message: res.errors.join(' ') });
  };

  const selectedCourse = courses.find((c) => c.id === selectedCourseId) ?? courses[0];
  const schedulePrompt = t.importView.promptSchedule;
  // A new key would hide the progress already made: an existing desk keeps its own.
  const skeletonPrompt = isCustom
    ? t.importView.promptSkeleton.replace(/"storageKey": "[^"]*"/, () => `"storageKey": ${JSON.stringify(termConfig.storageKey)}`)
    : t.importView.promptSkeleton;
  const chapterPrompt = useMemo(() => {
    if (!selectedCourse) return '';
    const written = new Set(selectedCourse.chapters.map((ch) => ch.id));
    const num = selectedCourse.chapters.length ? Math.max(...selectedCourse.chapters.map((c) => c.num)) + 1 : 0;
    const target = selectedCourse.plannedChapters.find((p) => !written.has(p.id)) ?? { id: `ch${String(num).padStart(2, '0')}`, num, title: `Lecture ${num}` };
    return chapterMessage(t.importView.promptChapter, t.importView.noneYet, selectedCourse, target, lang);
  }, [selectedCourse, t.importView.promptChapter, t.importView.noneYet, lang]);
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
    // A backup of the progress is restored from the profile, not imported here
    if (!calendarsOnly && trimmed.startsWith('{') && /"readSections"\s*:/.test(trimmed)) {
      setStatus({ kind: 'error', message: t.importView.isBackup });
      return;
    }
    const isIcs =
      calendarsOnly || /^BEGIN:VCALENDAR\b/i.test(trimmed) ||
      (Boolean(fileName && /\.ics$/i.test(fileName)) && !trimmed.startsWith('{'));
    if (isIcs && commuteMin === null) {
      setCalendarExams([]);
      setStatus(null);
      commuteRef.current?.focus();
      return;
    }
    // Read even when no class is kept: a file of exams alone still says their dates
    setCalendarExams(isIcs ? examsInCalendar(text, getTodayDateStr()) : []);
    const res = isIcs
      ? await importIcsText(text, commuteMin ?? undefined)
      : await importJsonText(text, acceptedLosses);
    if (res.ok) {
      setStatus({ kind: 'ok', message: res.message });
      setRawText('');
    } else if ('losses' in res) {
      setStatus(null);
      setAtRisk({ text, losses: res.losses });
    } else if (res.errors.includes(PASTED_REQUEST)) {
      setStatus({ kind: 'error', message: t.web.pastedRequest });
    } else {
      const diagnosis = importDiagnosticMessage(res, t);
      const message = diagnosis ?? res.errors.join(' ');
      setStatus({
        kind: 'error',
        message: res.issue === 'syntax' ? `${message} ${t.importView.retryFile}` : message,
        errors: diagnosis ? res.errors : undefined,
      });
    }
  };

  const handleFile = (file: File | undefined) => {
    if (!file) return;
    // Dropping ignores the picker's filter: a PDF, a photo or slides would be read as text
    if (!(calendarsOnly ? /\.ics$/i : /\.(json|ics|txt)$/i).test(file.name)) {
      setStatus({ kind: 'error', message: calendarsOnly ? t.importView.calendarInvalid : t.importView.notReadable });
      return;
    }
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
    a.download = `tiwi-catalog-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const formTitle = calendarsOnly ? t.importView.calendarFile : t.importView.step2Title;
  const importForm = (
    <section className="tiwi-card">
      <h2 className="kb-heading">{formTitle}</h2>
      <label className="tiwi-field">
        <span className="tiwi-label">{t.importView.commuteLabel}</span>
        <input
          type="number"
          className="tiwi-input kb-count"
          min={0}
          max={240}
          step={1}
          ref={commuteRef}
          value={commute}
          aria-invalid={commuteMin === null || undefined}
          aria-describedby={commuteMin === null ? 'commute-error' : undefined}
          onChange={(e) => setCommute(e.target.value)}
        />
        {commuteMin === null && <span id="commute-error" className="kb-caption" role="alert">{t.importView.commuteInvalid}</span>}
      </label>
      <button
        type="button"
        className="tiwi-drop"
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
        <strong>{calendarsOnly ? t.importView.calendarDrop : t.importView.dropTitle}</strong>
        {!calendarsOnly && <span className="kb-caption">{t.importView.dropSub}</span>}
      </button>
      <input
        ref={fileRef}
        type="file"
        accept={calendarsOnly ? 'text/calendar,.ics' : 'application/json,.json,text/calendar,.ics,.txt'}
        hidden
        onChange={(e) => {
          handleFile(e.target.files?.[0]);
          e.target.value = '';
        }}
      />

      <textarea
        className="tiwi-input kb-paste"
        value={rawText}
        onChange={(e) => setRawText(e.target.value)}
        aria-label={formTitle}
        placeholder={calendarsOnly ? t.importView.calendarPaste : t.importView.pastePlaceholder}
        rows={6}
      />

      <div>
        <button type="button" className="tiwi-btn tiwi-btn-primary" disabled={!rawText.trim()} onClick={() => void applyImport(rawText)}>
          <Glyph name="import" />
          <span>{t.importView.validateBtn}</span>
        </button>
      </div>

      <ExamDateOffers matches={reviewExamDates(calendarExams, own).matches} courses={own} onTake={(id, exam) => void takeDate(id, exam)} />

      {status?.kind === 'undone' && <div role="status" className="tiwi-confirm">{status.message}</div>}
      {status?.kind === 'ok' && (
        <div className="tiwi-confirm">
          <strong className="kb-row">
            <StatusIcon name="mastered" />
            {t.importView.importedLabel}
          </strong>
          <span>{status.message}</span>
          {undoImport && (
            <div>
              <button
                type="button"
                className="tiwi-btn"
                onClick={() => void undoImport().then((done) =>
                  setStatus(done ? { kind: 'undone', message: t.importView.undone } : { kind: 'error', message: t.importView.notUndone })
                )}
              >
                <ActivityGlyph name="reset" />
                <span>{t.importView.undo}</span>
              </button>
            </div>
          )}
        </div>
      )}

      {status?.kind === 'error' && (
        <div className="tiwi-error" role="alert">
          <strong className="kb-row">
            <StatusIcon name="error" />
            {status.message}
          </strong>
          {status.errors && <div><CopyErrorsButton errors={status.errors} /></div>}
        </div>
      )}
    </section>
  );

  if (calendarsOnly) return (
    <>
      <PageHeader title={t.importView.calendarsTitle} />
      {importForm}
      <CalendarLinks commuteMin={commuteMin} />
    </>
  );

  return (
    <>
      <PageHeader title={t.importView.title} lead={manualFirst ? t.importView.manualLead : t.importView.lead} />
      {manualFirst && (
        <>
          <div><a className="tiwi-btn" href="#/add-course">{t.hub.addCourse}</a></div>
          {importForm}
          <CalendarLinks commuteMin={commuteMin} />
        </>
      )}
      {!engine.present && (
        <div><a className="tiwi-btn" href="#/start">{t.web.setup}</a></div>
      )}
      <Manual closed={manualFirst} label={t.web.advanced}>
      <div className="kb-row">
        {([['claude', 'Claude'], ['chatgpt', 'ChatGPT'], ['gemini', 'Gemini']] as const).map(([id, name]) => (
          <span key={id} className="kb-caption">
            <ServiceLogo name={id} /> {name}
          </span>
        ))}
      </div>
      <div className="tiwi-callout tiwi-tip">
        <span className="tiwi-callout-label">
          <StatusIcon name="tip" />
          {t.importView.tipLabel}
        </span>
        <span>{t.importView.tipBody}</span>
      </div>

      {canCaptureLms && (
        <section className="tiwi-card">
          <h2 className="kb-heading">{t.importView.lmsTitle}</h2>
          <p className="tiwi-page-lead">{t.importView.lmsDesc}</p>
          <div>
            <button type="button" className="tiwi-btn tiwi-btn-primary" onClick={() => void window.atelierInstaller?.openCapture?.()}>
              <Glyph name="download" />
              <span>{t.importView.lmsBtn}</span>
            </button>
          </div>
        </section>
      )}

      <section className="tiwi-card">
        <h2 className="kb-heading">{t.importView.step1Title}</h2>
        <p className="tiwi-page-lead">{t.importView.step1Lead}</p>

        <div className="kb-row">
          <button type="button" className="tiwi-btn" onClick={() => void copyText('schedule', schedulePrompt)}>
            <Glyph name="copy" />
            <span>{copiedKey === 'schedule' ? t.common.copied : t.importView.btnSchedulePrompt}</span>
          </button>
          <button type="button" className={selectedCourse ? 'tiwi-btn' : 'tiwi-btn tiwi-btn-primary'} onClick={() => void copyText('skeleton', skeletonPrompt)}>
            <Glyph name="copy" />
            <span>{copiedKey === 'skeleton' ? t.common.copied : t.importView.btnSkeletonPrompt}</span>
          </button>
        </div>

        {selectedCourse && (
          <>
            <label className="tiwi-field">
              <span className="tiwi-label">{t.importView.targetCourse}</span>
              <select className="tiwi-input" value={selectedCourse.id} onChange={(e) => setSelectedCourseId(e.target.value)}>
                {courses.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.code} — {c.title}
                  </option>
                ))}
              </select>
            </label>
            <div>
              <button type="button" className="tiwi-btn tiwi-btn-primary" onClick={() => void copyText('chapter', chapterPrompt)}>
                <Glyph name="copy" />
                <span>{copiedKey === 'chapter' ? t.common.copied : fmt(t.importView.btnChapterPrompt, { code: selectedCourse.code })}</span>
              </button>
            </div>
          </>
        )}
      </section>

      {!manualFirst && (
        <>
          {importForm}
          <CalendarLinks commuteMin={commuteMin} />
        </>
      )}

      {selectedCourse && (
        <section className="tiwi-card">
          <h2 className="kb-heading">{t.importView.step3Title}</h2>
          <p className="tiwi-page-lead">{fmt(t.importView.step3Desc, { code: selectedCourse.code })}</p>
          <div className="kb-row">
            <button type="button" className="tiwi-btn tiwi-btn-primary" onClick={() => downloadSynthesisPack(selectedCourse, state)}>
              <Glyph name="download" />
              <span>{t.importView.downloadSynthesis}</span>
            </button>
            <button type="button" className="tiwi-btn" onClick={() => void copyText('synthesis', buildCourseSynthesisMarkdown(selectedCourse, state))}>
              <Glyph name="copy" />
              <span>{copiedKey === 'synthesis' ? t.common.copied : t.importView.copySynthesis}</span>
            </button>
          </div>
        </section>
      )}

      <section className="tiwi-card">
        <h2 className="kb-heading">
          {fmt(t.importView.catalogTitle, { mode: isCustom ? t.importView.catalogCustom : t.importView.catalogBuiltIn })}
        </h2>
        <p className="tiwi-page-lead">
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
          <button type="button" className="tiwi-btn" onClick={handleExport}>
            <Glyph name="export" />
            <span>{t.importView.exportJson}</span>
          </button>
          {canShowSample && (
            <button type="button" className="tiwi-btn" onClick={() => setAskSample(true)}>
              <Glyph name="refresh" />
              <span>{t.importView.resetBuiltIn}</span>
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
            void showSample().then(ok => setStatus(ok
              ? { kind: 'ok', message: t.importView.sampleShown }
              : { kind: 'error', message: lang === 'fr' ? 'Le catalogue n’a pas été modifié.' : 'The catalog was not changed.' }));
          }}
        >
          <p>{t.importView.sampleBody}</p>
        </ConfirmDialog>
      )}
    </>
  );
}
