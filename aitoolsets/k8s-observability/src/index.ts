import { IAiToolset, IClusterEvent, IToolHost, z } from '@kwirthmagnify/kwirth-common-ai/back'
import { ECapability, EToolEffect, EToolSensitivity, namespacedKinds } from '@kwirthmagnify/kwirth-common-ai'

/*
    Toolset `k8s-observability` — what has happened in the cluster and what the container said
    (plan: plans/ai-tools/PLAN.md, S3).

    The third package of the 43's split, and the first to use `ECapability.EVENTS`: two of its three tools
    do not call the cluster, they read the event buffer the core already keeps. That is precisely what
    makes the capability mean something — a toolset that only needs events does not get a cluster.

    The copies in `common-ai` stay FROZEN until the plugins are wired up: a fix goes here only (see the
    plan, "When the 43 get deleted").
*/

// Capabilities are asked for, not assumed: when the host does not provision them, the tool says so
// instead of blowing up inside with a 'cannot read property of undefined'.
const events = (host: IToolHost, toolName: string, args: Record<string, unknown> = {}): IClusterEvent[] => {
    host.trace(toolName, args)
    if (!host.events) throw new Error(`[k8s-observability] '${toolName}' needs the cluster event buffer and the host did not provide it`)
    return host.events.recent
}

const k8s = (host: IToolHost, toolName: string, args: Record<string, unknown> = {}) => {
    host.trace(toolName, args)
    if (!host.k8s) throw new Error(`[k8s-observability] '${toolName}' needs cluster access and the host did not provide it`)
    return host.k8s
}

/** A failure is returned as data, not as an exception: the model has to be able to read it and decide. */
const failed = (err: unknown) => ({ error: err instanceof Error ? err.message : String(err) })

/*
    0.1.1 · what is not there is SAID, and an empty buffer is not «nothing happened» (audit of 2026-12-12: a bot told a
    user a namespace that did not exist «existed and was empty»). The events of a namespace that does not exist were
    «0 events»; now it says it does not exist. Only a 404 says so: any other failure reading it does not stop the tool.
    And no events is said for what it is: the buffer holds only what Kwirth observed since it started.
*/
const httpCode = (err: unknown): number | undefined => {
    const code = (err as { code?: unknown } | undefined)?.code
    return typeof code === 'number' ? code : undefined
}

const namespaceMissing = async (host: IToolHost, namespace: string): Promise<{ error: string } | undefined> => {
    if (!host.k8s) return undefined
    try {
        await host.k8s.coreApi.readNamespace({ name: namespace })
        return undefined
    }
    catch (err) { return httpCode(err) === 404 ? { error: `Namespace '${namespace}' does not exist` } : undefined }
}

const NO_EVENTS_NOTE = 'No events in the buffer. It holds only what Kwirth observed since it started: this does not say that the object exists, nor that nothing happened before.'

/*
    An item of the buffer is of one of two kinds, and they are summarised differently:
      · a kube Event (kind: 'Event'): what matters is the reason, the message and who it points at
      · a lifecycle change of any object: what matters is what changed and whose it is
*/
const summarize = (e: IClusterEvent): Record<string, unknown> => {
    const o = e?.obj ?? {}
    if (o.kind === 'Event') {
        return {
            kind: 'Event',
            eventType: o.type,          // Normal | Warning
            reason: o.reason,
            message: o.message,
            involved: o.involvedObject
                ? { kind: o.involvedObject.kind, name: o.involvedObject.name, namespace: o.involvedObject.namespace }
                : undefined,
            count: o.count,
            lastTimestamp: o.lastTimestamp ?? o.eventTime
        }
    }
    return {
        changeType: e?.type,            // ADDED | MODIFIED | DELETED
        kind: o.kind,
        name: o.metadata?.name,
        namespace: o.metadata?.namespace
    }
}

/** The namespace of a buffer entry, whether it comes as an object of its own or pointed at by an Event. */
const namespaceOf = (e: IClusterEvent): string | undefined =>
    e?.obj?.metadata?.namespace ?? e?.obj?.involvedObject?.namespace

/** Ceiling on the log sent to the model. More than this adds nothing and eats the context window. */
const LOG_LIMIT = 15000

/** Which instance of the container the logs were read from (returned to the model, so it knows what it reads). */
enum EInstance {
    CURRENT = 'current',                    // the running one, or the only one there is
    PREVIOUS = 'previous',                  // the one before the running one: it crashed, and this one restarted
    LAST_CRASHED = 'last-crashed'           // nothing runs (CrashLoopBackOff): the latest instance IS the crashed one
}

/*
    «previous: true» for a crash, read on the cluster (2026-12-12, crash-code-2 of the Agora battery): in
    CrashLoopBackOff NO instance runs — the container waits for its back-off — so the instance that just died is the
    latest one, which `kubectl logs` reads WITHOUT --previous. --previous asks for the one before it, which the kubelet
    has already collected: «unable to retrieve container logs for containerd://…», while the cause («sh: exec:
    /app/start.sh: not found») was one call away. Decided from the pod's status, never from the text: when the
    container is not running, the crashed instance is the latest one. The status cannot be read: as asked.
*/
const crashedInstance = async (coreApi: { readNamespacedPod: (p: { name: string, namespace: string }) => Promise<unknown> }, namespace: string, name: string, container: string | undefined): Promise<EInstance> => {
    try {
        const pod = await coreApi.readNamespacedPod({ name, namespace }) as { status?: { containerStatuses?: { name: string, state?: { running?: unknown } }[] } }
        const statuses = pod?.status?.containerStatuses ?? []
        const status = container ? statuses.find(s => s.name === container) : statuses[0]
        if (!status) return EInstance.PREVIOUS
        return status.state?.running ? EInstance.PREVIOUS : EInstance.LAST_CRASHED
    }
    catch {
        return EInstance.PREVIOUS
    }
}

