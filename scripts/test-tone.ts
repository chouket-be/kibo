// The app speaks to the student as « tu », and calls the tool they chose « ton assistant » (English: "your assistant").
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { en } from '../src/i18n/en';
import { fr } from '../src/i18n/fr';

const word = (list: string) => new RegExp(`(?<!\\p{L})(?:${list})(?!\\p{L})`, 'iu');
const FORMAL = word('vous|votre|vos|vôtres?|(?:re|dé)?faites|(?:re)?dites|êtes|(?!(?:chez|assez|nez|rez)(?!\\p{L}))\\p{L}+ez');
/** « Génère » but « générer »: no French word ends in è, a consonant and -er. */
const MISSPELT = word('\\p{L}*è\\p{L}er');
const AGENT = word('agents?|IA');
/** Source files also hold code and comments: only wording shown to the student. */
const SHOWN_AGENT = /(?:votre|ton|mon|un|des?|l’|d’|your|my)\s?agents?\b|your AI\b|agent-powered|Import(?:er)? \/ Agents/i;
/** Copied to the assistant, so « tu » is the assistant there. */
const PROMPTS = ['promptSchedule', 'promptSkeleton', 'promptChapter'];
const FILES = [
  'src/utils/scheduleEngine.ts', 'src/utils/planner.ts', 'src/store/courseStore.tsx', 'src/store/useStudyStore.tsx',
  'desktop/capture.js', 'desktop/capture.html', 'desktop/main.cjs', 'desktop/preprocess.cjs', 'public/manifest.webmanifest',
];

for (const bad of ['Faites un quiz', 'Refaites tes erreurs', 'Reposez-vous', 'Fêtez la fin', 'Vous êtes prêt', 'votre note']) assert.match(bad, FORMAL);
for (const good of ['chez toi', 'Assez dormi', 'Fais un quiz', 'Note ta journée']) assert.doesNotMatch(good, FORMAL);

const faults: string[] = [];
let read = 0;
function check(texts: object, lang: 'fr' | 'en', prefix = '') {
  for (const [key, value] of Object.entries(texts)) {
    if (PROMPTS.includes(key)) continue;
    if (typeof value !== 'string') check(value as object, lang, `${prefix}${key}.`);
    else {
      read++;
      if (AGENT.test(value) || (lang === 'fr' && (FORMAL.test(value) || MISSPELT.test(value)))) faults.push(`${lang} ${prefix}${key}: ${value}`);
    }
  }
}
check(fr, 'fr');
check(en, 'en');
for (const file of FILES) {
  readFileSync(new URL(`../${file}`, import.meta.url), 'utf8').split('\n').forEach((line, i) => {
    if (/^\s*(?:\/\/|\/?\*)/.test(line)) return;
    if (FORMAL.test(line) || SHOWN_AGENT.test(line)) faults.push(`${file}:${i + 1}: ${line.trim()}`);
  });
}

assert.deepEqual(faults, [], `${faults.length} text(s) to correct:\n${faults.join('\n')}`);
console.log(`PASS tone (${read} texts and ${FILES.length} source files)`);
