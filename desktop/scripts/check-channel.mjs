import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { checkChannel, productionKey, verifyMac } from './release-channel.mjs';
import { newer } from '../update-mac.cjs';

const [mode, tag] = process.argv.slice(2);
assert(['before-rename', 'after-rename', 'draft'].includes(mode));
const published = await checkChannel(mode === 'before-rename' ? 'kibo' : 'tiwi');
if (mode === 'draft' || tag) {
  assert.match(tag, /^v\d+\.\d+\.\d+$/);
  assert(newer(tag.slice(1), published.slice(1)), 'Release must be newer than the public version');
}
if (mode === 'draft') {
  const gh = (...args) => execFileSync('gh', ['release', ...args, '-R', 'github.com/chouket-be/tiwi'], { timeout: 30000 });
  const draft = JSON.parse(gh('view', tag, '--json', 'tagName,isDraft,assets'));
  assert(draft.isDraft && draft.tagName === tag, 'Expected the matching unpublished draft');
  const get = name => gh('download', tag, '--pattern', name, '--output', '-');
  verifyMac(get('latest-mac.json'), get('latest-mac.json.sig').toString(), productionKey, tag, draft.assets);
  console.log(`${tag}: draft signature and both Mac archive digests OK`);
}
