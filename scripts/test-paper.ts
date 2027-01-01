import assert from 'node:assert/strict';
import { fr } from '../src/i18n/fr';
import { type PaperChapter, printDocument } from '../src/utils/printDocument';

const fence = (kind: string, value: unknown) => '```tiwi-' + kind + '\n' + JSON.stringify(value) + '\n```';

const chapter = (over: Partial<PaperChapter> = {}): PaperChapter => ({
  kicker: 'RES101 · Chapitre 01',
  title: 'Suivre un paquet',
  lead: 'Choisir une route.',
  sections: [{
    title: 'Quelle sortie ?',
    markdown: [
      'Le routeur choisit, avec $2^n$ adresses.',
      fence('reveal', { q: 'Pourquoi R2 ?', a: 'PREFIXE_LE_PLUS_LONG' }),
      fence('order', { q: 'Le TTL', steps: ['lire', 'retirer', 'transmettre'] }),
      fence('curve', { x: 't', y: 'v', points: [[0, 0], [1, 1]], slider: true }),
      fence('dots', { caption: 'Latences', unit: 'ms', series: [{ label: 'A', values: [5, 5, 10] }] }),
      fence('markov', { caption: 'Transitions', states: ['Q', 'B'], matrix: [[0.8, 0.2], [0.4, 0.6]] }),
      '*Source : Cours 4.pdf, p. 6*',
    ].join('\n\n'),
    keyPoints: ['Le préfixe le plus long.'],
  }],
  exercises: [{ statement: 'Où envoie R1 ?', solution: 'VERS_R4' }],
  quiz: [
    { id: 'q1', type: 'mcq', q: 'Un /0 ?', options: ['rien', 'tout'], answer: 1, explain: 'AUCUN_BIT' },
    { id: 'q2', type: 'tf', q: 'Le TTL monte.', answer: false, explain: 'IL_DESCEND' },
    { id: 'q3', type: 'short', q: 'Qui jette ?', answer: 'LE_ROUTEUR', explain: '' },
  ],
  ...over,
});

const html = printDocument([chapter()], 'fr', fr.paper);
const legacy = printDocument([chapter({ sections: [{ markdown: fence('reveal', { q: 'R2 ?', a: 'OLD_ANSWER' }).replace('tiwi-', 'kibo-') }] })], 'fr', fr.paper);
assert.match(legacy, /kb-paper-answers[\s\S]*OLD_ANSWER/);
assert.doesNotMatch(legacy, /kibo-reveal/);
// What the screen draws as a block is a block on paper too, whatever the spaces and line ends
const reveal = fence('reveal', { q: 'Q ?', a: 'LOOSE_ANSWER' });
for (const loose of [
  reveal.replace(/\n/g, '\r\n'),
  reveal.replace(/\n/g, '\r'),
  reveal + '  \t',
  reveal.replace('reveal\n', 'reveal \n'),
  reveal.replace(/```/g, '~~~'),
  '- item\n\n' + reveal.replace(/^/gm, '  '),
  ':::note\n' + reveal + ' \n:::',
]) {
  const page = printDocument([chapter({ sections: [{ markdown: loose }], exercises: [], quiz: [] })], 'fr', fr.paper);
  const at = page.indexOf('class="kb-paper-answers"');
  assert.ok(at > 0 && page.indexOf('LOOSE_ANSWER') > at && !page.slice(0, at).includes('LOOSE_ANSWER'), JSON.stringify(loose));
  assert.doesNotMatch(page, /<details|language-tiwi/, JSON.stringify(loose));
}
const solved = printDocument([chapter({ sections: [], quiz: [], exercises: [{ statement: 'S', solution: reveal }] })], 'fr', fr.paper);
assert.doesNotMatch(solved, /<details/, 'a block inside a solution is not left closed');
assert.match(solved, /LOOSE_ANSWER/);

const cut = html.indexOf('class="kb-paper-answers"');
assert.ok(cut > 0, 'answers have their own part');
const [body, answers] = [html.slice(0, cut), html.slice(cut)];

assert.match(body, /Suivre un paquet/);
assert.match(body, /class="katex"/, 'formulas are drawn');
assert.match(body, /Source : Cours 4\.pdf, p\. 6/);
assert.match(body, /Le préfixe le plus long\./);
assert.match(body, /Pourquoi R2 \?/);
assert.match(body, /☐ /, 'an ordering has boxes to fill');
assert.ok(body.indexOf('☐ lire') > body.indexOf('☐ retirer') || body.indexOf('☐ lire') > body.indexOf('☐ transmettre'), 'steps are shuffled');
assert.match(body, /<svg viewBox/);
assert.match(body, /Latences/);
assert.match(body, /Transitions/);
assert.doesNotMatch(body, /language-tiwi-|\"matrix\"|\"values\"/);
assert.doesNotMatch(html, /<button|<input|<details|loading="lazy"/, 'nothing to touch on paper');

for (const hidden of ['PREFIXE_LE_PLUS_LONG', 'VERS_R4', 'AUCUN_BIT', 'IL_DESCEND', 'LE_ROUTEUR']) {
  assert.ok(!body.includes(hidden), `${hidden} is not given with the question`);
  assert.ok(answers.includes(hidden), `${hidden} is at the end`);
}
assert.match(answers, /lire.*retirer.*transmettre/s, 'the right order');
assert.match(answers, /B\. .*tout/s);
assert.match(answers, /Faux/);

// A whole course: one set of answers at the very end, numbered through
const two = printDocument([chapter(), chapter({ title: 'Deuxième' })], 'fr', fr.paper, { formulas: '$E = mc^2$' });
assert.equal(two.split('class="kb-paper-answers"').length, 2);
assert.ok(two.indexOf('Deuxième') < two.indexOf('class="kb-paper-answers"'));
assert.match(two, /Exercice 2/);
assert.match(two, /Formulaire/);

// A summary: text alone, nothing to answer, and hostile titles stay text
const bare = printDocument([{ kicker: '', title: '<img src=x onerror=a()>', sections: [{ markdown: 'Un résumé.' }] }], 'fr', fr.paper);
assert.doesNotMatch(bare, /kb-paper-answers|<img/);
console.log('Paper: passed');
