import { useMemo } from 'react';
import katex from 'katex';
import { marked } from 'marked';
import { Figure } from '../figures/draw';
import { placeFigures } from '../figures';
import { actOnBlock, renderBlock } from './blocks';
import { type Lang, useI18n } from '../i18n';
import { IMPORTED } from '../utils/lessonText';
import type { StatusName } from './Tiwi';

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function escapeAttr(str: string): string {
  return escapeHtml(str).replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

function isSafeUrl(raw: string): boolean {
  const href = raw.replace(/[\u0000-\u0020\u007f]+/g, '');
  if (!href) return false;
  // Relative paths, fragments, and query links are safe.
  if (/^(\/|\.\/|\.\.\/|#|\?)/.test(href)) return true;
  // Explicit scheme check: allow only http, https, mailto.
  const scheme = /^([a-zA-Z][a-zA-Z0-9+.-]*):/.exec(href);
  if (!scheme) return true;
  const proto = scheme[1].toLowerCase();
  return proto === 'http' || proto === 'https' || proto === 'mailto';
}

marked.setOptions({
  gfm: true,
  breaks: false,
});

// "~174k (~288 nodes)" means "about": only ~~double tildes~~ are strikethrough.
// Escape raw HTML and validate URLs inside Markdown links/images.
marked.use({
  tokenizer: {
    del(src) {
      return /^~(?!~)/.test(src) ? undefined : false;
    },
  },
  renderer: {
    code({ text, lang }) {
      const kind = lang?.match(/^(?:tiwi|kibo)-([a-z]+)$/)?.[1];
      // false: an ordinary code block, also for a block that does not hold up
      return (kind && renderBlock(kind, text, renderInlineHtml, (t) => escapeAttr(t))) || false;
    },
    html({ text }) {
      return escapeHtml(text);
    },
    link({ href, title, tokens }) {
      const label = this.parser.parseInline(tokens);
      if (!href || !isSafeUrl(href)) return label;
      const isExternal = /^https?:/i.test(href.trim());
      const titleAttr = title ? ` title="${escapeAttr(title)}"` : '';
      const relAttr = isExternal ? ' target="_blank" rel="noopener noreferrer"' : '';
      return `<a href="${escapeAttr(href)}"${titleAttr}${relAttr}>${label}</a>`;
    },
    image({ href, title, text }) {
      if (!href || !isSafeUrl(href)) return escapeHtml(text);
      const titleAttr = title ? ` title="${escapeAttr(title)}"` : '';
      return `<img src="${escapeAttr(href)}" alt="${escapeAttr(text)}"${titleAttr} loading="lazy" />`;
    },
  },
});

const CALLOUT_LABELS: Record<Lang, Record<string, string>> = {
  en: {
    def: 'Definition',
    theorem: 'Theorem / Property',
    algo: 'Algorithm',
    example: 'Example',
    intuition: 'Intuition',
    warn: 'Careful',
    exam: 'Exam alert',
    code: 'Implementation',
    note: 'Note',
    tip: 'Tip',
  },
  fr: {
    def: 'Définition',
    theorem: 'Théorème / Propriété',
    algo: 'Algorithme',
    example: 'Exemple',
    intuition: 'Intuition',
    warn: 'Attention',
    exam: 'Alerte examen',
    code: 'Implémentation',
    note: 'Note',
    tip: 'Astuce',
  },
};

const TRY_SIM_LABEL: Record<Lang, string> = {
  en: 'Try it in the simulator',
  fr: 'Essayer dans le simulateur',
};

/** Package class of each callout role, and its icon where the status sprite has one. */
const CALLOUT_STYLES: Record<string, [className: string, icon: StatusName]> = {
  def: ['tiwi-def', 'definition'],
  theorem: ['tiwi-thm', 'theorem'],
  algo: ['tiwi-algo', 'algorithm'],
  example: ['tiwi-ex', 'example'],
  intuition: ['tiwi-intuition', 'intuition'],
  warn: ['tiwi-warn', 'warning'],
  exam: ['tiwi-exam', 'exam'],
  code: ['tiwi-code-block', 'code'],
  note: ['tiwi-note', 'note'],
  tip: ['tiwi-tip', 'tip'],
};

/** Written without spaces: highlights count the characters of the text. */
const statusIconHtml = (name: StatusName) =>
  `<svg class="tiwi-chip-icon" aria-hidden="true" focusable="false"><use href="./tiwi/tiwi-status-sprite.svg#tiwi-st-${name}"></use></svg>`;

function renderMathSafe(tex: string, displayMode: boolean): string {
  try {
    return katex.renderToString(tex.trim(), {
      displayMode,
      throwOnError: false,
      strict: 'ignore',
      trust: false,
    });
  } catch {
    return `<code>${escapeHtml(tex)}</code>`;
  }
}

function renderMarkdownWithMath(input: string, breaks: boolean): string {
  const placeholders: string[] = [];
  const stash = (html: string) => {
    const token = `\uE000MATH${placeholders.length}\uE001`;
    placeholders.push(html);
    return token;
  };

  // 1. Protect fenced code blocks so $ inside code is never interpreted as LaTeX
  let src = input.replace(/```[\s\S]*?```/g, (block) => stash(marked.parse(block) as string));

  // 2. Protect inline code spans
  src = src.replace(/`[^`\n]+`/g, (span) => stash(`<code>${escapeHtml(span.slice(1, -1))}</code>`));

  // 3. Display math $$...$$
  src = src.replace(/\$\$([\s\S]+?)\$\$/g, (_m, tex: string) => stash(renderMathSafe(tex, true)));

  // 4. Inline math $...$ (avoid matching currency like "$5 and $10")
  src = src.replace(/(^|[^\\$])\$([^\s$](?:[^$\n]*?[^\s$])?)\$(?!\d)/g, (_m, pre: string, tex: string) => {
    return pre + stash(renderMathSafe(tex, false));
  });

  // 5. Parse remaining Markdown
  let html = marked.parse(src, { breaks }) as string;

  // 6. Restore stashed blocks
  html = html.replace(/\uE000MATH(\d+)\uE001/g, (_m, idx: string) => placeholders[Number(idx)] ?? '');

  return html;
}

/** Single-line variant (options, hints, key points): inline Markdown + $math$, any raw HTML is escaped. */
export function renderInlineHtml(input: string, inButton = false): string {
  if (!input) return '';
  const placeholders: string[] = [];
  const stash = (html: string) => `\uE000MATH${placeholders.push(html) - 1}\uE001`;
  let src = input.replace(/`([^`\n]+)`/g, (_m, code: string) => stash(`<code>${escapeHtml(code)}</code>`));
  src = src.replace(/\$\$([\s\S]+?)\$\$/g, (_m, tex: string) => stash(renderMathSafe(tex, false)));
  src = src.replace(/(^|[^\\$])\$([^\s$](?:[^$\n]*?[^\s$])?)\$(?!\d)/g, (_m, pre: string, tex: string) => pre + stash(renderMathSafe(tex, false)));
  const html = marked.parseInline(src, inButton ? {
    walkTokens(token) {
      // The result itself is a button; an author link must not become a second action.
      if (token.type === 'link' || token.type === 'image') token.href = '';
    },
  } : undefined) as string;
  return html.replace(/\uE000MATH(\d+)\uE001/g, (_m, idx: string) => placeholders[Number(idx)] ?? '');
}

/**
 * Renders Markdown + LaTeX + semantic :::callout blocks.
 * Callout syntax:
 * :::def Optional custom title
 * Body with **markdown** and $math$.
 * :::
 */
/** `breaks`: every line end shows, for a text the student typed. */
export function renderRichHtml(markdown: string, lang: Lang = 'en', breaks = false): string {
  if (!markdown) return '';

  // First of all: the text of a file is shown as it is, and nothing below may read it
  const imported: string[] = [];
  const own = markdown.replace(IMPORTED, (_m, _fence: string, text: string) => `\n\uE006${imported.push(text) - 1}\uE007\n`);

  const fencedBlocks: string[] = [];
  const withoutFences = own.replace(/(^|\n)(```[\s\S]*?```|~~~[\s\S]*?~~~)/g, (_m, lead: string, fence: string) => {
    const token = `\uE004FENCE${fencedBlocks.length}\uE005`;
    fencedBlocks.push(fence);
    return `${lead}${token}`;
  });

  const calloutRegex = /^:::(def|theorem|algo|example|intuition|warn|exam|code|note|tip)(?:[ \t]+([^\n]*))?\r?\n([\s\S]*?)\r?\n:::[ \t]*$/gm;
  const calloutLabels = CALLOUT_LABELS[lang];

  const calloutBlocks: string[] = [];
  const withCallouts = withoutFences.replace(calloutRegex, (_match, type: string, customTitle: string | undefined, body: string) => {
    const restoredBody = body.replace(/\uE004FENCE(\d+)\uE005/g, (_fm, fi: string) => fencedBlocks[Number(fi)] ?? '');
    const label = (customTitle && customTitle.trim()) || calloutLabels[type] || type;
    const bodyHtml = renderMarkdownWithMath(restoredBody, breaks);
    const [className, icon] = CALLOUT_STYLES[type];
    const token = `\n\n\uE002CALLOUT${calloutBlocks.length}\uE003\n\n`;
    calloutBlocks.push(
      `<aside class="tiwi-callout ${className}"><div class="tiwi-callout-label">${icon ? statusIconHtml(icon) : ''}${renderInlineHtml(label)}</div><div class="kb-callout-body">${bodyHtml}</div></aside>`
    );
    return token;
  });
  const replaced = withCallouts.replace(/\uE004FENCE(\d+)\uE005/g, (_fm, fi: string) => fencedBlocks[Number(fi)] ?? '');

  let html = renderMarkdownWithMath(replaced, breaks);
  html = html.replace(/<p>\s*\uE002CALLOUT(\d+)\uE003\s*<\/p>/g, (_m, i: string) => calloutBlocks[Number(i)] ?? '');
  html = html.replace(/\uE002CALLOUT(\d+)\uE003/g, (_m, i: string) => calloutBlocks[Number(i)] ?? '');
  html = html.replace(/(?:<p>)?\uE006(\d+)\uE007(?:<\/p>)?/g, (_m, i: string) =>
    `<div class="kb-imported">${escapeHtml((imported[Number(i)] ?? '').replace(/\n$/, ''))}</div>`
  );
  // Raw HTML is escaped above, so every <pre> here comes from the Markdown renderer.
  // Added tags carry no text, so highlights keep their positions.
  return html
    .replace(/<pre>/g, '<pre class="tiwi-code">')
    .replace(/<table>/g, '<div class="kb-table"><table>')
    .replace(/<\/table>/g, '</table></div>');
}

interface RichContentProps {
  markdown: string;
  className?: string;
  figures?: Figure[];
  simHref?: string;
  breaks?: boolean;
}

export function RichInline({ text, inButton = false }: { text: string; inButton?: boolean }) {
  const html = useMemo(() => renderInlineHtml(text, inButton), [text, inButton]);
  return <span className="rich-inline" dangerouslySetInnerHTML={{ __html: html }} />;
}

/** Section Markdown with its figures; `simHref` gives the page of the simulators of the chapter. */
export function renderWithFigures(markdown: string, figures: Figure[], simHref?: string, lang: Lang = 'en', breaks = false): string {
  if (!figures.length) return renderRichHtml(markdown, lang, breaks);
  const html = renderRichHtml(placeFigures(markdown, figures).markdown, lang, breaks);
  return html.replace(/(?:<p>\s*)?\uE010(\d+)\uE011(?:\s*<\/p>)?/g, (_m, i: string) => {
    const f = figures[Number(i)];
    if (!f) return '';
    const link = f.sim && simHref && isSafeUrl(simHref) ? ` <a href="${escapeAttr(simHref)}">${TRY_SIM_LABEL[lang]}</a>` : '';
    return `<figure class="tiwi-figure"><div class="tiwi-figure-stage fig-scroll">${f.svg.replace('<svg ', `<svg aria-label="${escapeAttr(f.caption)}" `)}</div><figcaption class="tiwi-figure-legend">${renderInlineHtml(f.caption)}${link}</figcaption></figure>`;
  });
}

export function RichContent({ markdown, className, figures, simHref, breaks }: RichContentProps) {
  const { lang, t } = useI18n();
  const html = useMemo(() => renderWithFigures(markdown, figures ?? [], simHref, lang, breaks), [markdown, figures, simHref, lang, breaks]);
  return (
    <div
      className={`rich-content tiwi-syllabus tiwi-lesson${className ? ` ${className}` : ''}`}
      onClick={(e) => actOnBlock(e.target as HTMLElement, t.style)}
      onInput={(e) => actOnBlock(e.target as HTMLElement, t.style)}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}
