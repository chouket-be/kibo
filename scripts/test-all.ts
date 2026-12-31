// Runs every scripts/test-*.ts, so that two branches adding a test never edit the same line.
import { spawnSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const here = fileURLToPath(new URL('.', import.meta.url));
for (const file of readdirSync(here).sort()) {
  if (!/^test-.+\.ts$/.test(file) || file === 'test-all.ts') continue;
  const { status } = spawnSync(process.execPath, ['--import', 'tsx', `${here}${file}`], { stdio: 'inherit' });
  if (status !== 0) {
    console.error(`${file} failed`);
    process.exit(status ?? 1);
  }
}
