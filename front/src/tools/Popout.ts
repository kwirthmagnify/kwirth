import { IChannelObject } from '../channels/IChannel'
import { ITabObject } from '../model/ITabObject'

/*
    A tab in a window of its own (plan: plans/completed/tab-popout).

    The tab stays ALIVE here, in Kwirth's main window: its WebSocket, its channelObject and its data never move (D1).
    The new window is Kwirth's own front opened with `?popout=<id>` (see PopoutApp): it loads the plugin's front.js
    THERE, so the plugin's window, document, styles, listeners and MUI portals are that window's, and paints with the
    live channelObject it finds through `window.opener.__kwirth_popouts__[id]` — same origin, the very same object.

    Nothing of this runs while no tab is out: the main window only keeps two maps.
*/

/** What the main window leaves to each window of its own (same origin: read through window.opener). */
export interface IPopoutBridge {
    backendUrl: string
    accessString: string
    channelId: string                       // which plugin to load in the new window
    channelVersion?: string                 // its version, for the cached front.js
    usesFrontChannels: boolean              // D10: it embeds other channels
    channelObject: IChannelObject           // the LIVE one, the main window's (D1)
    tabName: string
    clusterName: string                     // the minimal bar (D2)
    themeId?: string                        // the active theme, to paint the same
    onRefresh: (repaint: () => void) => void    // the new window signs up for repaints
    popIn: () => void                       // D6: the window's own close calls it too
}

declare global {
    interface Window {
        __kwirth_popouts__?: Record<string, IPopoutBridge>
    }
}

// which window each tab is in, by the id of its bridge, and the repaint each window signed up
const popoutIds = new Map<ITabObject, string>()
const repaints = new Map<string, () => void>()

/**
 * Takes a tab out to a window of its own. It must be called from the click (browsers block a window nobody asked
 * for). Returns false when the browser blocked it.
 */
export const popOutTab = (tab: ITabObject, bridge: Omit<IPopoutBridge, 'onRefresh'>): boolean => {
    const id = crypto.randomUUID()
    window.__kwirth_popouts__ = window.__kwirth_popouts__ ?? {}
    window.__kwirth_popouts__[id] = { ...bridge, onRefresh: repaint => { repaints.set(id, repaint) } }
    const url = `${window.location.origin}${window.location.pathname}?popout=${encodeURIComponent(id)}`
    const win = window.open(url, `kwirth-popout-${id}`, 'popup,width=1280,height=800')
    if (!win) {
        delete window.__kwirth_popouts__[id]
        return false
    }
    tab.popout = win
    popoutIds.set(tab, id)
    return true
}

/** Repaints the window a tab is in; nothing when it is not out. */
export const repaintPopout = (tab: ITabObject): void => {
    const id = popoutIds.get(tab)
    if (id) repaints.get(id)?.()
}

/** Whether the tab is out (and its window still open). */
export const isPoppedOut = (tab: ITabObject): boolean => !!tab.popout && !tab.popout.closed

/**
 * Forgets the tab's window and closes it. Returns false when it was not out — so a pop-in that arrives twice
 * (the button, then the window's own close) is done once.
 */
export const forgetPopout = (tab: ITabObject): boolean => {
    const id = popoutIds.get(tab)
    if (!id) return false
    popoutIds.delete(tab)
    repaints.delete(id)
    if (window.__kwirth_popouts__) delete window.__kwirth_popouts__[id]
    const win = tab.popout
    tab.popout = undefined
    if (win && !win.closed) win.close()
    return true
}

/** Brings the tab's window to the front. */
export const focusPopout = (tab: ITabObject): void => { tab.popout?.focus() }

/** D7: closing or reloading the main window closes every window of its own. */
export const closeAllPopouts = (tabs: ITabObject[]): void => { for (const tab of tabs) forgetPopout(tab) }
