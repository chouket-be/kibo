import { createGemini } from './gemini';
import type { Provider } from './types';

const PROVIDERS: Record<string, (data: string) => Provider> = { gemini: createGemini };

export const createProvider = (id: string | undefined, data: string): Provider => (PROVIDERS[id ?? ''] ?? createGemini)(data);
