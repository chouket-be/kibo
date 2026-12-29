import { useEffect, useRef, useState } from 'react';
import { Glyph } from '../../components/Kibo';
import { fmt, useI18n } from '../../i18n';
import { useCourseCatalog } from '../../store/courseStore';
import { loadProfile, saveProfile, type StudentProfile } from '../../store/profile';
import { applySetup, baseOf, currentDraft, loadDraft, periodError, saveDraft, type SetupDraft, type SetupStep } from '../../store/setup';
import type { Catalog } from '../../store/catalog';
import { isOnHomeScreen, needsHomeScreen } from '../../utils/device';
import { routeToHash } from '../../utils/router';
import { getTodayDateStr } from '../../utils/scheduleEngine';
import { StepCourses } from './StepCourses';
import { StepOutside } from './StepOutside';
import { StepRhythm } from './StepRhythm';
import { StepStudies } from './StepStudies';
import { StepTimetable } from './StepTimetable';
import { StepWeek } from './StepWeek';

export interface StepProps {
  draft: SetupDraft;
  onChange: (patch: Partial<SetupDraft>) => void;
  onProfile: (patch: Partial<StudentProfile>) => void;
}

const SCREENS = ['studies', 'timetable', 'outside', 'rhythm', 'courses', 'week'] as const;

interface SetupViewProps {
  /** Asked by the address; the last one reached when absent. */
  step?: SetupStep;
  /** Left before the end, or finished: the home must not open it again by itself. */
  onClose: () => void;
}

