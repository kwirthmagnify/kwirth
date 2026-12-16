# Microsoft personal account (IdP connector)

> **Type:** Identity provider connector<br>
> **Protocol:** OIDC<br>
> **Provider id:** `microsoft-personal`

## What it does

Lets users **sign in to kwirth with their own Microsoft account** — outlook.com, hotmail.com, live.com… — via **OpenID Connect**. Once configured and enabled, a **"Login with a Microsoft personal account"** button appears on the sign-in screen.

It is for organizations that have **neither Microsoft 365 nor a Microsoft organization directory**: the people who sign in need nothing but their personal account. **Work and school accounts are not accepted.**

## Configuration

Open **☰ → Manage extensions → Identity providers → Login with a Microsoft personal account → ⚙️**:

| Field | What it does |
|---|---|
| **Login button label** | Text shown on the login-screen button. |
| **Enabled (show on login screen)** | Toggle the connector on/off for users. |
| **Application (client) ID** * | The ID of the application you register at Microsoft (Step 1). |
| **Client Secret** * | The **Value** of its client secret — not the *Secret ID*. |
| **Scopes** | OIDC scopes to request (leave empty for default `openid email profile`). |
| **Redirect URI** | The callback Microsoft must have registered. Pre-filled with the right value. |

## Setup

### Step 1 — Register kwirth at Microsoft

Microsoft only signs people in to applications it knows, so kwirth is registered **once**, by whoever administers it. The people who sign in register nothing.

Registering an application needs an Azure sign-up, which can be done **with a personal account**. It creates a directory that is used only to hold the registration: your users are not added to it.

1. Open the [Azure portal](https://portal.azure.com) and go to **App registrations → New registration**.
2. **Name**: the one people will see when they sign in, for example `Kwirth`.
3. **Supported account types**: the option for **personal Microsoft accounts only**.
4. **Redirect URI**: choose the **Web** platform and paste your kwirth callback URL:

| Environment | Redirect URI |
|---|---|
| Any deployment | copy it from the connector's own **Redirect URI** field (Step 2) |
| Local development | `http://localhost:3883/core/auth/microsoft-personal/callback` |

5. Register, and copy the **Application (client) ID** from *Overview*.
6. Open **Certificates & secrets → New client secret** and copy its **Value** right away: it is shown only once.

> **The platform has to be Web.** Under *Mobile and desktop applications* Microsoft takes kwirth for a
> public client and rejects the sign-in at the last step (see [Troubleshooting](#troubleshooting)).

> **Copy the redirect URI, do not compose it.** Its shape is
> `<scheme>://<host><ROOTPATH>/core/auth/microsoft-personal/callback`, and the two parts people get wrong
> are the **`ROOTPATH`** subpath (`/kwirth` in the stock manifest and chart, so **most deployments need
> it**) and the **scheme** (`http` is only allowed on `localhost`). The connector shows the right value;
> register it unchanged. See
> [Identity Provider integration](../../admin/07-idp-integration?id=the-redirect-uri).

> **The client secret expires.** Note the date and renew it before then, or nobody will be able to sign in this way.

### Step 2 — Configure the connector in kwirth

As admin, open **☰ → Manage extensions → Identity providers**, find the **Microsoft personal account** card (install it from the marketplace if it isn't there) and click **⚙️ Settings**:

1. **Application (client) ID** and **Client Secret**: paste the values from Step 1.
2. **Scopes**: leave empty to use the default.
3. **Redirect URI**: check that it is exactly the one you registered.
4. Enable the toggle and save. No restart is needed.

### Step 3 — Create users in kwirth

From **User security** (admin only): create a user whose **Id is the email of their Microsoft account**, set **IdP** to this connector, assign resources, and save.

## Troubleshooting

When a sign-in fails, the login page shows `Single Sign-On failed (<reason>)`:

| Reason | What to check |
|---|---|
| `notfound` | The email Microsoft returned is not the **Id** of any kwirth user. An account with several aliases may return a different one from the one you expect. |
| `idpmismatch` | The user exists but is bound to another provider. |
| `callback` | A wrong or expired client secret, or a redirect URI that is not exactly the registered one. The backend log (`auth`) has the cause. |
| `callback`, and the log says `AADSTS90023: Public clients can't send a client secret` | The redirect URI is registered under **Mobile and desktop applications**. In the Azure portal, under **Authentication**, delete it there and add it again under the **Web** platform. |

## Notes

- Every sign-in shows **Microsoft's account chooser**, even when the browser already has a session open, so that a different account can be used.
- Only users you created in kwirth and bound to this connector can enter. With [signup](../../admin/07-idp-integration?id=signup-access-requests) on and no allowed domains, **anyone with a Microsoft personal account can ask for access**.
- These accounts belong to the person, not to your organization: when somebody leaves, **remove their kwirth user**.
- The kwirth backend needs to reach `login.microsoftonline.com`. Kwirth itself does not have to be reachable from the Internet.

---

← Back to [Identity providers](index)
