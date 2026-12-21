#!/usr/bin/env node
/*
    Sets a new password for 'admin' in the users file of a kwirth that keeps its data on disk
    (<store>/secrets/kwirth-users). The other users are left exactly as they are.

    Two formats, told apart by the content:
      - encrypted (the default store, the desktop app, ECS): base64(iv[12] | tag[16] | aes-256-gcm(JSON)),
        key = sha256(master key), as back/src/tools/NodeSecrets.ts writes it. It needs the master key.
      - plain JSON (Docker with the plain store), as back/src/tools/DockerSecrets.ts writes it.
    The stored password is bcrypt(sha256(clear)), as the core writes it.

    It needs bcryptjs, resolved from the CURRENT directory: run it where 'npm install bcryptjs' was run.

    node reset-admin-password.mjs <kwirth-users file> <new password> [master key]

    It writes <kwirth-users file>.new and verifies it; copy that over the original with kwirth stopped.
*/
import crypto from 'crypto'
import fs from 'fs'
import path from 'path'
import { createRequire } from 'module'

const [file, password, masterKey] = process.argv.slice(2)
if (!file || !password) {
    console.error('Usage: node reset-admin-password.mjs <kwirth-users file> <new password> [master key]')
    process.exit(1)
}

let bcrypt
try {
    bcrypt = createRequire(path.join(process.cwd(), 'noop.js'))('bcryptjs')
}
catch {
    console.error(`bcryptjs is not installed here: run 'npm install bcryptjs' in ${process.cwd()} first.`)
    process.exit(1)
}

const raw = fs.readFileSync(file, 'utf-8').trim()
const plain = raw.startsWith('{')
if (!plain && !masterKey) {
    console.error('The file is encrypted: pass the master key as the third argument.')
    process.exit(1)
}
const key = plain ? undefined : crypto.createHash('sha256').update(masterKey).digest()

const decrypt = (encoded) => {
    const buf = Buffer.from(encoded.trim(), 'base64')
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, buf.subarray(0, 12))
    decipher.setAuthTag(buf.subarray(12, 28))
    return decipher.update(buf.subarray(28)) + decipher.final('utf-8')
}

const encrypt = (text) => {
    const iv = crypto.randomBytes(12)
    const cipher = crypto.createCipheriv('aes-256-gcm', key, iv)
    const data = Buffer.concat([cipher.update(text, 'utf-8'), cipher.final()])
    return Buffer.concat([iv, cipher.getAuthTag(), data]).toString('base64')
}

const load = (content) => JSON.parse(plain ? content : decrypt(content))
const save = (users) => plain ? JSON.stringify(users) : encrypt(JSON.stringify(users))

let users
try {
    users = load(raw)
}
catch (err) {
    console.error(plain ? `The file is not valid JSON (${err.message}).` : `It cannot be decrypted with that master key (${err.message}).`)
    process.exit(2)
}

console.log(`Users in the file: ${Object.keys(users).join(', ')}`)
const sha = crypto.createHash('sha256').update(password).digest('hex')
const admin = users.admin
    ? JSON.parse(Buffer.from(users.admin, 'base64').toString('utf-8'))
    : { id: 'admin', name: 'admin', resources: 'cluster,admin::::' }
admin.password = bcrypt.hashSync(sha, 10)
users.admin = Buffer.from(JSON.stringify(admin)).toString('base64')

const target = `${file}.new`
fs.writeFileSync(target, save(users))

// read back what was written: it must load and verify the new password
const check = JSON.parse(Buffer.from(load(fs.readFileSync(target, 'utf-8')).admin, 'base64').toString('utf-8'))
if (!bcrypt.compareSync(sha, check.password)) {
    console.error(`${target} was written but the new password does not verify against it: do not use it.`)
    process.exit(3)
}
console.log(`Written ${target}: admin '${check.name}', resources '${check.resources}', new password verified.`)
