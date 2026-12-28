/** Small SVG toolkit. Every function returns an SVG string; colours come from CSS classes (light and dark). */
export type Tone = 'n' | 'a' | 'ok' | 'bad' | 'warn' | 'p' | 'x';
type Pt = [number, number];

/** Texts wider than their box or canvas; reported by scripts/validate.ts. */
export const fitIssues: string[] = [];

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const r1 = (n: number) => Math.round(n * 10) / 10;
export const textWidth = (s: string, fs = 12.5, mono = false) => s.length * fs * (mono ? 0.61 : 0.535);

interface TextOpts { a?: 's' | 'm' | 'e'; tone?: Tone; fs?: number; b?: boolean; mono?: boolean }

export function t(x: number, y: number, s: string, o: TextOpts = {}): string {
  const fs = o.fs ?? 12.5;
  const cls = `ft ft-${o.tone ?? 'n'}${o.b ? ' fb' : ''}${o.mono ? ' fm' : ''}`;
  const anchor = { s: 'start', m: 'middle', e: 'end' }[o.a ?? 's'];
  return `<text x="${r1(x)}" y="${r1(y)}" class="${cls}" font-size="${fs}" text-anchor="${anchor}">${esc(s)}</text>`;
}

interface BoxOpts { fs?: number; mono?: boolean; b?: boolean; dash?: boolean; r?: number; top?: boolean }

/** Box with centred lines; the first line is bold when there are several (or with b). */
export function box(x: number, y: number, w: number, h: number, label = '', tone: Tone = 'n', o: BoxOpts = {}): string {
  const fs = o.fs ?? 12.5;
  const lines = label ? label.split('\n') : [];
  const lh = fs * 1.28;
  const y0 = o.top ? y + fs + 5 : y + h / 2 - ((lines.length - 1) * lh) / 2 + fs * 0.35;
  for (const l of lines) if (textWidth(l, fs, o.mono) > w - 4) fitIssues.push(`"${l}" is wider than its box (${w})`);
  return (
    `<rect x="${r1(x)}" y="${r1(y)}" width="${r1(w)}" height="${r1(h)}" rx="${o.r ?? 5}" class="fr fr-${tone}${o.dash ? ' fd' : ''}"/>` +
    lines
      .map((l, i) => t(x + w / 2, y0 + i * lh, l, { a: 'm', fs, tone: tone === 'x' ? 'n' : tone, mono: o.mono, b: o.b ?? (lines.length > 1 && i === 0) }))
      .join('')
  );
}

interface LineOpts { tone?: Tone; dash?: boolean; w?: number; label?: string; both?: boolean; head?: boolean; at?: number; dx?: number; dy?: number; a?: 's' | 'm' | 'e'; fs?: number }

function headAt([x1, y1]: Pt, [x2, y2]: Pt, tone: Tone): string {
  const d = Math.hypot(x2 - x1, y2 - y1) || 1;
  const [ux, uy] = [(x2 - x1) / d, (y2 - y1) / d];
  const p = (l: number, s: number) => `${r1(x2 - ux * l - uy * s)},${r1(y2 - uy * l + ux * s)}`;
  return `<polygon points="${r1(x2)},${r1(y2)} ${p(8, 4)} ${p(8, -4)}" class="fh fh-${tone}"/>`;
}

/** Polyline with an arrow head at its end (head: false for a plain line). */
export function path(pts: Pt[], o: LineOpts = {}): string {
  const tone = o.tone ?? 'n';
  let s = `<polyline points="${pts.map((p) => `${r1(p[0])},${r1(p[1])}`).join(' ')}" class="fl fl-${tone}${o.dash ? ' fd' : ''}" stroke-width="${o.w ?? 1.6}"/>`;
  if (o.head !== false) s += headAt(pts[pts.length - 2], pts[pts.length - 1], tone);
  if (o.both) s += headAt(pts[1], pts[0], tone);
  if (o.label) {
    const [a, b] = [pts[0], pts[1]];
    const k = o.at ?? 0.5;
    s += t(a[0] + (b[0] - a[0]) * k + (o.dx ?? 0), a[1] + (b[1] - a[1]) * k + (o.dy ?? -6), o.label, { a: o.a ?? 'm', tone, fs: o.fs ?? 11.5 });
  }
  return s;
}
export const arr = (x1: number, y1: number, x2: number, y2: number, o: LineOpts = {}) => path([[x1, y1], [x2, y2]], o);
export const line = (x1: number, y1: number, x2: number, y2: number, o: LineOpts = {}) => path([[x1, y1], [x2, y2]], { head: false, ...o });

