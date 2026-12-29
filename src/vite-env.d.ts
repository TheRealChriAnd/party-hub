/// <reference types="vite/client" />

declare const __LAN_HOST__: string;

interface ImportMetaEnv {
  /** Application ID from the Google Cast SDK Developer Console. */
  readonly VITE_CAST_APP_ID?: string;
}
