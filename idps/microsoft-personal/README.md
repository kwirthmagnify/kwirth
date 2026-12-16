# kwirth-idp-microsoft-personal

Microsoft **personal account** identity provider connector for [Kwirth](https://kwirthmagnify.dev), over **OIDC**.

It lets people sign in to Kwirth with their own Microsoft account (outlook.com, hotmail.com, live.com…)
instead of a Kwirth password. They need no Microsoft 365 and no organization directory. **Work and school
accounts are not accepted.**

The connector is a thin wrapper: all the OIDC logic lives in `@kwirthmagnify/kwirth-common-back` (`oidc*`),
which the Kwirth backend exposes as a global, so the package ships **no runtime dependencies** of its own.

## Install

From Kwirth: **Manage extensions → Identity providers → Marketplace**, and install *Microsoft personal
account*. It needs no restart.

## Configuration

Configured from the connector card in **Manage extensions → Identity providers**.

| Field | Type | Required | Notes |
|-------|------|----------|-------|
| `clientId` | text | yes | Application (client) ID of the app registered at Microsoft |
| `clientSecret` | password | yes | The **Value** of the client secret (not its ID); masked in the UI |
| `scopes` | text | no | OIDC scopes; defaults to `openid email profile` |
| `redirectUri` | text | no | The **Redirect URI** Microsoft must have registered. Pre-filled with the right value; see below |

## Microsoft setup

Microsoft only signs people in to applications it knows, so Kwirth has to be registered **once**, by whoever
administers it. The people who sign in register nothing.

Registering an application needs an Azure sign-up, which can be done with a personal account. It creates a
directory that is used only to hold the registration: your users are not added to it.

In the [Azure portal](https://portal.azure.com), **App registrations → New registration**:

1. **Name**: the one people will see when they sign in, for example `Kwirth`.
2. **Supported account types**: the option for **personal Microsoft accounts only**.
3. **Redirect URI**: platform **Web**, and the value the connector card shows in its **Redirect URI** field.
   Copy it from there rather than composing it, and register it unchanged.
4. Register, and copy the **Application (client) ID** from *Overview*.
5. **Certificates & secrets → New client secret**: copy its **Value** right away, it is shown only once.

⚠️ **The secret expires.** Note the date and renew it before then, or nobody will be able to sign in this way.

### About that redirect URI

Its shape is `<scheme>://<host><ROOTPATH>/core/auth/<instanceId>/callback`, and the two parts people get
wrong are the ones Kwirth cannot work out on its own:

- **`ROOTPATH`** — the subpath Kwirth is served under. It is `/kwirth` in the stock manifest and chart, so
  most deployments need it: `https://kwirth.example.com/kwirth/core/auth/microsoft-personal/callback`. It
  is empty only when Kwirth sits at the root of its host.
- **The scheme** — inside the pod the connection is plain HTTP. If the reverse proxy does not forward
  `X-Forwarded-Proto`, the derived value comes out as `http://…` for a site the browser reached over HTTPS,
  and Microsoft rejects it. Plain `http` is only allowed on `localhost`, so
  `http://localhost:3883/core/auth/microsoft-personal/callback` is fine for development and nowhere else.

Leave the field empty and Kwirth derives the value (guessing the scheme); fill it in and that string is what
travels, in both the authorization request and the token exchange.

The browser is what follows the redirect, so Kwirth does not have to be reachable from the Internet. The
Kwirth backend does need to reach `login.microsoftonline.com`.

## Who gets in

Signing in with Microsoft is **not** by itself permission to use Kwirth. The email Microsoft returns is
matched against Kwirth's users, and the account must already exist and be bound to this provider:

1. In Kwirth's user management, add a user whose **Id** is the email of their Microsoft account.
2. Pick this provider in the **IdP** field.

These accounts belong to the person, not to your organization: when somebody leaves, remove their Kwirth user.

## Troubleshooting

The login page shows `Single Sign-On failed (<reason>)`:

| Reason | What to check |
|--------|---------------|
| `notfound` | The email Microsoft returned is not the **Id** of any Kwirth user. An account with several aliases may return a different one from the one you expect |
| `idpmismatch` | The user exists but is bound to another provider |
| `callback` | A wrong or expired client secret, or a redirect URI that is not exactly the registered one. The backend log (`AUTH`) has the cause |
| `callback`, and the log says `AADSTS90023: Public clients can't send a client secret` | The redirect URI is registered under **Mobile and desktop applications**. Under **Authentication**, delete it there and add it again under the **Web** platform |

## Choosing the account

Every sign-in shows **Microsoft's account chooser** (`prompt=select_account`), even when the browser already
has a session open, so that a different account can be used.

## Build

```bash
npm install
npm run build     # → dist/back.js + dist/package.json + dist/README.md
npm test          # checks the built connector
npm run watch     # dev: rebuilds on change (backend hot-reloads)
```

The publish goes out of `dist/`.

## Links

- Kwirth: <https://kwirthmagnify.dev>
- Source: <https://github.com/kwirthmagnify/kwirth>
