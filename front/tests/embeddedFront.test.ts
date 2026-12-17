import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import type { IEmbeddedFrontConnection } from '../src/tools/EmbeddedFront.ts'
import { createMemoryStorage } from '../src/tools/memoryStorage.ts'

/*
    Kwirth's embedded front ('?embedded=1'): it takes the connection from the window that embeds it, follows its changes
    and tells it when the user leaves. Two windows that only share postMessage, as with an isolated iframe.
*/

type TListener = (event: MessageEvent) => void

class FakeWindow {
    listeners = new Set<TListener>()
    parent: FakeWindow = this
    posting: FakeWindow | undefined        // who is talking to this window, the 'source' of what it receives
    addEventListener = (_type: string, listener: TListener) => { this.listeners.add(listener) }
    removeEventListener = (_type: string, listener: TListener) => { this.listeners.delete(listener) }
    postMessage = (data: unknown, _origin: string, ports: MessagePort[] = []) => {
        const event = { data, ports, source: this.posting } as unknown as MessageEvent
        queueMicrotask(() => { for (const listener of [...this.listeners]) listener(event) })
    }
}

const connection = (backendUrl: string, accessString = 'key'): IEmbeddedFrontConnection => ({ backendUrl, accessString, clusterName: 'lab', user: 'ana', mode: 'dark' })
const settle = () => new Promise(resolve => setTimeout(resolve, 20))

// every channel a test opens is closed at the end: an open port keeps node's event loop alive (a page would just die)
const channels: MessageChannel[] = []
const openChannel = (): MessageChannel => { const channel = new MessageChannel(); channels.push(channel); return channel }
after(() => { for (const channel of channels) channel.port1.close() })

// the two ends, each one seeing its own window
const pair = async () => {
    const host = new FakeWindow()
    const guest = new FakeWindow()
    guest.parent = host
    guest.posting = host
    host.posting = guest
    Object.defineProperty(globalThis, 'window', { configurable: true, value: guest })
    const tools = await import('../src/tools/EmbeddedFront.ts')
    return { host, guest, tools }
}

/*
    A minimal embedder, as an extension would be: it answers the first 'ready' with the connection and a port, and
    keeps its end of the port.
*/
const embed = (host: FakeWindow, guest: FakeWindow, first: IEmbeddedFrontConnection) => {
    const embedder: { port?: MessagePort, exits: number } = { exits: 0 }
    host.addEventListener('message', (event: MessageEvent) => {
        const message = event.data as { type?: string }
        if (message?.type !== 'kwirth-embedded-ready' || embedder.port) return
        const channel = openChannel()
        embedder.port = channel.port1
        embedder.port.onmessage = (portEvent: MessageEvent) => { if ((portEvent.data as { type?: string })?.type === 'kwirth-embedded-exit') embedder.exits++ }
        guest.postMessage({ type: 'kwirth-embedded-connection', connection: first }, '*', [channel.port2])
    })
    return embedder
}

test('the embedded front says it is ready and starts with the connection it is given', async () => {
    const { host, guest, tools } = await pair()
    embed(host, guest, connection('http://one'))
    const embedded = await tools.acceptEmbeddedFront()
    assert.equal(embedded.connection.backendUrl, 'http://one')
})

test('every change of the connection arrives, and a late handler starts with the latest', async () => {
    const { host, guest, tools } = await pair()
    const embedder = embed(host, guest, connection('http://one'))
    const embedded = await tools.acceptEmbeddedFront()
    embedder.port!.postMessage({ type: 'kwirth-embedded-connection', connection: connection('http://two') })
    await settle()
    const seen: string[] = []
    embedded.onChange(c => seen.push(`${c.backendUrl} ${c.accessString}`))
    embedder.port!.postMessage({ type: 'kwirth-embedded-connection', connection: connection('http://two', 'other') })
    await settle()
    assert.deepEqual(seen, ['http://two key', 'http://two other'])
})

test('leaving the embedded front tells the embedder', async () => {
    const { host, guest, tools } = await pair()
    const embedder = embed(host, guest, connection('http://one'))
    const embedded = await tools.acceptEmbeddedFront()
    embedded.exit()
    await settle()
    assert.equal(embedder.exits, 1)
})

test('the guest takes a connection from the window that holds it only', async () => {
    const { host, guest, tools } = await pair()
    const accepted = tools.acceptEmbeddedFront()
    const give = (from: FakeWindow, url: string) => {
        guest.posting = from
        const channel = openChannel()
        guest.postMessage({ type: 'kwirth-embedded-connection', connection: connection(url) }, '*', [channel.port2])
    }
    give(new FakeWindow(), 'http://intruder')
    await settle()
    give(host, 'http://good')
    assert.equal((await accepted).connection.backendUrl, 'http://good')
})

test('the storage in memory behaves as a Storage', () => {
    const storage = createMemoryStorage()
    assert.equal(storage.getItem('a'), null)
    storage.setItem('a', '1')
    storage.setItem('b', 2 as unknown as string)
    assert.deepEqual([storage.getItem('a'), storage.getItem('b'), storage.length, storage.key(1)], ['1', '2', 2, 'b'])
    storage.removeItem('a')
    assert.equal(storage.length, 1)
    storage.clear()
    assert.equal(storage.getItem('b'), null)
})
