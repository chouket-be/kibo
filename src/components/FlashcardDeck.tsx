import { useCallback, useEffect, useMemo, useState } from 'react';
import { ItemActions } from './ItemActions';
import { fmt, useI18n } from '../i18n';
import type { Sm2State } from '../store/state';
import { previewIntervals, Sm2Rating, useStudyStore } from '../store/useStudyStore';
import { deckCounts, isPracticeRating } from '../utils/sm2';
import { Glyph, StatusIcon } from './Tiwi';
import { RichContent } from './RichContent';

export interface DeckCard {
  key: string;
  q: string;
  a: string;
  tag?: string;
  contextLabel?: string;
}

type DeckFilter = 'due' | 'all' | 'unseen';

const isDue = (sm2: Sm2State | undefined, now = Date.now()) => Boolean(sm2) && sm2!.due <= now;

interface FlashcardDeckProps {
  cards: DeckCard[];
  emptyMessage?: string;
  defaultFilter?: DeckFilter;
}

/** A card's key is « course:chapter:card ». */
function Report({ cardKey, onHidden }: { cardKey: string; onHidden: () => void }) {
  const [courseId, chapterId, id] = cardKey.split(':');
  return <ItemActions courseId={courseId} chapterId={chapterId} id={id} kind="card" onHidden={onHidden} />;
}

export function FlashcardDeck({ cards, emptyMessage, defaultFilter = 'all' }: FlashcardDeckProps) {
  const { t } = useI18n();
  const { state, rateCard } = useStudyStore();
  const [picked, setFilter] = useState<DeckFilter | null>(null);
  const [day, setDay] = useState(() => Date.now());
  useEffect(() => {
    const midnight = new Date().setHours(24, 0, 0, 0);
    const timer = window.setTimeout(() => setDay(Date.now()), midnight - Date.now());
    return () => window.clearTimeout(timer);
  }, [day]);
  const { due, unseen, rated } = useMemo(() => deckCounts(cards, state.sm2Cards, Date.now()), [cards, state.sm2Cards, day]);
  // Saved progress can arrive after the deck. Follow it until the student picks or rates.
  const onlyNew = defaultFilter === 'due' && !due && unseen > 0;
  const filter = picked ?? (onlyNew ? 'unseen' : defaultFilter);
  const [flipped, setFlipped] = useState(false);
  const [shuffleSeed, setShuffleSeed] = useState(0);
  const [index, setIndex] = useState(0);

  const filtered = useMemo(() => {
    const now = Date.now();
    let list = cards.filter((c) => {
      const sm2 = state.sm2Cards[c.key];
      if (filter === 'due') return isDue(sm2, now);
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
  }, [cards, filter, state.sm2Cards, shuffleSeed, day]);

  const current = filtered.length ? filtered[index % filtered.length] : undefined;
  const sm2State = current ? state.sm2Cards[current.key] : undefined;
  const practice = isPracticeRating(sm2State);
  const intervals = useMemo(() => practice ? null : previewIntervals(sm2State, t.common.sm2Units), [practice, sm2State, t.common.sm2Units]);

  const handleRate = useCallback(
    (rating: Sm2Rating) => {
      if (!current) return;
      rateCard(current.key, rating);
      setFilter(filter);
      setFlipped(false);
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
      // A window over the page takes the keys
      if (!current || document.querySelector('dialog[open]')) return;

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

  if (!cards.length) {
    return <div className="tiwi-empty">{emptyMessage ?? t.flashcardDeck.defaultEmpty}</div>;
  }

  const filters: [DeckFilter, string, number][] = [
    ['due', t.flashcardDeck.due, due],
    ['all', t.flashcardDeck.all, cards.length],
    ['unseen', t.flashcardDeck.unseen, unseen],
  ];

  return (
    <div className="kb-stack kb-measure">
      <div className="kb-row kb-split">
        <div className="tiwi-filters" role="group" aria-label={t.flashcardDeck.filterAria}>
          {filters.map(([id, label, n]) => (
            <button
              key={id}
              type="button"
              aria-pressed={filter === id}
              onClick={() => {
                setFilter(id);
                setIndex(0);
                setFlipped(false);
              }}
            >
              {fmt(label, { n })}
            </button>
          ))}
        </div>

        <div className="kb-row">
          <span className="kb-caption">{fmt(t.flashcardDeck.ratedToday, { n: rated })}</span>
          <button
            type="button"
            className="tiwi-btn"
            onClick={() => {
              setShuffleSeed((s) => s + 1);
              setIndex(0);
              setFlipped(false);
            }}
          >
            <Glyph name="refresh" />
            <span>{t.flashcardDeck.shuffle}</span>
          </button>
        </div>
      </div>

      {!current ? (
        <div className="tiwi-empty">
          <span className="kb-row">
            <StatusIcon name="mastered" />
            <span>{filter === 'due' ? t.flashcardDeck.allClearedDue : t.flashcardDeck.allClearedUnseen}</span>
          </span>
          <div>
            <button
              type="button"
              className="tiwi-btn"
              onClick={() => {
                setFilter('all');
                setIndex(0);
              }}
            >
              {t.flashcardDeck.browseAll}
            </button>
          </div>
        </div>
      ) : (
        <>
          {practice && <p className="kb-caption" role="status">{t.flashcardDeck.practice}</p>}
          <div
            className="tiwi-flashcard kb-flashcard"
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
            <div className="tiwi-flashcard-head">
              <span>
                {flipped ? t.flashcardDeck.answerLabel : t.flashcardDeck.promptLabel}
                {current.contextLabel ? ` · ${current.contextLabel}` : ''}
                {current.tag ? ` · ${current.tag}` : ''}
              </span>
              <span className="kb-num">
                {(index % filtered.length) + 1} / {filtered.length}
              </span>
            </div>

            <div key={`${current.key}-${flipped}`} className={flipped ? 'tiwi-flashcard-front tiwi-flashcard-back kb-flashcard-body' : 'tiwi-flashcard-front kb-flashcard-body'}>
              <RichContent markdown={flipped ? current.a : current.q} />
            </div>

            <div className="kb-caption">{!flipped && t.flashcardDeck.revealAnswer}</div>
          </div>

          {flipped ? (
            <>
            <div className="tiwi-keys kb-ratings" data-lines="2" role="group" aria-label={t.flashcardDeck.rateRecallAria}>
              {([
                [1, t.flashcardDeck.again],
                [2, t.flashcardDeck.hard],
                [3, t.flashcardDeck.good],
                [4, t.flashcardDeck.easy],
              ] as [Sm2Rating, string][]).map(([rating, label]) => (
                <button key={rating} type="button" onClick={() => handleRate(rating)}>
                  <span>{label}</span>
                  <span className="kb-caption kb-num">
                    {intervals?.[rating]} <kbd className="tiwi-kbd">{rating}</kbd>
                  </span>
                </button>
              ))}
            </div>
            <Report key={current.key} cardKey={current.key} onHidden={() => setFlipped(false)} />
            </>
          ) : (
            <div className="tiwi-flashcard-actions">
              <button type="button" className="tiwi-btn tiwi-btn-primary" onClick={() => setFlipped(true)}>
                {t.flashcardDeck.revealAnswer}
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
