/// <reference types="vite/client" />

/** Set at build time (vite.config.ts). */
declare const __TIWI_VERSION__: string;

interface AtelierDesktopBridge {
  saveCatalogBundle?: (
    jsonText: string,
    expectedText: string | null
  ) => Promise<{ ok: boolean; reason?: 'changed' | 'no-workspace' }>;
  readCalendar?: (url: string) => Promise<import('../functions/lib/calendar-reader.mjs').CalendarAnswer>;
  openCapture?: () => Promise<boolean>;
  savePdf?: (name: string) => Promise<{ ok: boolean }>;
}

interface Window {
  atelierInstaller?: AtelierDesktopBridge;
}
