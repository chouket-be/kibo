import { statfsSync } from 'node:fs';
import { platform, release } from 'node:os';
import { chromePath } from './browser';
import { detectDrive } from './drive';
import { HOME } from './paths';

export interface Checks { system: string; disk: boolean; internet: boolean; chrome: boolean; drive: string | null }

export async function checks(): Promise<Checks> {
  const disk = statfsSync(HOME);
  return {
    system: `${{ darwin: 'macOS (Darwin)', win32: 'Windows', linux: 'Linux' }[platform() as 'linux'] ?? platform()} ${release()}`,
    disk: disk.bavail * disk.bsize > 2 * 1024 ** 3,
    internet: await fetch('https://www.google.com', { method: 'HEAD', signal: AbortSignal.timeout(8000) }).then(() => true, () => false),
    chrome: !!chromePath(),
    drive: detectDrive(),
  };
}
