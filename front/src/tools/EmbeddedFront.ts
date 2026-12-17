import type { PaletteMode } from '@mui/material'

/*
    Kwirth's front EMBEDDED in an iframe of another page, working against the Kwirth that page tells it ('?embedded=1').
    The core only knows this end; whoever embeds it (an extension, for instance) is the other one.

    How they meet: the embedded front says it is ready (a message with nothing in it), and the embedder answers with
    the connection and a MessagePort. From then on everything goes through the port: the embedder sends the connection
    again whenever it changes (a route ticket is renewed every few minutes, a new sign-in gives another key), and the
    embedded front tells the embedder when the user leaves it (Exit Kwirth).

    🔴 THE EMBEDDED FRONT ONLY STARTS IN AN ISOLATED IFRAME (opaque origin). Whoever embeds it decides which Kwirth it
    talks to and so which extensions' code it runs: started in this Kwirth's own origin, any page could embed it and
    run code here. Isolated, that code reaches nothing of this Kwirth.
*/

/** What the embedded front needs to work against a Kwirth. */
export interface IEmbeddedFrontConnection {
    backendUrl: string          // the one to connect to, as the embedder reaches it
    accessString: string
    clusterName: string         // the name the embedder gives it
    user?: string               // the user the credential belongs to; absent: an API key, with no user behind it
    url?: string                // that Kwirth's own address, as the embedder's user has it: for pages opened in another browser tab. Absent: backendUrl
    mode: PaletteMode
}

/** The embedded front's end: the connection it starts with, how it learns that it changed, and how it leaves. */
export interface IEmbeddedFrontGuest {
    connection: IEmbeddedFrontConnection
    onChange: (handler: (connection: IEmbeddedFrontConnection) => void) => void
    exit: () => void            // tells the embedder that the user left this front: what follows is the embedder's
}

const EMBEDDED_PARAM = 'embedded'
const READY_MESSAGE = 'kwirth-embedded-ready'
const CONNECTION_MESSAGE = 'kwirth-embedded-connection'
const EXIT_MESSAGE = 'kwirth-embedded-exit'
const READY_EVERY_MS = 500          // said again until somebody answers: the embedder may attach after the first one

interface IEmbeddedFrontMessage {
    type: string
    page?: string               // which load of the embedded front says it is ready
    connection?: IEmbeddedFrontConnection
}

const messageOf = (data: unknown): IEmbeddedFrontMessage | undefined => {
    const message = data as IEmbeddedFrontMessage | undefined
    return message && typeof message === 'object' && typeof message.type === 'string' ? message : undefined
}

/** Whether this window was opened as an embedded front. */
export const isEmbeddedFront = (): boolean => new URLSearchParams(window.location.search).has(EMBEDDED_PARAM)

/** Whether this window is isolated from the Kwirth that serves it: its origin is opaque. */
export const isIsolatedWindow = (): boolean => window.origin === 'null'

/** Says it is ready and waits for the embedder's connection. */
export const acceptEmbeddedFront =(): Promise<IEmbeddedFrontGuest> => new Promise(resolve => {
    const onMessage = (event: MessageEvent) => {
        const message = messageOf(event.data)
        const port = event.ports[0]
        if (event.source !== window.parent || message?.type !== CONNECTION_MESSAGE || !message.connection || !port) return
        window.removeEventListener('message', onMessage)
        clearInterval(timer)

        const handlers: ((connection: IEmbeddedFrontConnection) => void)[] = []
        const guest: IEmbeddedFrontGuest = {
            connection: message.connection,
            // what arrived before anybody listened is not lost: the handler starts with the latest one
            onChange: handler => { handlers.push(handler); handler(guest.connection) },
            exit: () => port.postMessage({ type: EXIT_MESSAGE })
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
