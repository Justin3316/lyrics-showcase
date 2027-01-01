import type { ElectronBridgeAPI } from '../shared/types';

declare global {
  interface Window {
    lyricsBridge?: ElectronBridgeAPI;
  }
}

export {};
