import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { COURSES } from '../src/data';
import { GoogleDocuments } from '../src/engine/GoogleDocuments';
import { currentWritingFailures } from '../src/engine/News';
import { CoverageDetails, WritingFailures } from '../src/engine/PreparationDetails';
import type { Preparing } from '../src/engine/setup';

const reread = () => {};

test('two failed chapters show their errors and a manual retry', () => {
  const errors = [
    { courseId: 'c1', chapterId: 'ch01', title: 'Geometry', message: 'Writer offline' },
    { courseId: 'c1', chapterId: 'ch02', title: 'Arithmetic', message: 'Incomplete response' },
  ];
  const html = renderToStaticMarkup(createElement(WritingFailures, { errors, running: false, reread }));
  assert.match(html, /<li><strong>Geometry<\/strong> — Writer offline<\/li>/);
  assert.match(html, /<li><strong>Arithmetic<\/strong> — Incomplete response<\/li>/);
  assert.match(html, /<button[^>]*><svg[\s\S]*Retry writing/);
  assert.doesNotMatch(html, / disabled/);
});

test('handwritten replacements disappear from writing failures without hiding course-wide errors', () => {
  const chapter = { ...COURSES[0].chapters[0], handWritten: true };
  const replaced = { courseId: chapter.courseId, chapterId: chapter.id, title: 'Replaced chapter', message: 'Old error' };
  const other = { courseId: 'other', chapterId: chapter.id, title: 'Pending chapter', message: 'Retry needed' };
  const whole = { courseId: chapter.courseId, title: 'Whole course', message: 'No usable documents' };
  const getChapter = (courseId: string, chapterId: string) => courseId === chapter.courseId && chapterId === chapter.id ? chapter : undefined;
  const render = (errors: Preparing['errors']) =>
    renderToStaticMarkup(createElement(WritingFailures, { errors: currentWritingFailures(errors, getChapter), running: false, reread }));
  const html = render([replaced, other, whole]);
  assert.doesNotMatch(html, /Replaced chapter|Old error/);
  assert.match(html, /Pending chapter.*Retry needed/);
  assert.match(html, /Whole course.*No usable documents/);
  assert.equal(render([replaced]), '');
});

test('the last successful Google fetch and refresh remain visible without pending shortcuts', () => {
  const lastFetchedAt = '2027-01-01T10:00:00.000Z';
  const html = renderToStaticMarkup(createElement(GoogleDocuments, { courses: [{ courseId: 'c1', title: 'Maths', count: 0, lastFetchedAt }], reread }));
  assert.match(html, /<time dateTime="2027-01-01T10:00:00\.000Z">Last successful fetch: /i);
  assert.match(html, /<button[^>]*>Refresh Google Docs<\/button>/);
  assert.doesNotMatch(html, /Open Google| disabled/);
});

test('an omitted source is not presented as transmitted', () => {
  const rows = [{ courseId: 'c1', course: 'Maths', chapterId: 'ch01', title: 'Graphs', coverage: {
    attempted: ['a', 'b'],
    files: [{ id: 'a', name: 'first.pdf', status: 'partial' as const, reason: 'budget' as const }, { id: 'b', name: 'last.pdf', status: 'planned' as const, reason: 'budget' as const }],
    warnings: [],
  } }];
  const html = renderToStaticMarkup(createElement(CoverageDetails, { rows }));
  assert.match(html, /first\.pdf[^<]*Partially sent/);
  assert.match(html, /last\.pdf[^<]*Planned, not sent/);
  assert.match(html, /not what the chapter used correctly/);
  assert.match(html, /Maths · Graphs/);
  // On the course's own page its name is already the title
  const own = renderToStaticMarkup(createElement(CoverageDetails, { rows, courseId: 'c1' }));
  assert.match(own, /Graphs/);
  assert.doesNotMatch(own, /Maths/);
});
