import assert from 'node:assert/strict';
import { frameSandbox } from '../src/utils/frameSandbox';

// Without scripts, the app may read the page to give the frame its height
assert.equal(frameSandbox('<html><body><svg/><p>on = 1</p></body></html>'), 'allow-same-origin');
// With scripts, never both: the page would reach the app
assert.equal(frameSandbox('<html><body><script>x()</script></body></html>'), 'allow-scripts');
assert.equal(frameSandbox('<button onclick="x()">Go</button>'), 'allow-scripts');
assert.equal(frameSandbox('<a href="javascript:x()">Go</a>'), 'allow-scripts');
assert.equal(frameSandbox(null), 'allow-scripts');
console.log('  ✓ simulator frame');
