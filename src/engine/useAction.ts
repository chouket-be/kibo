import { useState } from 'react';
import { useI18n } from '../i18n';
import { engineErrorMessage } from './api';

/** Runs a change and keeps its error on screen. */
export function useAction() {
  const { t } = useI18n();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const run = async (job: () => Promise<unknown>) => {
    setBusy(true);
    setError('');
    try {
      await job();
    } catch (e) {
      setError(engineErrorMessage(e, t.common));
    }
    setBusy(false);
  };
  return { busy, error, run };
}
