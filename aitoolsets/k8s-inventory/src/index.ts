import { IAiToolset, IToolHost, z } from '@kwirthmagnify/kwirth-common-ai/back'
import { ECapability, EToolEffect, EToolSensitivity, IToolObjectRef, clusterKinds, namespacedKinds } from '@kwirthmagnify/kwirth-common-ai'

/*
    Toolset `k8s-inventory` — S1's second validation toolset (plan: plans/ai-tools/PLAN.md), and the one
    that really exercises the CONTRACT.

    `playground` proved the mechanics (package → publish → install → register → invoke) with two toy
    tools. Two tools that take a number and give back another say nothing about whether `ECapability` or
    `sensitivity` are well conceived: they ask the host for nothing, they read nothing and they do not
    tell a harmless `read` from a dangerous one. These eight do.

    ⚠️ `get_namespace_data` (then `get_space_data`) was here until 2026-09-17 and moved to `k8s-describe`: it describes ONE namespace,
    and that is what that package does, not this one. Here the answer is "what is there", there it is
    "what is wrong with this".

    They are OWN copies of seven of the 43 in common-ai, which are NOT touched: those live along the old
    route (`ctx()` over AsyncLocalStorage) until S3. Here they are written against the new contract — what
    each tool receives is an `IToolHost` with ONLY what is declared in `requires` — which is what has to
    be validated before freezing it.

    Everything is read-only: no tool of this toolset writes to the cluster.
*/

// The cluster is asked for, not assumed: when the host does not provision it, the tool says so instead
// of blowing up inside with a 'cannot read property of undefined'.
const k8s = (host: IToolHost, toolName: string, args: Record<string, unknown> = {}) => {
    host.trace(toolName, args)
    if (!host.k8s) throw new Error(`[k8s-inventory] '${toolName}' needs cluster access and the host did not provide it`)
    return host.k8s
}

/** A tool's failure is returned as data, not as an exception: the model has to be able to read it. */
const failed = (err: unknown) => ({ error: err instanceof Error ? err.message : String(err) })

interface IObjectMetaTimes {
    managedFields?: { time?: Date | string }[]
    creationTimestamp?: Date | string
}

// ⚠️ `managedFields[].time` arrives as a Date with the typed client. It is normalised to ISO BEFORE
// sorting: sorting Dates with the default sort compares them as text ('Apr' < 'Aug' < 'Dec') and gives
// the wrong date. With ISO, lexicographic and chronological order are the same.
const iso = (t: Date | string | undefined): string | undefined => {
    if (!t) return undefined
    const d = t instanceof Date ? t : new Date(t)
    return isNaN(d.getTime()) ? undefined : d.toISOString()
}

const lastModifiedOf = (meta: IObjectMetaTimes | undefined): string | undefined => {
    const times = (meta?.managedFields ?? []).map(f => iso(f.time)).filter((t): t is string => Boolean(t))
    return times.length ? times.sort()[times.length - 1] : iso(meta?.creationTimestamp)
}

interface IConfigRef { kind: 'ConfigMap' | 'Secret', name: string, via: string }

/** The same object referenced in several ways: the reasons are gathered into a list. */
interface IMergedConfigRef { kind: 'ConfigMap' | 'Secret', name: string, via: string[] }

// The ConfigMap/Secret references a pod template consumes: envFrom, env.valueFrom and volumes.
const configRefsOfPodSpec = (spec: Record<string, any> | undefined): IConfigRef[] => {
    const refs: IConfigRef[] = []
    const add = (kind: 'ConfigMap' | 'Secret', name: string | undefined, via: string) => { if (name) refs.push({ kind, name, via }) }
    for (const ct of [...(spec?.containers ?? []), ...(spec?.initContainers ?? [])]) {
        for (const ef of ct.envFrom ?? []) {
            add('ConfigMap', ef.configMapRef?.name, `envFrom(${ct.name})`)
            add('Secret', ef.secretRef?.name, `envFrom(${ct.name})`)
        }
        for (const e of ct.env ?? []) {
            add('ConfigMap', e.valueFrom?.configMapKeyRef?.name, `env ${e.name}`)
            add('Secret', e.valueFrom?.secretKeyRef?.name, `env ${e.name}`)
        }
    }
    for (const v of spec?.volumes ?? []) {
        add('ConfigMap', v.configMap?.name, `volume ${v.name}`)
        add('Secret', v.secret?.secretName, `volume ${v.name}`)
    }
    return refs
}

