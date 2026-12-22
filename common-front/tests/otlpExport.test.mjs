// What a channel's Settings tell applications about exporting OTLP here (otlp-metrics D11), against the built
// package: `npm run build` first, then `npm test`.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const { otlpExportEndpoint, otlpExportVariables, otlpExportNote } = require('../dist/index.js')

const routed = 'http://localhost:3883/router/ianus/ticket/uid'
const inCluster = 'http://kwirth.tools.svc:3883/kwirth/provider/otlp'

test('otlpExportEndpoint: the back\'s endpoint wins; without it, the browser\'s url', () => {
    assert.equal(otlpExportEndpoint(inCluster, routed), inCluster, 'through a router the router url never shows')
    assert.equal(otlpExportEndpoint(undefined, 'http://localhost:3883'), 'http://localhost:3883/provider/otlp')
    assert.equal(otlpExportEndpoint(undefined, undefined), '/provider/otlp')
})

test('otlpExportVariables: protocol, endpoint and service name, then the plugin\'s extra lines; no k8s attributes', () => {
    assert.equal(otlpExportVariables(inCluster, routed), [
        'OTEL_EXPORTER_OTLP_PROTOCOL=http/protobuf',
        `OTEL_EXPORTER_OTLP_ENDPOINT=${inCluster}`,
        'OTEL_SERVICE_NAME=<your-service>'
    ].join('\n'))
    assert.equal(otlpExportVariables(undefined, 'http://localhost:3883', ['OTEL_METRIC_EXPORT_INTERVAL=15000']).split('\n').slice(1).join('\n'), [
        'OTEL_EXPORTER_OTLP_ENDPOINT=http://localhost:3883/provider/otlp',
        'OTEL_SERVICE_NAME=<your-service>',
        'OTEL_METRIC_EXPORT_INTERVAL=15000'
    ].join('\n'))
    assert.doesNotMatch(otlpExportVariables(inCluster, routed), /OTEL_RESOURCE_ATTRIBUTES/)
})

test('otlpExportNote: says which address it is', () => {
    assert.match(otlpExportNote(inCluster), /inside its cluster/)
    assert.match(otlpExportNote(inCluster), /ingress/)
    assert.match(otlpExportNote(undefined), /does not run as a pod/)
})
