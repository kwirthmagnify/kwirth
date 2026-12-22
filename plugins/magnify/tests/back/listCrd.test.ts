import { test } from 'node:test'
import assert from 'node:assert/strict'
import { MagnifyChannel } from '../../src/back/index'

/*
    LISTCRD when Kwirth's own service account may not list a CRD (403, its ClusterRole does not reach the
    group). It reached throttleExcute (kwirth-common-back), which logs every failure as an ERROR with its
    stack: two per CRD at every Magnify start, hundreds in a cluster with operators. 0.4.1 catches the 403
    before it: one warning per CRD, trace when it repeats, and the browser answered with a 403 Status.
*/

interface ISent { command: string, data: any }

const fakeChannel = (fail: () => never) => {
    const sent: ISent[] = []
    const warnings: string[] = []
    const traces: string[] = []
    const self = {
        clusterInfo: { crdApi: { listCustomObjectForAllNamespaces: async () => fail() } },
        listCrdForbidden: new Set<string>(),
        log: {
            info: () => {},
            trace: (m: unknown) => traces.push(String(m)),
            warning: (m: unknown) => warnings.push(String(m)),
            error: () => {}
        },
        backChannelObject: {},
        sendDataMessage: (_ws: unknown, _instance: unknown, _id: string, command: string, data: string) => sent.push({ command, data: JSON.parse(data) }),
        sendSignalMessage: () => {}
    }
    return { self, sent, warnings, traces }
}

const listCrd = async (self: unknown, group: string, plural: string) => {
    const message = { id: 'm', params: [group, 'v1', plural] }
    ;(MagnifyChannel.prototype as any).executeListCrd.call(self, {}, { instanceId: 'i' }, message)
    // executeListCrd does not wait for throttleExcute: let it run
    await new Promise(resolve => setTimeout(resolve, 20))
}

test('🔴 a 403 on LISTCRD is ONE warning per CRD (trace when it repeats), never an ERROR with its stack', async () => {
    const { self, sent, warnings, traces } = fakeChannel(() => { throw { code: 403, body: '{"reason":"Forbidden"}' } })
    const errors: unknown[] = []
    const consoleError = console.error
    console.error = (...args: unknown[]) => { errors.push(args) }   // where throttleExcute logs outside the core
    try {
        await listCrd(self, 'gateway.networking.k8s.io', 'httproutes')
        await listCrd(self, 'gateway.networking.k8s.io', 'httproutes')
        await listCrd(self, 'kyverno.io', 'updaterequests')
    }
    finally {
        console.error = consoleError
    }
    assert.deepEqual(errors, [], 'throttleExcute must not see the 403')
    assert.equal(warnings.length, 2, 'one warning per distinct CRD')
    assert.ok(warnings[0].includes('httproutes.gateway.networking.k8s.io'))
    assert.ok(warnings[1].includes('updaterequests.kyverno.io'))
    assert.equal(traces.length, 1, 'the repeat of the same CRD goes to trace')
    // the browser gets an answer every time: Kubernetes' own Status, with the CRD it is about
    assert.equal(sent.length, 3)
    for (const s of sent) {
        assert.equal(s.command, 'listcrd')
        assert.equal(s.data.kind, 'Status')
        assert.equal(s.data.code, 403)
    }
    assert.deepEqual(sent[0].data.details, { group: 'gateway.networking.k8s.io', kind: 'httproutes' })
})