/** Row of adjacent cells. Tones: one letter code per cell, or a single tone. */
export function cells(x: number, y: number, w: number, h: number, labels: string[], tones: Tone[] | Tone = 'n', o: BoxOpts = {}): string {
  return labels.map((l, i) => box(x + i * w, y, w, h, l, Array.isArray(tones) ? tones[i] ?? 'n' : tones, { r: 0, ...o })).join('');
}

/** Boxes in a row joined by arrows. Item: "label" or ["label", tone]. */
export function flow(y: number, h: number, items: (string | [string, Tone])[], W = 600, gap = 26, links: string[] = []): string {
  const w = (W - 8 - gap * (items.length - 1)) / items.length;
  return items
    .map((it, i) => {
      const [l, tone] = typeof it === 'string' ? [it, 'n' as Tone] : it;
      const x = 4 + i * (w + gap);
      return box(x, y, w, h, l, tone) + (i ? arr(x - gap + 2, y + h / 2, x - 2, y + h / 2, { label: links[i - 1] }) : '');
    })
    .join('');
}

export type Link = [string, string, string?, Tone?, ('dash' | 'arrow' | 'cut')?];
/** Network: circles joined by links with optional cost, colour and direction. */
export function net(nodes: Record<string, Pt>, links: Link[], tones: Record<string, Tone> = {}, rad = 17): string {
  const l = links.map(([a, b, cost, tone, kind]) => {
    const [p, q] = [nodes[a], nodes[b]];
    const d = Math.hypot(q[0] - p[0], q[1] - p[1]);
    const [ux, uy] = [(q[0] - p[0]) / d, (q[1] - p[1]) / d];
    const [mx, my] = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
    let s = path([[p[0] + ux * rad, p[1] + uy * rad], [q[0] - ux * (rad + 1), q[1] - uy * (rad + 1)]], {
      head: kind === 'arrow', tone: tone ?? 'x', dash: kind === 'dash' || kind === 'cut', w: tone && tone !== 'x' ? 2.6 : 1.5,
    });
    if (kind === 'cut') s += t(mx, my + 6, '✕', { a: 'm', tone: 'bad', fs: 18, b: true });
    if (cost) s += t(mx + (Math.abs(ux) < 0.5 ? 10 : 0), my + (Math.abs(ux) < 0.5 ? 4 : -6), cost, { a: Math.abs(ux) < 0.5 ? 's' : 'm', fs: 11.5, tone: tone && tone !== 'x' ? tone : 'x', b: true });
    return s;
  });
  const n = Object.entries(nodes).map(([k, [x, y]]) => {
    const tone = tones[k] ?? 'n';
    return `<circle cx="${x}" cy="${y}" r="${rad}" class="fr fr-${tone}"/>` + t(x, y + 4, k, { a: 'm', fs: k.length > 3 ? 10 : 12, b: true, tone: tone === 'x' ? 'n' : tone });
  });
  return l.join('') + n.join('');
}

