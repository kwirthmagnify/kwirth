import { IAiToolset, IMetricsNodeSample, IMetricsSample, IToolHost, defineTool, z } from '@kwirthmagnify/kwirth-common-ai/back'
import { ECapability, EToolEffect, EToolSensitivity, clusterKinds, namespacedKinds } from '@kwirthmagnify/kwirth-common-ai'

/*
    Toolset `k8s-metrics` — how much the cluster consumes, and how much it was consuming a while ago
    (plan: plans/ai-tools/PLAN.md, S3).

    It is the first to use `ECapability.METRICS`. The core keeps the samples in memory: nothing is asked
    of the cluster here to read them, only to resolve WHICH pods belong to a deployment.

    The seven come in pairs: the one for right now and the one for the last N readings. The historical one
    is no luxury — 90% CPU says nothing on its own; what says something is that five readings ago it was at 20%.
*/

const metrics = (host: IToolHost, toolName: string, args: Record<string, unknown> = {}): IMetricsSample[] => {
    host.trace(toolName, args)
    if (!host.metrics) throw new Error(`[k8s-metrics] '${toolName}' needs cluster metrics and the host did not provide it`)
    return host.metrics.samples
}

const k8s = (host: IToolHost) => {
    if (!host.k8s) throw new Error('[k8s-metrics] this tool needs cluster access and the host did not provide it')
    return host.k8s
}

const failed = (err: unknown) => ({ error: err instanceof Error ? err.message : String(err) })

/** There are no readings yet. It is a normal state at startup, not a failure: it is said as such. */
const NO_METRICS = { error: 'No metrics available yet' }

const DEFAULT_COUNT = 5
const NANO = 1_000_000
const MB = 1024 * 1024
const GB = 1024 * 1024 * 1024

const round2 = (n: number) => Math.round(n * 100) / 100

/** The cluster's usage summary in one reading. The same format for the current one and the historical ones. */
const clusterUsage = (sample: IMetricsSample) => ({
    vcpus: sample.cluster.vcpus,
    memoryGB: round2(sample.cluster.memory / GB),
    cpuUsagePercent: round2(sample.cluster.cpuUsage),
    memoryUsagePercent: round2(sample.cluster.memoryUsage),
    networkTxMbps: round2(sample.cluster.txmbps),
    networkRxMbps: round2(sample.cluster.rxmbps)
})

const nodeUsage = (node: IMetricsNodeSample) => ({
    name: node.name,
    cpuMillicores: Math.round((node.summary?.cpu?.usageNanoCores ?? 0) / NANO),
    memoryMB: Math.round((node.summary?.memory?.workingSetBytes ?? 0) / MB),
    timestamp: node.timestamp
})

const filterNodes = (sample: IMetricsSample, nodeName?: string): IMetricsNodeSample[] =>
    nodeName ? sample.nodes.filter(n => n.name === nodeName) : sample.nodes

/**
 * Adds up the consumption of the pods in a reading that match the filter.
 *
 * It is walked PER NODE because that is how the samples come: a single deployment has its pods spread
 * out, and adding up only the first node would give a low figure that looks correct.
 */
const sumPods = (sample: IMetricsSample, matches: (namespace?: string, name?: string) => boolean) => {
    let cpu = 0
    let mem = 0
    let podCount = 0
    for (const node of sample.nodes) {
        for (const pod of node.summary?.pods ?? []) {
            if (!matches(pod.podRef?.namespace, pod.podRef?.name)) continue
            cpu += pod.cpu?.usageNanoCores ?? 0
            mem += pod.memory?.workingSetBytes ?? 0
            podCount++
        }
    }
    return { podCount, cpuMillicores: Math.round(cpu / NANO), memoryMB: Math.round(mem / MB), timestamp: sample.nodes[0]?.timestamp }
}

/*
    0.1.2 · what is not there is SAID, never given as zero (audit of 2026-12-12: a bot told a user a namespace that did
    not exist «existed and was empty»; here a missing namespace gave readings at zero, a missing node an empty list,
    and a restarted deployment's older readings «0 m CPU»). Only a 404 says it is not there.
*/
const httpCode = (err: unknown): number | undefined => {
    const code = (err as { code?: unknown } | undefined)?.code
    return typeof code === 'number' ? code : undefined
}

/** `{ error }` when the namespace does not exist; undefined otherwise (any other failure reading it does not stop the tool). */
const namespaceMissing = async (host: IToolHost, namespace: string): Promise<{ error: string } | undefined> => {
    try {
        await k8s(host).coreApi.readNamespace({ name: namespace })
        return undefined
    }
    catch (err) { return httpCode(err) === 404 ? { error: `Namespace '${namespace}' does not exist` } : undefined }
}

