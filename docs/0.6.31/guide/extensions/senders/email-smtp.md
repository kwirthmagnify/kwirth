# email-smtp (sender)

> **Type:** Sender<br>
> **Package:** `@kwirthmagnify/kwirth-sender-email-smtp`

## What it does

The **email-smtp** sender delivers messages as **email via an SMTP server**, with support for TLS / STARTTLS / plain and optional authentication. Point it at your mail relay to turn alerts into emails.

## Configuration

Its fields split in two groups. The **connection** settings are **shared** across all this sender's configs (set them via the **⚙️ gear next to _Configs_**); the **per-config** fields differ per named config (New form):

![Email SMTP per-config form](../../../_media/guide/sender-email-smtp.png)

**Connection (shared)** — the **Base configuration** dialog (⚙️ gear next to _Configs_):

![SMTP base configuration](../../../_media/guide/sender-conn-smtp.png)

| Field | Type | What it does |
|---|---|---|
| **Host** * | text | SMTP server hostname. |
| **Port** * | number | SMTP port (e.g. 465, 587, 25). |
| **Encryption** * | select | `tls` · `starttls` · `plain`. |
| **User** | text | SMTP username (omit for unauthenticated relays). |
| **Password** | password | SMTP password. |
| **From address** * | text | Envelope/from address. |

**Per-config:**

| Field | Type | What it does |
|---|---|---|
| **Name** * | text | Config name (`email-smtp::<name>`). |
| **To address** * | text | Recipient(s). |
| **Default subject** | text | Subject used when a message has none. |

## What the email looks like

- **The message brings an HTML version** (some extensions prepare one for their reports): the email **is** that HTML, with the plain text inside for mail clients that do not show HTML. Since `0.1.15`.
- **It does not**: the email is **plain text**, with the level in front — `[WARNING] …`. Since `0.1.16`; before, the text went inside a monospaced box, and a `<` in it could break the email.

There is nothing to configure: it depends on what the extension sends.

## Notes

- Keep **several configs** for different recipients (e.g. `email-smtp::oncall`, `email-smtp::team`) sharing the same connection.
- The **password** is a credential — stored as sender config; protect access to the manager.

---

← Back to [Senders](index)