export type Msg = [number, number, string, Tone?] | { note: string; at?: number; tone?: Tone };
/** Sequence diagram; returns the drawing and its height. */
export function seq(actors: string[], msgs: Msg[], W = 600, step = 30): { s: string; h: number } {
  const n = actors.length;
  const bw = Math.min(130, W / n - 12);
  const X = (i: number) => bw / 2 + 4 + (i * (W - bw - 8)) / (n - 1);
  let y = 58;
  let body = '';
  for (const m of msgs) {
    if (Array.isArray(m)) {
      const [a, b, label, tone] = m;
      if (a === b) {
        body += t(X(a) + (a === n - 1 ? -8 : 8), y, label, { a: a === n - 1 ? 'e' : 's', tone: tone ?? 'n', fs: 11.5 });
      } else {
        body += arr(X(a), y, X(b), y, { tone: tone ?? 'a' }) + t((X(a) + X(b)) / 2, y - 6, label, { a: 'm', fs: 11.5, tone: tone ?? 'n' });
        if (textWidth(label, 11.5) > Math.abs(X(a) - X(b)) + 60) fitIssues.push(`sequence label too long: "${label}"`);
      }
    } else {
      const w = Math.min(W - 8, textWidth(m.note, 11.5) + 24);
      const cx = m.at === undefined ? W / 2 : Math.max(w / 2 + 4, Math.min(W - w / 2 - 4, X(m.at)));
      body += box(cx - w / 2, y - 14, w, 22, m.note, m.tone ?? 'warn', { fs: 11.5 });
    }
    y += step;
  }
  const h = y - 8;
  const life = actors.map((_, i) => line(X(i), 34, X(i), h - 6, { tone: 'x', dash: true, w: 1 })).join('');
  return { s: life + actors.map((a, i) => box(X(i) - bw / 2, 4, bw, 30, a, 'a', { b: true })).join('') + body, h };
}

interface Curve { f?: (x: number) => number; pts?: Pt[]; tone?: Tone; dash?: boolean; label?: string; lx?: number; ly?: number; from?: number; to?: number; la?: 's' | 'm' | 'e' }
interface PlotOpts { x?: number; y?: number; w?: number; h?: number; xmax: number; ymax: number; xl: string; yl: string; curves: Curve[]; marks?: { x: number; label: string; tone?: Tone }[]; hmarks?: { y: number; label: string; tone?: Tone }[]; xt?: [number, string][]; yt?: [number, string][] }
/** Line plot; label positions (lx, ly) are in data coordinates. */
export function plot(o: PlotOpts): string {
  const { x: X0 = 58, y: Y0 = 14, w = 520, h = 190 } = o;
  const X = (v: number) => X0 + (v / o.xmax) * w;
  const Y = (v: number) => Y0 + h - (Math.max(0, Math.min(v, o.ymax)) / o.ymax) * h;
  let s = path([[X0, Y0 - 6], [X0, Y0 + h], [X0 + w + 6, Y0 + h]], { head: false, tone: 'x' });
  s += t(X0 + w, Y0 + h + (o.xt ? 32 : 18), o.xl, { a: 'e', fs: 11.5, tone: 'x' }) + `<g transform="translate(${X0 - 44},${Y0 + h / 2}) rotate(-90)">${t(0, 0, o.yl, { a: 'm', fs: 11.5, tone: 'x' })}</g>`;
  for (const [v, l] of o.xt ?? []) s += line(X(v), Y0 + h, X(v), Y0 + h + 4, { tone: 'x', w: 1 }) + t(X(v), Y0 + h + 16, l, { a: 'm', fs: 11, tone: 'x' });
  for (const [v, l] of o.yt ?? []) s += line(X0 - 4, Y(v), X0, Y(v), { tone: 'x', w: 1 }) + t(X0 - 7, Y(v) + 4, l, { a: 'e', fs: 11, tone: 'x' });
  for (const m of o.marks ?? []) s += line(X(m.x), Y0, X(m.x), Y0 + h, { tone: m.tone ?? 'warn', dash: true, w: 1.2 }) + t(X(m.x) + 5, Y0 + 10, m.label, { tone: m.tone ?? 'warn', fs: 11.5 });
  for (const m of o.hmarks ?? []) s += line(X0, Y(m.y), X0 + w, Y(m.y), { tone: m.tone ?? 'warn', dash: true, w: 1.2 }) + t(X0 + 6, Y(m.y) - 5, m.label, { tone: m.tone ?? 'warn', fs: 11.5 });
  for (const c of o.curves) {
    let pts = c.pts ?? [];
    if (c.f) {
      const [a, b] = [c.from ?? 0, c.to ?? o.xmax];
      pts = Array.from({ length: 101 }, (_, i) => a + ((b - a) * i) / 100).map((v) => [v, c.f!(v)] as Pt);
      const over = pts.findIndex((p) => p[1] > o.ymax * 1.001);
      if (over > 0) pts = pts.slice(0, over + 1);
    }
    s += path(pts.map((p) => [X(p[0]), Y(p[1])] as Pt), { head: false, tone: c.tone ?? 'a', dash: c.dash, w: 2.2 });
    if (c.label) s += t(X(c.lx ?? pts[pts.length - 1][0]), Y(c.ly ?? pts[pts.length - 1][1]), c.label, { tone: c.tone ?? 'a', fs: 12, b: true, a: c.la ?? 's' });
  }
  return s;
}

