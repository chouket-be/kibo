import assert from 'node:assert/strict';
import { mixed } from '../src/components/blocks';
import { renderRichHtml } from '../src/components/RichContent';

const block = (kind: string, value: unknown) => renderRichHtml('```tiwi-' + kind + '\n' + (typeof value === 'string' ? value : JSON.stringify(value)) + '\n```');

assert.match(block('flow', { caption: 'C', steps: ['a $x$', 'b'] }), /<ol class="kb-flow"><li>a <span class="katex">/);
assert.match(block('timeline', { events: [{ when: '1', what: 'a' }, { when: '2', what: 'b' }] }), /kb-timeline/);
assert.match(block('curve', { x: 't', y: 'v', points: [[1, 2], [0, 0]], slider: true }), /class="kb-slider" min="0" max="1"/);
// Opposite trends must not sound alike, and the slider says values, not ranks
const trend = (points: number[][]) => block('curve', { x: 't', y: 'v', points }).match(/role="img" aria-label="([^"]*)"/)![1];
assert.equal(trend([[1, 0.001], [0, 2]]), 't → v: (0, 2); (1, 0.001)');
assert.notEqual(trend([[0, 0], [1, 1]]), trend([[0, 1], [1, 0]]));
assert.match(block('curve', { x: 't', y: 'v', points: [[1, 2], [0, 0]], slider: true }), /aria-valuetext="t : 0 · v : 0"/);
assert.match(block('reveal', { q: 'Q', a: 'A' }), /<summary>Q<\/summary>/);
assert.match(block('order', { steps: ['a', 'b', 'c'] }), /data-rank="/);
for (let n = 3; n <= 6; n++) assert.notDeepEqual(mixed([...Array(n).keys()]), [...Array(n).keys()], `${n} steps are not shown in order`);

// What does not hold up stays text, and nothing gets through as markup
for (const bad of ['not json', { steps: ['one'] }, { steps: 'x' }, null]) assert.match(block('flow', bad), /<pre class="tiwi-code">/);
assert.match(block('curve', { points: [[0, 'a'], [1, 2]] }), /<pre class="tiwi-code">/);
const hostile = block('curve', { x: '"><script>alert(1)</script>', y: '<img src=x onerror=alert(1)>', points: [[0, 0], [1, 1]] });
assert.doesNotMatch(hostile, /<script|<img/);
assert.doesNotMatch(block('flow', { steps: ['<img src=x onerror=a()>', '[x](javascript:alert(1))'] }), /<img|href="javascript/);
assert.match(renderRichHtml('```js\nlet a\n```'), /<pre class="tiwi-code"><code class="language-js">/);

const dots = {
  caption: '<img src=x onerror=alert(1)>',
  unit: 'm/s & more',
  series: [{ label: 'A "north"', values: [-10, -10, -9.99, 0] }, { label: 'B', values: [-10, 10] }],
};
const dotHtml = block('dots', dots);
assert.doesNotMatch(dotHtml, /<img|<pre/);
assert.match(dotHtml, /role="img" aria-label="A &quot;north&quot; \(m\/s &amp; more\): -10, -10, -9\.99, 0"/);
const plotted = (html: string) => [...html.matchAll(/<svg [^>]+>.*?<\/svg>/g)].map(([svg]) =>
  [...svg.matchAll(/<circle cx="([^"]+)" cy="([^"]+)"/g)].map(([, x, y]) => [Number(x), Number(y)])
);
const [a, b] = plotted(dotHtml);
assert.deepEqual([a.length, b.length], [4, 2]);
assert.equal(a[0][0], a[1][0], 'equal values stack at the same x');
assert.equal(a[0][0], b[0][0], 'equal values align across series');
assert.equal(a[3][0], (b[0][0] + b[1][0]) / 2, 'zero is halfway across the shared scale');
assert.equal(new Set(a.slice(0, 3).map(([, y]) => y)).size, 3, 'nearby dots occupy separate lanes without jitter');
assert.ok(a[2][0] > a[1][0], 'nearby unequal values retain their own x positions');

const equalDots = block('dots', { ...dots, series: [{ label: 'A', values: Array(24).fill(7) }] });
const [[first, ...rest]] = plotted(equalDots);
assert.ok(rest.every(([x]) => x === first[0]));
const [, width, height] = equalDots.match(/viewBox="0 0 (\d+) (\d+)"/)!;
assert.equal(first[0], Number(width) / 2, 'a zero-span plot is centered');
assert.ok([first, ...rest].every(([, y]) => y >= 4 && y <= Number(height) - 4), 'a full stack stays inside the plot');
for (const bad of [
  { ...dots, unit: ' ' },
  { ...dots, unit: '\ue002' },
  { ...dots, caption: 'x'.repeat(241) },
  { ...dots, series: Array(5).fill(dots.series[0]) },
  { ...dots, series: [{ label: 'A', values: [] }] },
  { ...dots, series: [{ label: 'A', values: Array(25).fill(7) }] },
  { ...dots, series: [{ label: 'A', values: [1e10] }] },
  { ...dots, series: [{ label: 'A', values: ['1'] }] },
  { ...dots, series: [null] },
  { ...dots, unused: 'x'.repeat(12_000) },
  '{"caption":"C","unit":"m","series":[{"label":"A","values":[1e999]}]}',
]) assert.match(block('dots', bad), /<pre class="tiwi-code">/);

const markov = { caption: 'A transition matrix', states: ['A <i>', 'B & C'], matrix: [[0.1, 0.9], [0.23, 0.77]] };
const markovHtml = block('markov', markov);
assert.doesNotMatch(markovHtml, /<i>|<pre/);
assert.match(markovHtml, /role="img" aria-label="A &lt;i&gt; → A &lt;i&gt;: 0\.1; A &lt;i&gt; → B &amp; C: 0\.9; B &amp; C → A &lt;i&gt;: 0\.23; B &amp; C → B &amp; C: 0\.77"/);
for (const probability of ['0.1', '0.9', '0.23', '0.77']) assert.ok(markovHtml.includes(`>${probability}</text>`), `shows ${probability} on a visible arrow`);
const absorbing = block('markov', { ...markov, matrix: [[1, 0], [1e-12, 0.999999999999]] });
assert.ok(absorbing.includes('>0</text>') && absorbing.includes('>1e-12</text>'), 'zero and very small positive transitions stay distinct');
for (const bad of [
  { ...markov, states: ['same', ' same '] },
  { ...markov, states: ['A', 'x'.repeat(49)] },
  { ...markov, matrix: [[0.2, 0.8], [0.2, 0.7]] },
  { ...markov, matrix: [[-0.1, 1.1], [1, 0]] },
  { ...markov, matrix: [[1, 0], [1, 0, 0]] },
  { ...markov, matrix: [[1, 0], ['1', 0]] },
  '{"caption":"C","states":["A","B"],"matrix":[[1,0],[1e999,0]]}',
]) assert.match(block('markov', bad), /<pre class="tiwi-code">/);

console.log('Blocks: passed');
