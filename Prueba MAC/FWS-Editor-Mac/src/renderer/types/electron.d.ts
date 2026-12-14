import type { LumaCutApi } from '@shared/types';

declare global {
  interface Window {
    lumacut?: LumaCutApi;
  }
}

export {};