const k8sObservability: IAiToolset = {
    id: 'k8s-observability',
    version: '0.1.1',
    displayName: 'K8s Observability',
    description: 'Recent cluster events and container logs: what happened and what the pod said',
    requires: [ECapability.K8S, ECapability.EVENTS],
    tools: [
        {
            name: 'get_cluster_events',
            kinds: namespacedKinds('Event'),
            description: 'Returns recent Kubernetes events buffered for this cluster: kube Events (warnings like crashloops/OOM/failed scheduling) and object lifecycle changes. Optionally filter to warnings only or by namespace.',
            effect: EToolEffect.READ,
            sensitivity: EToolSensitivity.PUBLIC,
            inputSchema: z.object({
                warningsOnly: z.boolean().optional().describe('Only Warning-type kube Events'),
                namespace: z.string().optional().describe('Filter by namespace'),
                limit: z.number().optional().describe('Max events to return (default 50)')
            }),
            execute: async (args, host) => {
                const warningsOnly = Boolean(args.warningsOnly)
                const namespace = typeof args.namespace === 'string' ? args.namespace : undefined
                const limit = typeof args.limit === 'number' ? args.limit : 50

                let evs = events(host, 'get_cluster_events', { warningsOnly, namespace: namespace ?? '*', limit })
                if (warningsOnly) evs = evs.filter(e => e?.obj?.kind === 'Event' && e.obj.type === 'Warning')
                if (namespace) evs = evs.filter(e => namespaceOf(e) === namespace)
                if (namespace && evs.length === 0) {
                    const missing = await namespaceMissing(host, namespace)
                    if (missing) return missing
                }

                // The LAST ones are returned: in an event buffer the old stuff is hardly ever what is wanted.
                return { count: evs.length, events: evs.slice(-limit).map(summarize), ...(evs.length === 0 ? { note: NO_EVENTS_NOTE } : {}) }
            }
        },
        {
            name: 'get_object_events',
            kinds: namespacedKinds('Event'),
            description: 'Returns recent events for a specific Kubernetes object (by namespace and name): its lifecycle changes and related kube Events (via involvedObject).',
            effect: EToolEffect.READ,
            sensitivity: EToolSensitivity.PUBLIC,
            inputSchema: z.object({
                namespace: z.string().describe('Namespace of the object'),
                name: z.string().describe('Name of the object')
            }),
            execute: async (args, host) => {
                const namespace = String(args.namespace)
                const name = String(args.name)
                const evs = events(host, 'get_object_events', { namespace, name }).filter(e => {
                    const o = e?.obj ?? {}
                    // Two ways for an event to talk about an object: BEING the object, or pointing at it.
                    // Looking at only one leaves out precisely the interesting half — Warnings point with
                    // involvedObject.
                    const isObj = o.metadata?.namespace === namespace && o.metadata?.name === name
                    const isInvolved = o.involvedObject?.namespace === namespace && o.involvedObject?.name === name
                    return isObj || isInvolved
                })
                if (evs.length === 0) {
                    const missing = await namespaceMissing(host, namespace)
                    if (missing) return missing
                }
                return { count: evs.length, events: evs.map(summarize), ...(evs.length === 0 ? { note: NO_EVENTS_NOTE } : {}) }
            }
        },
        {
            name: 'get_pod_logs',
            kinds: namespacedKinds('Pod'),
            // ⚠️ READ but INTERNAL, and not out of excessive zeal: a log is where tokens, emails and
            // customer data end up. It changes nothing in the cluster and can show more than many write tools.
            description: 'Returns recent container logs for a pod (equivalent to kubectl logs). For a crashing pod (CrashLoopBackOff) pass previous:true to read the CRASHED container instance logs — that is where the root cause usually is: the events only say it is restarting, not why. The result says which instance was read (instance: current, previous, or last-crashed when nothing runs and the latest instance is the one that crashed).',
            effect: EToolEffect.READ,
            sensitivity: EToolSensitivity.INTERNAL,
            inputSchema: z.object({
                namespace: z.string().describe('Namespace of the pod'),
                name: z.string().describe('Name of the pod'),
                container: z.string().optional().describe('Container name (omit to use the pod default / first container)'),
                previous: z.boolean().optional().describe('Read the previous (crashed/restarted) container instance logs — key for CrashLoopBackOff'),
                tailLines: z.number().optional().describe('How many trailing lines to return (default 200)')
            }),
            execute: async (args, host) => {
                const namespace = String(args.namespace)
                const name = String(args.name)
                const container = typeof args.container === 'string' ? args.container : undefined
                const previous = Boolean(args.previous)
                const tailLines = typeof args.tailLines === 'number' ? args.tailLines : 200

                const c = k8s(host, 'get_pod_logs', { namespace, name, container: container ?? '(default)', previous, tailLines })
                try {
                    const instance = previous ? await crashedInstance(c.coreApi, namespace, name, container) : EInstance.CURRENT
                    const raw: unknown = await c.coreApi.readNamespacedPodLog({ name, namespace, container, previous: instance === EInstance.PREVIOUS, tailLines })
                    const text = typeof raw === 'string' ? raw : ((raw as { body?: string })?.body ?? JSON.stringify(raw))
                    const truncated = text.length > LOG_LIMIT
                    // It is trimmed from the END: the last thing the container said before dying is what
                    // explains the death; the startup hardly ever does.
                    return { namespace, name, container: container ?? null, previous, instance, truncated, logs: truncated ? text.slice(-LOG_LIMIT) : text }
                }
                catch (err) { return failed(err) }
            }
        }
    ]
}

export default k8sObservability
