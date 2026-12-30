import { useCallback, useEffect, useMemo, useState } from 'react';
import { RotateCcw, Shuffle } from 'lucide-react';
import { previewIntervals, Sm2Rating, useStudyStore } from '../store/useStudyStore';
import { RichContent } from './RichContent';

export interface DeckCard {
  key: string;
  q: string;
  a: string;
  tag?: string;
  contextLabel?: string;
}

type DeckFilter = 'due' | 'all' | 'unseen';

interface FlashcardDeckProps {
  cards: DeckCard[];
  emptyMessage?: string;
  defaultFilter?: DeckFilter;
  /** No card counts, for a calm screen. */
  quiet?: boolean;
}

export function FlashcardDeck({ cards, emptyMessage = 'Pas encore de cartes.', defaultFilter = 'all', quiet }: FlashcardDeckProps) {
  const { state, rateCard } = useStudyStore();
  const [filter, setFilter] = useState<DeckFilter>(defaultFilter);
  const [flipped, setFlipped] = useState(false);
  const [shuffleSeed, setShuffleSeed] = useState(0);
  const [sessionDone, setSessionDone] = useState(0);
  const [index, setIndex] = useState(0);

  const filtered = useMemo(() => {
    const now = Date.now();
    let list = cards.filter((c) => {
      const sm2 = state.sm2Cards[c.key];
      if (filter === 'due') return !sm2 || sm2.due <= now;
      if (filter === 'unseen') return !sm2;
      return true;
    });
    if (shuffleSeed > 0) {
      list = list.slice();
      let s = shuffleSeed;
      for (let i = list.length - 1; i > 0; i--) {
        s = (s * 1664525 + 1013904223) % 4294967296;
        const j = s % (i + 1);
        [list[i], list[j]] = [list[j], list[i]];
      }
    }
    return list;
  }, [cards, filter, state.sm2Cards, shuffleSeed]);

  const current = filtered.length ? filtered[index % filtered.length] : undefined;
  const sm2State = current ? state.sm2Cards[current.key] : undefined;
  const intervals = useMemo(() => previewIntervals(sm2State), [sm2State]);

  const handleRate = useCallback(
    (rating: Sm2Rating) => {
      if (!current) return;
      rateCard(current.key, rating);
      setFlipped(false);
      setSessionDone((n) => n + 1);
      if (filter === 'all') {
        setIndex((i) => (i + 1) % Math.max(1, filtered.length));
      } else {
        setIndex(0);
      }
    },
    [current, filter, filtered.length, rateCard]
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) return;
      if (!current) return;

      if (e.code === 'Space') {
        e.preventDefault();
        setFlipped((f) => !f);
      } else if (flipped && ['1', '2', '3', '4'].includes(e.key)) {
        e.preventDefault();
        handleRate(Number(e.key) as Sm2Rating);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [current, flipped, handleRate]);

  const dueCount = useMemo(() => {
    const now = Date.now();
    return cards.filter((c) => {
      const sm2 = state.sm2Cards[c.key];
      return !sm2 || sm2.due <= now;
    }).length;
  }, [cards, state.sm2Cards]);

  const unseenCount = useMemo(() => cards.filter((c) => !state.sm2Cards[c.key]).length, [cards, state.sm2Cards]);

  if (!cards.length) {
    return <div className="empty-state">{emptyMessage}</div>;
  }

  return (
    <div className="fc-wrap">
      <div className="fc-toolbar">
        <div className="filter-pills" role="tablist" aria-label="Filtre des cartes">
          <button
            type="button"
            className={`filter-pill ${filter === 'due' ? 'active' : ''}`}
            onClick={() => {
              setFilter('due');
              setIndex(0);
              setFlipped(false);
            }}
          >
            À revoir{!quiet && ` (${dueCount})`}
          </button>
          <button
            type="button"
            className={`filter-pill ${filter === 'all' ? 'active' : ''}`}
            onClick={() => {
              setFilter('all');
              setIndex(0);
              setFlipped(false);
            }}
          >
            Toutes{!quiet && ` (${cards.length})`}
          </button>
          <button
            type="button"
            className={`filter-pill ${filter === 'unseen' ? 'active' : ''}`}
            onClick={() => {
              setFilter('unseen');
              setIndex(0);
              setFlipped(false);
            }}
          >
            Nouvelles{!quiet && ` (${unseenCount})`}
          </button>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          {!quiet && (
            <span className="muted mono" style={{ fontSize: '0.76rem' }}>
              {sessionDone} notées aujourd’hui
            </span>
          )}
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => {
              setShuffleSeed((s) => s + 1);
              setIndex(0);
              setFlipped(false);
            }}
          >
            <Shuffle size={13} />
            Mélanger
          </button>
        </div>
      </div>

      {!current ? (
        <div className="empty-state">
          <p style={{ margin: '0 0 14px', color: 'var(--ink-primary)', fontWeight: 500 }}>
            Plus de cartes {filter === 'due' ? 'à revoir' : 'nouvelles'}.
          </p>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => {
              setFilter('all');
              setIndex(0);
            }}
          >
            <RotateCcw size={13} />
            Voir toutes les cartes
          </button>
        </div>
      ) : (
        <>
          <div
            className="fc-stage"
            role="button"
            tabIndex={0}
            aria-label={flipped ? 'Réponse' : 'Question. Espace pour voir la réponse.'}
            onClick={() => setFlipped((f) => !f)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                setFlipped((f) => !f);
              }
            }}
          >
            <div className="fc-side-label">
              {flipped ? 'Réponse' : 'Question'}
              {current.contextLabel ? ` · ${current.contextLabel}` : ''}
              {current.tag ? ` · ${current.tag}` : ''}
            </div>
            {!quiet && (
              <div className="fc-counter">
                {(index % filtered.length) + 1} / {filtered.length}
              </div>
            )}

            <div className="fc-content">
              <RichContent markdown={flipped ? current.a : current.q} />
            </div>

            {!flipped && <div className="fc-prompt-hint">Clique ou appuie sur Espace pour voir la réponse</div>}
          </div>

          {flipped ? (
            <div className="sm2-bar" role="group" aria-label="Noter le souvenir">
              {([
                [1, 'Raté'],
                [2, 'Difficile'],
                [3, 'Bien'],
                [4, 'Facile'],
              ] as [Sm2Rating, string][]).map(([rating, label]) => (
                <button
                  key={rating}
                  type="button"
                  className="sm2-btn"
                  data-rating={rating}
                  onClick={() => handleRate(rating)}
                >
                  <span className="sm2-label">
                    {label} <span className="mono muted" style={{ fontWeight: 400, fontSize: '0.72rem' }}>[{rating}]</span>
                  </span>
                  <span className="sm2-interval">{intervals[rating]}</span>
                </button>
              ))}
            </div>
          ) : (
            <div style={{ display: 'flex', justifyContent: 'center', marginTop: 16 }}>
              <button type="button" className="btn" onClick={() => setFlipped(true)}>
                Voir la réponse
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
