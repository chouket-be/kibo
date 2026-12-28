import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { copyKiboPackage } from '../../scripts/kibo-package.mjs';

const scriptDir = dirname(fileURLToPath(import.meta.url));
const rootDir = resolve(scriptDir, '../..');
const resourcesDir = resolve(scriptDir, '../resources');
const appDistDir = join(resourcesDir, 'app-dist');
const templateDir = join(resourcesDir, 'template');

const TEMPLATE_ENTRIES = [
  'src',
  'functions',
  'public',
  'scripts',
  'skills',
  'index.html',
  'package.json',
  'package-lock.json',
  'tsconfig.json',
  'tsconfig.functions.json',
  'vite.config.ts',
  'wrangler.toml.example',
  'LICENSE',
  'SCHEMA.md',
  'README.md',
  'LOCAL-GUIDE.md',
  '.npmrc',
  '.gitignore',
];

const sourceDist = join(rootDir, 'dist');
if (!existsSync(sourceDist)) {
  console.error('Error: root dist/ not found. Run `npm run build` first.');
  process.exit(1);
}

rmSync(resourcesDir, { recursive: true, force: true });
mkdirSync(appDistDir, { recursive: true });
mkdirSync(templateDir, { recursive: true });

cpSync(sourceDist, appDistDir, { recursive: true });
cpSync(join(rootDir, 'functions/lib/calendar-reader.mjs'), join(resourcesDir, 'calendar-reader.mjs'));

// Styles, fonts and artwork of the setup and capture pages. A file:// page may not
// reference an external SVG sprite, so a script puts its symbols in the document.
const kiboDir = join(resourcesDir, 'kibo');
copyKiboPackage(kiboDir, ['k-pupitre.svg', 'k-pupitre-dark.svg', 'kibo-bookmark.svg']);
const sprite = readFileSync(join(rootDir, 'public/kibo/kibo-status-sprite.svg'), 'utf8');
writeFileSync(
  join(kiboDir, 'icons.js'),
  `document.body.insertAdjacentHTML('afterbegin', ${JSON.stringify(sprite.replace('<svg ', '<svg class="wz-sprite" aria-hidden="true" '))});\n`
);

for (const entry of TEMPLATE_ENTRIES) {
  const src = join(rootDir, entry);
  if (!existsSync(src)) continue;
  cpSync(src, join(templateDir, entry), {
    recursive: true,
    filter: (p) => {
      const normalized = p.replaceAll('\\', '/');
      const segments = normalized.split('/');
      if (segments.some((s) => s === 'node_modules' || s === '.git' || s === '.wrangler')) {
        return false;
      }
      return (
        !normalized.includes('/desktop/release') &&
        !normalized.includes('/desktop/resources')
      );
    },
  });
}

console.log(`Staged app-dist and template into ${resourcesDir}`);
