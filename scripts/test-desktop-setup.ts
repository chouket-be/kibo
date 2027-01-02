import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { test } from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { NO_ENGINE, type Engine } from '../src/engine/client';
import { I18nProvider } from '../src/i18n';
import { SAMPLE } from '../src/store/catalog';
import { CourseContext, type CourseCatalogValue } from '../src/store/courseStore';
import { StudyProvider } from '../src/store/useStudyStore';

// Install the test loader before App: Node cannot load Vite's CSS or subscribe to live exercise state in SSR.
const exerciseState = new URL('../src/assistant/screen.ts', import.meta.url).href;
const renderer = registerHooks({
  load(url, context, next) {
    if (new URL(url).pathname.endsWith('.css')) return { format: 'module', source: 'export default "";', shortCircuit: true };
    if (url === exerciseState) return { format: 'module', source: 'export const useOnScreen = () => ({}), setOnScreen = () => {};', shortCircuit: true };
    return next(url, context);
  },
});
const { App } = await import('../src/App').finally(() => renderer.deregister());

function setup(desktop: boolean, lang: 'en' | 'fr', engine: Engine = NO_ENGINE) {
  const location = new URL(`http://localhost/?lang=${lang}#/start`);
  const previous = ['window', 'localStorage', 'location'].map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)] as const);
  const context = {
    engine, courses: [], ownCourses: [], isSample: false, isLoaded: true, isCustom: false,
    termConfig: SAMPLE.term, workspaceStatus: 'ok', workspaceErrors: [],
  } as unknown as CourseCatalogValue;
  Object.defineProperties(globalThis, {
    window: { configurable: true, value: { location, atelierInstaller: desktop ? {} : undefined } },
    localStorage: { configurable: true, value: { getItem: () => null } },
    location: { configurable: true, value: location },
  });
  try {
    return renderToStaticMarkup(createElement(I18nProvider, null,
      createElement(CourseContext.Provider, { value: context }, createElement(StudyProvider, { children: createElement(App) }))));
  } finally {
    for (const [key, descriptor] of previous) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
    }
  }
}

test('desktop setup after an engine stop offers restart guidance and keeps a way to study', () => {
  const en = setup(true, 'en');
  assert.match(en, /assistant engine has stopped/i);
  assert.match(en, /quit Tiwi.*reopen/i);
  assert.match(en, /href="#\/">Continue without an assistant<\/a>/);
  assert.doesNotMatch(en, /Download it/);

  const fr = setup(true, 'fr');
  assert.match(fr, /moteur de ton assistant s’est arrêté/i);
  assert.match(fr, /quitte Tiwi.*rouvre/i);
  assert.match(fr, /href="#\/">Continuer sans assistant<\/a>/);
  assert.doesNotMatch(fr, /La télécharger/);
});

test('browser setup can still suggest the download; a starting desktop engine is not an outage', () => {
  assert.match(setup(false, 'en'), /Download it/);
  const starting = setup(true, 'en', { ...NO_ENGINE, known: false });
  assert.match(starting, /Opening your courses/);
  assert.doesNotMatch(starting, /has stopped|Download it/);
});
