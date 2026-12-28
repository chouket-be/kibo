import { useCallback, useEffect, useMemo, useState } from 'react';
import { RotateCcw, Shuffle } from 'lucide-react';
import { fmt, useI18n } from '../i18n';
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
}

export function FlashcardDeck({ cards, emptyMessage, defaultFilter = 'all' }: FlashcardDeckProps) {
  const { t } = useI18n();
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
  const intervals = useMemo(() => previewIntervals(sm2State, t.common.sm2Units), [sm2State, t.common.sm2Units]);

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
    return <div className="empty-state">{emptyMessage ?? t.flashcardDeck.defaultEmpty}</div>;
  }

  return (
    <div className="fc-wrap">
      <div className="fc-toolbar">
        <div className="filter-pills" role="tablist" aria-label={t.flashcardDeck.filterAria}>
          <button
            type="button"
            className={`filter-pill ${filter === 'due' ? 'active' : ''}`}
            onClick={() => {
              setFilter('due');
              setIndex(0);
              setFlipped(false);
            }}
          >
            {fmt(t.flashcardDeck.due, { n: dueCount })}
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
            {fmt(t.flashcardDeck.all, { n: cards.length })}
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
            {fmt(t.flashcardDeck.unseen, { n: unseenCount })}
          </button>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <span className="muted mono" style={{ fontSize: '0.76rem' }}>
            {fmt(t.flashcardDeck.ratedToday, { n: sessionDone })}
          </span>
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
            {t.flashcardDeck.shuffle}
          </button>
        </div>
      </div>

      {!current ? (
        <div className="empty-state">
          <p style={{ margin: '0 0 14px', color: 'var(--ink-primary)', fontWeight: 500 }}>
            {filter === 'due' ? t.flashcardDeck.allClearedDue : t.flashcardDeck.allClearedUnseen}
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
            {t.flashcardDeck.browseAll}
          </button>
        </div>
      ) : (
        <>
          <div
            className="fc-stage"
            role="button"
            tabIndex={0}
            aria-label={flipped ? t.flashcardDeck.answerAria : t.flashcardDeck.questionAria}
            onClick={() => setFlipped((f) => !f)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                setFlipped((f) => !f);
              }
            }}
          >
            <div className="fc-side-label">
              {flipped ? t.flashcardDeck.answerLabel : t.flashcardDeck.promptLabel}
              {current.contextLabel ? ` · ${current.contextLabel}` : ''}
              {current.tag ? ` · ${current.tag}` : ''}
            </div>
            <div className="fc-counter">
              {(index % filtered.length) + 1} / {filtered.length}
            </div>

            <div className="fc-content">
              <RichContent markdown={flipped ? current.a : current.q} />
            </div>

            {!flipped && <div className="fc-prompt-hint">{t.flashcardDeck.revealHint}</div>}
          </div>

          {flipped ? (
            <div className="sm2-bar" role="group" aria-label={t.flashcardDeck.rateRecallAria}>
              {([
                [1, t.flashcardDeck.again],
                [2, t.flashcardDeck.hard],
                [3, t.flashcardDeck.good],
                [4, t.flashcardDeck.easy],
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
                {t.flashcardDeck.revealAnswer}
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
