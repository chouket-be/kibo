import { StatusIcon } from '../../components/Kibo';
import { useI18n } from '../../i18n';
import type { StudentProfile } from '../../store/profile';
import type { SetupDraft } from '../../store/setup';
import { Choice } from './Choice';
import type { StepProps } from './SetupView';

const YEARS: Exclude<StudentProfile['year'], ''>[] = ['1', '2', '3', 'master', 'other'];

export function StepStudies({ draft, onChange, onProfile, dateError }: StepProps & { dateError: 'order' | 'past' | 'long' | null }) {
  const { t } = useI18n();
  const f = t.setup.studies;
  const { profile, period } = draft;
  const setPeriod = (patch: Partial<SetupDraft['period']>) => onChange({ period: { ...period, ...patch } });
  const wrong = dateError ? { 'aria-invalid': true, 'aria-describedby': 'setup-dates-error' } : {};
  return (
    <>
      <div className="kibo-field">
        <label className="kibo-label" htmlFor="setup-studies">{f.name}</label>
        <input
          id="setup-studies" type="text" className="kibo-input" maxLength={80} autoComplete="off" placeholder={f.placeholder}
          value={profile.studies} onChange={(e) => onProfile({ studies: e.target.value })}
        />
      </div>
      <Choice label={f.year} options={YEARS.map((value) => ({ value, label: f.years[value] }))} chosen={profile.year ? [profile.year] : []} onChoose={(year) => onProfile({ year })} />
      <div className="kb-setup-field">
        <div className="kb-setup-two">
          <div className="kibo-field">
            <label className="kibo-label" htmlFor="setup-start">{f.start}</label>
            <input id="setup-start" type="date" className="kibo-input" value={period.start} onChange={(e) => setPeriod({ start: e.target.value })} {...wrong} />
          </div>
          <div className="kibo-field">
            <label className="kibo-label" htmlFor="setup-end">{f.end}</label>
            <input id="setup-end" type="date" className="kibo-input" value={period.end} onChange={(e) => setPeriod({ end: e.target.value })} {...wrong} />
          </div>
        </div>
        {dateError && <p className="kibo-field-error kb-row" id="setup-dates-error" role="alert"><StatusIcon name="error" />{f[dateError]}</p>}
      </div>
    </>
  );
}
