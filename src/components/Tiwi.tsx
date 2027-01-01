import { createContext, useContext, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

/** Glyphs of the Tiwi package, 24 by 24. A name that is not here does not exist: do not draw one. */
export type GlyphName =
  | 'courses' | 'planning' | 'review' | 'assistant' | 'syllabus' | 'toc' | 'chapter' | 'sheet' | 'flashcards' | 'quiz'
  | 'exercises' | 'glossary' | 'notes' | 'formulas' | 'lab' | 'simulator' | 'mock-exam' | 'read' | 'revisit' | 'mastered'
  | 'in-progress' | 'resume' | 'progress' | 'timer' | 'pause' | 'focus' | 'bilan' | 'energy'
  | 'home' | 'search' | 'menu' | 'close' | 'settings' | 'theme' | 'import' | 'export'
  | 'meal' | 'break' | 'lecture' | 'commute' | 'pin'
  | 'copy' | 'download' | 'refresh' | 'delete' | 'plus' | 'minus' | 'back' | 'upload' | 'prev' | 'next';
export type ActivityGlyphName = 'play' | 'pause' | 'step-back' | 'step-next' | 'reset' | 'hint' | 'measure' | 'lab' | 'simulator';
export type StatusName =
  | 'mastered' | 'corrected' | 'read' | 'progress' | 'revisit' | 'error' | 'todo' | 'definition' | 'exam' | 'intuition' | 'local'
  | 'theorem' | 'algorithm' | 'example' | 'warning' | 'code' | 'note' | 'tip';

const use = (sprite: string, id: string, className: string) => (
  <svg className={className} aria-hidden="true" focusable="false">
    <use href={`./tiwi/tiwi-${sprite}-sprite.svg#tiwi-${id}`} />
  </svg>
);

export const Glyph = ({ name }: { name: GlyphName }) => use('glyphs', name, 'kb-icon');
export const ActivityGlyph = ({ name }: { name: ActivityGlyphName }) => use('activities', name, 'kb-icon');
export const StatusIcon = ({ name }: { name: StatusName }) => use('status', `st-${name}`, 'tiwi-chip-icon');

export type ChipTone = 'ok' | 'warn' | 'err' | 'info' | 'act' | 'muted';

/** A status is always an icon and a text, never a color alone. */
export function Chip({ tone, icon, children }: { tone: ChipTone; icon: StatusName; children: ReactNode }) {
  return (
    <span className={`tiwi-chip tiwi-chip-${tone}`}>
      <StatusIcon name={icon} />
      {children}
    </span>
  );
}

/** Place of the page title and tabs in the header of the app. */
export const HeaderSlot = createContext<HTMLElement | null>(null);

interface PageHeaderProps {
  title: ReactNode;
  lead?: ReactNode;
  actions?: ReactNode;
  /** A `.tiwi-tabs` element, on the bottom edge of the header. */
  tabs?: ReactNode;
}

/** Title of a screen, shown in the header of the app. One per screen. */
export function PageHeader({ title, lead, actions, tabs }: PageHeaderProps) {
  const slot = useContext(HeaderSlot);
  if (!slot) return null;
  return createPortal(
    <>
      <div className="kb-row kb-split">
        <h1 className="tiwi-page-title">{title}</h1>
        {actions && <div className="tiwi-header-actions">{actions}</div>}
      </div>
      {lead && <p className="tiwi-page-lead">{lead}</p>}
      {tabs}
    </>,
    slot
  );
}
