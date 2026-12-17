import type { IExtensionRequirement } from './Marketplace'
import type { TDceTag } from './ExtensionTag'

/*
    The `dce` type's shared vocabulary (plan: plans/completed/dce/PRD.md).

    A dynamic core extension brings objects, not data: the core calls its factory once and keeps what it
    returns in a registry that hangs off a global — `global.__kwirth_dce__` in the back end,
    `window.__kwirth_dce__` in the front end — and other extensions ask for it by id. What lives here is
    what both ends and every consumer need to agree on: the registry's name, and what an entry says.
*/

/** The registry's name, the same on both ends. */
export const DCE_REGISTRY = '__kwirth_dce__'

/**
 * Where a DCE's `front.js` leaves its factory: `window.__kwirth_dce_factories__[id] = { create }`.
 * The core's loader calls `create()` and writes the result into the registry. A front script cannot
 * be handed a host as a parameter the way a back module can, so the registration is the handshake.
 */
export const DCE_FRONT_FACTORIES = '__kwirth_dce_factories__'

/**
 * How a DCE is right now, once the core has tried to load it.
 *
 * FAILED is a state and not an absence on purpose: a consumer asking for a DCE whose factory blew up
 * has to be told WHY, not "not installed". The two are fixed in different ways.
 */
export enum EDceState {
    /** Its factory ran and the instance is in the registry. */
    LOADED = 'loaded',
    /** Its factory threw, or its module exported no factory. `error` carries the cause. */
    FAILED = 'failed'
}

/** One entry of the registry: what `getDce()` reads. */
export interface IDceRegistryEntry {
    state: EDceState
    /** The object the factory returned. Only with LOADED. */
    instance?: unknown
    /** Why it did not load. Only with FAILED. */
    error?: string
}

export type TDceRegistry = Record<string, IDceRegistryEntry>

/** A consumer of a DCE, as the core finds it among what is installed. */
export interface IDceConsumer {
    type: string
    id: string
    /** The requirement as declared: which extension, at which minimum version. */
    requirement: IExtensionRequirement
}

/** An installed DCE, as the core's DCE manager keeps it in its index. */
export interface IDceMeta {
    id: string
    name: string
    displayName?: string
    version: string
    description: string
    website?: string
    installedFrom?: string
    marketplaceId?: string
    marketplaceLabel?: string
    /** Which sides the package brought. Either may be missing, never both. */
    hasBack: boolean
    hasFront: boolean
    backStored?: boolean
    frontStored?: boolean
    /** Always true (PRD RNF3): consumers keep the previous instance until the server restarts. */
    requiresRestart?: boolean
    requiresExtension?: IExtensionRequirement[]
    /** What it is for (see ExtensionTag), and the namespaced tags (`<namespace>:<value>`) the core keeps unread. */
    tags?: TDceTag[]
    /**
     * Size in bytes of the back.js the core loaded — what this DCE weighs in the server's memory. Measured
     * when the code is loaded, not stored on install: absent when the DCE has no back end or it has not
     * been loaded in this process.
     */
    backBytes?: number
    /** Size in bytes of the front.js the core serves — what every browser downloads. Absent likewise. */
    frontBytes?: number
}

/** What the core lends of its DCEs, read-only (ClusterInfo.dces; the Status channel's DCE tab). */
export interface IDceAccess {
    listInstalled(): Promise<IDceMeta[]>
    status(id: string): IDceRegistryEntry | undefined
    consumers(id: string): Promise<IDceConsumer[]>
}
