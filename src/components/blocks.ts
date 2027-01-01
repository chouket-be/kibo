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
  // The drawing says nothing to a screen reader: its name carries every point
  const label = `${plain(text(d.x))} → ${plain(text(d.y))}: ${sorted.map(([a, b]) => `(${a}, ${b})`).join('; ')}`;
  const svg = `<svg viewBox="0 0 320 160" role="img" aria-label="${label}"><path d="M40 12V130H306" fill="none" stroke="currentColor"/><polyline fill="none" stroke="var(--cq-accent)" stroke-width="3" points="${at.map((p) => p.map(number).join(',')).join(' ')}"/>${d.slider ? `<circle class="kb-dot" r="5" fill="currentColor" cx="${number(at[0][0])}" cy="${number(at[0][1])}"/>` : ''}<g fill="currentColor" font-size="11"><text x="4" y="24">${number(y.min + y.size)}</text><text x="4" y="130">${number(y.min)}</text><text x="40" y="145">${number(x.min)}</text><text x="306" y="145" text-anchor="end">${number(x.min + x.size)}</text><text x="173" y="156" text-anchor="middle">${plain(text(d.x))}</text><text x="44" y="12">${plain(text(d.y))}</text></g></svg>`;
  if (!d.slider) return figure(svg, text(d.caption), render);
  const data = sorted.map((p, i) => `${number(p[0])}:${number(p[1])}:${number(at[i][0])}:${number(at[i][1])}`).join(' ');
  const first = `${plain(text(d.x))} : ${number(sorted[0][0])} · ${plain(text(d.y))} : ${number(sorted[0][1])}`;
  return figure(
    `${svg}<input type="range" class="kb-slider" min="0" max="${sorted.length - 1}" value="0" data-points="${data}" aria-label="${plain(text(d.x))}" aria-valuetext="${first}"><p class="kb-caption" role="status">${plain(text(d.x))} : <strong>${number(sorted[0][0])}</strong> · ${plain(text(d.y))} : <strong>${number(sorted[0][1])}</strong></p>`,
    text(d.caption),
    render
  );
}

function diagramLabel(value: unknown, limit: number): string {
  if (typeof value !== 'string' || value.length > limit) return '';
  const label = value.trim().replace(/\s+/g, ' ');
  // RichContent reserves these private-use characters for its markup placeholders.
  return /[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069\ue000-\ue005]/.test(label) ? '' : label;
}

function numbers(value: unknown, minCount: number, maxCount: number, min: number, max: number): number[] | null {
  if (!Array.isArray(value) || value.length < minCount || value.length > maxCount) return null;
  return value.every((n) => typeof n === 'number' && Number.isFinite(n) && n >= min && n <= max) ? value : null;
}

function dots(d: Record<string, unknown>, plain: Render): string | null {
  const caption = diagramLabel(d.caption, 240);
  const unit = diagramLabel(d.unit, 24);
  if (!caption || !unit || !Array.isArray(d.series) || d.series.length < 1 || d.series.length > 4) return null;

  const series: { label: string; values: number[] }[] = [];
  let min = Infinity, max = -Infinity;
  for (const item of d.series as (Record<string, unknown> | null)[]) {
    const label = diagramLabel(item?.label, 48);
    const values = numbers(item?.values, 1, 24, -1e9, 1e9);
    if (!label || !values || series.some((row) => row.label === label)) return null;
    series.push({ label, values });
    min = Math.min(min, ...values);
    max = Math.max(max, ...values);
  }

  const span = max - min;
  const ends = span ? `<span>${min}</span><span>${max}</span>` : `<span>${min}</span>`;
  const scale = `<div class="kb-diagram-scale" dir="ltr">${ends}</div>`;
  const rows = series.map(({ label, values }) => {
    const lanes: number[] = [];
    const marks: [number, number][] = [];
    for (const value of values.sort((a, b) => a - b)) {
      const x = span ? 8 + ((value - min) / span) * 304 : 160;
      // Keep every dot on scale, lifting it only when its neighbors would touch.
      const free = lanes.findIndex((last) => x - last >= 9);
      const lane = free === -1 ? lanes.length : free;
      lanes[lane] = x;
      marks.push([x, lane]);
    }
    const height = 14 + (lanes.length - 1) * 9;
    const points = marks.map(([x, lane]) => `<circle cx="${x}" cy="${height - 8 - lane * 9}" r="4"/>`).join('');
    const description = plain(`${label} (${unit}): ${values.join(', ')}`);
    return `<div class="kb-diagram-row"><strong dir="auto" aria-hidden="true">${plain(label)}</strong><svg viewBox="0 0 320 ${height}" role="img" aria-label="${description}"><path d="M8 ${height - 2}H312" stroke="currentColor"/><g fill="currentColor">${points}</g></svg>${scale}</div>`;
  });
  return figure(`<div class="kb-diagram"><div class="kb-diagram-unit" dir="auto" aria-hidden="true">${plain(unit)}</div>${rows.join('')}</div>`, caption, plain);
}

