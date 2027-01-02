import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { test } from 'node:test';
import { createElement, type ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { CommandPalette } from '../src/components/CommandPalette';
import { Sidebar } from '../src/components/Sidebar';
import { Answer } from '../src/exercises/Answer';
import { I18nProvider, LANG_STORAGE_KEY } from '../src/i18n';
import { CourseContext, CourseProvider, useCourseCatalog } from '../src/store/courseStore';
import { StudyProvider } from '../src/store/useStudyStore';
import type { Chapter, CourseMeta, QuizQuestion } from '../src/types/course';
import { examInProgress } from '../src/utils/examInProgress';

// Load the exam after installing the SSR hook for Vite's activity stylesheets.
const renderer = registerHooks({
  load(url, context, next) {
    return new URL(url).pathname.endsWith('.css') ? { format: 'module', source: 'export default "";', shortCircuit: true } : next(url, context);
  },
});
const { MockExamView } = await import('../src/views/MockExamView').finally(() => renderer.deregister());

const question: QuizQuestion = { id: 'q1', type: 'tf', q: 'A final question', answer: true, explain: 'A correction' };
const chapter: Chapter = {
  id: 'intro', courseId: 'math', num: 1, title: 'Introduction', sources: [], summary: '', sections: [],
  exercises: [{ id: 'e1', title: 'Find $\\frac{1}{S}$', source: '', difficulty: 'easy', statement: '', hints: [], solution: '' }],
  quiz: [question], glossary: [{ id: 'g1', term: '[Memory stability](/elsewhere) ($S$)', def: 'A measure of recall' }],
  flashcards: [{ id: 'f1', q: 'What does $S$ measure?', a: 'Stability' }],
};
const course: CourseMeta = {
  id: 'math', code: 'MAT', title: 'Maths', shortTitle: 'Maths', professor: '', colorVar: '', softColorVar: '',
  chapters: [chapter, { ...chapter, id: 'practice', num: 2, title: 'Applications' }],
  professorAdviceMarkdown: '', plannedChapters: [],
  exam: { dateIso: '2027-01-08T00:15:00+14:00', dateLabel: 'ven. 8 janvier', timeLabel: '', durationLabel: '', format: 'Written', room: '', conditions: '', weightSummary: '' },
};

function Catalog({ children }: { children: ReactElement }) {
  return createElement(CourseContext.Provider, { value: { ...useCourseCatalog(), courses: [course] } }, children);
}

function render(ui: ReactElement, { lang = 'en', platform = 'Linux x86_64', activeExam = false } = {}) {
  const values = new Map<string, string>([[LANG_STORAGE_KEY, lang]]);
  const localStorage = {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => void values.set(key, value),
    removeItem: (key: string) => void values.delete(key),
  };
  if (activeExam) examInProgress('quiz', course.id, localStorage).save({
    items: [{ chapterId: chapter.id, chapterTitle: chapter.title, chapterNum: chapter.num, question }],
    mcqAnswers: {}, tfAnswers: {}, shortDrafts: {}, endsAt: 0, useTimer: false,
  });
  const globals = { localStorage, navigator: { platform }, window: {} };
  const originals = Object.keys(globals).map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)] as const);
  try {
    for (const [key, value] of Object.entries(globals)) Object.defineProperty(globalThis, key, { configurable: true, value });
    return renderToStaticMarkup(createElement(I18nProvider, null, createElement(CourseProvider, {
      children: createElement(Catalog, { children: createElement(StudyProvider, { children: ui }) }),
    })));
  } finally {
    for (const [key, descriptor] of originals) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
    }
  }
}

const palette = () => render(createElement(CommandPalette, { open: true, onClose: () => {} }));

test('identical glossary entries name their own chapter in their result row', () => {
  const glossaryRows = (palette().match(/<button[^>]*>.*?<\/button>/g) ?? []).filter((row) => row.includes('Memory stability'));
  assert.equal(glossaryRows.length, 2);
  assert.match(glossaryRows[0], /MAT · Ch 1: Introduction/);
  assert.match(glossaryRows[1], /MAT · Ch 2: Applications/);
});

test('a search result renders its equation without nesting an author link in its button', () => {
  const rows = palette().match(/<button[^>]*>.*?<\/button>/g) ?? [];
  for (const title of ['Memory stability', 'What does', 'Find']) {
    const row = rows.find((item) => item.includes(title))!;
    assert.match(row, /class="katex"/);
    assert.doesNotMatch(row, /\$S\$|<a[ >]/);
  }
});

test('an imported exam date follows the app language and keeps the original calendar day', () => {
  const view = createElement(CommandPalette, { open: true, onClose: () => {} });
  const english = render(view);
  assert.match(english, /Fri,? 8 January 2027/);
  assert.doesNotMatch(english, /janvier/);
  assert.match(render(view, { lang: 'fr' }), /ven\.,? 8 janvier 2027/);
});

test('each desktop shows the search shortcut for its keyboard', () => {
  const sidebar = createElement(Sidebar, { route: { name: 'hub' }, onOpenSearch: () => {} });
  assert.match(render(sidebar), /<kbd[^>]*>Ctrl\+K<\/kbd>/);
  assert.match(render(sidebar, { platform: 'Win32' }), /<kbd[^>]*>Ctrl\+K<\/kbd>/);
  assert.match(render(sidebar, { platform: 'MacIntel' }), /<kbd[^>]*>⌘K<\/kbd>/);
});

test('an active mock exam offers submission after the last question', () => {
  const html = render(createElement(MockExamView, { course }), { activeExam: true });
  assert.match(html.split('A final question')[1], /<button[^>]*>Submit exam<\/button>/);
});

test('a marking failure appears by the answer and its retry action', () => {
  const html = render(createElement(Answer, {
    busy: false, action: 'Mark', onSubmit: () => {}, submitError: 'The correction is incomplete.',
    draft: { typed: 'My answer', pageIds: [], read: {} },
  }));
  assert.match(html, /My answer<\/textarea>.*role="alert">The correction is incomplete\..*<button(?![^>]*disabled)[^>]*>Mark<\/button>/);
});
