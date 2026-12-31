import assert from 'node:assert/strict';
import { prepareHref } from '../src/utils/prepareHref';

const course = { id: 'thermo', plannedChapters: [{ id: 'ch01' }, { id: 'ch02' }] };

// In the browser, the chapter page is where the assistant's answer is pasted: the button must lead there
assert.equal(prepareHref(course, true), '#/course/thermo/ch01/study');
assert.equal(prepareHref({ ...course, plannedChapters: [] }, true), '#/import');
assert.equal(prepareHref(course, false), '#/import');
console.log('  ✓ prepare link');
