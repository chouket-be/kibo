import { useEffect, useMemo, useRef, useState } from 'react';
import { Clock, RotateCcw } from 'lucide-react';
import { RichContent, RichInline } from '../components/RichContent';
import { fmt, useI18n } from '../i18n';
import { CourseMeta, QuizQuestion } from '../types/course';
import { quizKey, useStudyStore } from '../store/useStudyStore';
import type { ExamAttempt } from '../utils/mastery';
import { formatTimerMMSS } from '../utils/examTime';
import { routeToHash } from '../utils/router';
import { sectionForQuestion } from '../utils/sectionQuestions';

interface ExamItem {
  chapterId: string;
  chapterTitle: string;
  chapterNum: number;
  question: QuizQuestion;
}

interface MockExamViewProps {
  course: CourseMeta;
}

export function MockExamView({ course }: MockExamViewProps) {
  const { t } = useI18n();
  const { state, recordQuizAnswer } = useStudyStore();
  const recorded = useRef(false);
  const [phase, setPhase] = useState<'setup' | 'active' | 'graded'>('setup');
  const [selectedChapters, setSelectedChapters] = useState<string[]>(() => course.chapters.map((c) => c.id));
  const [count, setCount] = useState(10);
  const [minutes, setMinutes] = useState(20);
  const [useTimer, setUseTimer] = useState(true);

  const [items, setItems] = useState<ExamItem[]>([]);
  const [mcqAnswers, setMcqAnswers] = useState<Record<number, number[]>>({});
  const [tfAnswers, setTfAnswers] = useState<Record<number, boolean>>({});
  const [shortDrafts, setShortDrafts] = useState<Record<number, string>>({});
  const [shortSelfGrade, setShortSelfGrade] = useState<Record<number, { correct: boolean; attempt: ExamAttempt }>>({});
  const [remainingSec, setRemainingSec] = useState(0);

  const pool = useMemo(() => {
    const list: ExamItem[] = [];
    for (const ch of course.chapters) {
      if (!selectedChapters.includes(ch.id)) continue;
      for (const q of ch.quiz) {
        list.push({ chapterId: ch.id, chapterTitle: ch.title, chapterNum: ch.num, question: q });
      }
    }
    return list;
  }, [course.chapters, selectedChapters]);

  useEffect(() => {
    if (phase !== 'active' || !useTimer) return;
    if (remainingSec <= 0) {
      setPhase('graded');
      return;
    }
    const id = window.setInterval(() => setRemainingSec((s) => s - 1), 1000);
    return () => window.clearInterval(id);
  }, [phase, useTimer, remainingSec]);

  const startExam = () => {
    const shuffled = pool.slice();
    for (let i = shuffled.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }
    setItems(shuffled.slice(0, Math.max(1, Math.min(count, shuffled.length))));
    setMcqAnswers({});
    setTfAnswers({});
    setShortDrafts({});
    setShortSelfGrade({});
    setRemainingSec(minutes * 60);
    recorded.current = false;
    setPhase('active');
  };

  const evaluateItem = (idx: number, item: ExamItem): boolean => {
    const q = item.question;
    if (q.type === 'mcq') {
      const expected = Array.isArray(q.answer) ? q.answer : [q.answer];
      const chosen = mcqAnswers[idx] ?? [];
      return expected.length === chosen.length && expected.every((v) => chosen.includes(v));
    }
    if (q.type === 'tf') {
      return tfAnswers[idx] === q.answer;
    }
    return !!shortSelfGrade[idx]?.correct;
  };

  // The answers count for the level of each chapter; the short answers count when the student grades them.
  useEffect(() => {
    if (phase !== 'graded' || recorded.current) return;
    recorded.current = true;
    items.forEach((it, idx) => {
      const q = it.question;
      if (q.type === 'mcq') {
        const chosen = mcqAnswers[idx] ?? [];
        if (!chosen.length) return;
        const expected = Array.isArray(q.answer) ? q.answer : [q.answer];
        const ok = expected.length === chosen.length && expected.every((v) => chosen.includes(v));
        recordQuizAnswer(course.id, it.chapterId, q.id, ok);
      } else if (q.type === 'tf') {
        if (tfAnswers[idx] === undefined) return;
        recordQuizAnswer(course.id, it.chapterId, q.id, tfAnswers[idx] === q.answer);
      }
    });
  }, [phase, items, mcqAnswers, tfAnswers, course.id, recordQuizAnswer]);
  const gradeShort = (idx: number, item: ExamItem, ok: boolean) => {
    const grade = shortSelfGrade[idx];
    if (grade?.correct === ok) return;
    const attempt = grade?.attempt ?? {
      at: Date.now(),
      before: state.quizResults[quizKey(course.id, item.chapterId, item.question.id)],
    };
    setShortSelfGrade((prev) => ({ ...prev, [idx]: { correct: ok, attempt } }));
    recordQuizAnswer(course.id, item.chapterId, item.question.id, ok, attempt);
  };

  if (!course.chapters.length) {
    return (
      <div data-course={course.id}>
        <h1 className="page-title">{fmt(t.mockExam.emptyTitle, { code: course.code })}</h1>
        <div className="empty-state" style={{ marginTop: 20 }}>
          {fmt(t.mockExam.emptyBody, { code: course.code })}
        </div>
      </div>
    );
  }

  if (phase === 'setup') {
    return (
      <div data-course={course.id} style={{ maxWidth: 720 }}>
        <div className="course-code-pill" style={{ display: 'inline-block', marginBottom: 10 }}>
          {course.code}
        </div>
        <h1 className="page-title">{t.mockExam.title}</h1>
        <p className="page-lead">
          {fmt(t.mockExam.lead, { code: course.code })}
        </p>

        <div className="panel" style={{ marginTop: 24 }}>
          <div className="panel-label">{t.mockExam.includedChapters}</div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 20 }}>
            {course.chapters.map((ch) => {
              const checked = selectedChapters.includes(ch.id);
              return (
                <label key={ch.id} style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: '0.92rem', cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() =>
                      setSelectedChapters((prev) => (checked ? prev.filter((id) => id !== ch.id) : [...prev, ch.id]))
                    }
                  />
                  <span className="mono muted" style={{ fontSize: '0.8rem' }}>
                    {String(ch.num).padStart(2, '0')}
                  </span>
                  <span>{ch.title}</span>
                  <span className="muted mono" style={{ marginLeft: 'auto', fontSize: '0.76rem' }}>
                    {ch.quiz.length} q
                  </span>
                </label>
              );
            })}
          </div>

          <div className="sim-controls-grid" style={{ margin: '0 0 20px' }}>
            <div className="sim-control">
              <label htmlFor="ex-count">
                <span>{fmt(t.mockExam.questionsMax, { n: pool.length })}</span>
                <span className="mono">{Math.min(count, pool.length)}</span>
              </label>
              <input
                id="ex-count"
                type="range"
                min="1"
                max={Math.max(1, pool.length)}
                value={Math.min(count, Math.max(1, pool.length))}
                onChange={(e) => setCount(Number(e.target.value))}
              />
            </div>

            <div className="sim-control">
              <label htmlFor="ex-time">
                <span>{t.mockExam.timerMinutes}</span>
                <span className="mono">{useTimer ? fmt(t.mockExam.minUnit, { n: minutes }) : t.mockExam.untimed}</span>
              </label>
              <input
                id="ex-time"
                type="range"
                min="5"
                max="90"
                step="5"
                disabled={!useTimer}
                value={minutes}
                onChange={(e) => setMinutes(Number(e.target.value))}
              />
              <label style={{ marginTop: 8, justifyContent: 'flex-start', gap: 8, fontWeight: 400, cursor: 'pointer' }}>
                <input type="checkbox" checked={useTimer} onChange={(e) => setUseTimer(e.target.checked)} />
                <span>{t.mockExam.enableTimer}</span>
              </label>
            </div>
          </div>

          <div style={{ display: 'flex', gap: 10 }}>
            <button type="button" className="btn" disabled={pool.length === 0} onClick={startExam}>
              {t.mockExam.startExam}
            </button>
            <a href={routeToHash({ name: 'course', courseId: course.id })} className="btn btn-secondary">
              {t.mockExam.backToCourse}
            </a>
          </div>
        </div>
      </div>
    );
  }

  const totalScore = phase === 'graded' ? items.filter((it, idx) => evaluateItem(idx, it)).length : 0;
  const scorePct = items.length > 0 ? Math.round((100 * totalScore) / items.length) : 0;

  return (
    <div data-course={course.id} style={{ maxWidth: 800 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12, marginBottom: 20 }}>
        <div>
          <span className="course-code-pill">{course.code}</span>
          <h1 className="page-title" style={{ marginTop: 8, marginBottom: 2 }}>
            {phase === 'active' ? t.mockExam.inProgress : t.mockExam.results}
          </h1>
          <div className="muted mono" style={{ fontSize: '0.82rem' }}>
            {phase === 'active' ? fmt(t.mockExam.activeMeta, { n: items.length }) : fmt(t.mockExam.scoreMeta, { ok: totalScore, total: items.length, pct: scorePct })}
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          {phase === 'active' && useTimer && (
            <div className={`exam-timer ${remainingSec < 60 ? 'urgent' : ''}`}>
              <Clock size={14} style={{ verticalAlign: '-2px', marginRight: 6 }} />
              {formatTimerMMSS(remainingSec)}
            </div>
          )}
          {phase === 'active' ? (
            <button type="button" className="btn" onClick={() => setPhase('graded')}>
              {t.mockExam.submitExam}
            </button>
          ) : (
            <button type="button" className="btn btn-secondary" onClick={() => setPhase('setup')}>
              <RotateCcw size={14} />
              {t.mockExam.newExam}
            </button>
          )}
        </div>
      </div>

      {phase === 'graded' && (
        <div className="panel" style={{ marginBottom: 20 }}>
          <div className="panel-label">{t.mockExam.breakdown}</div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {Array.from(new Set(items.map((i) => i.chapterId))).map((chId) => {
              const subset = items.map((it, idx) => ({ it, idx })).filter((x) => x.it.chapterId === chId);
              const ok = subset.filter((x) => evaluateItem(x.idx, x.it)).length;
              const pct = Math.round((100 * ok) / subset.length);
              return (
                <div key={chId} style={{ display: 'grid', gridTemplateColumns: '1fr 140px 64px', gap: 12, alignItems: 'center' }}>
                  <span style={{ fontSize: '0.9rem', fontWeight: 500 }}>
                    {String(subset[0].it.chapterNum).padStart(2, '0')}. {subset[0].it.chapterTitle}
                  </span>
                  <div className="progress-track">
                    <div className="progress-fill" style={{ width: `${pct}%` }} />
                  </div>
                  <span className="mono" style={{ fontSize: '0.82rem', textAlign: 'right' }}>
                    {ok}/{subset.length}
                  </span>
                </div>
              );
            })}
          </div>
          <p className="muted" style={{ fontSize: '0.8rem', margin: '10px 0 0' }}>
            {t.mockExam.shortNote}
          </p>
        </div>
      )}

      <div className="quiz-list">
        {items.map((item, idx) => {
          const q = item.question;
          const isGraded = phase === 'graded';
          const ok = isGraded && evaluateItem(idx, item);
          const isMulti = q.type === 'mcq' && Array.isArray(q.answer);

          return (
            <article key={`${item.chapterId}-${q.id}-${idx}`} className={`quiz-card ${isGraded ? (ok ? 'is-correct' : 'is-wrong') : ''}`}>
              <div className="quiz-head">
                <span className="mono">
                  #{idx + 1} · {t.common.chapterShort} {String(item.chapterNum).padStart(2, '0')}
                </span>
                <span className="status-tag">
                  {q.type === 'mcq' ? (isMulti ? t.mockExam.badgeMulti : t.mockExam.badgeMcq) : q.type === 'tf' ? t.mockExam.badgeTf : t.mockExam.badgeShort}
                </span>
              </div>

              <RichContent markdown={q.q} />

              {q.type === 'mcq' && (
                <div className="quiz-options">
                  {q.options.map((opt, optIdx) => {
                    const chosen = mcqAnswers[idx] ?? [];
                    const isSelected = chosen.includes(optIdx);
                    const expected = Array.isArray(q.answer) ? q.answer : [q.answer];
                    let cls = 'quiz-opt';
                    if (isGraded) {
                      if (expected.includes(optIdx)) cls += ' right';
                      else if (isSelected) cls += ' miss';
                    } else if (isSelected) {
                      cls += ' selected';
                    }
                    return (
                      <button
                        key={optIdx}
                        type="button"
                        disabled={isGraded}
                        className={cls}
                        onClick={() => {
                          setMcqAnswers((prev) => {
                            const curr = prev[idx] ?? [];
                            if (isMulti) {
                              return { ...prev, [idx]: curr.includes(optIdx) ? curr.filter((x) => x !== optIdx) : [...curr, optIdx] };
                            }
                            return { ...prev, [idx]: [optIdx] };
                          });
                        }}
                      >
                        <span className="mono muted">{String.fromCharCode(65 + optIdx)}.</span>
                        <span style={{ flex: 1 }}><RichInline text={opt} /></span>
                      </button>
                    );
                  })}
                </div>
              )}

              {q.type === 'tf' && (
                <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
                  {[true, false].map((val) => {
                    const active = tfAnswers[idx] === val;
                    let cls = active ? 'btn btn-sm' : 'btn btn-secondary btn-sm';
                    if (isGraded && val === q.answer) cls = 'btn btn-ok btn-sm';
                    else if (isGraded && active && val !== q.answer) cls = 'btn btn-danger btn-sm';
                    return (
                      <button
                        key={String(val)}
                        type="button"
                        disabled={isGraded}
                        className={cls}
                        onClick={() => setTfAnswers((prev) => ({ ...prev, [idx]: val }))}
                      >
                        {val ? t.common.trueLabel : t.common.falseLabel}
                      </button>
                    );
                  })}
                </div>
              )}

              {q.type === 'short' && (
                <div style={{ marginTop: 10 }}>
                  <textarea
                    className="quiz-textarea"
                    disabled={isGraded}
                    placeholder={t.mockExam.shortPlaceholder}
                    value={shortDrafts[idx] ?? ''}
                    onChange={(e) => setShortDrafts((prev) => ({ ...prev, [idx]: e.target.value }))}
                  />
                  {isGraded && (
                    <div className="disclosure-block solution">
                      <div className="muted mono" style={{ fontSize: '0.72rem', marginBottom: 6 }}>
                        {t.mockExam.modelAnswer}
                      </div>
                      <RichContent markdown={q.answer} />
                      <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
                        <button
                          type="button"
                          className={`btn btn-sm ${shortSelfGrade[idx]?.correct === true ? 'btn-ok' : 'btn-secondary'}`}
                          aria-pressed={shortSelfGrade[idx]?.correct === true}
                          onClick={() => gradeShort(idx, item, true)}
                        >
                          {t.mockExam.countCorrect}
                        </button>
                        <button
                          type="button"
                          className={`btn btn-sm ${shortSelfGrade[idx]?.correct === false ? 'btn-danger' : 'btn-secondary'}`}
                          aria-pressed={shortSelfGrade[idx]?.correct === false}
                          onClick={() => gradeShort(idx, item, false)}
                        >
                          {t.mockExam.countMissed}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {isGraded && (
                <div className={`quiz-feedback ${ok ? 'ok' : 'bad'}`}>
                  <RichContent markdown={q.explain} />
                  {!ok && (
                    <a href={routeToHash({
                      name: 'chapter', courseId: course.id, chapterId: item.chapterId, tab: 'study',
                      section: sectionForQuestion(course.chapters.find((ch) => ch.id === item.chapterId)!, q),
                    })}>{t.chapter.revisit}</a>
                  )}
                </div>
              )}
            </article>
          );
        })}
      </div>
    </div>
  );
}
