import type { PaletteMode } from '@mui/material'

/*
    Kwirth's own front against ANOTHER Kwirth, inside a tab (plan: plans/remote). Both ends are here:

      - the HOST is the user's Kwirth, in the main window: attachRemoteFront hands the connection over to an iframe;
      - the GUEST is the front running in that iframe ('?remote=1'): acceptRemoteFront waits for it.

    How they meet: the guest says it is ready (a message with nothing in it), and the host answers with the connection
    and a MessagePort. From then on everything goes through the port: the host sends the connection again whenever it
    changes (a route ticket is renewed every few minutes, a new sign-in gives another key).

    🔴 THE GUEST ONLY STARTS IN AN ISOLATED IFRAME (opaque origin). Whoever embeds it decides which Kwirth it talks to
    and so which extensions' code it runs: started in this Kwirth's own origin, any page could embed it and run code
    here. Isolated, that code reaches nothing of this Kwirth.
*/

/** What the guest needs to work against the remote Kwirth. */
export interface IRemoteFrontConnection {
    backendUrl: string          // the one to connect to: the remote's, or the router's with the ticket of the moment
    accessString: string
    clusterName: string         // the name of the entry, the one the user chose
    userName: string            // who the credential belongs to, for what shows it
    mode: PaletteMode
}

/** The guest's end: the connection it starts with, and how it learns that it changed. */
export interface IRemoteFrontGuest {
    connection: IRemoteFrontConnection
    onChange: (handler: (connection: IRemoteFrontConnection) => void) => void
}

const REMOTE_PARAM = 'remote'
const READY_MESSAGE = 'kwirth-remote-ready'
const CONNECTION_MESSAGE = 'kwirth-remote-connection'
const READY_EVERY_MS = 500          // said again until somebody answers: the host may attach after the first one

interface IRemoteFrontMessage {
    type: string
    page?: string               // which load of the guest says it is ready
    connection?: IRemoteFrontConnection
}

const messageOf = (data: unknown): IRemoteFrontMessage | undefined => {
    const message = data as IRemoteFrontMessage | undefined
    return message && typeof message === 'object' && typeof message.type === 'string' ? message : undefined
}

/** The url of the front as a guest: this same page, whatever path it is served under. */
export const remoteFrontUrl = (): string => `${window.location.origin}${window.location.pathname}?${REMOTE_PARAM}=1`

/** Whether this window was opened as a guest. */
export const isRemoteFront = (): boolean => new URLSearchParams(window.location.search).has(REMOTE_PARAM)

/** Whether this window is isolated from the Kwirth that serves it: its origin is opaque. */
export const isIsolatedWindow = (): boolean => window.origin === 'null'

/** Guest: says it is ready and waits for the host's connection. */
export const acceptRemoteFront = (): Promise<IRemoteFrontGuest> => new Promise(resolve => {
    const onMessage = (event: MessageEvent) => {
        const message = messageOf(event.data)
        const port = event.ports[0]
        if (event.source !== window.parent || message?.type !== CONNECTION_MESSAGE || !message.connection || !port) return
        window.removeEventListener('message', onMessage)
        clearInterval(timer)

        const handlers: ((connection: IRemoteFrontConnection) => void)[] = []
        const guest: IRemoteFrontGuest = {
            connection: message.connection,
            // what arrived before anybody listened is not lost: the handler starts with the latest one
            onChange: handler => { handlers.push(handler); handler(guest.connection) }
        }
        port.onmessage = (portEvent: MessageEvent) => {
            const update = messageOf(portEvent.data)
            if (update?.type !== CONNECTION_MESSAGE || !update.connection) return
            guest.connection = update.connection
            for (const handler of handlers) handler(update.connection)
        }
        resolve(guest)
    }
    window.addEventListener('message', onMessage)
    const page = crypto.randomUUID()
    const sayReady = () => window.parent.postMessage({ type: READY_MESSAGE, page }, '*')     // nothing of value in it: any embedder may read it
    const timer = setInterval(sayReady, READY_EVERY_MS)
    sayReady()
})

/** What the host keeps of an attached iframe. */
export interface IRemoteFrontHost {
    /** Sends the connection if it is another than the last one sent; before the guest is ready, it waits for it. */
    update: (connection: IRemoteFrontConnection) => void
    detach: () => void
}

/** Host: waits for the guest in 'frame' and gives it the connection. 'onGuest' is called when it has taken it. */
export const attachRemoteFront = (frame: HTMLIFrameElement, onGuest: () => void): IRemoteFrontHost => {
    const owner = frame.ownerDocument.defaultView ?? window
    let port: MessagePort | undefined
    let page: string | undefined        // the load of the guest the port belongs to
    let pending: IRemoteFrontConnection | undefined
    let sent = ''

    const deliver = () => {
        if (!page || !pending) return
        const key = JSON.stringify(pending)
        if (port && key === sent) return
        const message: IRemoteFrontMessage = { type: CONNECTION_MESSAGE, connection: pending }
        sent = key
        if (port) {
            port.postMessage(message)
            return
        }
        const channel = new MessageChannel()
        port = channel.port1
        // '*' because an isolated iframe has no origin to name; only this very frame receives it
        frame.contentWindow?.postMessage(message, '*', [channel.port2])
        onGuest()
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
    owner.addEventListener('message', onMessage)

    return {
        update: connection => { pending = connection; deliver() },
        detach: () => {
            owner.removeEventListener('message', onMessage)
            port?.close()
            port = undefined
        }
    }
}
