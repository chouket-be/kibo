import { useCallback, useEffect, useMemo, useState } from 'react';
import { COURSES, getChapter, getCourse } from '../data';
import { useStudyStore } from '../store/useStudyStore';
import { usePlan } from '../store/usePlan';
import type { CourseId } from '../types/course';
import type { ScheduleBlock } from '../types/schedule';
import type { PrepareState } from '../types/setup';
import { ResetLink } from './ResetLink';
import { getTodayDateStr } from '../utils/scheduleEngine';
import { get, post, type Ref } from './api';
import { CheckIn } from './CheckIn';
import { VoiceContext } from './Inputs';
import { Coach } from './Coach';
import { type Screen, ScreenContext } from './context';
import { Exercise } from './Exercise';
import { CalendarNews, News } from './News';
import { Mock } from './Mock';
import { Progress } from './Progress';
import { Cards, Quiz } from './Quick';
import { Guide, short, Timeline } from './Guide';
import { guideSteps, type Held, holdSession, type StepId, tickKey } from './steps';
import { Study, type View } from './Study';
import { SummaryCard } from './SummaryCard';

type Step = 'exercises' | 'recall' | 'cards' | 'quiz' | 'oral';
const STEPS: { id: Step; label: string }[] = [
  { id: 'exercises', label: 'Exercices' },
  { id: 'recall', label: 'Expliquer' },
  { id: 'cards', label: 'Cartes' },
  { id: 'quiz', label: 'Quiz' },
  { id: 'oral', label: 'Oral' },
];

const minutes = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3));

