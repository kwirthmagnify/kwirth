import { isEmbeddedFront } from './EmbeddedFront'

/** Whether this front runs in the desktop app (Electron or Tauri) rather than in a browser. */
export const isDesktopRuntime = (): boolean =>
    // embedded in a page of the desktop app this is the front of ANOTHER Kwirth: nothing of the desktop is its own
    !isEmbeddedFront() && (navigator.userAgent.toLowerCase().indexOf(' electron/') >= 0 || !!(globalThis as unknown as { __TAURI__?: unknown }).__TAURI__)
