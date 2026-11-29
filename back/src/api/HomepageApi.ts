import { Router, Request, Response, raw } from 'express'
import { HomepageManager } from '../tools/HomepageManager'
import { ELogComponent, logError, logInfo } from '../tools/Logging'
import { ApiKeyApi } from './ApiKeyApi'
import { AuthorizationManagement } from '../tools/AuthorizationManagement'
import { frontCacheControl, isCacheableFrontRequest, sendFrontScript } from '../tools/FrontScript'

export class HomepageApi {
    router: Router
    private homepageManager: HomepageManager
    private apiKeyApi: ApiKeyApi

    constructor(homepageManager: HomepageManager, apiKeyApi: ApiKeyApi) {
        this.homepageManager = homepageManager
        this.apiKeyApi = apiKeyApi
        this.router = Router()
        this.addRoutes()
    }

    private addRoutes(): void {
        this.router.get('/', async (_req: Request, res: Response) => {
            try {
                res.json(await this.homepageManager.listInstalled())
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
                const meta = await this.homepageManager.install(url, undefined, marketplaceId, marketplaceLabel, upgrade === true)
                logInfo(ELogComponent.CORE, `Homepage installed via API: ${meta.id} v${meta.version}`)
                res.json(meta)
            } catch (err) {
                logError(ELogComponent.CORE, `Homepage install error: ${err}`)
                res.status(500).json({ error: String(err) })
            }
        })

        this.router.post('/upload', raw({ type: 'application/octet-stream', limit: '50mb' }), async (req: Request, res: Response) => {
            if (!(await AuthorizationManagement.validKey(req, res, this.apiKeyApi))) return
            if (!Buffer.isBuffer(req.body)) return void res.status(400).json({ error: 'Expected binary body' })
            try {
                const meta = await this.homepageManager.installFromBuffer(req.body)
                logInfo(ELogComponent.CORE, `Homepage installed via upload: ${meta.id} v${meta.version}`)
                res.json(meta)
            } catch (err) {
                logError(ELogComponent.CORE, `Homepage upload error: ${err}`)
                res.status(500).json({ error: String(err) })
            }
        })

        this.router.delete('/:id', async (req: Request, res: Response) => {
            if (!(await AuthorizationManagement.validKey(req, res, this.apiKeyApi))) return
            try {
                await this.homepageManager.uninstall(req.params.id)
                res.json({ ok: true })
            } catch (err) {
                res.status(500).json({ error: String(err) })
            }
        })

        this.router.get('/:id/front', async (req: Request, res: Response) => {
            try {
                if (this.homepageManager.isDevHomepage(req.params.id)) {
                    const code = this.homepageManager.getDevFrontJs(req.params.id)
                    if (!code) return void res.status(404).json({ error: 'Dev homepage front.js not found' })
                    return sendFrontScript(req, res, code, frontCacheControl(true, false))
                }
                const code = await this.homepageManager.getFrontJs(req.params.id)
                if (!code) return void res.status(404).json({ error: 'Homepage not found' })
                const installed = (await this.homepageManager.listInstalled()).find(h => h.id === req.params.id)?.version
                sendFrontScript(req, res, code, frontCacheControl(false, isCacheableFrontRequest(req, installed)))
            } catch (err) {
                res.status(500).json({ error: String(err) })
            }
        })

    }
}
