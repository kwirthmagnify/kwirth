# Identity Providers (SSO connectors)

> **Type:** Identity providers<br>
> **Managed from:** ☰ → Manage extensions → Identity providers

## What an IdP connector is

An **Identity Provider (IdP) connector** lets users **sign in to kwirth with an external identity** — Google, a Microsoft personal account, GitLab or GitHub — instead of (or alongside) a local kwirth account. Each connector is an **installable extension** implementing an SSO protocol (**OIDC** or **OAuth2**) against a specific provider.

![Identity providers manager](../../../_media/guide/manage-idps.png)

The **Card / List** toggle switches to one row per extension — the same information, easier to scan once you have a few installed. Both views tell you **where each extension comes from**: the icon and chip on every row name the marketplace serving it, which matters because a private marketplace can publish its own extension under an id that also exists in the public one.

![Identity providers, list view](../../../_media/guide/manage-idps-list.png)


Each connector is a **card** showing the provider, the **protocol**, a status badge (**enabled** / **not configured**), and a **⚙️ gear** (configure) + **🗑️ delete**. You configure a connector's client id/secret and callback behind its **gear**; once configured and enabled it appears as a **"Login with …"** button on the sign-in screen.

## The bundled connectors

| Connector | Provider · protocol | For |
|---|---|---|
| **[Login with Google](google)** | `google` · **OIDC** | Google / Google Workspace accounts. |
| **[Login with a Microsoft personal account](microsoft-personal)** | `microsoft-personal` · **OIDC** | Personal Microsoft accounts (outlook.com, hotmail.com, live.com…). |
| **[Login with GitLab (cloud)](gitlab-cloud)** | `gitlab-cloud` · **OIDC** | GitLab.com (SaaS). |
| **[Login with GitLab (self-managed)](gitlab-onprem)** | `gitlab-onprem` · **OIDC** | Self-managed GitLab. |
| **[Login with GitHub (cloud)](github-cloud)** | `github-cloud` · **OAuth2** | GitHub.com (SaaS). |
| **[Login with GitHub (Enterprise)](github-onprem)** | `github-onprem` · **OAuth2** | GitHub Enterprise Server. |

## Configuring & using a connector

1. Open **☰ → Manage extensions → Identity providers** (install the connector first if it isn't listed).
2. Click its **⚙️ gear** and fill in the provider's **client id / secret** and settings; save. The badge flips from **not configured** to **enabled**.
3. Users now get a **"Login with …"** button on the login screen.

The **full step-by-step setup** for each provider (registering the OAuth app, redirect URIs, scopes, mapping identities to kwirth users) lives in the admin guide — see **[Identity Provider integration](../../admin/07-idp-integration)**.

## Admin guide

- **Install / configure / enable / remove:** all from **☰ → Manage extensions → Identity providers**, using the common flow in [Extending kwirth](../../admin/08-extending-kwirth).
- **Security:** IdP client secrets are credentials — protect them. Review the SSO **security notes** in [IdP integration](../../admin/07-idp-integration).
- **Identity mapping:** an external login must map to a kwirth user/role to get scopes — see [User management](../../admin/03-user-management) and [Security & permissions](../../admin/04-security-and-permissions).

## Notes

- **OIDC** connectors (Google, Microsoft personal account, GitLab) and **OAuth2** connectors (GitHub) differ in protocol but are configured and enabled the same way here.
- A connector shown as **not configured** is installed but not yet usable — add its credentials via the gear.

---

← Back to [Extension manuals](../index)