/** A node asked for by name that no reading has: whether it does not exist or is only not measured. */
const nodeNotInReadings = async (host: IToolHost, nodeName: string): Promise<{ error: string }> => {
    try {
        await k8s(host).coreApi.readNode({ name: nodeName })
        return { error: `Node '${nodeName}' exists but is not in the metrics readings: its usage is not known` }
    }
    catch (err) { return { error: httpCode(err) === 404 ? `Node '${nodeName}' does not exist` : `Node '${nodeName}' is not in the metrics readings` } }
}

// a reading where none of the deployment's pods of today appears: its usage then is not known, it is not zero
const NOT_IN_READING = 'none of the pods the deployment has now is in this reading (they were replaced since, or not measured yet): its usage then is not known'

/** The pods that belong to a deployment today, by its selector. It is the only part that touches the cluster. */
const podsOfDeployment = async (host: IToolHost, namespace: string, name: string): Promise<Set<string>> => {
    const c = k8s(host)
    const deployment = await c.appsApi.readNamespacedDeployment({ name, namespace })
    const labelSelector = Object.entries(deployment.spec?.selector?.matchLabels ?? {}).map(([k, v]) => `${k}=${v}`).join(',')
    const pods = await c.coreApi.listNamespacedPod({ namespace, labelSelector })
    return new Set(pods.items.map(p => p.metadata?.name).filter((n): n is string => Boolean(n)))
}

const countArg = z.number().optional().describe('Number of historical readings to return (default: 5)')

