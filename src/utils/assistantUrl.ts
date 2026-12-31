/**
 * Claude and ChatGPT open with the message already written when it travels in the address; Gemini does not.
 * A long message would make an address they refuse: it is then pasted from the clipboard, copied in every case.
 */
const PREFILLED = ['claude', 'chatgpt'];
export const LONGEST_ADDRESS = 6000;

export function assistantUrl(base: string, id: string, message: string): string {
  if (!PREFILLED.includes(id)) return base;
  const url = `${base}?q=${encodeURIComponent(message)}`;
  return url.length <= LONGEST_ADDRESS ? url : base;
}
