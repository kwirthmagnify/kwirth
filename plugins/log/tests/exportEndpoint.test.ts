import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { CoreV1Api, V1Pod, V1Service } from '@kubernetes/client-node'
import { endpointFrom, inClusterEndpoint, portToListener, selects } from '../src/back/exportEndpoint'
import { exportEndpoint, exportNote, exportVariables } from '../src/front/exportInfo'

const pod = (labels: Record<string, string>, ports: { containerPort: number, name?: string }[] = [{ containerPort: 3883, name: 'http' }]): V1Pod =>
    ({ metadata: { name: 'kwirth-abc', labels }, spec: { containers: [{ name: 'kwirth', ports }] } }) as V1Pod

const service = (name: string, selector: Record<string, string> | undefined, ports: { port: number, targetPort?: number | string }[]): V1Service =>
    ({ metadata: { name }, spec: { selector, ports } }) as V1Service

test('selects: every label of the selector on the pod; an empty selector selects nothing', () => {
    assert.equal(selects({ app: 'kwirth' }, { app: 'kwirth', tier: 'back' }), true)
    assert.equal(selects({ app: 'kwirth', tier: 'front' }, { app: 'kwirth', tier: 'back' }), false)
    assert.equal(selects({}, { app: 'kwirth' }), false, 'a selector-less Service (headless, external) is not ours')
    assert.equal(selects(undefined, { app: 'kwirth' }), false)
    assert.equal(selects({ app: 'kwirth' }, undefined), false)
})

test('portToListener: by target number, by the container port\'s name, or by the port itself when there is no target', () => {
    const p = pod({ app: 'kwirth' })
    assert.equal(portToListener([{ port: 80, targetPort: 3883 }], p, 3883)?.port, 80)
    assert.equal(portToListener([{ port: 80, targetPort: 'http' }], p, 3883)?.port, 80)
    assert.equal(portToListener([{ port: 3883 }], p, 3883)?.port, 3883)
    assert.equal(portToListener([{ port: 80, targetPort: '3883' }], p, 3883)?.port, 80)
    assert.equal(portToListener([{ port: 9090, targetPort: 9090 }, { port: 443, targetPort: 'https' }], p, 3883), undefined)
    assert.equal(portToListener(undefined, p, 3883), undefined)
})

test('endpointFrom: the Service that selects the pod and reaches its port, with the root path', () => {
    const p = pod({ app: 'kwirth' })
    const services = [
        service('other', { app: 'nginx' }, [{ port: 80, targetPort: 3883 }]),
        service('kwirth-metrics', { app: 'kwirth' }, [{ port: 9090, targetPort: 9090 }]),
        service('kwirth', { app: 'kwirth' }, [{ port: 3883, targetPort: 'http' }])
    ]
    assert.equal(endpointFrom('tools', p, services, 3883, '/kwirth'), 'http://kwirth.tools.svc:3883/kwirth/provider/otlp')
    assert.equal(endpointFrom('tools', p, services, 3883, ''), 'http://kwirth.tools.svc:3883/provider/otlp')
    assert.equal(endpointFrom('tools', p, [services[0], services[1]], 3883, ''), undefined, 'no Service leads to it')
    assert.equal(endpointFrom('tools', p, [], 3883, ''), undefined)
})

test('inClusterEndpoint: without the core API or a pod name, nothing; outside a pod (no namespace file), nothing', async () => {
    assert.equal(await inClusterEndpoint(undefined), undefined)
    const saved = process.env.HOSTNAME
    let asked = false
    const api = {
        readNamespacedPod: async () => { asked = true; return pod({ app: 'kwirth' }) },
        listNamespacedService: async () => { asked = true; return { items: [] } }
    } as unknown as CoreV1Api
    try {
        delete process.env.HOSTNAME
        assert.equal(await inClusterEndpoint(api), undefined)
        process.env.HOSTNAME = 'kwirth-abc'
        // the harness does not run in a pod: the service account's namespace file is not there
        assert.equal(await inClusterEndpoint(api), undefined)
        assert.equal(asked, false, 'outside a pod the API is never asked')
    }
    finally {
        if (saved === undefined) delete process.env.HOSTNAME
        else process.env.HOSTNAME = saved
    }
})

test('front: the back\'s endpoint wins; without it, the browser\'s url; and the note says which one it is', () => {
    const routed = 'http://localhost:3883/router/ianus/ticket/uid'
    const info = { inClusterEndpoint: 'http://kwirth.tools.svc:3883/kwirth/provider/otlp' }
    assert.equal(exportEndpoint(info, routed), info.inClusterEndpoint, 'through a router the router url never shows')
    assert.equal(exportEndpoint(undefined, 'http://localhost:3883'), 'http://localhost:3883/provider/otlp')
    assert.equal(exportEndpoint({}, 'http://localhost:3883'), 'http://localhost:3883/provider/otlp')
    assert.equal(exportEndpoint(undefined, undefined), '/provider/otlp')
    assert.equal(exportVariables(info, routed), [
        'OTEL_EXPORTER_OTLP_PROTOCOL=http/protobuf',
        'OTEL_EXPORTER_OTLP_ENDPOINT=http://kwirth.tools.svc:3883/kwirth/provider/otlp',
        'OTEL_SERVICE_NAME=<your-service>',
        'OTEL_RESOURCE_ATTRIBUTES=k8s.namespace.name=$(K8S_NAMESPACE),k8s.pod.name=$(K8S_POD),k8s.container.name=<container>'
    ].join('\n'), 'with the k8s attributes a log needs to find its container')
    assert.match(exportNote(info), /inside its cluster/)
    assert.match(exportNote(info), /ingress/)
    assert.match(exportNote(undefined), /does not run as a pod/)
})