export function SetupView({ step: asked, onClose }: SetupViewProps) {
  const { t, lang, setLang } = useI18n();
  const f = t.setup;
  const { termConfig, courses, isCustom, editCatalog } = useCourseCatalog();
  const today = getTodayDateStr();
  const [draft, setDraft] = useState(() => currentDraft({ term: termConfig, courses, isCustom }, loadDraft(), loadProfile(), today, Date.now()));
  const [home, setHome] = useState(() => draft.first && !isCustom && !loadDraft() && needsHomeScreen(navigator, isOnHomeScreen()));
  const [showDates, setShowDates] = useState(false);
  const [notKept, setNotKept] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const headingRef = useRef<HTMLHeadingElement>(null);
  // A date being typed is empty for a moment: the saved draft keeps the last complete ones.
  const periodRef = useRef(draft.period);
  const step = Math.min(asked ?? draft.step, draft.step) as SetupStep;
  const dateError = periodError(draft.period, today);

  useEffect(() => {
    headingRef.current?.focus({ preventScroll: true });
    window.scrollTo({ top: 0 });
  }, [step, home]);

  const keep = (next: SetupDraft) => {
    if (periodError(next.period, today) !== 'order') periodRef.current = next.period;
    setDraft(next);
    if (!saveDraft({ ...next, period: periodRef.current })) setNotKept(true);
  };
  // An answer of the first four screens changes the term again: the next ones wait until it is applied.
  const answer = (patch: Partial<SetupDraft>) => keep({ ...draft, ...patch, step: step <= 4 ? step : draft.step });
  const answerProfile = (patch: Partial<StudentProfile>) => answer({ profile: { ...draft.profile, ...patch } });

  const go = (to: SetupStep) => {
    window.location.hash = routeToHash({ name: 'setup', step: to });
  };
  const leave = () => {
    onClose();
    window.location.hash = '#/';
  };
  const later = () => {
    if (draft.first) keep({ ...draft, putOff: true });
    leave();
  };

  /** Saves the term these answers make, then the profile. */
  const apply = async (profile: StudentProfile, reached: SetupStep): Promise<boolean> => {
    const next: SetupDraft = { ...draft, step: reached, profile: { ...profile, updatedAt: Date.now() } };
    let made: Catalog | undefined;
    setBusy(true);
    const res = await editCatalog((current) => (made = applySetup(current, next, today, lang)));
    setBusy(false);
    if (!res.ok || !made) {
      setErrors(res.ok ? [] : res.errors);
      return false;
    }
    setErrors([]);
    if (!saveProfile(next.profile)) setNotKept(true);
    keep({ ...next, base: baseOf(made) });
    return true;
  };

  const forward = async () => {
    // Something typed but not added yet: add it and show the result, rather than lose it.
    const pending = document.querySelector<HTMLButtonElement>('[data-setup-pending]:not(:disabled)');
    if (pending) {
      pending.click();
      return;
    }
    if (step === 1 && dateError) {
      setShowDates(true);
      document.getElementById(dateError === 'order' && !draft.period.start ? 'setup-start' : 'setup-end')?.focus();
      return;
    }
    if (step === 6) {
      saveDraft(null);
      leave();
      return;
    }
    // Seen again without a change: nothing to apply.
    const applied = draft.step > 4 && loadProfile() !== null;
    if (step === 4 && !applied && !(await apply(draft.profile, 5))) return;
    const next = (step + 1) as SetupStep;
    if (step !== 4 && next > draft.step) keep({ ...draft, step: next });
    go(next);
  };

  if (home) {
    return (
      <div className="kb-setup">
        <main>
          <h1 ref={headingRef} tabIndex={-1}>{f.home.title}</h1>
          <p className="kb-setup-lead">{f.home.lead}</p>
          <ol className="kb-setup-how">
            <li><p>{f.home.share}</p></li>
            <li><p>{f.home.add}</p></li>
            <li><p>{f.home.open}</p></li>
          </ol>
          <button type="button" className="kb-link kb-tap" onClick={() => setHome(false)}>{f.home.stay}</button>
        </main>
      </div>
    );
  }

  const props: StepProps = { draft, onChange: answer, onProfile: answerProfile };
  return (
    <div className="kb-setup">
      <header>
        <div className="kb-setup-bar">
          {step > 1 ? (
            <button type="button" className="kb-link kb-tap" onClick={() => go((step - 1) as SetupStep)}><Glyph name="back" />{t.common.back}</button>
          ) : (
            <button type="button" className="kb-link kb-tap" lang={lang === 'fr' ? 'en' : 'fr'} onClick={() => setLang(lang === 'fr' ? 'en' : 'fr')}>{lang === 'fr' ? 'English' : 'Français'}</button>
          )}
          <span>{fmt(f.count, { n: step })}</span>
          <button type="button" className="kb-link kb-tap" onClick={later}>{f.later}</button>
        </div>
        <div className="kibo-segments kb-setup-progress" aria-hidden="true">
          {SCREENS.map((name, i) => <i key={name} data-on={i < step || undefined} />)}
        </div>
      </header>
      <main>
        <h1 ref={headingRef} tabIndex={-1}>{f[SCREENS[step - 1]].title}</h1>
        {step === 1 && <StepStudies {...props} dateError={showDates ? dateError : null} />}
        {step === 2 && <StepTimetable {...props} onNext={() => void forward()} />}
        {step === 3 && <StepOutside {...props} />}
        {step === 4 && <StepRhythm {...props} />}
        {step === 5 && <StepCourses {...props} />}
        {step === 6 && <StepWeek profile={draft.profile} onApply={(profile) => apply(profile, 6)} />}
        {notKept && <p className="kibo-callout" role="status">{f.notKept}</p>}
        {errors.length > 0 && (
          <div className="kibo-error" role="alert">
            <strong>{t.courseForm.notSaved}</strong>
            {errors.slice(0, 5).map((e, i) => <span key={i}>{e}</span>)}
          </div>
        )}
        {step === 1 && draft.first && !isCustom && <button type="button" className="kb-link kb-tap" onClick={later}>{f.example}</button>}
      </main>
      <footer>
        <button type="button" className="kibo-btn kibo-btn-primary kb-setup-wide" disabled={busy} onClick={() => void forward()}>
          {step < 6 ? f.next : draft.first ? f.week.start : f.week.keep}
        </button>
      </footer>
    </div>
  );
}
