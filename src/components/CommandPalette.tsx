import { useEffect, useMemo, useRef, useState } from 'react';
import { BookOpen, FileText, Hash, Layers, Search } from 'lucide-react';
import { labsFor } from '../data/labs';
import { fmt, useI18n } from '../i18n';
import { simulatorsFor } from '../simulators/registry';
import { useCourseCatalog } from '../store/courseStore';
import { known } from '../utils/examTime';
import { routeToHash } from '../utils/router';

interface SearchResult {
  id: string;
  kind: 'course' | 'chapter' | 'section' | 'glossary' | 'flashcard' | 'tool';
  title: string;
  subtitle: string;
  badge: string;
  href: string;
}

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
}

export function CommandPalette({ open, onClose }: CommandPaletteProps) {
  const { t } = useI18n();
  const { courses } = useCourseCatalog();
  const [query, setQuery] = useState('');
  const [activeIdx, setActiveIdx] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  const index = useMemo<SearchResult[]>(() => {
    const out: SearchResult[] = [];
    for (const c of courses) {
      out.push({
        id: `c-${c.id}`,
        kind: 'course',
        title: `${c.code} — ${c.title}`,
        subtitle: [c.professor, c.exam.dateLabel].map(known).filter(Boolean).join(' · '),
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
            href: routeToHash({ name: 'chapter', courseId: c.id, chapterId: ch.id, tab: 'study' }),
          });
        }

        for (const g of ch.glossary) {
          out.push({
            id: `g-${c.id}-${ch.id}-${g.id}`,
            kind: 'glossary',
            title: g.term,
            subtitle: g.def.replace(/\$[^$]*\$/g, t.commandPalette.mathPlaceholder).slice(0, 90),
            badge: t.commandPalette.badgeGlossary,
            href: routeToHash({ name: 'chapter', courseId: c.id, chapterId: ch.id, tab: 'glossary' }),
          });
        }

        for (const f of ch.flashcards) {
          out.push({
            id: `f-${c.id}-${ch.id}-${f.id}`,
            kind: 'flashcard',
            title: f.q.replace(/\*/g, ''),
            subtitle: fmt(t.commandPalette.flashcardSubtitle, { code: c.code, num: ch.num }),
            badge: t.commandPalette.badgeCard,
            href: routeToHash({ name: 'chapter', courseId: c.id, chapterId: ch.id, tab: 'flashcards' }),
          });
        }
      }
    }
    return out;
  }, [courses, t]);

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return index.slice(0, 14);
    const terms = q.split(/\s+/);
    return index
      .filter((item) => {
        const hay = `${item.title} ${item.subtitle} ${item.badge}`.toLowerCase();
        return terms.every((t) => hay.includes(t));
      })
      .slice(0, 24);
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

  const renderIcon = (kind: SearchResult['kind']) => {
    if (kind === 'course') return <BookOpen size={15} className="muted" />;
    if (kind === 'chapter') return <FileText size={15} className="muted" />;
    if (kind === 'flashcard') return <Layers size={15} className="muted" />;
    return <Hash size={15} className="muted" />;
  };

  return (
    <div className="modal-backdrop" onClick={onClose} role="dialog" aria-modal="true" aria-label={t.commandPalette.dialogAria}>
      <div className="palette" onClick={(e) => e.stopPropagation()} onKeyDown={onKeyDown}>
        <div className="palette-input-row">
          <Search size={16} className="muted" />
          <input
            ref={inputRef}
            className="palette-input"
            placeholder={t.commandPalette.placeholder}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <button type="button" className="icon-btn mono" style={{ fontSize: '0.72rem' }} onClick={onClose}>
            Esc
          </button>
        </div>

        <div className="palette-results">
          {results.length === 0 ? (
            <div style={{ padding: '24px 16px', textAlign: 'center' }} className="muted">
              {fmt(t.commandPalette.noMatches, { query })}
            </div>
          ) : (
            results.map((item, idx) => (
              <button
                key={item.id}
                type="button"
                className={`palette-item ${idx === activeIdx ? 'active' : ''}`}
                onMouseEnter={() => setActiveIdx(idx)}
                onClick={() => go(item)}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
                  {renderIcon(item.kind)}
                  <div style={{ minWidth: 0 }}>
                    <div className="palette-item-title" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {item.title}
                    </div>
                    <div className="palette-item-sub" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {item.subtitle}
                    </div>
                  </div>
                </div>
                <span className="status-tag">{item.badge}</span>
              </button>
            ))
          )}
        </div>

        <div className="palette-foot">
          <span>{t.commandPalette.navHint}</span>
          <span>{t.commandPalette.openHint}</span>
          <span>{t.commandPalette.closeHint}</span>
        </div>
      </div>
    </div>
  );
}