// The host lends no batch nor autoscaling API: those kinds go through the generic one (crdApi), as k8s-ops does.
const CRONJOBS = { group: 'batch', version: 'v1', plural: 'cronjobs' }
const JOBS = { group: 'batch', version: 'v1', plural: 'jobs' }
const HPAS = { group: 'autoscaling', version: 'v2', plural: 'horizontalpodautoscalers' }
// 0.3.0 · the objects of the cluster with no namespace that IRIA K8s Deploy creates, labels and deletes
const STORAGE_CLASSES = { group: 'storage.k8s.io', version: 'v1', plural: 'storageclasses' }
const CLUSTER_ROLES = { group: 'rbac.authorization.k8s.io', version: 'v1', plural: 'clusterroles' }
const CLUSTER_ROLE_BINDINGS = { group: 'rbac.authorization.k8s.io', version: 'v1', plural: 'clusterrolebindings' }

// Kubernetes' own RBAC (named system:… or bootstrapped): dozens of objects the cluster's components run on
const isSystemRbac = (x: Record<string, any>): boolean =>
    String(x.metadata?.name ?? '').startsWith('system:') || x.metadata?.labels?.['kubernetes.io/bootstrapping'] !== undefined

const httpCode = (err: unknown): number | undefined => {
    const code = (err as { code?: unknown } | undefined)?.code
    return typeof code === 'number' ? code : undefined
}

/*
    0.2.2 · a namespace that does not exist is SAID. Kubernetes lists it as empty, and a bot told the user it existed
    and had nothing in it. Only a 404 says it is not there: any other failure reading it (RBAC on namespaces) does not
    stop the listing.
*/
const namespaceMissing = async (c: NonNullable<IToolHost['k8s']>, namespace: string): Promise<{ error: string } | undefined> => {
    try {
        await c.coreApi.readNamespace({ name: namespace })
        return undefined
    }
    catch (err) { return httpCode(err) === 404 ? { error: `Namespace '${namespace}' does not exist` } : undefined }
}

/*
    0.2.3 · the final objects a list returned (objectsOf, validated 2026-12-12): each one, by the name and namespace the
    list itself gives. The code of a bot reads them whole when they fit; a list that failed gives none.
*/
export const listed = (output: unknown, key: string, kind: string): IToolObjectRef[] => {
    const items = (output as Record<string, unknown> | undefined)?.[key]
    if (!Array.isArray(items)) return []
    return items.flatMap((x: { name?: unknown, namespace?: unknown }) => typeof x?.name === 'string'
        ? [{ kind, ...(typeof x.namespace === 'string' ? { namespace: x.namespace } : {}), name: x.name }]
        : [])
}

/** '*' and empty mean the same thing: every namespace. */
const nsFilter = (namespace: unknown): string | undefined =>
    typeof namespace === 'string' && namespace && namespace !== '*' ? namespace : undefined

