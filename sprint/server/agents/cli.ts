/** What the providers that run a program of their own have in common. */
import { spawn, type ChildProcess } from 'node:child_process';
import { existsSync } from 'node:fs';
import { delimiter, join } from 'node:path';
import type { SetupState } from './types';

const windows = process.platform === 'win32';

/** The program of a provider: where its installer puts it, or anywhere the computer looks. */
export function locate(name: string, override: string | undefined, known: string[]): string {
  if (override) return override;
  const file = windows ? `${name}.exe` : name;
  // An application opened from the desktop has a short PATH: the usual places are named
  const dirs = [...known, ...(process.env.PATH ?? '').split(delimiter)];
  return dirs.map((d) => join(d, file)).find(existsSync) ?? join(known[0], file);
}

/** The environment of the computer without the keys that would bill the student instead of their subscription. */
export function withoutKeys(...names: string[]): NodeJS.ProcessEnv {
  const env = { ...process.env };
  for (const name of names) delete env[name];
  return env;
}

export interface Done { code: number | null; out: string; err: string }

/** One run of a program, with a text given on its input. */
export function once(binary: string, args: string[], options: { cwd?: string; input?: string; env?: NodeJS.ProcessEnv; timeoutMs: number }): Promise<Done> {
  return new Promise((resolve, reject) => {
    const child = spawn(binary, args, { cwd: options.cwd, env: options.env, stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true });
    let out = '', err = '';
    const timer = setTimeout(() => child.kill('SIGKILL'), options.timeoutMs);
    child.stdout.on('data', (d) => (out += d));
    child.stderr.on('data', (d) => (err += d));
    child.on('error', (e) => (clearTimeout(timer), reject(e)));
    child.on('close', (code) => (clearTimeout(timer), resolve({ code, out, err })));
    child.stdin.on('error', () => {});
    child.stdin.end(options.input ?? '');
  });
}

/** The lines of an output that are JSON objects. */
export const events = <T>(out: string): T[] =>
  out.split('\n').flatMap((line) => {
    try {
      return line.startsWith('{') ? [JSON.parse(line) as T] : [];
    } catch {
      return [];
    }
  });

/** The official installer of a program, as its documentation gives it. */
export const installer = (unix: string, win: string): [string, string[]] =>
  windows ? ['powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', win]] : ['/bin/bash', ['-c', `set -o pipefail; ${unix}`]];

/** Installs or signs in while the window follows: one of the two at a time. */
export function connector(name: string) {
  const state: SetupState = { running: null, url: null, needsCode: false, error: null };
  let child: ChildProcess | null = null;

  function follow(c: ChildProcess, kind: 'install' | 'signin', done?: () => void) {
    child = c;
    Object.assign(state, { running: kind, url: null, needsCode: false, error: null });
    const failure = kind === 'install' ? `L’installation de ${name} a échoué.` : 'La connexion n’a pas abouti.';
    let out = '';
    const watch = (d: Buffer) => {
      out = (out + d.toString()).slice(-4000);
      if (kind !== 'signin') return;
      state.url = out.match(/(?:https:\/\/|http:\/\/127\.0\.0\.1:\d+\/auth)[^\s"'\x1b]*/)?.[0] ?? state.url;
      state.needsCode = /authorization code|paste|enter the code/i.test(out);
    };
    c.stdout?.on('data', watch);
    c.stderr?.on('data', watch);
    c.on('error', (e) => child === c && Object.assign(state, { running: null, error: `${failure} ${e.message}` }));
    c.on('close', (code) => {
      // A sign-in started again replaces the former one, whose end says nothing
      if (child !== c) return;
      child = null;
      Object.assign(state, { running: null, needsCode: false, error: code === 0 ? null : failure });
      if (code === 0) done?.();
    });
  }

  return {
    install([shell, args]: [string, string[]], env: NodeJS.ProcessEnv = {}) {
      if (!state.running) follow(spawn(shell, args, { stdio: 'pipe', windowsHide: true, env: { ...process.env, ...env } }), 'install');
    },
    signin(binary: string, args: string[], env?: NodeJS.ProcessEnv, done?: () => void) {
      child?.kill();
      follow(spawn(binary, args, { stdio: 'pipe', env }), 'signin', done);
    },
    code: (value: string) => void child?.stdin?.write(`${value.trim()}\n`),
    state: () => ({ ...state }),
  };
}
