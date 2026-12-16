// The wiring of the built connector (dist/back.js): run `npm run build` first. The OIDC flow is tested in common-back.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'

const AUTHORITY = 'https://login.microsoftonline.com/consumers/v2.0'

const calls = []
global.__kwirth_back__ = {
    kwirthCommonBack: {
        EIdpConnectorKind: { OIDC: 'oidc', OAUTH2: 'oauth2' },
        idpRedirectUriField: () => ({ name: 'redirectUri', label: 'Redirect URI', type: 'text' }),
        oidcBuildAuthorizationUrl: async (...args) => {
            calls.push(args)
            return 'https://login.example.com/authorize?state=s'
        },
        oidcHandleCallback: async (...args) => {
            calls.push(args)
            return { email: 'someone@outlook.com', emailVerified: true }
        }
    }
}
const Connector = createRequire(import.meta.url)('../dist/back.js').default
const connector = new Connector()

test('identity of the connector', () => {
    assert.equal(connector.id, 'microsoft-personal')
    assert.equal(connector.kind, 'oidc')
})

test('there is no tenant to configure, and the secret is a password field', () => {
    const schema = connector.getConfigSchema()
    assert.deepEqual(schema.map(f => f.name), ['clientId', 'clientSecret', 'scopes', 'redirectUri'])
    assert.equal(schema.find(f => f.name === 'clientSecret').type, 'password')
})

test('the authorization request goes to the personal accounts endpoint and shows the account chooser', async () => {
    calls.length = 0
    const url = new URL(await connector.buildAuthorizationUrl({ clientId: 'x' }, {}))
    assert.equal(calls[0][2], AUTHORITY)
    assert.equal(url.searchParams.get('prompt'), 'select_account')
    assert.equal(url.searchParams.get('state'), 's')
})

test('the callback uses the same endpoint and the standard issuer validation', async () => {
    calls.length = 0
    await connector.handleCallback({ clientId: 'x' }, {})
    assert.equal(calls[0][2], AUTHORITY)
    assert.deepEqual(calls[0][3], { emailClaims: ['email', 'preferred_username'], assumeVerified: true })
})
