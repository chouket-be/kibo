const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { studyCopy } = require('../app-dist.cjs');

/** A study folder with a built copy of the app, beside the template this version ships. */
function folder({ bundle = true, built = true, own } = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'kibo-dist-'));
  const write = (file) => {
    fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
    fs.writeFileSync(path.join(root, file), 'x');
  };
  for (const file of ['src/simulators/registry.tsx', 'src/figures/index.ts', 'public/icon.png']) {
    write(`template/${file}`);
    write(`study/${file}`);
  }
  if (bundle) write('study/workspace-bundle.json');
  if (built) write('study/dist/index.html');
  if (own) write(`study/${own}`);
  return { study: path.join(root, 'study'), template: path.join(root, 'template'), root };
}
const chosen = (options) => {
  const { study, template, root } = folder(options);
  const got = studyCopy(study, template);
  fs.rmSync(root, { recursive: true, force: true });
  return got && path.relative(study, got);
};

test('an old copy that holds nothing of its own does not hide the updated app', () => {
  assert.equal(chosen(), null);
});

test('courses that exist only in the built copy stay on screen', () => {
  assert.equal(chosen({ bundle: false }), 'dist');
});

test('a simulator, a figure or a picture added to the folder keeps the built copy', () => {
  for (const own of ['src/simulators/maths/limit.tsx', 'src/figures/maths.ts', 'public/figures/heart.svg'])
    assert.equal(chosen({ own }), 'dist', own);
});

test('a folder never built has no copy to show', () => {
  assert.equal(chosen({ bundle: false, built: false }), null);
});
