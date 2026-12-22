import { test } from 'node:test'
import assert from 'node:assert/strict'
import { ELogSource } from '../src/common/LogTypes'
import { ILogLine } from '../src/front/LogData'
import { controllersHiddenBy, controllersOf, namespacesOf, passesKubeFilters, podsHiddenBy, podsOf } from '../src/front/kubeFilter'

const SOURCES = Object.values(ELogSource)
const K8S = [ELogSource.KUBERNETES]
const OTLP = [ELogSource.OTLP]

const line = (namespace: string, pod: string, controller?: string): ILogLine => ({ text: 'x', namespace, pod, container: 'app', controller, type: 'data' })
const shop = line('default', 'shop-7d9f-abc', 'Deployment/shop')
const db = line('data', 'db-0', 'StatefulSet/db')
const bare = line('default', 'debug')                      // a pod with no controller
const otlp: ILogLine = { ...line('default', 'shop-7d9f-abc'), source: ELogSource.OTLP }
// the core's notice, with the namespace and pod of the container it talks about
const notice: ILogLine = { text: 'Container ADDED: data/db-0/app', namespace: 'data', pod: 'db-0', container: 'app', type: 'signal' }

test('the values offered: those of the Kubernetes lines, sorted; not OTLP, not the tab\'s notices', () => {
    const lines = [db, shop, otlp, bare, notice, shop]
    assert.deepEqual(namespacesOf(lines), ['data', 'default'])
    assert.deepEqual(controllersOf(lines), ['', 'Deployment/shop', 'StatefulSet/db'], '\'\' = no controller')
    assert.deepEqual(podsOf(lines), ['db-0', 'debug', 'shop-7d9f-abc'])
    assert.deepEqual(namespacesOf([otlp]), [])
    assert.deepEqual(controllersOf([notice, shop]), ['Deployment/shop'], 'a notice offers no false (no controller)')
})

test('the tab\'s notices are never hidden by them', () => {
    assert.equal(passesKubeFilters(notice, SOURCES, ['data'], [''], ['db-0']), true)
})

test('nothing unticked: every line passes', () => {
    for (const l of [shop, db, bare, otlp]) assert.equal(passesKubeFilters(l, SOURCES, [], [], []), true)
})

test('each filter hides its unticked values; a value never unticked passes', () => {
    assert.equal(passesKubeFilters(db, SOURCES, ['data'], [], []), false)
    assert.equal(passesKubeFilters(shop, SOURCES, ['data'], [], []), true)
    assert.equal(passesKubeFilters(shop, SOURCES, [], ['Deployment/shop'], []), false)
    assert.equal(passesKubeFilters(bare, SOURCES, [], [''], []), false, '(no controller) can be unticked')
    assert.equal(passesKubeFilters(bare, SOURCES, [], ['Deployment/shop'], []), true)
    assert.equal(passesKubeFilters(db, SOURCES, [], [], ['db-0']), false)
    assert.equal(passesKubeFilters(line('new', 'arrived-later', 'Job/x'), SOURCES, ['data'], ['StatefulSet/db'], ['db-0']), true, 'a new value is seen without ticking it')
})

test('a Kubernetes filter in use leaves only Kubernetes lines; with Kubernetes unticked in Source they filter nothing', () => {
    assert.equal(passesKubeFilters(otlp, SOURCES, ['data'], [], []), false)
    assert.equal(passesKubeFilters(otlp, OTLP, ['data'], ['x'], ['y']), true, 'disabled: OTLP not hidden by them')
    assert.equal(passesKubeFilters(db, K8S, ['data'], [], []), false)
})

test('the cascade: a controller whose every line is in an unticked namespace is disabled; one with lines elsewhere is not', () => {
    const shopData = line('data', 'shop-1-xyz', 'Deployment/shop')      // the same controller name in a second namespace
    const lines = [shop, db, bare, otlp, notice]
    assert.deepEqual(controllersHiddenBy(lines, []), [])
    assert.deepEqual(controllersHiddenBy(lines, ['data']), ['StatefulSet/db'])
    assert.deepEqual(controllersHiddenBy(lines, ['default']), ['', 'Deployment/shop'])
    assert.deepEqual(controllersHiddenBy([...lines, shopData], ['default']), [''], 'Deployment/shop still has lines in data')
})

test('the cascade: a pod is disabled by its namespace or by its controller', () => {
    const lines = [shop, db, bare, otlp, notice]
    assert.deepEqual(podsHiddenBy(lines, [], []), [])
    assert.deepEqual(podsHiddenBy(lines, ['data'], []), ['db-0'])
    assert.deepEqual(podsHiddenBy(lines, [], ['Deployment/shop']), ['shop-7d9f-abc'])
    assert.deepEqual(podsHiddenBy(lines, [], ['']), ['debug'], '(no controller) unticked disables its pods')
    assert.deepEqual(podsHiddenBy(lines, ['data'], ['Deployment/shop']), ['db-0', 'shop-7d9f-abc'])
})