function markov(d: Record<string, unknown>, plain: Render): string | null {
  const caption = diagramLabel(d.caption, 240);
  if (!caption || !Array.isArray(d.states) || d.states.length !== 2 || !Array.isArray(d.matrix) || d.matrix.length !== 2) return null;
  const a = diagramLabel(d.states[0], 48), b = diagramLabel(d.states[1], 48);
  const fromA = numbers(d.matrix[0], 2, 2, 0, 1), fromB = numbers(d.matrix[1], 2, 2, 0, 1);
  if (!a || !b || a === b || !fromA || !fromB || [fromA, fromB].some(([p, q]) => Math.abs(p + q - 1) > 1e-6)) return null;
  const [aa, ab] = fromA, [ba, bb] = fromB;
  const description = plain(`${a} → ${a}: ${aa}; ${a} → ${b}: ${ab}; ${b} → ${a}: ${ba}; ${b} → ${b}: ${bb}`);

  const edgeLabel = (x: number, y: number, probability: number) => {
    const value = String(probability);
    return `<text x="${x}" y="${y}" font-size="${value.length > 18 ? 10 : 13}">${value}</text>`;
  };
  // Inline arrowheads avoid document-wide IDs when the same diagram is repeated.
  const svg = `<svg viewBox="0 0 320 128" role="img" aria-label="${description}">
    <g fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">
      <path d="M66 74C38 47 62 20 82 35C95 44 91 61 84 74m1-8-1 8 7-4"/>
      <path d="M66 74C38 47 62 20 82 35C95 44 91 61 84 74m1-8-1 8 7-4" transform="translate(170 0)"/>
      <path d="M91 82H229m-7-4 7 4-7 4M229 96H91m7-4-7 4 7 4"/>
      <circle cx="75" cy="89" r="17"/><circle cx="245" cy="89" r="17"/>
    </g>
    <g fill="currentColor" font-family="monospace" font-size="13" text-anchor="middle" direction="ltr">
      ${edgeLabel(75, 20, aa)}${edgeLabel(245, 20, bb)}
      ${edgeLabel(160, 68, ab)}${edgeLabel(160, 120, ba)}
      <text x="75" y="93">1</text><text x="245" y="93">2</text>
    </g>
  </svg>`;
  return figure(`<div class="kb-diagram kb-diagram-row">${svg}<div class="kb-diagram-states" dir="ltr" aria-hidden="true"><strong dir="auto">1 · ${plain(a)}</strong><strong dir="auto">2 · ${plain(b)}</strong></div></div>`, caption, plain);
}

/** The same order every time the page is drawn, and never the right one. */
export const mixed = <T>(items: T[]): number[] => {
  const order = items.map((_, i) => i).sort((a, b) => ((a * 7 + 3) % items.length) - ((b * 7 + 3) % items.length) || a - b);
  return order.every((v, i) => v === i) ? [...order.slice(1), order[0]] : order;
};

export function renderBlock(kind: string, body: string, render: Render, plain: Render): string | null {
  if ((kind === 'dots' || kind === 'markov') && body.length > 12_000) return null;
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
  if (kind === 'dots') return dots(d, plain);
  if (kind === 'markov') return markov(d, plain);
  if (kind === 'reveal')
    return text(d.q) && text(d.a) ? `<details class="tiwi-disclosure kb-block-reveal"><summary>${render(text(d.q))}</summary><p>${render(text(d.a))}</p></details>` : null;
  if (kind === 'order') {
    const steps = texts(d.steps, 3, 6);
    if (!steps) return null;
    const buttons = mixed(steps).map((i) => `<button type="button" class="tiwi-btn" data-rank="${i}">${render(steps[i])}</button>`);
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
    // Without it, a screen reader says the rank of the point
    target.setAttribute('aria-valuetext', first.parentElement!.textContent!);
  }
}
