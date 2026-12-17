import { Router, Request, Response, raw } from 'express'
import { IDceRegistryEntry } from '@kwirthmagnify/kwirth-common'
import { DceManager } from '../tools/DceManager'
import { ELogComponent, logError, logInfo } from '../tools/Logging'
import { ApiKeyApi } from './ApiKeyApi'
import { AuthorizationManagement } from '../tools/AuthorizationManagement'
import { frontCacheControl, isCacheableFrontRequest, sendFrontScript } from '../tools/FrontScript'

/*
    API of the `dce` type (plan: plans/completed/dce/PLAN.md, S1), mounted at /core/dces.

    The listing carries, next to each installed DCE, how its back end is RIGHT NOW (`back`: loaded, or
    failed with its cause). The index says what was installed and the registry what really loaded; a
    factory that threw shows as failed here instead of as a card that looks fine.

    `/:id/front` serves the front.js with no key, like every other extension's front: a <script> tag
    cannot send headers. It carries no secrets — it is the same code the package publishes.
*/

/**
 *  A DCE's status as the listing sends it. Its `instance` goes too — its data, the functions do not travel — but only
 *  when it CAN be serialised: an object holding a timer (a lens with its daily scan) is circular, and one such DCE
 *  turned the whole listing into a 500. Without it, the state and the cause still say how its back end is.
 */
export const serializableStatus = (entry: IDceRegistryEntry | undefined): IDceRegistryEntry | undefined => {
    if (entry?.instance === undefined) return entry
    try {
        JSON.stringify(entry.instance)
        return entry
    }
    catch {
        return { state: entry.state, error: entry.error }
    }
}

export class DceApi {
    router: Router
    private manager: DceManager
    private apiKeyApi: ApiKeyApi

    constructor(manager: DceManager, apiKeyApi: ApiKeyApi) {
        this.manager = manager
        this.apiKeyApi = apiKeyApi
        this.router = Router()
        this.addRoutes()
    }

    private addRoutes(): void {
        this.router.get('/', async (_req: Request, res: Response) => {
            try {
                const metas = await this.manager.listInstalled()
                res.json(metas.map(m => ({ ...m, back: serializableStatus(this.manager.status(m.id)) })))
            }
            catch (err) {
                res.status(500).json({ error: String(err) })
            }
        })

        this.router.get('/:id/front', async (req: Request, res: Response) => {
            try {
                const code = await this.manager.getFrontJs(req.params.id)
                if (!code) return void res.status(404).json({ error: 'DCE front.js not found' })
                const installed = (await this.manager.listInstalled()).find(d => d.id === req.params.id)?.version
                sendFrontScript(req, res, code, frontCacheControl(this.manager.isDevDce(req.params.id), isCacheableFrontRequest(req, installed)))
            }
            catch (err) {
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
                const meta = await this.manager.install(url, undefined, marketplaceId, marketplaceLabel, upgrade === true)
                logInfo(ELogComponent.CORE, `DCE installed via API: ${meta.id} v${meta.version}`)
                res.json(meta)
            }
            catch (err) {
                logError(ELogComponent.CORE, `DCE install error: ${err}`)
                res.status(500).json({ error: String(err) })
            }
        })

        this.router.post('/upload', raw({ type: 'application/octet-stream', limit: '100mb' }), async (req: Request, res: Response) => {
            if (!(await AuthorizationManagement.validKey(req, res, this.apiKeyApi))) return
            if (!Buffer.isBuffer(req.body)) return void res.status(400).json({ error: 'Expected binary body' })
            try {
                const meta = await this.manager.installFromBuffer(req.body)
                logInfo(ELogComponent.CORE, `DCE installed via upload: ${meta.id} v${meta.version}`)
                res.json(meta)
            }
            catch (err) {
                logError(ELogComponent.CORE, `DCE upload error: ${err}`)
                res.status(500).json({ error: String(err) })
            }
        })

        // 409 and not 500 when it is in use: the caller did nothing wrong, the state refuses it.
        this.router.delete('/:id', async (req: Request, res: Response) => {
            if (!(await AuthorizationManagement.validKey(req, res, this.apiKeyApi))) return
            try {
                await this.manager.uninstall(req.params.id)
                res.json({ ok: true })
            }
            catch (err) {
                const message = String(err)
                logError(ELogComponent.CORE, `DCE uninstall error: ${message}`)
                res.status(message.includes('is in use') ? 409 : 500).json({ error: message })
            }
        })
    }
}