export interface Figure {
  /** `chXX/section-id` */
  key: string;
  /** Beginning of the heading the figure follows; empty = top of the section. */
  at: string;
  /** Text inside an ASCII block that the figure replaces (and whose place it takes). */
  drop?: string;
  caption: string;
  sim?: string;
  svg: string;
}

export function svg(w: number, h: number, ...parts: string[]): string {
  return `<svg viewBox="0 0 ${w} ${Math.ceil(h)}" role="img">${parts.join('')}</svg>`;
}

/** Declares a figure. W is always 600 so that text has one size everywhere. */
export function F(key: string, at: string, caption: string, h: number, parts: string[], o: { drop?: string; sim?: string } = {}): Figure {
  const s = svg(600, h, ...parts);
  for (const m of s.matchAll(/<text x="([\d.-]+)" y="([\d.-]+)" class="([^"]*)" font-size="([\d.]+)" text-anchor="(\w+)">([^<]*)</g)) {
    const tw = textWidth(m[6].replace(/&\w+;/g, '&'), Number(m[4]), m[3].includes(' fm'));
    const x = Number(m[1]);
    const left = m[5] === 'start' ? x : m[5] === 'middle' ? x - tw / 2 : x - tw;
    if (!s.includes('rotate(-90)') || x !== 0) if (left < -4 || left + tw > 606 || Number(m[2]) > h) fitIssues.push(`${key}: text outside the canvas: "${m[6]}"`);
  }
  return { key, at, caption, svg: s, ...o };
}

/** Packet: adjacent fields sized to their text. Field: "text" or ["text", tone]. */
export function pkt(x: number, y: number, fields: (string | [string, Tone])[], h = 24, fs = 11.5): string {
  let cx = x;
  return fields.map((f) => { const [l, tone] = typeof f === 'string' ? [f, 'n' as Tone] : f; const w = textWidth(l, fs, true) + 12; const s = box(cx, y, w, h, l, tone, { fs, mono: true, r: 0 }); cx += w; return s; }).join('');
}

/** Horizontal bars: [label, value, tone, text]. */
export function bars(y: number, rows: [string, number, Tone?, string?][], max: number, o: { x?: number; w?: number; h?: number; gap?: number } = {}): string {
  const { x = 150, w = 340, h = 20, gap = 8 } = o;
  return rows.map(([l, v, tone, txt], i) => { const yy = y + i * (h + gap); const bw = Math.max(2, (v / max) * w); return t(x - 8, yy + h / 2 + 4, l, { a: 'e' }) + box(x, yy, bw, h, '', tone ?? 'a', { r: 2 }) + t(x + bw + 7, yy + h / 2 + 4, txt ?? String(v), { b: true, tone: tone ?? 'a' }); }).join('');
}

/** Timeline: [start, end, label, tone] in units, on one row. */
export function span(x: number, y: number, k: number, h: number, parts: [number, number, string, Tone?][], fs = 11.5): string {
  return parts.map(([a, b, l, tone]) => box(x + a * k, y, (b - a) * k, h, l, tone ?? 'n', { r: 0, fs })).join('');
}
