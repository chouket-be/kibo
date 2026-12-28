import { useMemo, useRef, useState } from 'react';
import { Check, Copy, Download, Globe, RotateCcw, Upload } from 'lucide-react';
import { CalendarLinks } from '../components/CalendarLinks';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { CopyErrorsButton } from '../components/CopyErrorsButton';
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

export function ImportView() {
  const { t } = useI18n();
  const { courses, termConfig, isCustom, importJsonText, importIcsText, undoImport, canShowSample, showSample, exportCatalogJson } = useCourseCatalog();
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
    <div>
      <header style={{ marginBottom: 24 }}>
        <h1 className="page-title">{t.importView.title}</h1>
        <p className="page-lead">{t.importView.lead}</p>
        <div className="callout callout-tip" style={{ marginTop: 12 }}>
          <div className="callout-label">{t.importView.tipLabel}</div>
          <div className="callout-body">{t.importView.tipBody}</div>
        </div>
      </header>

      {canCaptureLms && (
        <section className="panel" style={{ marginBottom: 20, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
          <div>
            <h2 style={{ margin: 0, fontSize: '1.05rem' }}>{t.importView.lmsTitle}</h2>
            <p className="muted" style={{ margin: '4px 0 0', fontSize: '0.88rem' }}>
              {t.importView.lmsDesc}
            </p>
          </div>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={() => void window.atelierInstaller?.openCapture?.()}
          >
            <Globe size={14} /> {t.importView.lmsBtn}
          </button>
        </section>
      )}

      <section className="panel" style={{ marginBottom: 20 }}>
        <h2 style={{ marginTop: 0, fontSize: '1.05rem' }}>{t.importView.step1Title}</h2>
        <p className="muted" style={{ fontSize: '0.9rem' }}>
          {t.importView.step1Lead}
        </p>

        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center', marginTop: 12 }}>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => void copyText('schedule', schedulePrompt)}>
            {copiedKey === 'schedule' ? <Check size={14} /> : <Copy size={14} />}
            <span>{copiedKey === 'schedule' ? t.common.copied : t.importView.btnSchedulePrompt}</span>
          </button>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => void copyText('skeleton', skeletonPrompt)}>
            {copiedKey === 'skeleton' ? <Check size={14} /> : <Copy size={14} />}
            <span>{copiedKey === 'skeleton' ? t.common.copied : t.importView.btnSkeletonPrompt}</span>
          </button>
        </div>

        {selectedCourse && (
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center', marginTop: 14, paddingTop: 14, borderTop: '1px solid var(--border)' }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: '0.88rem' }}>
              <span className="muted">{t.importView.targetCourse}</span>
              <select
                value={selectedCourse.id}
                onChange={(e) => setSelectedCourseId(e.target.value)}
                style={{ padding: '5px 8px', borderRadius: 6, border: '1px solid var(--border-strong)', background: 'var(--bg-canvas)', color: 'var(--ink-primary)' }}
              >
                {courses.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.code} — {c.title}
                  </option>
                ))}
              </select>
            </label>
            <button type="button" className="btn btn-primary btn-sm" onClick={() => void copyText('chapter', chapterPrompt)}>
              {copiedKey === 'chapter' ? <Check size={14} /> : <Copy size={14} />}
              <span>{copiedKey === 'chapter' ? t.common.copied : fmt(t.importView.btnChapterPrompt, { code: selectedCourse.code })}</span>
            </button>
          </div>
        )}
      </section>

      <CalendarLinks commuteMin={commuteMin} />

      <section className="panel" style={{ marginBottom: 20 }}>
        <h2 style={{ marginTop: 0, fontSize: '1.05rem' }}>{t.importView.step2Title}</h2>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 12, flexWrap: 'wrap' }}>
          <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: '0.86rem' }}>
            <span className="muted">{t.importView.commuteLabel}</span>
            <input
              type="number"
              min={0}
              max={240}
              step={5}
              value={commuteMin}
              onChange={(e) => setCommuteMin(Number(e.target.value || 0))}
              style={{ width: 78, padding: '4px 8px', borderRadius: 6, border: '1px solid var(--border-strong)', background: 'var(--bg-canvas)', color: 'var(--ink-primary)' }}
            />
          </label>
        </div>
        <div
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
          style={{
            border: `2px dashed ${dragging ? 'var(--accent)' : 'var(--border-strong)'}`,
            borderRadius: 10,
            padding: '22px 16px',
            textAlign: 'center',
            cursor: 'pointer',
            marginBottom: 14,
            background: dragging ? 'var(--accent-soft)' : 'transparent',
          }}
        >
          <Upload size={18} style={{ marginBottom: 6 }} />
          <div style={{ fontWeight: 500 }}>{t.importView.dropTitle}</div>
          <div className="muted" style={{ fontSize: '0.82rem' }}>
            {t.importView.dropSub}
          </div>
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
          value={rawText}
          onChange={(e) => setRawText(e.target.value)}
          placeholder={t.importView.pastePlaceholder}
          rows={6}
          className="mono"
          style={{ width: '100%', padding: 10, borderRadius: 6, border: '1px solid var(--border-strong)', background: 'var(--bg-canvas)', color: 'var(--ink-primary)', fontSize: '0.8rem' }}
        />

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 10 }}>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            disabled={!rawText.trim()}
            onClick={() => void applyImport(rawText)}
          >
            {t.importView.validateBtn}
          </button>
        </div>

        {status?.kind === 'ok' && (
          <div className="callout callout-tip" style={{ marginTop: 14 }}>
            <div className="callout-label">{t.importView.importedLabel}</div>
            <div className="callout-body">
              <p>{status.message}</p>
              {undoImport && (
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => void undoImport().then((done) =>
                    setStatus(done ? { kind: 'ok', message: t.importView.undone } : { kind: 'error', message: t.importView.notUndone })
                  )}
                >
                  <RotateCcw size={14} /> {t.importView.undo}
                </button>
              )}
            </div>
          </div>
        )}

        {status?.kind === 'error' && (
          <div className="callout callout-warn" style={{ marginTop: 14 }}>
            <div className="callout-label">{status.message}</div>
            <div className="callout-body">
              <ul style={{ margin: '6px 0 10px', paddingLeft: 18 }}>
                {status.errors?.map((e, i) => (
                  <li key={i} className="mono" style={{ fontSize: '0.82rem' }}>
                    {e}
                  </li>
                ))}
              </ul>
              <CopyErrorsButton errors={status.errors ?? []} />
            </div>
          </div>
        )}
      </section>

      {selectedCourse && (
        <section className="panel" style={{ marginBottom: 20 }}>
          <h2 style={{ marginTop: 0, fontSize: '1.05rem' }}>{t.importView.step3Title}</h2>
          <p className="muted" style={{ fontSize: '0.88rem', margin: '4px 0 12px' }}>
            {fmt(t.importView.step3Desc, { code: selectedCourse.code })}
          </p>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => downloadSynthesisPack(selectedCourse, state)}
            >
              <Download size={14} /> {t.importView.downloadSynthesis}
            </button>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => void copyText('synthesis', buildCourseSynthesisMarkdown(selectedCourse, state))}
            >
              {copiedKey === 'synthesis' ? <Check size={14} /> : <Copy size={14} />}
              <span>{copiedKey === 'synthesis' ? t.common.copied : t.importView.copySynthesis}</span>
            </button>
          </div>
        </section>
      )}

      <section className="panel">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
          <div>
            <h2 style={{ margin: 0, fontSize: '1.05rem' }}>
              {fmt(t.importView.catalogTitle, { mode: isCustom ? t.importView.catalogCustom : t.importView.catalogBuiltIn })}
            </h2>
            <p className="muted" style={{ margin: '4px 0 0', fontSize: '0.86rem' }}>
              {fmt(t.importView.catalogMeta, {
                appName: termConfig.appName,
                termBadge: termConfig.termBadge,
                preset: termConfig.schedulePreset ?? 'blocus',
                count: courses.length,
              })}
            </p>
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" className="btn btn-secondary btn-sm" onClick={handleExport}>
              <Download size={14} /> {t.importView.exportJson}
            </button>
            {canShowSample && (
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => setAskSample(true)}>
                <RotateCcw size={14} /> {t.importView.resetBuiltIn}
              </button>
            )}
          </div>
        </div>
        <ul style={{ margin: '12px 0 0', paddingLeft: 18, fontSize: '0.9rem' }}>
          {courses.map((c) => (
            <li key={c.id}>
              <strong>{c.code}</strong> — {c.title} {fmt(t.importView.courseListMeta, { authored: c.chapters.length, planned: c.plannedChapters.length })}
            </li>
          ))}
        </ul>
      </section>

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
    </div>
  );
}