const k8sInventory: IAiToolset = {
    id: 'k8s-inventory',
    version: '0.3.0',
    displayName: 'K8s Inventory',
    description: 'Read-only inventory of the Kubernetes cluster: namespaces, nodes, workloads (including CronJobs, Jobs and autoscalers), services, ingresses, and the objects with no namespace (persistent volumes, storage classes, cluster roles and bindings)',
    requires: [ECapability.K8S],
    tools: [
        {
            name: 'list_namespaces',
            kinds: clusterKinds('Namespace'),
            objectsOf: (_args, output) => listed(output, 'namespaces', 'Namespace'),
            description: 'Lists all namespaces in the cluster with their status and labels.',
            effect: EToolEffect.READ,
            sensitivity: EToolSensitivity.PUBLIC,
            inputSchema: z.object({}),
            execute: async (_args, host) => {
                const c = k8s(host, 'list_namespaces')
                try {
                    const resp = await c.coreApi.listNamespace()
                    return {
                        namespaces: resp.items.map(ns => ({
                            name: ns.metadata?.name,
                            uid: ns.metadata?.uid,
                            status: ns.status?.phase,
                            labels: ns.metadata?.labels ?? {}
                        }))
                    }
                }
                catch (err) { return failed(err) }
            }
        },
        {
            name: 'get_cluster_data',
            kinds: clusterKinds('Node'),
            objectsOf: (_args, output) => listed(output, 'nodes', 'Node'),
            description: 'Returns general cluster info: name, flavour (AKS/EKS/GKE/k3s/k3d), total vCPUs, total memory, node count and readiness status.',
            effect: EToolEffect.READ,
            sensitivity: EToolSensitivity.PUBLIC,
            inputSchema: z.object({}),
            execute: async (_args, host) => {
                const c = k8s(host, 'get_cluster_data')
                try {
                    const resp = await c.coreApi.listNode()
                    return {
                        name: c.name,
                        flavour: c.flavour,
                        vcpus: c.vcpus,
                        memoryGB: Math.round(c.memory / 1024 / 1024 / 1024 * 100) / 100,
                        nodeCount: resp.items.length,
                        nodes: resp.items.map(n => ({
                            name: n.metadata?.name,
                            cpu: n.status?.capacity?.['cpu'],
                            memoryKi: n.status?.capacity?.['memory'],
                            ready: n.status?.conditions?.find(x => x.type === 'Ready')?.status === 'True',
                            unschedulable: n.spec?.unschedulable ?? false
                        }))
                    }
                }
                catch (err) { return failed(err) }
            }
        },
        {
            name: 'get_node_data',
            kinds: clusterKinds('Node'),
            objectsOf: (_args, output) => listed(output, 'nodes', 'Node'),
            description: 'Returns configuration info about all Kubernetes nodes (name, IP, max pods). Configuration only — not workload or usage data.',
            effect: EToolEffect.READ,
            sensitivity: EToolSensitivity.PUBLIC,
            inputSchema: z.object({}),
            execute: async (_args, host) => {
                // The node map is kept by the core and lent by the capability: there is no call to the cluster.
                const c = k8s(host, 'get_node_data')
                return { nodes: [...c.nodes.values()] }
            }
        },
        {
            name: 'get_workload_data',
            kinds: namespacedKinds('Deployment', 'ReplicaSet', 'StatefulSet', 'DaemonSet', 'CronJob', 'Job', 'HorizontalPodAutoscaler', 'Pod', 'Service'),
            description: 'Returns all workloads in the cluster: deployments, replicasets (owner, revision, replicas — the old revisions of a Deployment stay at 0 replicas), statefulsets, daemonsets, cronjobs (schedule, suspended, last run), jobs (runs succeeded/failed/active, the CronJob that created it), horizontalPodAutoscalers (target, min/max/current replicas), pods and services. Optionally filter by namespace. Those are ALL the kinds it lists: a kind not in this list (ConfigMaps, Secrets, Ingresses, custom resources…) is not covered, and not seeing it here does not mean it does not exist. A kind that could not be read is a key of `unreadable` (with the reason), never returned as an empty list.',
            effect: EToolEffect.READ,
            sensitivity: EToolSensitivity.PUBLIC,
            inputSchema: z.object({ namespace: z.string().optional().describe('Namespace to filter results (omit or pass "*" for all namespaces)') }),
            execute: async (args, host) => {
                const ns = nsFilter(args.namespace)
                const c = k8s(host, 'get_workload_data', { namespace: ns ?? '*' })
                const missing = ns ? await namespaceMissing(c, ns) : undefined
                if (missing) return missing
                try {
                    /*
                        0.2.1 · CronJobs, Jobs and autoscalers (2026-12-11, the bot battery caught it): k8s-ops can trigger,
                        suspend, rerun and resize them, and this — the tool a bot reaches for to search the whole cluster —
                        did not list them, so the bot answered "there is nothing" with them there. They are best-effort:
                        missing RBAC for one must not hide the rest. But a kind that could not be read is SAID
                        (`unreadable`): an empty list would read as "there is none", the very mistake this fixes.
                    */
                    const unreadable: Record<string, string> = {}     // kind → why it could not be read
                    const optional = (kind: string, read: Promise<Record<string, any>>): Promise<Record<string, any>[]> => read
                        .then(r => (r.items ?? []) as Record<string, any>[])
                        .catch(err => { unreadable[kind] = failed(err).error; return [] })
                    const custom = (kind: string, plural: typeof CRONJOBS) => optional(kind, ns
                        ? c.crdApi.listNamespacedCustomObject({ ...plural, namespace: ns })
                        : c.crdApi.listClusterCustomObject({ ...plural }))
                    /*
                        0.2.1 · ReplicaSets (2026-12-12, «dime los replicasets que hay»): without them the bot DEDUCED them
                        from the pod names, gave 11 of 15 (the ones scaled to 0, a Deployment's old revisions, have no pod)
                        and spelled one wrong. Each one with its owner and revision, so an old revision reads as such.
                    */
                    const [d, s, ds, p, svc, cj, jobs, hpa, rs] = await Promise.all([
                        ns ? c.appsApi.listNamespacedDeployment({ namespace: ns }) : c.appsApi.listDeploymentForAllNamespaces(),
                        ns ? c.appsApi.listNamespacedStatefulSet({ namespace: ns }) : c.appsApi.listStatefulSetForAllNamespaces(),
                        ns ? c.appsApi.listNamespacedDaemonSet({ namespace: ns }) : c.appsApi.listDaemonSetForAllNamespaces(),
                        ns ? c.coreApi.listNamespacedPod({ namespace: ns }) : c.coreApi.listPodForAllNamespaces(),
                        ns ? c.coreApi.listNamespacedService({ namespace: ns }) : c.coreApi.listServiceForAllNamespaces(),
                        custom('CronJob', CRONJOBS),
                        custom('Job', JOBS),
                        custom('HorizontalPodAutoscaler', HPAS),
                        optional('ReplicaSet', ns ? c.appsApi.listNamespacedReplicaSet({ namespace: ns }) : c.appsApi.listReplicaSetForAllNamespaces())
                    ])
                    return {
                        deployments: d.items.map(x => ({ name: x.metadata?.name, namespace: x.metadata?.namespace, replicas: x.spec?.replicas, readyReplicas: x.status?.readyReplicas ?? 0, availableReplicas: x.status?.availableReplicas ?? 0 })),
                        replicaSets: rs.map(x => ({
                            name: x.metadata?.name,
                            namespace: x.metadata?.namespace,
                            ownedBy: (x.metadata?.ownerReferences ?? []).map((o: Record<string, any>) => `${o.kind}/${o.name}`)[0],
                            revision: x.metadata?.annotations?.['deployment.kubernetes.io/revision'],
                            replicas: x.spec?.replicas ?? 0,
                            readyReplicas: x.status?.readyReplicas ?? 0
                        })),
                        statefulSets: s.items.map(x => ({ name: x.metadata?.name, namespace: x.metadata?.namespace, replicas: x.spec?.replicas, readyReplicas: x.status?.readyReplicas ?? 0 })),
                        daemonSets: ds.items.map(x => ({ name: x.metadata?.name, namespace: x.metadata?.namespace, desired: x.status?.desiredNumberScheduled, ready: x.status?.numberReady })),
                        cronJobs: cj.map(x => ({
                            name: x.metadata?.name,
                            namespace: x.metadata?.namespace,
                            schedule: x.spec?.schedule,
                            suspend: x.spec?.suspend === true,
                            lastScheduleTime: x.status?.lastScheduleTime,
                            activeJobs: (x.status?.active ?? []).length
                        })),
                        jobs: jobs.map(x => ({
                            name: x.metadata?.name,
                            namespace: x.metadata?.namespace,
                            createdBy: (x.metadata?.ownerReferences ?? []).find((o: Record<string, any>) => o.kind === 'CronJob')?.name,
                            active: x.status?.active ?? 0,
                            succeeded: x.status?.succeeded ?? 0,
                            failed: x.status?.failed ?? 0
                        })),
                        horizontalPodAutoscalers: hpa.map(x => ({
                            name: x.metadata?.name,
                            namespace: x.metadata?.namespace,
                            target: x.spec?.scaleTargetRef ? `${x.spec.scaleTargetRef.kind}/${x.spec.scaleTargetRef.name}` : undefined,
                            minReplicas: x.spec?.minReplicas,
                            maxReplicas: x.spec?.maxReplicas,
                            currentReplicas: x.status?.currentReplicas
                        })),
                        pods: p.items.map(x => ({ name: x.metadata?.name, namespace: x.metadata?.namespace, nodeName: x.spec?.nodeName, phase: x.status?.phase, ready: x.status?.conditions?.find(c2 => c2.type === 'Ready')?.status === 'True' })),
                        services: svc.items.map(x => ({ name: x.metadata?.name, namespace: x.metadata?.namespace, type: x.spec?.type, clusterIP: x.spec?.clusterIP })),
                        unreadable,
                        // 0.2.2 · no workload is not an empty namespace: what this tool does not list may be there
                        ...(ns && [d.items, s.items, ds.items, p.items, cj, jobs, rs].every(l => l.length === 0)
                            ? { note: `No workload runs in namespace '${ns}'. That does not make it empty: ConfigMaps, Secrets and Ingresses are not listed here.` }
                            : {})
                    }
                }
                catch (err) { return failed(err) }
            }
        },
        {
            name: 'list_services',
            kinds: namespacedKinds('Service'),
            objectsOf: (_args, output) => listed(output, 'services', 'Service'),
            description: 'Lists all Services in the cluster with full details (type, clusterIP, ports, selector). Optionally filter by namespace.',
            effect: EToolEffect.READ,
            sensitivity: EToolSensitivity.PUBLIC,
            inputSchema: z.object({ namespace: z.string().optional().describe('Namespace to filter results (omit or pass "*" for all namespaces)') }),
            execute: async (args, host) => {
                const ns = nsFilter(args.namespace)
                const c = k8s(host, 'list_services', { namespace: ns ?? '*' })
                const missing = ns ? await namespaceMissing(c, ns) : undefined
                if (missing) return missing
                try {
                    const resp = ns
                        ? await c.coreApi.listNamespacedService({ namespace: ns })
                        : await c.coreApi.listServiceForAllNamespaces()
                    return {
                        services: resp.items.map(x => ({
                            name: x.metadata?.name,
                            namespace: x.metadata?.namespace,
                            type: x.spec?.type,
                            clusterIP: x.spec?.clusterIP,
                            externalIPs: x.spec?.externalIPs ?? [],
                            ports: x.spec?.ports?.map(p => ({ name: p.name, port: p.port, targetPort: p.targetPort, protocol: p.protocol })) ?? [],
                            selector: x.spec?.selector ?? {}
                        }))
                    }
                }
                catch (err) { return failed(err) }
            }
        },
        {
            name: 'list_ingresses',
            kinds: namespacedKinds('Ingress'),
            objectsOf: (_args, output) => listed(output, 'ingresses', 'Ingress'),
            description: 'Lists all Ingresses in the cluster (hosts, paths, TLS, backend services). Optionally filter by namespace.',
            effect: EToolEffect.READ,
            sensitivity: EToolSensitivity.PUBLIC,
            inputSchema: z.object({ namespace: z.string().optional().describe('Namespace to filter results (omit or pass "*" for all namespaces)') }),
            execute: async (args, host) => {
                const ns = nsFilter(args.namespace)
                const c = k8s(host, 'list_ingresses', { namespace: ns ?? '*' })
                const missing = ns ? await namespaceMissing(c, ns) : undefined
                if (missing) return missing
                try {
                    const resp = ns
                        ? await c.networkApi.listNamespacedIngress({ namespace: ns })
                        : await c.networkApi.listIngressForAllNamespaces()
                    return {
                        ingresses: resp.items.map(x => ({
                            name: x.metadata?.name,
                            namespace: x.metadata?.namespace,
                            ingressClass: x.spec?.ingressClassName,
                            hosts: x.spec?.rules?.map(r => r.host) ?? [],
                            paths: x.spec?.rules?.flatMap(r =>
                                r.http?.paths?.map(p => ({ host: r.host, path: p.path, pathType: p.pathType, service: p.backend?.service?.name, port: p.backend?.service?.port?.number })) ?? []
                            ) ?? [],
                            tls: x.spec?.tls?.map(t => ({ secretName: t.secretName, hosts: t.hosts })) ?? [],
                            loadBalancer: x.status?.loadBalancer?.ingress ?? []
                        }))
                    }
                }
                catch (err) { return failed(err) }
            }
        },
        {
            /*
                0.3.0 · the objects of the cluster that live in no namespace (user, 2026-12-12: CRUD for every object):
                IRIA K8s Deploy creates, labels and deletes them, and a bot must be able to see them first. Kubernetes'
                own RBAC is left out unless asked for, and how many were left out is SAID.
            */
            name: 'list_cluster_resources',
            kinds: clusterKinds('PersistentVolume', 'StorageClass', 'ClusterRole', 'ClusterRoleBinding'),
            objectsOf: (_args, output) => [
                ...listed(output, 'persistentVolumes', 'PersistentVolume'),
                ...listed(output, 'storageClasses', 'StorageClass'),
                ...listed(output, 'clusterRoles', 'ClusterRole'),
                ...listed(output, 'clusterRoleBindings', 'ClusterRoleBinding')
            ],
            description: "Lists the objects of the cluster that live in no namespace: persistentVolumes (status, size, reclaim policy, storage class, the claim bound to it), storageClasses (provisioner, which one is the default), clusterRoles (their rules) and clusterRoleBindings (role and subjects). Kubernetes' own ClusterRoles and bindings (system:… or bootstrapped) are left out unless includeSystem is true; `systemHidden` says how many were. A kind that could not be read is a key of `unreadable` (with the reason), never returned as an empty list.",
            effect: EToolEffect.READ,
            sensitivity: EToolSensitivity.PUBLIC,
            inputSchema: z.object({ includeSystem: z.boolean().optional().describe("Include Kubernetes' own ClusterRoles and bindings (default false)") }),
            execute: async (args, host) => {
                const includeSystem = args.includeSystem === true
                const c = k8s(host, 'list_cluster_resources', { includeSystem })
                const unreadable: Record<string, string> = {}     // kind → why it could not be read
                const optional = (kind: string, read: Promise<Record<string, any>>): Promise<Record<string, any>[]> => read
                    .then(r => (r.items ?? []) as Record<string, any>[])
                    .catch(err => { unreadable[kind] = failed(err).error; return [] })
                const [pv, sc, cr, crb] = await Promise.all([
                    optional('PersistentVolume', c.coreApi.listPersistentVolume()),
                    optional('StorageClass', c.crdApi.listClusterCustomObject({ ...STORAGE_CLASSES })),
                    optional('ClusterRole', c.crdApi.listClusterCustomObject({ ...CLUSTER_ROLES })),
                    optional('ClusterRoleBinding', c.crdApi.listClusterCustomObject({ ...CLUSTER_ROLE_BINDINGS }))
                ])
                const shown = (items: Record<string, any>[]) => includeSystem ? items : items.filter(x => !isSystemRbac(x))
                return {
                    persistentVolumes: pv.map(x => ({
                        name: x.metadata?.name,
                        status: x.status?.phase,
                        size: x.spec?.capacity?.storage,
                        reclaimPolicy: x.spec?.persistentVolumeReclaimPolicy,
                        storageClass: x.spec?.storageClassName,
                        claim: x.spec?.claimRef ? `${x.spec.claimRef.namespace}/${x.spec.claimRef.name}` : undefined
                    })),
                    storageClasses: sc.map(x => ({
                        name: x.metadata?.name,
                        provisioner: x.provisioner,
                        reclaimPolicy: x.reclaimPolicy,
                        isDefault: x.metadata?.annotations?.['storageclass.kubernetes.io/is-default-class'] === 'true'
                    })),
                    clusterRoles: shown(cr).map(x => ({ name: x.metadata?.name, rules: x.rules ?? [] })),
                    clusterRoleBindings: shown(crb).map(x => ({
                        name: x.metadata?.name,
                        role: x.roleRef?.name,
                        subjects: (x.subjects ?? []).map((s: Record<string, any>) => `${s.kind}/${s.namespace ? `${s.namespace}/` : ''}${s.name}`)
                    })),
                    systemHidden: includeSystem ? 0 : cr.length - shown(cr).length + crb.length - shown(crb).length,
                    unreadable
                }
            }
        },
        {
            name: 'get_workload_config_refs',
            kinds: namespacedKinds('Deployment', 'ConfigMap', 'Secret'),
            objectsOf: (args) => [{ kind: 'Deployment', namespace: String(args.namespace), name: String(args.name) }],
            // ⚠️ It is READ, but it is NOT public: it enumerates the Secrets a deployment consumes. It does
            // not return their content — the names already say plenty — and that is precisely the
            // distinction this toolset comes to exercise: the effect axis and the sensitivity axis are
            // independent.
            description: 'Given a Deployment, lists the ConfigMaps and Secrets its pods consume (via envFrom, env valueFrom and volumes), each with its lastModified time and resourceVersion. Use it on a crash to find a config source that CHANGED WITHOUT A ROLLOUT: editing a ConfigMap/Secret value keeps the same env spec (no new revision) yet can break the pod — compare each reference lastModified against when the pods started crashing.',
            effect: EToolEffect.READ,
            sensitivity: EToolSensitivity.INTERNAL,
            inputSchema: z.object({
                namespace: z.string().describe('Namespace of the deployment'),
                name: z.string().describe('Name of the Deployment')
            }),
            execute: async (args, host) => {
                const namespace = String(args.namespace)
                const name = String(args.name)
                const c = k8s(host, 'get_workload_config_refs', { namespace, name })
                try {
                    const dep = await c.appsApi.readNamespacedDeployment({ name, namespace })
                    // dedupe by kind+name, gathering the reasons (an object can be referenced in several ways)
                    const byKey = new Map<string, IMergedConfigRef>()
                    for (const r of configRefsOfPodSpec(dep.spec?.template?.spec as Record<string, any> | undefined)) {
                        const cur = byKey.get(`${r.kind}/${r.name}`) ?? { kind: r.kind, name: r.name, via: [] as string[] }
                        if (!cur.via.includes(r.via)) cur.via.push(r.via)
                        byKey.set(`${r.kind}/${r.name}`, cur)
                    }
                    const refs = await Promise.all([...byKey.values()].map(async r => {
                        try {
                            const meta = (r.kind === 'ConfigMap'
                                ? await c.coreApi.readNamespacedConfigMap({ name: r.name, namespace })
                                : await c.coreApi.readNamespacedSecret({ name: r.name, namespace })).metadata
                            return { ...r, resourceVersion: meta?.resourceVersion, lastModified: lastModifiedOf(meta) }
                        }
                        catch (err) { return { ...r, ...failed(err) } }
                    }))
                    return { deployment: name, namespace, refs }
                }
                catch (err) { return httpCode(err) === 404 ? { error: `Deployment ${namespace}/${name} does not exist` } : failed(err) }
            }
        }
    ]
}

export default k8sInventory
