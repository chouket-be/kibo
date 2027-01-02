import assert from 'node:assert/strict';
import { installStorage } from './fake-storage';

installStorage();
const page = new EventTarget();
Object.defineProperty(globalThis, 'window', { configurable: true, value: page });
// Dynamic: the module listens to the window as it loads, and a static import would load before the one above exists
const { lessonShown, placeKey, placeToRestore } = await import('../src/utils/readingPlace');

const key = placeKey('algo', 'ch01');
localStorage.setItem(key, JSON.stringify(['s2', 0.4]));

// A reload: the address still names the section the student was reading
assert.deepEqual(placeToRestore(key, 's2'), ['s2', 0.4]);
assert.deepEqual(placeToRestore(key, undefined), ['s2', 0.4]);

// A link followed to a section goes to that section
page.dispatchEvent(new Event('hashchange'));
assert.equal(placeToRestore(key, 's2'), null);
assert.deepEqual(placeToRestore(key, undefined), ['s2', 0.4]);

// Only the first lesson of the page comes back to a place
lessonShown();
assert.equal(placeToRestore(key, undefined), null);

console.log('reading place: passed');
