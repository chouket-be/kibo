const { readFileSync } = require('node:fs');

function validSummary(notes) {
  return ['fr', 'en'].every((lang) => {
    const lines = notes?.[lang];
    return Array.isArray(lines) && lines.length >= 2 && lines.length <= 3 &&
      lines.every((line) => typeof line === 'string' && line.trim() && line.length <= 120 && !/[\p{Cc}\p{Zl}\p{Zp}]/u.test(line));
  });
}

async function updateSummary(version, lang, request) {
  if (!/^\d+\.\d+\.\d+$/.test(version)) return '';
  try {
    const response = await request(`https://tiwi.chouket.be/updates/v${version}.json`, {
      signal: AbortSignal.timeout(2000), redirect: 'error',
    });
    if (!response.ok) return '';
    const notes = await response.json();
    return validSummary(notes) ? notes[lang].map((line) => `• ${line}`).join('\n') : '';
  } catch {
    // A missing translation or an offline site must not block an already downloaded update.
    return '';
  }
}

if (require.main === module) {
  if (!validSummary(JSON.parse(readFileSync(0, 'utf8')))) process.exitCode = 1;
}

module.exports = { updateSummary };