export function SprintApp({ dayEnd }: { dayEnd: string }) {
  const plan = usePlan();
  const { saveChapterNote, state, setTheme } = useStudyStore();
  const [picking, setPicking] = useState(false);
  // The summary card: the chapter it holds, and whether it is on screen
  const [card, setCard] = useState<Ref | null>(null);
  const [cardOpen, setCardOpen] = useState(false);
  const [now, setNow] = useState(() => new Date());
  const [tab, setTab] = useState<'now' | 'study' | 'progress' | 'checkin'>('now');
  const [chosen, setChosen] = useState<Ref | null>(null);
  const [step, setStep] = useState<Step>('exercises');
  const [view, setView] = useState<View>('summary');
  const [section, setSection] = useState<string>();
  const [studying, setStudying] = useState<Ref | null>(null);
  const [fromExercise, setFromExercise] = useState(false);
  const [focus, setFocus] = useState(false);
  const [drawer, setDrawer] = useState(false);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing = e.ctrlKey || e.metaKey || e.altKey || !!(e.target as Element).closest?.('input, textarea, select');
      if (e.key === 'Escape') {
        setFocus(false);
        setDrawer(false);
        setCardOpen(false);
      } else if (e.key === 's' && !typing) document.querySelector<HTMLButtonElement>('[data-summary]')?.click();
      else if (e.key === 'f' && !typing) setFocus((v) => !v);
      else if (e.key === 'c' && !typing) {
        e.preventDefault();
        setDrawer((v) => !v);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  useEffect(() => setDrawer(false), [focus]);
  // A click elsewhere closes the menu
  useEffect(() => {
    const close = (e: PointerEvent) => document.querySelectorAll('.menu[open]').forEach((m) => m.contains(e.target as Node) || m.removeAttribute('open'));
    window.addEventListener('pointerdown', close);
    return () => window.removeEventListener('pointerdown', close);
  }, []);
  const [mock, setMock] = useState<CourseId | null>(null);
  const [screen, setScreen] = useState<Screen>({ mode: 'coach' });
  const [voice, setVoice] = useState(false);
  // Counts the checks the student asked for, so that "nothing new" is answered
  const [asked, setAsked] = useState(0);
  // Chapters written since the window opened appear after a reload
  const [prepare, setPrepare] = useState<PrepareState | null>(null);
  const [ready] = useState(() => COURSES.reduce((n, c) => n + c.chapters.length, 0));

  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 30_000);
    return () => window.clearInterval(id);
  }, []);
  useEffect(() => {
    get<{ voice: boolean }>('/api/status').then((s) => setVoice(s.voice)).catch(() => {});
    const look = () => get<PrepareState>('/api/prepare').then(setPrepare).catch(() => {});
    void look();
    const id = window.setInterval(look, 15_000);
    return () => window.clearInterval(id);
  }, []);

  const today = getTodayDateStr(now);
  const nowMin = now.getHours() * 60 + now.getMinutes();
  const day = plan.days.find((d) => d.date === today);
  const blocks = day?.blocks.filter((b) => b.kind === 'study' && b.chapterId) ?? [];
  const current: ScheduleBlock | undefined =
    blocks.find((b) => nowMin >= minutes(b.start) && nowMin < minutes(b.end)) ?? blocks.find((b) => minutes(b.start) > nowMin) ?? blocks[blocks.length - 1];
  // The session you started stays on screen until you switch
  const [held, setHeld] = useState<Held | null>(null);
  const holding = holdSession(held, today, current?.id);
  useEffect(() => {
    if (holding !== held) setHeld(holding);
  }, [holding?.date, holding?.id]);
  const session = blocks.find((b) => b.id === holding?.id) ?? current;
  const [weakest] = useState(() => {
    const weak = [...plan.chapters].sort((a, b) => a.projected - b.projected)[0];
    return { courseId: weak.courseId, chapterId: weak.chapter.id };
  });
  const target: Ref = chosen ?? (session ? { courseId: session.courseId!, chapterId: session.chapterId! } : weakest);
  const chapter = getChapter(target.courseId, target.chapterId)!;
  const info = plan.chapters.find((c) => c.key === `${target.courseId}:${target.chapterId}`);
  const courseInfo = plan.courses.find((c) => c.courseId === target.courseId);
  // The coach panel follows what is on screen.
  useEffect(() => {
    if (mock) return;
    if (step === 'recall' || step === 'oral') setScreen({ ref: target, mode: step });
    else if (step !== 'exercises') setScreen({ ref: target, mode: 'coach' });
  }, [step, mock, target.courseId, target.chapterId]);

  const pickStudy = useCallback((r: Ref) => (setStudying(r), setSection(undefined)), []);
  const showStudy = useCallback((v: View, s?: string) => (setView(v), setSection(s)), []);
  const openStudy = (v: View, s?: string) => {
    setStudying(target);
    showStudy(v, s);
    setFromExercise(true);
    setTab('study');
  };
  const read = studying ?? target;

  const note = `Today ${today} ${now.toTimeString().slice(0, 5)}. Level on this chapter ${info?.mastery.level ?? 0}/100, expected ${info?.projected ?? 0} on exam day. Course status: ${courseInfo?.status}, exam in ${courseInfo?.daysLeft} days.`;
  const oralExam = getCourse(target.courseId).exam.format === 'Oral';
  // Away from the Now screen the coach talks about what is shown; an open exercise stays hints only
  const context = useMemo(
    () => ({
      // Hints only stays when looking something up from an open exercise
      screen: tab === 'study' && !mock && !(fromExercise && screen.mode === 'hints-only') ? { ref: read, mode: 'coach' as const, note } : { ...screen, note },
      setScreen,
    }),
    [screen, note, tab, mock, fromExercise, read.courseId, read.chapterId]
  );
  const talking = !mock && (step === 'recall' || step === 'oral');

  // What to do in the session on screen
  const block = chosen ? blocks.find((b) => b.courseId === target.courseId && b.chapterId === target.chapterId) : session;
  const steps = guideSteps(
    { purpose: block?.purpose ?? ((info?.mastery.level ?? 0) < 30 ? 'learn' : 'practice'), courseId: target.courseId, chapter, date: today, nowMs: now.getTime() },
    state
  );
  const time = !block ? '' : nowMin >= minutes(block.start) && nowMin < minutes(block.end) ? `jusqu’à ${block.end}` : `${block.start}–${block.end}`;
  const checkedIn = !!state.dayFeedbacks[today];
  // Menu entries close the menu they are in
  const menu = (f: () => void) => (e: React.MouseEvent<HTMLElement>) => {
    e.currentTarget.closest('details')?.removeAttribute('open');
    f();
  };
  const practise = (s: Step) => menu(() => { setTab('now'); setStep(s); });
  const toggleSummary = () => {
    if (mock) return;
    const same = card?.courseId === target.courseId && card.chapterId === target.chapterId;
    setCard(target);
    setCardOpen(!(same && cardOpen));
  };
  const open = (to: StepId | 'checkin') => {
    if (to === 'checkin') return setTab('checkin');
    if (to === 'summary') return toggleSummary();
    setStep(to);
    window.setTimeout(() => document.querySelector('.work')?.scrollIntoView({ behavior: 'smooth' }), 50);
  };
  const switchTo = (ref: Ref | null) => {
    setChosen(ref);
    setStep('exercises');
  };

  const goTo = (hash: string) => {
    window.location.hash = hash;
    window.location.reload();
  };
  const fresh = prepare ? prepare.done - ready : 0;

  return (
    <VoiceContext.Provider value={voice}>
    <ScreenContext.Provider value={context}>
      <div className={`sprint ${focus && (tab === 'now' || tab === 'study') ? 'focus' : ''} ${drawer ? 'coach-open' : ''}`} data-course={target.courseId}>
        <header>
          {(['now', 'study'] as const).map((t) => (
            <button key={t} type="button" className={`tab ${tab === t ? 'on' : ''}`} onClick={() => { setTab(t); setFromExercise(false); }}>
              {t === 'now' ? 'Maintenant' : 'Étudier'}
            </button>
          ))}
          <span className="grow" />
          <details className="menu">
            <summary aria-label="Plus">⋯</summary>
            <div>
              <button type="button" data-summary onClick={menu(toggleSummary)}>Résumé (s)</button>
              {STEPS.filter((x) => x.id !== 'oral' || oralExam).map((x) => <button key={x.id} type="button" onClick={practise(x.id)}>{x.label}</button>)}
              {!oralExam && <button type="button" onClick={menu(() => { setTab('now'); setMock(target.courseId); })}>Examen blanc</button>}
              <hr />
              <button type="button" onClick={menu(() => setTab('progress'))}>Progression</button>
              <button type="button" onClick={menu(() => setTab('checkin'))}>Bilan du jour</button>
              <button type="button" onClick={menu(() => { setTab('now'); setMock(null); void post('/api/watch/check', {}).then(() => setAsked((n) => n + 1)); })}>Vérifier mes dossiers</button>
              <button type="button" onClick={menu(() => goTo('#cours'))}>Mettre à jour mes cours</button>
              <button type="button" onClick={menu(() => goTo('#connexions'))}>Connexions</button>
              <hr />
              <button type="button" onClick={menu(() => setFocus(true))}>Concentration (f)</button>
              <button type="button" onClick={() => setTheme(state.theme === 'light' ? 'dark' : state.theme === 'dark' ? 'system' : 'light')}>
                Thème : {state.theme === 'light' ? 'jour' : state.theme === 'dark' ? 'nuit' : 'automatique'}
              </button>
              <ResetLink />
              <button type="button" onClick={() => post('/api/quit', {}).then(() => window.close())}>Quitter Kibo</button>
            </div>
          </details>
        </header>

        <div className="columns">
          <main>
            {tab === 'progress' && <Progress plan={plan} onStudy={(r) => { pickStudy(r); setTab('study'); }} />}
            {tab === 'checkin' && <CheckIn plan={plan} date={today} />}
            {tab === 'study' && !mock && (
              <Study plan={plan} target={read} view={view} section={section} onPick={pickStudy} onView={showStudy} onBack={fromExercise ? () => setTab('now') : undefined} />
            )}
            {tab === 'study' && mock && <p className="muted">Fermé pendant un examen blanc.</p>}
            {/* Kept while hidden, so that a half-written answer is not lost */}
            <div hidden={tab !== 'now'}>
              {prepare && (fresh > 0 || prepare.running) && (
                <div className="card row">
                  <span>
                    {prepare.pausedUntil
                      ? `Limite de ton abonnement atteinte : la préparation reprend toute seule à ${new Date(prepare.pausedUntil).toLocaleString('fr-FR', { weekday: 'short', hour: '2-digit', minute: '2-digit' })}.`
                      : prepare.running ? `Préparation des chapitres : ${prepare.done} sur ${prepare.total}.` : 'La préparation est terminée.'}
                  </span>
                  <span className="grow" />
                  {fresh > 0 && <button type="button" className="btn btn-sm" onClick={() => window.location.reload()}>Afficher {fresh} nouveau{fresh > 1 ? 'x' : ''}</button>}
                </div>
              )}
              {!mock && <CalendarNews />}
              {!mock && <News asked={asked} warnings={prepare?.warnings ?? []} onManage={() => goTo('#cours')} />}
              {mock && <Mock courseId={mock} onClose={() => setMock(null)} />}
              {!mock && (
              <>
                <Timeline
                  blocks={blocks}
                  on={block?.id}
                  checkedIn={checkedIn}
                  onPick={(b) => switchTo(b.id === session?.id ? null : { courseId: b.courseId!, chapterId: b.chapterId! })}
                  onCheckIn={() => setTab('checkin')}
                />
                {current && session && current.id !== session.id && !chosen && (
                  <div className="card row">
                    <strong>{current.start} · {short(current)} {nowMin >= minutes(current.start) ? 'a commencé' : 'vient ensuite'}</strong>
                    <span className="grow" />
                    <button type="button" className="btn btn-sm" onClick={() => { setHeld({ date: today, id: current.id }); switchTo(null); }}>Y aller</button>
                  </div>
                )}
                <div className="chapter">
                  <button type="button" className="title-button" title="Changer de chapitre" onClick={() => setPicking((v) => !v)}>{chapter.title}</button>
                  <span className="muted">{getCourse(target.courseId).code}</span>
                  {chosen && <button type="button" className="link" onClick={() => switchTo(null)}>Revenir au plan</button>}
                </div>
                {picking && (
                  <select
                    autoFocus
                    value={`${target.courseId}:${target.chapterId}`}
                    onChange={(e) => {
                      const [courseId, chapterId] = e.target.value.split(':') as [CourseId, string];
                      setChosen({ courseId, chapterId });
                      setPicking(false);
                    }}
                  >
                    {COURSES.map((c) => (
                      <optgroup key={c.id} label={c.code}>
                        {c.chapters.map((ch) => <option key={ch.id} value={`${c.id}:${ch.id}`}>{ch.num} · {ch.title}</option>)}
                      </optgroup>
                    ))}
                  </select>
                )}
                <Guide
                  time={time}
                  steps={steps}
                  shown={step}
                  checkIn={nowMin >= minutes(dayEnd) - 20 && !checkedIn}
                  onOpen={open}
                  onTick={(id) => saveChapterNote(tickKey(today, target.courseId, target.chapterId, id), 'done')}
                />
                <div className="work" />

                {step === 'exercises' && (
                  <Exercise
                    key={`${target.courseId}:${target.chapterId}`}
                    target={target}
                    level={info?.mastery.level ?? 0}
                    daysLeft={courseInfo?.daysLeft ?? 10}
                    onTheory={(s) => openStudy('theory', s)}
                  />
                )}
                {step === 'cards' && <Cards key={chapter.id + target.courseId} target={target} />}
                {step === 'quiz' && <Quiz key={chapter.id + target.courseId} target={target} />}
                {talking && (
                  <Coach
                    key={`${step}:${target.courseId}:${target.chapterId}`}
                    title={step === 'oral' ? 'Examinateur oral (20 min)' : 'Explique de mémoire'}
                    opening={step === 'oral' ? 'Écris « prêt » quand tu veux la première question.' : `Ferme tes notes. Explique **${chapter.title}** comme à quelqu’un qui a manqué le cours.`}
                  />
                )}

              </>
              )}
            </div>
          </main>
          {!(talking && tab === 'now') && <Coach />}
        </div>
        <div className="floating">
          {focus && <button type="button" className="btn btn-sm btn-secondary" onClick={() => setFocus(false)}>Quitter la concentration (Échap)</button>}
          {!mock && !(talking && tab === 'now') && (
            <button type="button" className="btn btn-sm btn-secondary ask" title="Le coach (c)" onClick={() => setDrawer((v) => !v)}>{drawer ? 'Fermer' : 'Demander'}</button>
          )}
        </div>
        {card && !mock && (
          <SummaryCard
            key={`${card.courseId}:${card.chapterId}`}
            target={card}
            open={cardOpen}
            onClose={() => setCardOpen(false)}
            onDone={() => {
              saveChapterNote(tickKey(today, card.courseId, card.chapterId, 'summary'), 'done');
              setCardOpen(false);
            }}
            onTheory={() => {
              setCardOpen(false);
              setStudying(card);
              showStudy('theory');
              setFromExercise(true);
              setTab('study');
            }}
          />
        )}
      </div>
    </ScreenContext.Provider>
    </VoiceContext.Provider>
  );
}
