import { test } from 'node:test'
import assert from 'node:assert/strict'
import { getDb, ensureSchemaOnce, physicalDbName, describeError, configure } from '../../src/back'
import { ISqlServer } from '../../src/index'

// Pure-logic unit tests (no DB driver). Behaviour against a real DB (pg) lives in pg.integration.test.ts.

test('getDb before ensureDb throws', () => {
    assert.throws(() => getDb('nope'), /before ensureDb/)
})

test('ensureSchemaOnce memoizes by schemaId', async () => {
    const db = {} as never
    let calls = 0
    await ensureSchemaOnce(db, 'memo', async () => { calls++ })
    await ensureSchemaOnce(db, 'memo', async () => { calls++ })
    assert.equal(calls, 1)
})

test('ensureSchemaOnce does NOT cache a rejected promise (retries)', async () => {
    const db = {} as never
    let calls = 0
    await assert.rejects(ensureSchemaOnce(db, 'fail', async () => { calls++; throw new Error('boom') }))
    await ensureSchemaOnce(db, 'fail', async () => { calls++ })   // reintenta (no cachea rechazo)
    assert.equal(calls, 2)
})

test('physicalDbName sanitizes and prefixes', () => {
    assert.equal(physicalDbName('Agora'), 'kwirth_agora')
    assert.equal(physicalDbName('my-plugin.x'), 'kwirth_my_plugin_x')
})

// 2026-12-01 · a DEV next to its PRE on ONE server: each installation its own databases
test('physicalDbName takes the server\'s databasePrefix; without one, kwirth_', () => {
    const server: ISqlServer = { id: 's', name: 's', client: 'pg', host: 'h', port: 5432, user: 'u', password: 'p', ssl: false }
    try {
        configure({ ...server, databasePrefix: 'kwirthdev_' })
        assert.equal(physicalDbName('Excubitor'), 'kwirthdev_excubitor')
        configure({ ...server, databasePrefix: '' })
        assert.equal(physicalDbName('excubitor'), 'kwirth_excubitor', 'empty is the default, never a bare name')
        configure(server)
        assert.equal(physicalDbName('excubitor'), 'kwirth_excubitor')
    }
    finally { configure(server) }
})

/*
    Error formatting. It matters because the case that motivates it is precisely the one where there is
    the LEAST information: with the database down, every call fails at once and they all say the same thing.
*/
test('describeError saca las causas de dentro de un AggregateError', () => {
    const err = new AggregateError([
        Object.assign(new Error('connect ECONNREFUSED 10.43.1.5:5432'), { code: 'ECONNREFUSED', address: '10.43.1.5', port: 5432 }),
        Object.assign(new Error('connect ECONNREFUSED ::1:5432'), { code: 'ECONNREFUSED', address: '::1', port: 5432 })
    ])
    // 🔴 Without this, String(err) is literally 'AggregateError' and says nothing whatsoever.
    assert.equal(String(err), 'AggregateError')
    assert.equal(describeError(err), 'AggregateError: ECONNREFUSED 10.43.1.5:5432 · ECONNREFUSED ::1:5432')
})

// Trying six addresses and failing at all of them is not six pieces of news, it is one.
test('describeError deduplica causas idénticas', () => {
    const one = () => Object.assign(new Error('x'), { code: 'ETIMEDOUT', address: '10.0.0.1', port: 5432 })
    assert.equal(describeError(new AggregateError([one(), one(), one()])), 'AggregateError: ETIMEDOUT 10.0.0.1:5432')
})

test('describeError con un error normal da su código y su destino', () => {
    assert.equal(describeError(Object.assign(new Error('nope'), { code: 'ECONNREFUSED', address: '127.0.0.1', port: 5433 })),
        'ECONNREFUSED 127.0.0.1:5433')
})

test('describeError cae al mensaje cuando no hay código', () => {
    assert.equal(describeError(new Error('relation "foo" does not exist')), 'relation "foo" does not exist')
})

test('describeError tolera basura sin romper', () => {
    assert.equal(describeError(undefined), 'undefined')
    assert.equal(describeError('plain string'), 'plain string')
})

/*
    knex no entrega un Error a su logger: entrega una CADENA que ya ha formateado, con el stack dentro.
    Tal cual, eso metía en el log cuatro líneas de internals de node que no dicen nada, y el
    AggregateError se quedaba sin desenvolver porque una cadena no tiene `.errors`.
*/
test('describeError recorta el stack de una cadena ya formateada por knex', () => {
    const knexSays = 'Acquire connection error: AggregateError [ECONNREFUSED]: \n    at internalConnectMultiple (node:net:1430:18)\n    at afterConnectMultiple (node:net:2099:7)'
    assert.equal(describeError(knexSays), 'Acquire connection error: AggregateError [ECONNREFUSED]:')
})

test('describeError deja una cadena multilínea sin stack en una sola línea', () => {
    assert.equal(describeError('Timeout acquiring a connection.\n  The pool is probably full.'), 'Timeout acquiring a connection. The pool is probably full.')
})
