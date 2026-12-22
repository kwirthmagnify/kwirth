import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { V1Pod } from '@kubernetes/client-node'
import { controllerOf } from '../src/back/controller'

const pod = (owners: { kind: string, name: string, controller?: boolean }[], labels?: Record<string, string>): V1Pod =>
    ({ metadata: { ownerReferences: owners.map(o => ({ apiVersion: 'v1', uid: 'u', ...o })), labels } }) as V1Pod

test('controllerOf: a Deployment\'s pod gives the Deployment, read off its ReplicaSet and the pod-template-hash', () => {
    assert.equal(controllerOf(pod([{ kind: 'ReplicaSet', name: 'shop-7d9f8c6b5', controller: true }], { 'pod-template-hash': '7d9f8c6b5' })), 'Deployment/shop')
    assert.equal(controllerOf(pod([{ kind: 'ReplicaSet', name: 'my-api-v2-5c4d', controller: true }], { 'pod-template-hash': '5c4d' })), 'Deployment/my-api-v2', 'dashes in the name')
})

test('controllerOf: a ReplicaSet not named after the hash stays a ReplicaSet; the rest, their kind and name', () => {
    assert.equal(controllerOf(pod([{ kind: 'ReplicaSet', name: 'handmade', controller: true }], { 'pod-template-hash': 'abc' })), 'ReplicaSet/handmade')
    assert.equal(controllerOf(pod([{ kind: 'ReplicaSet', name: 'handmade-abc', controller: true }])), 'ReplicaSet/handmade-abc', 'no hash label')
    assert.equal(controllerOf(pod([{ kind: 'StatefulSet', name: 'db', controller: true }])), 'StatefulSet/db')
    assert.equal(controllerOf(pod([{ kind: 'DaemonSet', name: 'fluentd', controller: true }])), 'DaemonSet/fluentd')
    assert.equal(controllerOf(pod([{ kind: 'Job', name: 'backup-2912', controller: true }])), 'Job/backup-2912')
})

test('controllerOf: the owner marked controller wins; without the mark, the first; no owner, none', () => {
    assert.equal(controllerOf(pod([{ kind: 'ConfigMap', name: 'x' }, { kind: 'StatefulSet', name: 'db', controller: true }])), 'StatefulSet/db')
    assert.equal(controllerOf(pod([{ kind: 'Node', name: 'k3d-agent-0' }])), 'Node/k3d-agent-0', 'a static pod: its node')
    assert.equal(controllerOf(pod([])), undefined)
    assert.equal(controllerOf({} as V1Pod), undefined)
})
