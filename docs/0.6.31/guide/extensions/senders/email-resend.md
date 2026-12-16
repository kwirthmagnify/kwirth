# email-resend (sender)

> **Type:** Sender<br>
> **Package:** `@kwirthmagnify/kwirth-sender-email-resend`

## What it does

The **email-resend** sender delivers messages as **email via the [Resend](https://resend.dev) API** — no SMTP server needed, just a Resend API key. A convenient alternative to `email-smtp` when you already use Resend.

## Configuration

The **connection** fields are **shared** across configs (⚙️ gear next to _Configs_); the **subject** is per-config:

![Email Resend per-config form](../../../_media/guide/sender-email-resend.png)

**Connection (shared)** — the **Base configuration** dialog (⚙️ gear next to _Configs_):

![Resend base configuration](../../../_media/guide/sender-conn-resend.png)

| Field | Type | What it does |
|---|---|---|
| **API key** * | password | Your Resend API key. |
| **From address** | text | Sender address (must be a Resend-verified domain). |
| **To address** * | text | Recipient(s). |

**Per-config:**

| Field | Type | What it does |
|---|---|---|
| **Name** * | text | Config name (`email-resend::<name>`). |
| **Default subject** | text | Subject used when a message has none. |

## What the email looks like

- **The message brings an HTML version** (some extensions prepare one for their reports): the email **is** that HTML, with the plain text inside for mail clients that do not show HTML. Since `0.1.16`.
- **It does not**: the email is **plain text**, with the level in front — `[WARNING] …`. Since `0.1.17`; before, the text went inside a monospaced box, and a `<` in it could break the email.

There is nothing to configure: it depends on what the extension sends.

## Notes

- The **API key** is a credential — treat the sender config as a secret.
- Use `email-smtp` instead if you prefer your own mail relay.

---

← Back to [Senders](index)
