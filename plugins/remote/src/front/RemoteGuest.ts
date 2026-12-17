import type { PaletteMode } from '@mui/material'

/*
    The plugin's end of Kwirth's embedded front (front/src/tools/EmbeddedFront.ts in the core, '?embedded=1'): it hands
    the connection over to the front running in the iframe and keeps it up to date.

    How they meet: the embedded front says it is ready (a message with nothing in it) and gets the connection with a
    MessagePort; from then on the connection goes through the port every time it changes (the route ticket of the
    url, the light/dark mode), and the embedded front tells through it when the user leaves it (Exit Kwirth).
*/

/** How the Kwirth in the tab is doing. Never string literals. */
export enum ERemoteState {
    CONNECTING = 'connecting',
    READY = 'ready',
    REFUSED = 'refused',            // the remote Kwirth does not take the credential (expired, revoked…)
    UNREACHABLE = 'unreachable'
}

/** What the embedded front needs. Same shape as the core's IEmbeddedFrontConnection. */
export interface IRemoteGuestConnection {
    backendUrl: string
    accessString: string
    clusterName: string
    user?: string            // absent: an API key, with no user behind it
    url?: string             // the cluster entry's url: where the front inside opens that Kwirth's pages in another browser tab
    mode: PaletteMode
}

/** An attached iframe: send the connection again now (it changed), or let it go. */
export interface IRemoteGuestLink {
    refresh: () => void
    detach: () => void
}

const EMBEDDED_PARAM = 'embedded'
const READY_MESSAGE = 'kwirth-embedded-ready'
const CONNECTION_MESSAGE = 'kwirth-embedded-connection'
const EXIT_MESSAGE = 'kwirth-embedded-exit'
const CHECK_EVERY_MS = 15_000       // well under the minute a route ticket is renewed ahead of its expiry
const CHECK_TIMEOUT_MS = 10_000

interface IGuestMessage {
    type: string
    page?: string
    connection?: IRemoteGuestConnection
}

const messageOf = (data: unknown): IGuestMessage | undefined => {
    const message = data as IGuestMessage | undefined
    return message && typeof message === 'object' && typeof message.type === 'string' ? message : undefined
}

/** The page to load in the iframe: Kwirth's own front, embedded, whatever path it is served under. */
export const remoteGuestUrl = (): string => `${window.location.origin}${window.location.pathname}?${EMBEDDED_PARAM}=1`

/*
    Connects the iframe with the connection 'source' gives, read every time: the url carries the route ticket of the
    moment. Checks the credential every few seconds and tells 'onState'; 'onExit' when the user leaves the embedded
    front. The iframe MUST be sandboxed without 'allow-same-origin': the embedded front refuses to start otherwise.
*/
export const attachGuest = (frame: HTMLIFrameElement, source: () => IRemoteGuestConnection | undefined, onState: (state: ERemoteState, detail?: string) => void, onExit: () => void): IRemoteGuestLink => {
    const owner = frame.ownerDocument.defaultView ?? window
    let closed = false
    let port: MessagePort | undefined
    let page: string | undefined
    let sent = ''
    let guestIn = false
    let reachable = false
    let last = ''

    const say = (state: ERemoteState, detail?: string) => {
        const key = `${state}|${detail ?? ''}`
        if (closed || key === last) return
        last = key
        onState(state, detail)
    }

    const deliver = () => {
        const connection = source()
        if (closed || !page || !connection || !reachable) return
        const key = JSON.stringify(connection)
        if (port && key === sent) return
        const message: IGuestMessage = { type: CONNECTION_MESSAGE, connection }
        sent = key
        if (port) {
            port.postMessage(message)
            return
        }
        const channel = new MessageChannel()
        port = channel.port1
        port.onmessage = (event: MessageEvent) => { if (messageOf(event.data)?.type === EXIT_MESSAGE) onExit() }
        // '*' because an isolated iframe has no origin to name; only this very frame receives it
        frame.contentWindow?.postMessage(message, '*', [channel.port2])
        guestIn = true
        say(ERemoteState.READY)
    }

    const onMessage = (event: MessageEvent) => {
        const message = messageOf(event.data)
        if (event.source !== frame.contentWindow || message?.type !== READY_MESSAGE || !message.page) return
        if (message.page === page) return
        // another load of the page: it needs a port of its own
        port?.close()
        port = undefined
        page = message.page
        deliver()
    }

    const check = async (): Promise<void> => {
        const connection = source()
        reachable = false
        if (!connection) return say(ERemoteState.UNREACHABLE, 'This cluster cannot be reached right now')
        if (!connection.accessString) return say(ERemoteState.REFUSED, 'There is no credential for this cluster: start the tab signing in as a user')
        try {
            // /config/cluster and not /config/info, which is public and answers 200 without a key
            const response = await fetch(`${connection.backendUrl}/config/cluster`, { headers: { Authorization: `Bearer ${connection.accessString}` }, signal: AbortSignal.timeout(CHECK_TIMEOUT_MS) })
            if (response.status === 401 || response.status === 403) return say(ERemoteState.REFUSED, 'That Kwirth does not accept this credential: it may have expired or been revoked')
            if (!response.ok) return say(ERemoteState.UNREACHABLE, `Its Kwirth answered HTTP ${response.status}`)
        }
        catch {
            return say(ERemoteState.UNREACHABLE, 'Its Kwirth does not answer')
        }
        if (closed) return
        reachable = true
        deliver()
        say(guestIn ? ERemoteState.READY : ERemoteState.CONNECTING)
    }

    owner.addEventListener('message', onMessage)
    say(ERemoteState.CONNECTING)
    void check()
    const timer = setInterval(() => { void check() }, CHECK_EVERY_MS)

    return {
        refresh: deliver,
        detach: () => {
            closed = true
            clearInterval(timer)
            owner.removeEventListener('message', onMessage)
            port?.close()
            port = undefined
        }
    }
}
