import assert from 'node:assert/strict';
import { mixed } from '../src/components/blocks';
import { renderRichHtml } from '../src/components/RichContent';

const block = (kind: string, value: unknown) => renderRichHtml('```tiwi-' + kind + '\n' + (typeof value === 'string' ? value : JSON.stringify(value)) + '\n```');

assert.match(block('flow', { caption: 'C', steps: ['a $x$', 'b'] }), /<ol class="kb-flow"><li>a <span class="katex">/);
assert.match(block('timeline', { events: [{ when: '1', what: 'a' }, { when: '2', what: 'b' }] }), /kb-timeline/);
assert.match(block('curve', { x: 't', y: 'v', points: [[1, 2], [0, 0]], slider: true }), /class="kb-slider" min="0" max="1"/);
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
console.log('Blocks: passed');
