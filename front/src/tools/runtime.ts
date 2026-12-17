import { isRemoteFront } from './RemoteFront'

/** Whether this front runs in the desktop app (Electron or Tauri) rather than in a browser. */
export const isDesktopRuntime = (): boolean =>
    // inside a 'remote' tab of the desktop app this is the front of ANOTHER Kwirth: nothing of the desktop is its own
    !isRemoteFront() && (navigator.userAgent.toLowerCase().indexOf(' electron/') >= 0 || !!(globalThis as unknown as { __TAURI__?: unknown }).__TAURI__)
