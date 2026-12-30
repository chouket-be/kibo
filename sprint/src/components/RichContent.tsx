import { useMemo } from 'react';
import katex from 'katex';
import { marked } from 'marked';

marked.setOptions({
  gfm: true,
  breaks: false,
});

// "~174k (~288 nodes)" means "about": only ~~double tildes~~ are strikethrough.
marked.use({
  walkTokens: (t) => {
    // Course text comes from outside: a link may only open a page or an e-mail
    if ((t.type === 'link' || t.type === 'image') && !/^(https?:|mailto:|#)/i.test(t.href)) t.href = '#';
  },
  renderer: { html: ({ text }) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;') },
  tokenizer: {
    del(src) {
      return /^~(?!~)/.test(src) ? undefined : false;
    },
  },
});

const CALLOUT_LABELS: Record<string, string> = {
  def: 'Définition',
  theorem: 'Propriété',
  algo: 'Algorithme',
  example: 'Exemple',
  intuition: 'Intuition',
  warn: 'Attention',
  exam: 'Point d’examen',
  code: 'Code',
  note: 'Note',
  tip: 'Astuce',
};

function renderMathSafe(tex: string, displayMode: boolean): string {
  try {
    return katex.renderToString(tex.trim(), {
      displayMode,
      throwOnError: false,
      strict: 'ignore',
    });
  } catch {
    return `<code>${escapeHtml(tex)}</code>`;
  }
}

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function renderMarkdownWithMath(input: string): string {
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
  let html = marked.parse(src) as string;

  // 6. Restore stashed blocks
  html = html.replace(/\uE000MATH(\d+)\uE001/g, (_m, idx: string) => placeholders[Number(idx)] ?? '');

  return html;
}

/** Single-line variant (options, hints, key points): inline Markdown + $math$, any raw HTML is escaped. */
export function renderInlineHtml(input: string): string {
  if (!input) return '';
  const placeholders: string[] = [];
  const stash = (html: string) => `\uE000MATH${placeholders.push(html) - 1}\uE001`;
  let src = input.replace(/`([^`\n]+)`/g, (_m, code: string) => stash(`<code>${escapeHtml(code)}</code>`));
  src = src.replace(/\$\$([\s\S]+?)\$\$/g, (_m, tex: string) => stash(renderMathSafe(tex, false)));
  src = src.replace(/(^|[^\\$])\$([^\s$](?:[^$\n]*?[^\s$])?)\$(?!\d)/g, (_m, pre: string, tex: string) => pre + stash(renderMathSafe(tex, false)));
  const html = marked.parseInline(escapeHtml(src)) as string;
  return html.replace(/\uE000MATH(\d+)\uE001/g, (_m, idx: string) => placeholders[Number(idx)] ?? '');
}

/**
 * Renders Markdown + LaTeX + semantic :::callout blocks.
 * Callout syntax:
 * :::def Optional custom title
 * Body with **markdown** and $math$.
 * :::
 */
export function renderRichHtml(markdown: string): string {
  if (!markdown) return '';

  const calloutRegex = /^:::(def|theorem|algo|example|intuition|warn|exam|code|note|tip)(?:[ \t]+([^\n]*))?\r?\n([\s\S]*?)\r?\n:::[ \t]*$/gm;

  const calloutBlocks: string[] = [];
  const replaced = markdown.replace(calloutRegex, (_match, type: string, customTitle: string | undefined, body: string) => {
    const label = (customTitle && customTitle.trim()) || CALLOUT_LABELS[type] || type;
    const bodyHtml = renderMarkdownWithMath(body);
    const token = `\n\n\uE002CALLOUT${calloutBlocks.length}\uE003\n\n`;
    calloutBlocks.push(
      `<aside class="callout callout-${type}"><div class="callout-label">${renderInlineHtml(label)}</div><div class="callout-body">${bodyHtml}</div></aside>`
    );
    return token;
  });

  let html = renderMarkdownWithMath(replaced);
  html = html.replace(/<p>\s*\uE002CALLOUT(\d+)\uE003\s*<\/p>/g, (_m, i: string) => calloutBlocks[Number(i)] ?? '');
  html = html.replace(/\uE002CALLOUT(\d+)\uE003/g, (_m, i: string) => calloutBlocks[Number(i)] ?? '');
  return html;
}

export function RichInline({ text }: { text: string }) {
  const html = useMemo(() => renderInlineHtml(text), [text]);
  return <span className="rich-inline" dangerouslySetInnerHTML={{ __html: html }} />;
}

export function RichContent({ markdown, className }: { markdown: string; className?: string }) {
  const html = useMemo(() => renderRichHtml(markdown), [markdown]);
  return <div className={className ? `rich-content ${className}` : 'rich-content'} dangerouslySetInnerHTML={{ __html: html }} />;
}
