import { EIdpConnectorKind, IIdpAuthContext, IIdpCallbackContext, IIdpConfigFieldDef, IIdpConnector, IIdpIdentity, idpRedirectUriField, oidcBuildAuthorizationUrl, oidcHandleCallback } from '@kwirthmagnify/kwirth-common-back'

/*
    Microsoft PERSONAL accounts (outlook.com, hotmail.com, live.com...) over OIDC. A thin artefact: the OIDC
    logic lives in common-back (oidc*), which the back end exposes as a global. Zero runtime dependencies of
    its own.

    'consumers' is Microsoft's endpoint for personal accounts only. Its issuer is FIXED (the one tenant every
    personal account belongs to), so the standard validation of `iss` already rejects the token of a work or
    school account: there is no tenant to configure.

    Microsoft does not emit `email_verified`, hence `assumeVerified`. The gate also requires a Kwirth user with
    that email bound to this IdP.
*/
const AUTHORITY = 'https://login.microsoftonline.com/consumers/v2.0'
const EMAIL_CLAIMS = ['email', 'preferred_username']

export default class MicrosoftPersonalConnector implements IIdpConnector {
    id = 'microsoft-personal'
    label = 'Login with a Microsoft personal account'
    kind = EIdpConnectorKind.OIDC

    getConfigSchema(): IIdpConfigFieldDef[] {
        return [
            { name: 'clientId', label: 'Application (client) ID', type: 'text', required: true },
            { name: 'clientSecret', label: 'Client Secret', type: 'password', required: true },
            { name: 'scopes', label: 'Scopes', type: 'text' },
            // Microsoft calls it 'Redirect URI' too, and it has to be the SAME string in both places. Empty =
            // the value the core derives, which a reverse proxy can get wrong (scheme and ROOTPATH).
            idpRedirectUriField()
        ]
    }

    // prompt=select_account: without it Microsoft may sign in silently with the account the browser has open
    async buildAuthorizationUrl(config: Record<string, unknown>, ctx: IIdpAuthContext): Promise<string> {
        const url = new URL(await oidcBuildAuthorizationUrl(config, ctx, AUTHORITY))
        url.searchParams.set('prompt', 'select_account')
        return url.toString()
    }

    handleCallback(config: Record<string, unknown>, ctx: IIdpCallbackContext): Promise<IIdpIdentity> {
        return oidcHandleCallback(config, ctx, AUTHORITY, { emailClaims: EMAIL_CLAIMS, assumeVerified: true })
    }
}
