/// <reference types="vite/client" />

interface AtelierDesktopBridge {
  saveCatalogBundle?: (jsonText: string) => Promise<{ ok: boolean }>;
  openCapture?: () => Promise<boolean>;
}

interface Window {
  atelierInstaller?: AtelierDesktopBridge;
}
