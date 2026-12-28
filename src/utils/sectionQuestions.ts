import { Chapter, QuizQuestion } from '../types/course';

const STOP = new Set('the and for with that this from are what which when have has not does its into than then they each only you your can will one two more most true false statement about between because how why all any also but use used using was were their there these those would'.split(' '));
const words = (s: string) => (s.toLowerCase().match(/[a-z][a-z0-9-]{2,}/g) ?? []).filter((w) => !STOP.has(w)).map((w) => w.replace(/s$/, ''));
const textOf = (q: QuizQuestion) => [q.q, q.explain, q.type === 'mcq' ? q.options.join(' ') : q.type === 'short' ? q.answer : ''].join(' ');

const cache = new WeakMap<Chapter, Record<string, QuizQuestion[]>>();

/** The questions of the quiz about each section, best match first (words in common, rare words count more). */
export function questionsBySection(ch: Chapter): Record<string, QuizQuestion[]> {
  const known = cache.get(ch);
  if (known) return known;
  const bags = ch.sections.map((s) => {
    const bag = new Map<string, number>();
    for (const w of words(`${`${s.title} `.repeat(4)}${s.markdown} ${(s.keyPoints ?? []).join(' ')}`)) bag.set(w, (bag.get(w) ?? 0) + 1);
    return bag;
  });
  const idf = (w: string) => Math.log((bags.length + 0.5) / (bags.filter((b) => b.has(w)).length || bags.length));
  const found = ch.sections.map(() => [] as { q: QuizQuestion; score: number }[]);
  for (const q of ch.quiz) {
    const own = [...new Set(words(textOf(q)))];
    const scores = bags.map((b) => {
      const size = [...b.values()].reduce((a, n) => a + n, 0);
      return own.reduce((a, w) => a + (b.has(w) ? idf(w) * (1 + Math.log(b.get(w)!)) : 0), 0) / Math.pow(size || 1, 0.25);
    });
    const best = scores.indexOf(Math.max(...scores));
    if (scores[best] > 0) found[best].push({ q, score: scores[best] });
  }
  const out = Object.fromEntries(ch.sections.map((s, i) => [s.id, found[i].sort((a, b) => b.score - a.score).map((x) => x.q)]));
  cache.set(ch, out);
  return out;
}
