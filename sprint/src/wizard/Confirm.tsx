import { useEffect, useRef, useState } from 'react';

interface Question { title: string; detail: string; yes: string; act: () => void }

/** Asked before something the student cannot get back with one click. */
export function useConfirm() {
  const [question, setQuestion] = useState<Question | null>(null);
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (question) ref.current?.showModal();
  }, [question]);
  const dialog = question && (
    <dialog ref={ref} className="confirm" onClose={() => setQuestion(null)}>
      <h2>{question.title}</h2>
      <p>{question.detail}</p>
      <div className="row">
        <button type="button" className="btn btn-secondary" autoFocus onClick={() => ref.current?.close()}>Annuler</button>
        <button type="button" className="btn btn-danger" onClick={() => { question.act(); ref.current?.close(); }}>{question.yes}</button>
      </div>
    </dialog>
  );
  return [setQuestion, dialog] as const;
}
