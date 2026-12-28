import assert from 'node:assert/strict';
import { en } from '../src/i18n/en';
import { fr } from '../src/i18n/fr';

function flatten(obj: Record<string, unknown>, prefix = ''): Map<string, string> {
  const out = new Map<string, string>();
  for (const key of Object.keys(obj)) {
    const val = obj[key];
    const path = prefix ? `${prefix}.${key}` : key;
    if (val !== null && typeof val === 'object' && !Array.isArray(val)) {
      for (const [k, v] of flatten(val as Record<string, unknown>, path)) {
        out.set(k, v);
      }
    } else {
      assert.equal(typeof val, 'string', `Expected string value at ${path}, got ${typeof val}`);
      out.set(path, val as string);
    }
  }
  return out;
}

const enMap = flatten(en as unknown as Record<string, unknown>);
const frMap = flatten(fr as unknown as Record<string, unknown>);

const enKeys = [...enMap.keys()].sort();
const frKeys = [...frMap.keys()].sort();

const missingInFr = enKeys.filter((k) => !frMap.has(k));
const extraInFr = frKeys.filter((k) => !enMap.has(k));

assert.deepEqual(missingInFr, [], `Missing keys in fr.ts: ${missingInFr.join(', ')}`);
assert.deepEqual(extraInFr, [], `Extra keys in fr.ts: ${extraInFr.join(', ')}`);

for (const [k, v] of enMap) {
  assert.ok(v.trim().length > 0, `Empty string in en.ts at ${k}`);
}

for (const [k, v] of frMap) {
  assert.ok(v.trim().length > 0, `Empty string in fr.ts at ${k}`);
  // Guard Chouket copy rule: never "IA" or "employé IA" in French UI strings (filenames like PREPARED-FOR-AI.md are allowed).
  assert.ok(
    !/\bIA\b/.test(v) && !/employé IA/i.test(v),
    `Forbidden term "IA" found in fr.ts at ${k}: ${v}`
  );
}

// Verify matching interpolation placeholders {name} across en and fr.
const extractVars = (s: string) => [...new Set([...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]))].sort();
for (const k of enKeys) {
  const enVars = extractVars(enMap.get(k)!);
  const frVars = extractVars(frMap.get(k)!);
  assert.deepEqual(frVars, enVars, `Placeholder mismatch at ${k}: en=${enVars.join(',')} fr=${frVars.join(',')}`);
}

console.log(`PASS i18n (${enKeys.length} keys verified across en and fr)`);
