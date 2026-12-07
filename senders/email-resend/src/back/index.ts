import { ISender, ISenderAccess, ISenderConfig, ISenderFieldDef, ISenderMessage } from '@kwirthmagnify/kwirth-common-back'
// A VALUE import (an enum) from the light library, not from common-back: from there it would bundle all of common-back.
import { ESenderMime } from '@kwirthmagnify/kwirth-common'
import { Resend } from 'resend'

export interface IEmailSenderConfig extends ISenderConfig {
    name: string
    apiKey: string
    from?: string       // sender address, defaults to 'kwirth@resend.dev'
    to: string | string[]
    subject?: string    // default subject if ISenderMessage.subject is not set
}

export class EmailSender implements ISender {
    readonly id = 'email-resend'
    readonly senderType = 'output' as const
    private configs = new Map<string, IEmailSenderConfig>()
    getNodeMeta() { return { label: 'Email (Resend)', icon: 'Email' } }
    private clients = new Map<string, Resend>()

    addConfig(config: ISenderConfig): void {
        const ec = config as IEmailSenderConfig
        this.configs.set(ec.name, ec)
        this.clients.set(ec.name, new Resend(ec.apiKey))
    }

    removeConfig(name: string): void {
        this.configs.delete(name)
        this.clients.delete(name)
    }

    hasConfig(name: string): boolean {
        return this.configs.has(name)
    }

    getConfigNames(): string[] {
        return Array.from(this.configs.keys())
    }

    async send(configName: string, message: ISenderMessage): Promise<void> {
        const config = this.configs.get(configName)
        const client = this.clients.get(configName)
        if (!config || !client) throw new Error(`EmailSender: config '${configName}' not found`)

        const from = config.from ?? 'kwirth@resend.dev'
        const to = message.to ?? config.to
        const subject = message.subject ?? config.subject ?? '(no subject)'

        const level = message.level ?? 'info'
        const levelTag = `[${level.toUpperCase()}] `
        // An HTML rendition of the message, if it brings one, is the mail itself, with the plain body as its text
        // part.
        // Without one, PLAIN TEXT (0.1.17). It used to be the body wrapped in a monospace `<pre>`, which mail
        // clients paint as a boxed block of code — and without escaping, so a '<' in the body broke the mail.
        const rendered = message.alternatives?.find(a => a.mime === ESenderMime.HTML)?.content
        const { error } = rendered
            ? await client.emails.send({ from, to, subject, html: rendered, text: message.body })
            : await client.emails.send({ from, to, subject, text: `${levelTag}${message.body}` })
        if (error) throw new Error(`EmailSender: Resend error — ${error.message}`)
    }

    getConfigSchema(): ISenderFieldDef[] {
        return [
            { name: 'name', label: 'Name', required: true },
            { name: 'apiKey', label: 'API key', required: true, type: 'password', common: true },
            { name: 'from', label: 'From address', common: true },
            { name: 'to', label: 'To address', required: true, common: true },
            { name: 'subject', label: 'Default subject' },
        ]
    }

    async startSender(_senders: ISenderAccess): Promise<void> {}
    async stopSender(): Promise<void> {}
}

export default EmailSender
