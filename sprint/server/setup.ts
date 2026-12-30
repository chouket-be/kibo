import { execFile, spawn, type ChildProcess } from 'node:child_process';
import { statfsSync } from 'node:fs';
import { platform, release } from 'node:os';
import { promisify } from 'node:util';
import { chromePath } from './browser';
import { detectDrive } from './drive';
import { agyPath, hasAgy, modelIds } from './gemini';
import { HOME } from './paths';

const exec = promisify(execFile);
export interface Checks { system: string; disk: boolean; internet: boolean; chrome: boolean; agy: boolean; signedIn: boolean; drive: string | null }
export interface SetupState { running: 'install' | 'signin' | null; url: string | null; needsCode: boolean; error: string | null }

export const signedIn = async (): Promise<boolean> => hasAgy() && (await exec(agyPath(), ['login', '--status'], { timeout: 30_000 }).then(() => true, () => false));

export interface Quota { window: number | null; week: number | null; missing: boolean }

/** What is left of the subscription, as Gemini reports it, and whether it offers the models Sprint uses. */
export function readQuota(usage: string, models: string): Quota {
  const left = (label: string) => {
    const found = usage.split('\n').find((l) => l.startsWith('Gemini') && l.includes(label))?.match(/(\d+)%/);
    return found ? Number(found[1]) : null;
  };
  const offered = models.split('\n').map((l) => l.split(/\s+/)[0]);
  return { window: left('Five Hour'), week: left('Weekly'), missing: offered.length > 1 && modelIds().some((m) => !offered.includes(m)) };
}

export async function quota(): Promise<Quota> {
  const ask = async (command: string) => (await exec(agyPath(), [command], { timeout: 60_000 }).catch(() => ({ stdout: '' }))).stdout;
  return readQuota(await ask('usage'), await ask('models'));
}

export async function checks(): Promise<Checks> {
  const disk = statfsSync(HOME);
  return {
    system: `${{ darwin: 'macOS (Darwin)', win32: 'Windows', linux: 'Linux' }[platform() as 'linux'] ?? platform()} ${release()}`,
    disk: disk.bavail * disk.bsize > 2 * 1024 ** 3,
    internet: await fetch('https://antigravity.google', { method: 'HEAD', signal: AbortSignal.timeout(8000) }).then(() => true, () => false),
    chrome: !!chromePath(),
    agy: hasAgy(),
    signedIn: await signedIn(),
    drive: detectDrive(),
  };
}

export function createSetup() {
  const state: SetupState = { running: null, url: null, needsCode: false, error: null };
  let child: ChildProcess | null = null;

  function follow(c: ChildProcess, kind: 'install' | 'signin', failure: string) {
    child = c;
    Object.assign(state, { running: kind, url: null, needsCode: false, error: null });
    let out = '';
    const watch = (d: Buffer) => {
      out = (out + d.toString()).slice(-4000);
      if (kind !== 'signin') return;
      state.url = out.match(/https:\/\/accounts\.google\.com\/\S+/)?.[0] ?? state.url;
      state.needsCode = /authorization code|paste|enter the code/i.test(out);
    };
    c.stdout?.on('data', watch);
    c.stderr?.on('data', watch);
    c.on('error', (e) => Object.assign(state, { running: null, error: `${failure} ${e.message}` }));
    c.on('close', (code) => {
      child = null;
      Object.assign(state, { running: null, needsCode: false, error: code === 0 ? null : failure });
    });
  }

  /** Google's own installer, the one its documentation gives. */
  function install() {
    if (state.running) return;
    const [shell, args] =
      platform() === 'win32'
        ? ['powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', 'irm https://antigravity.google/cli/install.ps1 | iex']]
        : ['/bin/bash', ['-c', 'set -o pipefail; curl -fsSL https://antigravity.google/cli/install.sh | bash']];
    follow(spawn(shell, args as string[], { stdio: 'pipe', windowsHide: true }), 'install', 'L’installation de Gemini a échoué.');
  }
  /** Google's own sign-in page. Sprint never sees the password or the token. */
  function signin() {
    child?.kill();
    follow(spawn(agyPath(), ['login'], { stdio: 'pipe' }), 'signin', 'La connexion n’a pas abouti.');
  }
  const code = (value: string) => void child?.stdin?.write(`${value.trim()}\n`);

  return { install, signin, code, state: () => ({ ...state }) };
}
