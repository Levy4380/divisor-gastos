/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_MODO?: 'local' | 'remoto';
  readonly VITE_API_URL?: string;
}
