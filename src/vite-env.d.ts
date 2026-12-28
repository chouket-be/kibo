/// <reference types="vite/client" />

interface AtelierDesktopBridge {
  saveCatalogBundle?: (
    jsonText: string,
    expectedText: string | null
  ) => Promise<{ ok: boolean; reason?: 'changed' | 'no-workspace' }>;
  openCapture?: () => Promise<boolean>;
}

interface Window {
  atelierInstaller?: AtelierDesktopBridge;
}
