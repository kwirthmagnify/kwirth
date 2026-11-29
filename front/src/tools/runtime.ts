/** Whether this front runs in the desktop app (Electron or Tauri) rather than in a browser. */
export const isDesktopRuntime = (): boolean =>
    navigator.userAgent.toLowerCase().indexOf(' electron/') >= 0 || !!(globalThis as unknown as { __TAURI__?: unknown }).__TAURI__
