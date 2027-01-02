import { useEffect, useMemo, useRef, useState } from 'react';
import { labsFor } from '../data/labs';
import { fmt, useI18n } from '../i18n';
import { simulatorsFor } from '../simulators/registry';
import { useCourseCatalog } from '../store/courseStore';
import { RichInline } from './RichContent';
import { Glyph, type GlyphName } from './Tiwi';
import { formatExamDate, known } from '../utils/examTime';
import { routeToHash } from '../utils/router';
import { plainText, snippet } from '../utils/searchText';

interface SearchResult {
  id: string;
  kind: 'course' | 'chapter' | 'section' | 'exercise' | 'glossary' | 'flashcard' | 'tool';
  title: string;
  subtitle: string;
  badge: string;
  href: string;
  /** Text found by the search but not shown: a snippet of it is. */
  body?: string;
}

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
}

export function CommandPalette({ open, onClose }: CommandPaletteProps) {
  const { t, lang } = useI18n();
  const { courses } = useCourseCatalog();
  const [query, setQuery] = useState('');
  const [activeIdx, setActiveIdx] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  const index = useMemo<SearchResult[]>(() => {
    const out: SearchResult[] = [];
    // Reading every lesson is not free: only once the search is asked for
    if (!open) return out;
    for (const c of courses) {
      out.push({
        id: `c-${c.id}`,
        kind: 'course',
        title: `${c.code} — ${c.title}`,
        subtitle: [known(c.professor), formatExamDate(c.exam, lang)].filter(Boolean).join(' · '),
        badge: t.commandPalette.badgeCourse,
        href: routeToHash({ name: 'course', courseId: c.id }),
      });

      for (const ch of c.chapters) {
        out.push({
          id: `ch-${c.id}-${ch.id}`,
          kind: 'chapter',
          title: `${String(ch.num).padStart(2, '0')}. ${ch.title}`,
          subtitle: ch.summary,
          badge: c.code,
          href: routeToHash({ name: 'chapter', courseId: c.id, chapterId: ch.id, tab: 'study' }),
        });

        for (const s of simulatorsFor(ch)) {
          out.push({
            id: `t-${c.id}-${ch.id}-${s.id}`,
            kind: 'tool',
            title: s.title,
            subtitle: `${c.code} · ${t.common.chapterShort} ${ch.num} · ${s.description}`,
            badge: t.commandPalette.badgeSimulator,
            href: routeToHash({ name: 'chapter', courseId: c.id, chapterId: ch.id, tab: 'sims' }),
          });
        }
        for (const l of labsFor(c.id, ch.id)) {
          out.push({
            id: `l-${l.id}`,
            kind: 'tool',
            title: l.title,
            subtitle: `${c.code} · ${t.common.chapterShort} ${ch.num} · ${l.goal}`,
            badge: t.commandPalette.badgeLab,
            href: routeToHash({ name: 'chapter', courseId: c.id, chapterId: ch.id, tab: 'labs' }),
          });
        }

        for (const s of ch.sections) {
          out.push({
            id: `s-${c.id}-${ch.id}-${s.id}`,
            kind: 'section',
            title: s.title,
            subtitle: `${c.code} · ${t.common.chapterShort} ${ch.num}: ${ch.title}`,
            badge: t.commandPalette.badgeSection,
            href: routeToHash({ name: 'chapter', courseId: c.id, chapterId: ch.id, tab: 'study', section: s.id }),
            body: plainText([s.markdown, ...(s.keyPoints ?? [])].join('\n')),
          });
        }

        for (const x of ch.exercises) {
          out.push({
            id: `x-${c.id}-${ch.id}-${x.id}`,
            kind: 'exercise',
            title: x.title,
            subtitle: `${c.code} · ${t.common.chapterShort} ${ch.num}: ${ch.title}`,
            badge: t.commandPalette.badgeExercise,
            href: routeToHash({ name: 'chapter', courseId: c.id, chapterId: ch.id, tab: 'exercises' }),
            body: plainText(`${x.statement}\n${x.solution}`),
          });
        }

        for (const g of ch.glossary) {
          out.push({
            id: `g-${c.id}-${ch.id}-${g.id}`,
            kind: 'glossary',
            title: g.term,
            subtitle: `${c.code} · ${t.common.chapterShort} ${ch.num}: ${ch.title} · ${g.def.replace(/\$[^$]*\$/g, t.commandPalette.mathPlaceholder).slice(0, 90)}`,
            badge: t.commandPalette.badgeGlossary,
            href: routeToHash({ name: 'chapter', courseId: c.id, chapterId: ch.id, tab: 'glossary' }),
          });
        }

        for (const f of ch.flashcards) {
          out.push({
            id: `f-${c.id}-${ch.id}-${f.id}`,
            kind: 'flashcard',
            title: f.q,
            subtitle: fmt(t.commandPalette.flashcardSubtitle, { code: c.code, num: ch.num }),
            badge: t.commandPalette.badgeCard,
            href: routeToHash({ name: 'chapter', courseId: c.id, chapterId: ch.id, tab: 'flashcards' }),
          });
        }
      }
    }
    return out;
  }, [courses, t, lang, open]);

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return index.slice(0, 14);
    const terms = q.split(/\s+/);
    const byName: SearchResult[] = [];
    const byText: SearchResult[] = [];
    for (const item of index) {
      const head = `${item.title} ${item.subtitle} ${item.badge}`.toLowerCase();
      const missing = terms.filter((t) => !head.includes(t));
      if (!missing.length) byName.push(item);
      else if (item.body) {
        const body = item.body.toLowerCase();
        if (missing.every((t) => body.includes(t))) {
          byText.push({ ...item, subtitle: `${item.subtitle.split(' · ')[0]} · ${snippet(item.body, missing)}` });
        }
      }
    }
    return [...byName, ...byText].slice(0, 24);
  }, [index, query]);

  useEffect(() => {
    if (open) {
      setQuery('');
      setActiveIdx(0);
      setTimeout(() => inputRef.current?.focus(), 0);
    }
  }, [open]);

  useEffect(() => {
    setActiveIdx(0);
  }, [query]);

  if (!open) return null;

  const go = (item: SearchResult | undefined) => {
    if (!item) return;
    window.location.hash = item.href;
    onClose();
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIdx((i) => Math.min(results.length - 1, i + 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIdx((i) => Math.max(0, i - 1));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      go(results[activeIdx]);
    }
  };

  const glyphOf = (item: SearchResult): GlyphName => {
    if (item.kind === 'course') return 'courses';
    if (item.kind === 'section') return 'toc';
    if (item.kind === 'exercise') return 'exercises';
    if (item.kind === 'flashcard') return 'flashcards';
    if (item.kind === 'tool') return item.id.startsWith('l-') ? 'lab' : 'simulator';
    return item.kind;
  };

  return (
    <div role="dialog" aria-modal="true" aria-label={t.commandPalette.dialogAria}>
      <div className="kb-scrim" onClick={onClose} />
      <div className="tiwi-dialog tiwi-palette kb-palette" onKeyDown={onKeyDown}>
        <div className="kb-row kb-palette-head">
          <input
            ref={inputRef}
            className="tiwi-input"
            aria-label={t.common.search}
            placeholder={t.commandPalette.placeholder}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <button type="button" className="tiwi-btn tiwi-btn-quiet" onClick={onClose} aria-label={t.common.close}>
            <Glyph name="close" />
          </button>
        </div>

        <div className="kb-results">
          {results.length === 0 ? (
            <p className="tiwi-empty">{fmt(t.commandPalette.noMatches, { query })}</p>
          ) : (
            results.map((item, idx) => (
              <button
                key={item.id}
                type="button"
                className="tiwi-result"
                data-active={idx === activeIdx ? 'true' : undefined}
                onMouseEnter={() => setActiveIdx(idx)}
                onClick={() => go(item)}
              >
                <Glyph name={glyphOf(item)} />
                <span className="kb-result-text">
                  <strong><RichInline text={item.title} inButton /></strong>
                  <span><RichInline text={item.subtitle} inButton /></span>
                </span>
                <span className="kb-caption">{item.badge}</span>
              </button>
            ))
          )}
        </div>

        <div className="kb-row kb-caption kb-palette-foot">
          <span>{t.commandPalette.navHint}</span>
          <span>{t.commandPalette.openHint}</span>
          <span>{t.commandPalette.closeHint}</span>
        </div>
      </div>
    </div>
  );
}
