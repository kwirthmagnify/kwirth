import { Router, Request, Response, raw } from 'express'
import { PluginManager } from '../tools/PluginManager'
import { TChannelConstructor } from '../channels/IChannel'
import { ELogComponent, logError, logInfo } from '../tools/Logging'
import { ApiKeyApi } from './ApiKeyApi'
import { AuthorizationManagement } from '../tools/AuthorizationManagement'
import { frontCacheControl, isCacheableFrontRequest, sendFrontScript } from '../tools/FrontScript'

export interface IPluginApiCallbacks {
    onPluginInstalled?: (id: string) => void
    onPluginUninstalled?: (id: string) => void
}

export class PluginApi {
    router: Router
    private pluginManager: PluginManager
    private registeredChannels: Map<string, TChannelConstructor>
    private apiKeyApi: ApiKeyApi
    private callbacks: IPluginApiCallbacks

    constructor(pluginManager: PluginManager, registeredChannels: Map<string, TChannelConstructor>, apiKeyApi: ApiKeyApi, callbacks: IPluginApiCallbacks = {}) {
        this.pluginManager = pluginManager
        this.registeredChannels = registeredChannels
        this.apiKeyApi = apiKeyApi
        this.callbacks = callbacks
        this.router = Router()
        this.addRoutes()
    }

    private addRoutes(): void {
        this.router.get('/', async (_req: Request, res: Response) => {
            try {
                res.json(await this.pluginManager.listInstalled())
            } catch (err) {
                res.status(500).json({ error: String(err) })
            }
        })

        this.router.post('/install', async (req: Request, res: Response) => {
            if (!(await AuthorizationManagement.validKey(req, res, this.apiKeyApi))) return
            try {
                // 'upgrade' is the EXPLICIT permission to overwrite an existing installation. Without
                // it the manager rejects an already installed id, which is the behaviour of always.
                const { url, marketplaceId, marketplaceLabel, upgrade } = req.body
                if (!url) return void res.status(400).json({ error: 'url required' })
                const meta = await this.pluginManager.install(url, this.registeredChannels, undefined, marketplaceId, marketplaceLabel, upgrade === true)
                this.callbacks.onPluginInstalled?.(meta.id)
                logInfo(ELogComponent.CORE, `Plugin installed via API: ${meta.id} v${meta.version}`)
                res.json(meta)
            } catch (err) {
                logError(ELogComponent.CORE, `Plugin install error: ${err}`)
                res.status(500).json({ error: String(err) })
            }
        })

        this.router.post('/upload', raw({ type: 'application/octet-stream', limit: '100mb' }), async (req: Request, res: Response) => {
            if (!(await AuthorizationManagement.validKey(req, res, this.apiKeyApi))) return
            if (!Buffer.isBuffer(req.body)) return void res.status(400).json({ error: 'Expected binary body' })
            try {
                const meta = await this.pluginManager.installFromBuffer(req.body, this.registeredChannels)
                this.callbacks.onPluginInstalled?.(meta.id)
                logInfo(ELogComponent.CORE, `Plugin installed via upload: ${meta.id} v${meta.version}`)
                res.json(meta)
            } catch (err) {
                logError(ELogComponent.CORE, `Plugin upload error: ${err}`)
                res.status(500).json({ error: String(err) })
            }
        })

        this.router.delete('/:id', async (req: Request, res: Response) => {
            if (!(await AuthorizationManagement.validKey(req, res, this.apiKeyApi))) return
            try {
                await this.pluginManager.uninstall(req.params.id, this.registeredChannels, req.query.deleteConfig === 'true')
                this.callbacks.onPluginUninstalled?.(req.params.id)
                res.json({ ok: true })
            } catch (err) {
                res.status(500).json({ error: String(err) })
            }
        })

        this.router.get('/:id/front', async (req: Request, res: Response) => {
            try {
                if (this.pluginManager.isDevPlugin(req.params.id)) {
                    const code = this.pluginManager.getDevFrontJs(req.params.id)
                    if (!code) return void res.status(404).json({ error: 'Dev plugin front.js not found' })
                    return sendFrontScript(req, res, code, frontCacheControl(true, false))
                }
                const code = await this.pluginManager.getFrontJs(req.params.id)
                if (!code) return void res.status(404).json({ error: 'Plugin not found' })
                const installed = (await this.pluginManager.listInstalled()).find(p => p.id === req.params.id)?.version
                sendFrontScript(req, res, code, frontCacheControl(false, isCacheableFrontRequest(req, installed)))
            } catch (err) {
                res.status(500).json({ error: String(err) })
            }
        })

        this.router.get('/:id/version', async (req: Request, res: Response) => {
            try {
                const mtime = this.pluginManager.getDevFrontMtime(req.params.id)
                res.json({ dev: mtime !== undefined, version: mtime ?? null })
            } catch (err) {
                res.status(500).json({ error: String(err) })
            }
        })

        // The plugin's installation config (the common ExtensionConfigStore). The same pattern as ProviderApi.
        this.router.get('/:id/config', async (req: Request, res: Response) => {
            if (!(await AuthorizationManagement.validKey(req, res, this.apiKeyApi))) return
            res.json(await this.pluginManager.getConfig(req.params.id))
        })

        this.router.put('/:id/config', async (req: Request, res: Response) => {
            if (!(await AuthorizationManagement.validKey(req, res, this.apiKeyApi))) return
            if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) return void res.status(400).json({ error: 'Expected a JSON object' })
            try {
                // What does not fit the plugin's configSchema is a 400 naming every field, nothing saved
                const errors = await this.pluginManager.saveConfig(req.params.id, req.body as Record<string, unknown>)
                if (errors.length > 0) return void res.status(400).json({ error: errors.map(e => e.message).join('; '), fields: errors })
                res.json({ ok: true })
            } catch (err) {
                res.status(500).json({ error: String(err) })
            }
        })
    }
}
