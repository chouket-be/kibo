import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { createClaude } from './claude';
import { createCodex } from './codex';
import { createGemini } from './gemini';
import type { Provider } from './types';

const PROVIDERS: Record<string, (data: string) => Provider> = { gemini: createGemini, chatgpt: createCodex, claude: createClaude };

export function createProvider(id: string | undefined, data: string): Provider {
  mkdirSync(join(data, 'work'), { recursive: true });
  return (PROVIDERS[id ?? ''] ?? createGemini)(data);
}
