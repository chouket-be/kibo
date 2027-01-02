/** What every provider of agents offers, whoever runs it. */
export type Model = 'quick' | 'normal' | 'strong';
/** A file the request is about. `pages` narrows a document to what has to be looked at. */
export interface AskFile {
  path: string;
  pages?: [number, number];
}
export interface Ask {
  model: Model;
  system: string;
  prompt: string;
  files?: AskFile[];
  /** JSON schema of the answer; without it the answer is plain text. */
  schema?: object;
  timeoutMs?: number;
  /** What the student may ask for again: how much of the limit it takes is measured, to say it beforehand. */
  meter?: 'summary' | 'chapter';
}
export class CoachError extends Error {
  constructor(public code: 'limit' | 'timeout' | 'invalid' | 'unavailable' | 'signin', message: string) {
    super(message);
  }
}
export type Runner = (ask: Ask) => Promise<unknown>;


export interface SetupState { running: 'install' | 'signin' | null; url: string | null; needsCode: boolean; error: string | null }
/** What is left of a subscription, in percent. Null where the provider does not tell. */
export interface Quota { window: number | null; week: number | null; missing: boolean }

/** What the account lacks: a subscription, or it is billed at each use. Null when it is in order or unknown. */
export type Plan = 'free' | 'api' | null;

/** When to try again. `known` is false when the provider does not say: the time is then only the next try. */
export interface Reset { at: number; known: boolean }
export const unknownReset = (now = Date.now()): Reset => ({ at: now + 30 * 60_000, known: false });

export interface Provider {
  id: string;
  /** True when the provider can listen to a recording. */
  listens: boolean;
  run: Runner;
  status(): Promise<{ installed: boolean; signedIn: boolean; plan?: Plan }>;
  install(): void;
  signin(): void;
  /** The code some sign-in pages give back. */
  code(value: string): void;
  state(): SetupState;
  quota(): Promise<Quota | null>;
  /** When to try again after the limit was reached. */
  resetTime(): Promise<Reset>;
}

export const isLimit = (text: string): boolean => /quota|usage limit|rate.?limit|RESOURCE_EXHAUSTED|\b429\b|limit (reached|exceeded)|out of .*credits/i.test(text);

/** A few calls at a time: more would only reach the limit sooner. */
export function gate(size: number) {
  let free = size;
  const waiting: (() => void)[] = [];
  return async <T>(job: () => Promise<T>): Promise<T> => {
    if (free > 0) free--;
    else await new Promise<void>((go) => waiting.push(go));
    try {
      return await job();
    } finally {
      const next = waiting.shift();
      if (next) next();
      else free++;
    }
  };
}
