import { test } from 'node:test'
import assert from 'node:assert/strict'
import { IFileObject } from '@jfvilas/react-file-manager'
import { isGatewayApiCrd, isGatewayApiObject, syncGatewayApiFolders } from '../../src/front/components/GatewayApi'
import { IMagnifyData, MagnifyData } from '../../src/front/MagnifyData'

/*
    Gateway API en Magnify (plans/magnify-gateway-api, S2). Lo que decide si un objeto o un CRD es "nuestro"
    es el GRUPO y no el kind: Istio tiene su propio 'Gateway'.
*/

test('un objeto es de Gateway API por su grupo y su kind', () => {
    assert.equal(isGatewayApiObject({ apiVersion: 'gateway.networking.k8s.io/v1', kind: 'Gateway' }), true)
    assert.equal(isGatewayApiObject({ apiVersion: 'gateway.networking.k8s.io/v1beta1', kind: 'ReferenceGrant' }), true)
    // el Gateway de Istio sigue siendo una instancia genérica de CRD
    assert.equal(isGatewayApiObject({ apiVersion: 'networking.istio.io/v1', kind: 'Gateway' }), false)
    // los 4 que la 1.7 hizo estándar entran (D2, ampliada el 2026-12-21)…
    for (const kind of ['ListenerSet', 'TLSRoute', 'TCPRoute', 'UDPRoute'])
        assert.equal(isGatewayApiObject({ apiVersion: 'gateway.networking.k8s.io/v1', kind }), true, kind)
    // …y lo demás del grupo (canal experimental) se queda en Custom
    assert.equal(isGatewayApiObject({ apiVersion: 'gateway.networking.k8s.io/v1alpha1', kind: 'BackendTrafficPolicy' }), false)
    // un grupo que solo EMPIEZA igual no cuela
    assert.equal(isGatewayApiObject({ apiVersion: 'gateway.networking.k8s.io.evil/v1', kind: 'Gateway' }), false)
    assert.equal(isGatewayApiObject(undefined), false)
    assert.equal(isGatewayApiObject({ kind: 'Gateway' }), false)
})

const crd = (group: string, kind: string) => ({ spec: { group, names: { kind } } })

test('un CRD es de Gateway API por su grupo y su kind', () => {
    assert.equal(isGatewayApiCrd(crd('gateway.networking.k8s.io', 'HTTPRoute')), true)
    assert.equal(isGatewayApiCrd(crd('networking.istio.io', 'Gateway')), false)
    assert.equal(isGatewayApiCrd(crd('gateway.networking.k8s.io', 'TCPRoute')), true)
    assert.equal(isGatewayApiCrd(crd('gateway.networking.k8s.io', 'BackendTrafficPolicy')), false)
    assert.equal(isGatewayApiCrd(undefined), false)
})

const folder = (kind: string): IFileObject => ({ name: kind, isDirectory: true, path: '/network/' + kind, layout: 'list', class: 'class' + kind, children: kind })
const crdFile = (group: string, kind: string): IFileObject => ({
    name: kind, isDirectory: false, path: '/custom/CustomResourceDefinition/' + kind, class: 'CustomResourceDefinition',
    data: { group, origin: crd(group, kind) }
})
const data = (files: IFileObject[], crdListReceived: boolean): IMagnifyData => {
    const d = new MagnifyData() as IMagnifyData
    d.files = files
    d.crdListReceived = crdListReceived
    return d
}
const at = (d: IMagnifyData, kind: string) => d.files.find(f => f.path === '/network/' + kind)!

// 🔴 PRD D4: la carpeta está siempre; si su CRD no está, dice por qué en vez de una lista vacía.
test('D4: con su CRD la carpeta es una lista; sin él, un aviso', () => {
    const d = data([folder('Gateway'), folder('HTTPRoute'), crdFile('gateway.networking.k8s.io', 'Gateway')], true)
    syncGatewayApiFolders(d)
    assert.equal(at(d, 'Gateway').layout, 'list')
    assert.equal(at(d, 'Gateway').children, 'Gateway')
    assert.equal(at(d, 'HTTPRoute').layout, 'own')
    assert.equal(typeof at(d, 'HTTPRoute').children, 'function')
})

test('D4: el Gateway de Istio no cuenta como Gateway API instalado', () => {
    const d = data([folder('Gateway'), crdFile('networking.istio.io', 'Gateway')], true)
    syncGatewayApiFolders(d)
    assert.equal(at(d, 'Gateway').layout, 'own')
})

test('D4: si se instala después, la carpeta vuelve a ser una lista', () => {
    const d = data([folder('Gateway')], true)
    syncGatewayApiFolders(d)
    assert.equal(at(d, 'Gateway').layout, 'own')
    d.files.push(crdFile('gateway.networking.k8s.io', 'Gateway'))
    syncGatewayApiFolders(d)
    assert.equal(at(d, 'Gateway').layout, 'list')
    assert.equal(at(d, 'Gateway').children, 'Gateway')
})

// Las carpetas del menú las comparten todas las pestañas: un cluster no puede cambiar la de otro.
test('la carpeta se sustituye, no se modifica', () => {
    const shared = folder('Gateway')
    const d = data([shared], true)
    syncGatewayApiFolders(d)
    assert.equal(shared.layout, 'list')
    assert.equal(shared.children, 'Gateway')
    assert.notEqual(at(d, 'Gateway'), shared)
})

test('sin carpetas no hace nada y no lanza', () => {
    const d = data([], false)
    assert.doesNotThrow(() => syncGatewayApiFolders(d))
    assert.deepEqual(d.files, [])
})
