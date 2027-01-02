// Release notes travel with the pull requests: one file each in notes/, gathered when a version is made (AGENTS.md).
//   git diff --name-status <base> HEAD | node scripts/notes.mjs check
//   node scripts/notes.mjs assemble vX.Y.Z
import { readdirSync, readFileSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

/** What a student runs: a change there is something to tell them, or to say it is not. */
const APP = /^(src|public|sprint\/server|desktop(?!\/scripts\/|\/package))\//;
/** The update window wants two lines at least. */
const FILL = [['Corrections et petites améliorations.', 'Fixes and small improvements.'], ['Ta progression reste en place.', 'Your progress stays as it is.']];

function parse(text) {
  const note = JSON.parse(text);
  if (typeof note.none === 'string' && note.none.trim()) return note;
  for (const key of ['fr', 'en']) {
    const line = note[key];
    if (typeof line !== 'string' || !line.trim() || line.length > 120 || /[\p{Cc}\p{Zl}\p{Zp}]/u.test(line)) {
      throw new Error(`« ${key} » : une phrase de 120 caractères au plus`);
    }
  }
  if (/\bIA\b|\bAI\b|\bagents?\b/.test(`${note.fr} ${note.en} ${note.page ?? ''}`)) throw new Error('on dit « assistant », jamais « agent » ni « IA »');
  return note;
}

/** Why a pull request cannot be merged as it is; empty when its note is in order. */
export function refusal(changes, load = (path) => readFileSync(path, 'utf8')) {
  const files = changes.split('\n').filter(Boolean).map((line) => line.split('\t'));
  const notes = files.filter(([status]) => status !== 'D').map((f) => f.at(-1)).filter((path) => /^notes\/[^/]+\.json$/.test(path));
  for (const path of notes) {
    try {
      parse(load(path));
    } catch (e) {
      return `${path} : ${e.message}`;
    }
  }
  if (notes.length || !files.some((f) => APP.test(f.at(-1)))) return '';
  return 'Cette PR change l’application : ajoute notes/<nom>.json (voir AGENTS.md).';
}

const escape = (text) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** Turns the waiting notes into the section and the update summary of `version`, and takes them away. */
export function assemble(root, version) {
  const dir = join(root, 'notes');
  const names = readdirSync(dir).filter((name) => name.endsWith('.json')).sort();
  const seen = names.map((name) => parse(readFileSync(join(dir, name), 'utf8'))).filter((note) => !note.none);
  const items = (seen.length ? seen.map((n) => n.page ?? n.fr) : [FILL[0][0]]).map((line) => `          <li>${escape(line)}</li>\n`).join('');

  const page = join(root, 'landing/nouveautes.html');
  let html = readFileSync(page, 'utf8');
  const there = html.indexOf(`<section id="${version}">`);
  if (there >= 0) {
    const end = html.lastIndexOf('\n', html.indexOf('</ul>', there)) + 1;
    if (seen.length) html = html.slice(0, end) + items + html.slice(end);
  } else {
    const first = html.indexOf('<section id="');
    if (first < 0) throw new Error('landing/nouveautes.html : aucune version à précéder');
    html = `${html.slice(0, first)}<section id="${version}">\n        <h2>Version ${version.slice(1)}</h2>\n        <ul>\n${items}        </ul>\n      </section>\n      ${html.slice(first)}`;
  }
  writeFileSync(page, html);

  const summary = join(root, `landing/updates/${version}.json`);
  if (!existsSync(summary)) {
    const lines = seen.slice(0, 3).map((n) => [n.fr, n.en]);
    for (const fill of FILL) if (lines.length < 2) lines.push(fill);
    writeFileSync(summary, `${JSON.stringify({ fr: lines.map((l) => l[0]), en: lines.map((l) => l[1]) }, null, 2)}\n`);
  }
  for (const name of names) rmSync(join(dir, name));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [mode, version] = process.argv.slice(2);
  if (mode === 'check') {
    const why = refusal(readFileSync(0, 'utf8'));
    if (why) {
      console.error(why);
      process.exit(1);
    }
  } else if (mode === 'assemble' && /^v\d+\.\d+\.\d+$/.test(version)) {
    assemble(process.cwd(), version);
  } else {
    console.error('Usage : node scripts/notes.mjs check | assemble vX.Y.Z');
    process.exit(2);
  }
}
