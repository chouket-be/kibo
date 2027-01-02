import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createElement, type ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { NO_ENGINE } from '../src/engine/client';
import { I18nProvider } from '../src/i18n';
import { fr } from '../src/i18n/fr';
import { SAMPLE } from '../src/store/catalog';
import { CourseContext, CourseProvider, useCourseCatalog } from '../src/store/courseStore';
import { StudyProvider } from '../src/store/useStudyStore';
import { markMessage, readMark } from '../src/utils/assistantMessages';
import { importDiagnosticMessage, validateAssistantImport } from '../src/utils/importValidation';
import { ImportView } from '../src/views/ImportView';
import { ProfileView } from '../src/views/ProfileView';
import { WebStart } from '../src/web/WebStart';

function render(ui: ReactElement, { path = '/app/', desktop = false, connected = false, commute = 30 } = {}) {
  const location = new URL(path, 'https://tiwi.chouket.be');
  const globals = { location, window: { location, matchMedia: () => ({ matches: false }), atelierInstaller: desktop ? {} : undefined }, localStorage: {
    getItem: (key: string) => key === 'tiwi-lang' ? 'en' : null,
  } };
  const previous = Object.keys(globals).map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)] as const);
  function Context() {
    const catalog = useCourseCatalog();
    const term = SAMPLE.term;
    return createElement(CourseContext.Provider, { value: {
      ...catalog, isSample: true, engine: { ...NO_ENGINE, present: desktop, connected },
      termConfig: { ...term, personalSchedule: { ...term.personalSchedule!, commuteMin: commute } },
    } }, createElement(StudyProvider, { children: ui }));
  }
  try {
    for (const [key, value] of Object.entries(globals)) Object.defineProperty(globalThis, key, { configurable: true, value });
    return renderToStaticMarkup(createElement(I18nProvider, null, createElement(CourseProvider, { children: createElement(Context) })));
  } finally {
    for (const [key, descriptor] of previous) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
    }
  }
}

test('opening the French site’s app link uses French and offers switching to English immediately', () => {
  const html = render(createElement(WebStart), { path: '/app/?lang=fr' });
  assert.match(html, /Par où veux-tu commencer/);
  assert.match(html, /<button[^>]*lang="en"[^>]*>English<\/button>/);
  assert.match(html, /id="sample-hint"[^>]*>[^<]*en anglais/);
});

test('profile settings name the destination language rather than the current one', () => {
  for (const [locale, next, label] of [['fr', 'en', 'English'], ['en', 'fr', 'Français']] as const) {
    const html = render(createElement(ProfileView), { path: `/app/?lang=${locale}#/profile?restore` });
    assert.match(html, new RegExp(`<button[^>]*lang="${next}"[^>]*>${label}</button>`));
  }
});

test('the calendar restoration destination lets a browser user select an actual .ics file', () => {
  const html = render(createElement(ImportView), { path: '/app/#/import?calendars' });
  assert.match(html, /<input[^>]*type="file"[^>]*accept="text\/calendar,\.ics"/);
  assert.doesNotMatch(html, /Claude|ChatGPT|Gemini/);
});

test('manual desktop import starts with file import and a way to create a course', () => {
  for (const [path, connected] of [['/#/import', false], ['/#/import?manual', true]] as const) {
    const html = render(createElement(ImportView), { path, desktop: true, connected });
    const advanced = html.indexOf('<details');
    assert.ok(advanced > 0);
    assert.match(html.slice(0, advanced), /accept="application\/json,\.json,text\/calendar,\.ics,\.txt"/);
    assert.match(html.slice(0, advanced), /href="#\/add-course"/);
  }
});

test('an out-of-range commute is explained by the calendar field, not silently clamped', () => {
  for (const commute of [-15, 241]) {
    const html = render(createElement(ImportView), { path: '/app/#/import?calendars', commute });
    assert.match(html, /aria-invalid="true"/);
    assert.match(html, /0 and 240/);
  }
});

test('malformed text and a course file with no courses give different localized guidance', () => {
  for (const [raw, diagnosis] of [['{broken', /format JSON/], ['{"kind":"term-bundle","courses":[]}', /aucun cours/]] as const) {
    const result = validateAssistantImport(raw);
    assert.ok(!result.ok);
    assert.match(importDiagnosticMessage(result, fr) ?? '', diagnosis);
    assert.match(result.errors[0], /Invalid JSON syntax|non-empty/, 'technical details remain available to copy');
  }
});

test('pasting Tiwi’s marking request still explains how to recover in French', () => {
  const request = markMessage({ statement: '2 + 2?', solution: '4' }, '4', 'fr');
  const result = readMark(request);
  assert.ok('error' in result);
  assert.match(importDiagnosticMessage({ errors: [result.error] }, fr) ?? '', /Tu as collé la demande de Tiwi/);
});
