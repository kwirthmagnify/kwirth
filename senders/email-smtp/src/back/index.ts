import { ISender, ISenderAccess, ISenderConfig, ISenderFieldDef, ISenderMessage } from '@kwirthmagnify/kwirth-common-back'
// A VALUE import (an enum) from the light library, not from common-back: from there it would bundle all of common-back.
import { ESenderMime } from '@kwirthmagnify/kwirth-common'
import nodemailer, { Transporter } from 'nodemailer'

export interface ISmtpSenderConfig extends ISenderConfig {
    name: string
    host: string
    port: number
    // 'tls'      → secure: true  (SMTPS, typically port 465)
    // 'starttls' → secure: false + requireTLS: true (STARTTLS, typically port 587)
    // 'plain'    → secure: false + ignoreTLS: true  (no encryption, typically port 25)
    encryption: 'tls' | 'starttls' | 'plain'
    // omit user/pass for unauthenticated relays
    user?: string
    pass?: string
    from: string
    to: string | string[]
    subject?: string
}

export class SmtpSender implements ISender {
    readonly id = 'email-smtp'
    readonly senderType = 'output' as const
    private configs = new Map<string, ISmtpSenderConfig>()
    getNodeMeta() { return { label: 'Email (SMTP)', icon: 'Email' } }
    private transporters = new Map<string, Transporter>()

    addConfig(config: ISenderConfig): void {
        const sc = config as ISmtpSenderConfig
        this.configs.set(sc.name, sc)
        this.transporters.set(sc.name, this.createTransporter(sc))
    }

    removeConfig(name: string): void {
        this.transporters.get(name)?.close()
        this.configs.delete(name)
        this.transporters.delete(name)
    }

    hasConfig(name: string): boolean {
        return this.configs.has(name)
    }

    getConfigNames(): string[] {
        return Array.from(this.configs.keys())
    }

    async send(configName: string, message: ISenderMessage): Promise<void> {
        const config = this.configs.get(configName)
        const transporter = this.transporters.get(configName)
        if (!config || !transporter) throw new Error(`SmtpSender: config '${configName}' not found`)

        const to = message.to ?? config.to
        const subject = message.subject ?? config.subject ?? '(no subject)'
        const level = message.level ?? 'info'
        // An HTML rendition of the message, if it brings one, is the mail itself, with the plain body as its text
        // part (multipart/alternative).
        // Without one, PLAIN TEXT (0.1.16). It used to be the body wrapped in a monospace `<pre>`, which mail
        // clients paint as a boxed block of code — and without escaping, so a '<' in the body broke the mail.
        const rendered = message.alternatives?.find(a => a.mime === ESenderMime.HTML)?.content
        if (rendered) await transporter.sendMail({ from: config.from, to, subject, html: rendered, text: message.body })
        else await transporter.sendMail({ from: config.from, to, subject, text: `[${level.toUpperCase()}] ${message.body}` })
    }

    getConfigSchema(): ISenderFieldDef[] {
        return [
            { name: 'name', label: 'Name', required: true },
            { name: 'host', label: 'Host', required: true, common: true },
            { name: 'port', label: 'Port', type: 'number', required: true, common: true },
            { name: 'encryption', label: 'Encryption', type: 'select', options: ['tls', 'starttls', 'plain'], required: true, common: true },
            { name: 'user', label: 'User', common: true },
            { name: 'pass', label: 'Password', type: 'password', common: true },
            { name: 'from', label: 'From address', required: true, common: true },
            { name: 'to', label: 'To address', required: true },
            { name: 'subject', label: 'Default subject' },
        ]
    }

    async startSender(_senders: ISenderAccess): Promise<void> {}

    async stopSender(): Promise<void> {
        for (const transporter of this.transporters.values()) transporter.close()
    }

    private createTransporter(sc: ISmtpSenderConfig): Transporter {
        const auth = sc.user && sc.pass ? { user: sc.user, pass: sc.pass } : undefined

        switch (sc.encryption) {
            case 'tls':
                return nodemailer.createTransport({ host: sc.host, port: sc.port, secure: true, auth })
            case 'starttls':
                return nodemailer.createTransport({ host: sc.host, port: sc.port, secure: false, requireTLS: true, auth })
            case 'plain':
                return nodemailer.createTransport({ host: sc.host, port: sc.port, secure: false, ignoreTLS: true, auth })
        }
    }
}

export default SmtpSender
