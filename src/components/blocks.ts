/**
 * Figures and interaction of a restyled text: data in a fenced block, drawn here. Nothing written by the assistant is
 * run, and every value is escaped. A block that does not hold up is left as text.
 */
type Render = (text: string) => string;

const texts = (v: unknown, min: number, max: number): string[] | null =>
  Array.isArray(v) && v.length >= min && v.length <= max && v.every((x) => typeof x === 'string' && x.trim()) ? v : null;
const text = (v: unknown): string => (typeof v === 'string' ? v : '');
const number = (n: number) => String(Math.round(n * 100) / 100);

const figure = (body: string, caption: string, render: Render) =>
  `<figure class="kb-block">${caption ? `<figcaption class="kb-caption">${render(caption)}</figcaption>` : ''}${body}</figure>`;

function curve(d: Record<string, unknown>, render: Render, plain: Render): string | null {
  const points = Array.isArray(d.points) ? d.points : [];
  if (points.length < 2 || points.length > 200 || !points.every((p) => Array.isArray(p) && p.length === 2 && p.every((n) => Number.isFinite(n)))) return null;
  const sorted = [...(points as [number, number][])].sort((a, b) => a[0] - b[0]);
  const span = (i: 0 | 1) => {
    const all = sorted.map((p) => p[i]), min = Math.min(...all);
    return { min, size: Math.max(...all) - min || 1 };
  };
  const x = span(0), y = span(1);
  const at = sorted.map(([a, b]) => [40 + ((a - x.min) / x.size) * 260, 130 - ((b - y.min) / y.size) * 110]);
  const label = `${plain(text(d.x))} → ${plain(text(d.y))}`;
  const svg = `<svg viewBox="0 0 320 160" role="img" aria-label="${label}"><path d="M40 12V130H306" fill="none" stroke="currentColor"/><polyline fill="none" stroke="var(--cq-accent)" stroke-width="3" points="${at.map((p) => p.map(number).join(',')).join(' ')}"/>${d.slider ? `<circle class="kb-dot" r="5" fill="currentColor" cx="${number(at[0][0])}" cy="${number(at[0][1])}"/>` : ''}<g fill="currentColor" font-size="11"><text x="4" y="24">${number(y.min + y.size)}</text><text x="4" y="130">${number(y.min)}</text><text x="40" y="145">${number(x.min)}</text><text x="306" y="145" text-anchor="end">${number(x.min + x.size)}</text><text x="173" y="156" text-anchor="middle">${plain(text(d.x))}</text><text x="44" y="12">${plain(text(d.y))}</text></g></svg>`;
  if (!d.slider) return figure(svg, text(d.caption), render);
  const data = sorted.map((p, i) => `${number(p[0])}:${number(p[1])}:${number(at[i][0])}:${number(at[i][1])}`).join(' ');
  return figure(
    `${svg}<input type="range" class="kb-slider" min="0" max="${sorted.length - 1}" value="0" data-points="${data}" aria-label="${plain(text(d.x))}"><p class="kb-caption" role="status">${plain(text(d.x))} : <strong>${number(sorted[0][0])}</strong> · ${plain(text(d.y))} : <strong>${number(sorted[0][1])}</strong></p>`,
    text(d.caption),
    render
  );
}

/** The same order every time the page is drawn, and never the right one. */
export const mixed = <T>(items: T[]): number[] => {
  const order = items.map((_, i) => i).sort((a, b) => ((a * 7 + 3) % items.length) - ((b * 7 + 3) % items.length) || a - b);
  return order.every((v, i) => v === i) ? [...order.slice(1), order[0]] : order;
};

export function renderBlock(kind: string, body: string, render: Render, plain: Render): string | null {
  let d: Record<string, unknown>;
  try {
    d = JSON.parse(body) as Record<string, unknown>;
  } catch {
    return null;
  }
  if (!d || typeof d !== 'object') return null;
  if (kind === 'flow') {
    const steps = texts(d.steps, 2, 8);
    return steps && figure(`<ol class="kb-flow">${steps.map((s) => `<li>${render(s)}</li>`).join('')}</ol>`, text(d.caption), render);
  }
  if (kind === 'timeline') {
    const events = Array.isArray(d.events) ? (d.events as Record<string, unknown>[]) : [];
    if (events.length < 2 || events.length > 12 || !events.every((e) => text(e?.when) && text(e?.what))) return null;
    return figure(`<ol class="kb-timeline">${events.map((e) => `<li><strong>${render(text(e.when))}</strong> ${render(text(e.what))}</li>`).join('')}</ol>`, text(d.caption), render);
  }
  if (kind === 'curve') return curve(d, render, plain);
  if (kind === 'reveal')
    return text(d.q) && text(d.a) ? `<details class="kibo-disclosure kb-block-reveal"><summary>${render(text(d.q))}</summary><p>${render(text(d.a))}</p></details>` : null;
  if (kind === 'order') {
    const steps = texts(d.steps, 3, 6);
    if (!steps) return null;
    const buttons = mixed(steps).map((i) => `<button type="button" class="kibo-btn" data-rank="${i}">${render(steps[i])}</button>`);
    return `<div class="kb-block kb-order" data-next="0">${text(d.q) ? `<p class="kb-caption">${render(text(d.q))}</p>` : ''}<div class="kb-row">${buttons.join('')}</div><p class="kb-caption" role="status"></p></div>`;
  }
  return null;
}

/** What a touch or a slider does in a block. `say` gives the words of the interface. */
export function actOnBlock(target: HTMLElement, say: { right: string; wrong: string; done: string }): void {
  const step = target.closest<HTMLButtonElement>('button[data-rank]');
  const order = step?.closest<HTMLElement>('.kb-order');
  if (step && order) {
    const next = Number(order.dataset.next);
    const status = order.querySelector('[role=status]')!;
    if (Number(step.dataset.rank) !== next) {
      status.textContent = say.wrong;
      return;
    }
    step.disabled = true;
    order.dataset.next = String(next + 1);
    status.textContent = next + 1 === order.querySelectorAll('button[data-rank]').length ? say.done : say.right;
    return;
  }
  if (target instanceof HTMLInputElement && target.classList.contains('kb-slider')) {
    const [x, y, cx, cy] = target.dataset.points!.split(' ')[Number(target.value)].split(':');
    const block = target.closest('figure')!;
    block.querySelector('.kb-dot')!.setAttribute('cx', cx);
    block.querySelector('.kb-dot')!.setAttribute('cy', cy);
    const [first, second] = block.querySelectorAll('[role=status] strong');
    first.textContent = x;
    second.textContent = y;
  }
}
