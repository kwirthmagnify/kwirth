import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { IRemoteFrontConnection } from '../src/tools/RemoteFront.ts'
import { createMemoryStorage } from '../src/tools/memoryStorage.ts'

/*
    The hand-over of the 'remote' tabs (plans/remote): the window of the user's Kwirth gives a connection to the front
    in the iframe, and goes on giving it every time it changes. Two windows that only share postMessage, as with an
    isolated iframe.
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

const connection = (backendUrl: string, accessString = 'key'): IRemoteFrontConnection => ({ backendUrl, accessString, clusterName: 'lab', userName: 'ana', mode: 'dark' })
const settle = () => new Promise(resolve => setTimeout(resolve, 20))

// the two ends, each one seeing its own window
const pair = async () => {
    const host = new FakeWindow()
    const guest = new FakeWindow()
    guest.parent = host
    guest.posting = host
    host.posting = guest
    Object.defineProperty(globalThis, 'window', { configurable: true, value: guest })
    const tools = await import('../src/tools/RemoteFront.ts')
    const frame = { ownerDocument: { defaultView: host }, contentWindow: guest } as unknown as HTMLIFrameElement
    return { host, guest, frame, tools }
}

test('the guest starts with the connection given before it was ready', async () => {
    const { frame, tools } = await pair()
    let arrived = 0
    const link = tools.attachRemoteFront(frame, () => arrived++)
    link.update(connection('http://one'))
    const guest = await tools.acceptRemoteFront()
    assert.equal(guest.connection.backendUrl, 'http://one')
    assert.equal(arrived, 1)
    link.detach()
})

test('a guest that is ready before there is a connection waits for it', async () => {
    const { frame, tools } = await pair()
    const link = tools.attachRemoteFront(frame, () => undefined)
    const accepted = tools.acceptRemoteFront()
    await settle()
    link.update(connection('http://late'))
    assert.equal((await accepted).connection.backendUrl, 'http://late')
    link.detach()
})

test('every change arrives, the same one is not repeated, and a late handler starts with the latest', async () => {
    const { frame, tools } = await pair()
    const link = tools.attachRemoteFront(frame, () => undefined)
    link.update(connection('http://one'))
    const guest = await tools.acceptRemoteFront()
    link.update(connection('http://two'))
    await settle()
    const seen: string[] = []
    guest.onChange(c => seen.push(`${c.backendUrl} ${c.accessString}`))
    link.update(connection('http://two'))
    link.update(connection('http://two', 'other'))
    await settle()
    assert.deepEqual(seen, ['http://two key', 'http://two other'])
    link.detach()
})

test('the page loaded again in the same iframe gets the connection again', async () => {
    const { frame, tools } = await pair()
    let arrived = 0
    const link = tools.attachRemoteFront(frame, () => arrived++)
    link.update(connection('http://one'))
    await tools.acceptRemoteFront()
    const again = await tools.acceptRemoteFront()
    assert.equal(again.connection.backendUrl, 'http://one')
    assert.equal(arrived, 2)
    link.detach()
})

test('the host listens to its own iframe only', async () => {
    const { host, frame, tools } = await pair()
    let arrived = 0
    const link = tools.attachRemoteFront(frame, () => arrived++)
    link.update(connection('http://one'))
    host.posting = new FakeWindow()
    host.postMessage({ type: 'kwirth-remote-ready', page: 'x' }, '*')
    await settle()
    assert.equal(arrived, 0)
    link.detach()
})

test('the guest takes a connection from the window that holds it only', async () => {
    const { host, guest, tools } = await pair()
    const accepted = tools.acceptRemoteFront()
    const give = (from: FakeWindow, url: string) => {
        guest.posting = from
        guest.postMessage({ type: 'kwirth-remote-connection', connection: connection(url) }, '*', [new MessageChannel().port2])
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