const k8sMetrics: IAiToolset = {
    id: 'k8s-metrics',
    version: '0.1.2',
    displayName: 'K8s Metrics',
    description: 'Resource usage of the cluster, its nodes, a deployment or a namespace, now and over the recent readings',
    // K8S as well as METRICS: the deployment ones need to resolve which pods make it up.
    requires: [ECapability.K8S, ECapability.METRICS],
    tools: [
        defineTool({
            name: 'get_cluster_usage',
            kinds: clusterKinds('Node'),
            description: 'Returns current overall cluster resource usage: CPU%, memory%, network Mbps, total vCPUs and total memory GB.',
            effect: EToolEffect.READ,
            sensitivity: EToolSensitivity.PUBLIC,
            inputSchema: z.object({}),
            execute: async (_args, host) => {
                const samples = metrics(host, 'get_cluster_usage')
                if (samples.length === 0) return NO_METRICS
                const latest = samples[samples.length - 1]
                return { ...clusterUsage(latest), metricsIntervalSeconds: latest.metricsInterval }
            }
        }),
        defineTool({
            name: 'get_node_usage',
            kinds: clusterKinds('Node'),
            description: 'Returns current CPU and memory usage for one node or all nodes from the latest metrics reading.',
            effect: EToolEffect.READ,
            sensitivity: EToolSensitivity.PUBLIC,
            inputSchema: z.object({ nodeName: z.string().optional().describe('Node name to filter (omit for all nodes)') }),
            execute: async ({ nodeName }, host) => {
                const samples = metrics(host, 'get_node_usage', { nodeName: nodeName ?? '*' })
                if (samples.length === 0) return NO_METRICS
                const latest = samples[samples.length - 1]
                if (nodeName && filterNodes(latest, nodeName).length === 0) return await nodeNotInReadings(host, nodeName)
                return filterNodes(latest, nodeName).map(n => ({
                    ...nodeUsage(n),
                    networkRxMB: Math.round((n.summary?.network?.rxBytes ?? 0) / MB),
                    networkTxMB: Math.round((n.summary?.network?.txBytes ?? 0) / MB),
                    podCount: n.summary?.pods?.length ?? 0
                }))
            }
        }),
        defineTool({
            name: 'get_deployment_usage',
            kinds: namespacedKinds('Deployment'),
            description: 'Returns current aggregated CPU and memory usage for all pods belonging to a specific deployment.',
            effect: EToolEffect.READ,
            sensitivity: EToolSensitivity.PUBLIC,
            inputSchema: z.object({
                namespace: z.string().describe('Namespace of the deployment'),
                name: z.string().describe('Name of the deployment')
            }),
            execute: async ({ namespace, name }, host) => {
                const samples = metrics(host, 'get_deployment_usage', { namespace, name })
                if (samples.length === 0) return NO_METRICS
                try {
                    const podNames = await podsOfDeployment(host, namespace, name)
                    const latest = samples[samples.length - 1]
                    const usage = sumPods(latest, (ns, n) => ns === namespace && Boolean(n) && podNames.has(n!))
                    // it has pods and none was measured: not zero, not known (a deployment at 0 replicas IS zero)
                    if (podNames.size > 0 && usage.podCount === 0) return { deployment: name, namespace, podCount: 0, timestamp: usage.timestamp, unknown: NOT_IN_READING }
                    return { deployment: name, namespace, ...usage }
                }
                catch (err) { return httpCode(err) === 404 ? { error: `Deployment ${namespace}/${name} does not exist` } : failed(err) }
            }
        }),

        // ── the same ones, but looking backwards ────────────────────────────────────────────────────

        defineTool({
            name: 'get_prev_cluster_usage',
            kinds: clusterKinds('Node'),
            description: 'Returns historical overall cluster usage over the last N metrics readings (CPU%, memory%, network Mbps).',
            effect: EToolEffect.READ,
            sensitivity: EToolSensitivity.PUBLIC,
            inputSchema: z.object({ count: countArg }),
            execute: async ({ count = DEFAULT_COUNT }, host) => {
                const samples = metrics(host, 'get_prev_cluster_usage', { count })
                if (samples.length === 0) return NO_METRICS
                return samples.slice(-count).map(clusterUsage)
            }
        }),
        defineTool({
            name: 'get_prev_node_usage',
            kinds: clusterKinds('Node'),
            description: 'Returns historical CPU and memory usage for one or all nodes over the last N metrics readings.',
            effect: EToolEffect.READ,
            sensitivity: EToolSensitivity.PUBLIC,
            inputSchema: z.object({
                nodeName: z.string().optional().describe('Node name to filter (omit for all nodes)'),
                count: countArg
            }),
            execute: async ({ nodeName, count = DEFAULT_COUNT }, host) => {
                const samples = metrics(host, 'get_prev_node_usage', { nodeName: nodeName ?? '*', count })
                if (samples.length === 0) return NO_METRICS
                const readings = samples.slice(-count)
                if (nodeName && readings.every(s => filterNodes(s, nodeName).length === 0)) return await nodeNotInReadings(host, nodeName)
                return readings.map(sample => ({ nodes: filterNodes(sample, nodeName).map(nodeUsage) }))
            }
        }),
        defineTool({
            name: 'get_prev_deployment_usage',
            kinds: namespacedKinds('Deployment'),
            description: 'Returns historical aggregated CPU and memory usage for a deployment over the last N metrics readings.',
            effect: EToolEffect.READ,
            sensitivity: EToolSensitivity.PUBLIC,
            inputSchema: z.object({
                namespace: z.string().describe('Namespace of the deployment'),
                name: z.string().describe('Name of the deployment'),
                count: countArg
            }),
            execute: async ({ namespace, name, count = DEFAULT_COUNT }, host) => {
                const samples = metrics(host, 'get_prev_deployment_usage', { namespace, name, count })
                if (samples.length === 0) return NO_METRICS
                try {
                    // ⚠️ The pods are resolved ONCE, with today's, and applied to every reading: if the deployment
                    // was restarted, the old pods no longer match. Until 0.1.2 those readings came out at ZERO; now
                    // they say their usage is not known (a reading at 0 replicas is still zero).
                    const podNames = await podsOfDeployment(host, namespace, name)
                    return samples.slice(-count).map(sample => {
                        const usage = sumPods(sample, (ns, n) => ns === namespace && Boolean(n) && podNames.has(n!))
                        return podNames.size > 0 && usage.podCount === 0
                            ? { deployment: name, namespace, podCount: 0, timestamp: usage.timestamp, unknown: NOT_IN_READING }
                            : { deployment: name, namespace, ...usage }
                    })
                }
                catch (err) { return httpCode(err) === 404 ? { error: `Deployment ${namespace}/${name} does not exist` } : failed(err) }
            }
        }),
        defineTool({
            // 0.1.1 · was get_prev_space_data (2026-12-09): it names its object whole, and it returns USAGE, like
            // get_prev_cluster_usage / get_prev_node_usage / get_prev_deployment_usage — not the namespace's data
            // (that is get_namespace_data, in K8s Describe).
            name: 'get_prev_namespace_usage',
            kinds: clusterKinds('Namespace'),
            description: 'Returns historical aggregated CPU and memory usage for all pods in a namespace over the last N metrics readings.',
            effect: EToolEffect.READ,
            sensitivity: EToolSensitivity.PUBLIC,
            inputSchema: z.object({
                namespace: z.string().describe('Namespace name'),
                count: countArg
            }),
            execute: async ({ namespace, count = DEFAULT_COUNT }, host) => {
                const samples = metrics(host, 'get_prev_namespace_usage', { namespace, count })
                if (samples.length === 0) return NO_METRICS
                // By namespace no cluster is needed to add up: each sample's podRef already carries it. To know the
                // namespace is THERE it is (0.1.2): a missing one gave readings at zero.
                const missing = await namespaceMissing(host, namespace)
                if (missing) return missing
                return samples.slice(-count).map(sample => ({ namespace, ...sumPods(sample, ns => ns === namespace) }))
            }
        })
    ]
}

export default k8sMetrics
