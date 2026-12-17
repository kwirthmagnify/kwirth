import { sha256 } from 'js-sha256'
import { AccessKey, accessKeySerialize } from '@kwirthmagnify/kwirth-common'

/*
    Signs in to the other Kwirth from the start dialog, through the url the core gives the tab (direct, or the
    router's with the ticket of the moment). The password goes the way Kwirth's own login sends it (sha256) and is
    never kept: only the key that comes back. What each answer means is the remote's POST /login
    (back/src/api/LoginApi.ts):
      200  the key, in the body
      201  right password, but the user must change it first: no key is given
      401  wrong user or password, or a user of an identity provider, who has no password there
      403  { refusal: 'ipnotallowed' } when the remote's login IP filter leaves this address out
      429  too many attempts, with Retry-After in seconds
    Returns the key; anything else is thrown as an Error with the message for the user.
*/
export const signInToRemote = async (clusterUrl: string, user: string, password: string): Promise<string> => {
    let response: Response
    try {
        response = await fetch(`${clusterUrl}/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ user, password: sha256(password) }) })
    }
    catch (err) {
        throw new Error(`That Kwirth could not be reached: ${err instanceof Error ? err.message : String(err)}`)
    }
    let body: unknown = undefined
    try { body = await response.json() } catch { /* 201 and some refusals carry no JSON */ }
    switch (response.status) {
        case 200: {
            const accessKey = body && typeof body === 'object' ? (body as { accessKey?: AccessKey }).accessKey : undefined
            if (!accessKey || typeof accessKey.id !== 'string' || typeof accessKey.type !== 'string') throw new Error('That Kwirth accepted the sign-in but sent no access key.')
            return accessKeySerialize(accessKey)
        }
        case 201:
            throw new Error('This user has to change its password before signing in. Sign in to that Kwirth directly to change it, then come back.')
        case 401:
            throw new Error('Invalid user or password. Users who sign in to that Kwirth through an identity provider (SSO) cannot sign in from here.')
        case 403: {
            const refusal = body && typeof body === 'object' ? (body as { refusal?: unknown }).refusal : undefined
            throw new Error(refusal === 'ipnotallowed' ? 'That Kwirth does not allow signing in from this address.' : 'That Kwirth refused the sign-in (HTTP 403).')
        }
        case 429: {
            const seconds = Number(response.headers.get('Retry-After'))
            throw new Error(`Too many sign-in attempts.${Number.isFinite(seconds) && seconds > 0 ? ` Try again in ${Math.ceil(seconds)} s.` : ' Try again later.'}`)
        }
        default:
            throw new Error(`Sign-in failed (HTTP ${response.status}).`)
    }
}
