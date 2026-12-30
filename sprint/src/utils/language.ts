/** The language of a course, from its name. Null when the name gives no sign: nothing is guessed. */
import type { ExamSetup, Lang } from '../types/setup';

const SIGNS: Record<Lang, RegExp[]> = {
  en: [
    /\b(and|of|the|to|for|with)\b/,
    /\b(computing|computer|systems?|engineering|programming|software|networks?|databases?|learning|languages|security|design|science|management|analysis|theory|law)\b/,
  ],
  fr: [
    /[àâçéèêëîïôûù]/,
    /\b(de|des|du|la|le|les|et|aux?|en)\b|\b[dl]['’]/,
    /\b(droit|chimie|physique|gestion|informatique|analyse|histoire|calcul|organique|statistique|biologie|anatomie|philosophie|sociologie|psychologie|projet)\b/,
  ],
  nl: [
    /\b(van|het|een|voor|tot)\b/,
    /(kunde|heid)\b|\b(recht|inleiding|organische|wiskunde|beheer|geschiedenis)\b/,
  ],
};

export function languageOf(title: string): Lang | null {
  const text = title.toLowerCase();
  const scores = (Object.keys(SIGNS) as Lang[]).map((lang) => ({ lang, score: SIGNS[lang].filter((s) => s.test(text)).length }));
  const [first, second] = scores.sort((a, b) => b.score - a.score);
  return first.score > second.score ? first.lang : null;
}

export function withLanguage(card: ExamSetup): ExamSetup {
  const found = card.languageChosen ? null : languageOf(card.title);
  return found && found !== card.language ? { ...card, language: found } : card;
}
