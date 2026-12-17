import { IAiToolset, IToolHost, defineTool, z } from '@kwirthmagnify/kwirth-common-ai/back'
import { ECapability, EToolEffect, EToolSensitivity, IToolObjectRead, IToolObjectRef, IToolObjectsRead, clusterKinds, namespacedKinds } from '@kwirthmagnify/kwirth-common-ai'

/*
    Toolset `k8s-describe` — the detail of ONE object (plan: plans/ai-tools/PLAN.md, S3).

    Where `k8s-inventory` answers "what is there", this one answers "what is wrong with this": the
    equivalent of `kubectl describe` and of `kubectl get -o yaml`. It is the biggest package of the lot,
    12 tools.

    Own copies of 12 of the 43; the ones in `common-ai` stay FROZEN until the plugins are wired up (see
    the plan, "When the 43 get deleted").

    ⚠️ `get_namespace_data` was born in `k8s-inventory` and moved here (2026-09-17, the user caught it): it
    describes ONE namespace, which is exactly what this package does. The clue that it was in the wrong
    place was that its pair, `get_namespace_yaml`, already lived here: the same object, split across two
    packages.

    ⚠️ 0.2.2 · it was called `get_space_data` (2026-12-09, the user caught it): "space" is not a Kubernetes
    object, and a model offered 68 tools asked for a `get_workspace_data` that does not exist. A tool names
    its object whole, like its siblings (`get_cluster_data`, `get_node_data`, `get_workload_data`).

    ⚠️ About sensitivity, which here is not uniform: a complete pod or controller manifest brings the
    `env` with their VALUES in the clear, and that is where people put passwords without realising. That
    is why those are INTERNAL even though they are read-only, while Service/Ingress/Namespace stay PUBLIC.
*/

const k8s = (host: IToolHost, toolName: string, args: Record<string, unknown> = {}) => {
    host.trace(toolName, args)
    if (!host.k8s) throw new Error(`[k8s-describe] '${toolName}' needs cluster access and the host did not provide it`)
    return host.k8s
}

/** A failure is returned as data, not as an exception: the model has to be able to read it and decide. */
const failed = (err: unknown) => ({ error: err instanceof Error ? err.message : String(err) })

const httpCode = (err: unknown): number | undefined => {
    const code = (err as { code?: unknown } | undefined)?.code
    return typeof code === 'number' ? code : undefined
}

type TAnyObject = Record<string, any>

/*
    ⚠️ 0.2.3 · CronJob and Job (2026-12-11, the bot battery caught it): k8s-ops could suspend, trigger and rerun them,
    and no tool could READ them, so a bot asked "is there a CronJob?" answered "no" with one in front of it. Every
    kind a write tool can touch has to be readable.
*/
const CONTROLLER_KINDS = ['Deployment', 'StatefulSet', 'DaemonSet', 'ReplicaSet', 'CronJob', 'Job'] as const

// The host lends no batch nor autoscaling API: those kinds go through the generic one (crdApi), as k8s-ops does.
const CRONJOBS = { group: 'batch', version: 'v1', plural: 'cronjobs' }
const JOBS = { group: 'batch', version: 'v1', plural: 'jobs' }
const HPAS = { group: 'autoscaling', version: 'v2', plural: 'horizontalpodautoscalers' }
// 0.3.0 · the RBAC and the budgets of a namespace, the same way (user, 2026-12-12: CRUD for every object)
const ROLES = { group: 'rbac.authorization.k8s.io', version: 'v1', plural: 'roles' }
const ROLE_BINDINGS = { group: 'rbac.authorization.k8s.io', version: 'v1', plural: 'rolebindings' }
const PDBS = { group: 'policy', version: 'v1', plural: 'poddisruptionbudgets' }

/** A single place to read any controller: six kinds, one call. */
const readController = async (c: TAnyObject, kind: string, name: string, namespace: string): Promise<TAnyObject> => {
    switch (kind) {
        case 'StatefulSet': return await c.appsApi.readNamespacedStatefulSet({ name, namespace })
        case 'DaemonSet': return await c.appsApi.readNamespacedDaemonSet({ name, namespace })
        case 'ReplicaSet': return await c.appsApi.readNamespacedReplicaSet({ name, namespace })
        case 'CronJob': return await c.crdApi.getNamespacedCustomObject({ ...CRONJOBS, namespace, name })
        case 'Job': return await c.crdApi.getNamespacedCustomObject({ ...JOBS, namespace, name })
        default: return await c.appsApi.readNamespacedDeployment({ name, namespace })
    }
}

/** The CronJob or the Job a describe_controller of those kinds answers with: they have no replicas, they have runs. */
const describeBatch = (kind: string, name: string, namespace: string, obj: TAnyObject) => {
    const spec = obj.spec ?? {}
    const status = obj.status ?? {}
    if (kind === 'CronJob') {
        const tpl = spec.jobTemplate?.spec?.template?.spec ?? {}
        return {
            kind, name, namespace,
            schedule: spec.schedule,
            timeZone: spec.timeZone,
            suspend: spec.suspend === true,
            concurrencyPolicy: spec.concurrencyPolicy,
            lastScheduleTime: status.lastScheduleTime,
            lastSuccessfulTime: status.lastSuccessfulTime,
            activeJobs: (status.active ?? []).map((a: TAnyObject) => a.name),
            template: { containers: (tpl.containers ?? []).map(templateContainer) }
        }
    }
    const tpl = spec.template?.spec ?? {}
    const owner = (obj.metadata?.ownerReferences ?? []).find((o: TAnyObject) => o.kind === 'CronJob')
    return {
        kind, name, namespace,
        createdBy: owner ? { kind: 'CronJob', name: owner.name } : undefined,
        suspend: spec.suspend === true,
        completions: spec.completions,
        parallelism: spec.parallelism,
        backoffLimit: spec.backoffLimit,
        runs: { active: status.active ?? 0, succeeded: status.succeeded ?? 0, failed: status.failed ?? 0 },
        startTime: status.startTime,
        completionTime: status.completionTime,
        conditions: (status.conditions ?? []).map((x: TAnyObject) => ({ type: x.type, status: x.status, reason: x.reason, message: x.message })),
        template: { containers: (tpl.containers ?? []).map(templateContainer) }
    }
}

/** The state of a running container, with what it takes to classify a failure. */
const containerStatus = (cs: TAnyObject) => ({
    name: cs.name,
    image: cs.image,
    // image is the tag; imageID the resolved digest. The pair gives away a mutable tag republished with
    // a broken build: same tag, different digest.
    imageID: cs.imageID,
    ready: cs.ready,
    restartCount: cs.restartCount,
    state: cs.state?.waiting ? { waiting: { reason: cs.state.waiting.reason, message: cs.state.waiting.message } }
        : cs.state?.terminated ? { terminated: { reason: cs.state.terminated.reason, exitCode: cs.state.terminated.exitCode } }
            : cs.state?.running ? { running: { startedAt: cs.state.running.startedAt } }
                : cs.state,
    lastTerminated: cs.lastState?.terminated
        ? { reason: cs.lastState.terminated.reason, exitCode: cs.lastState.terminated.exitCode, signal: cs.lastState.terminated.signal, finishedAt: cs.lastState.terminated.finishedAt }
        : undefined
})

/*
    A CPU with no suffix is in cores, and a model read `cpu: "200"` as 200 millicores (bot battery, 2026-12-16). The
    unit is said here; what already carries its suffix (250m) and the full manifests stay as the cluster has them.
*/
const withCpuUnit = (amounts: TAnyObject): TAnyObject => {
    const cpu = String(amounts.cpu ?? '')
    return /^\d+(\.\d+)?$/.test(cpu) ? { ...amounts, cpu: `${cpu} ${Number(cpu) === 1 ? 'core' : 'cores'}` } : amounts
}

const resourcesOf = (ct: TAnyObject): TAnyObject | undefined => ct.resources && {
    ...ct.resources,
    ...(ct.resources.requests ? { requests: withCpuUnit(ct.resources.requests) } : {}),
    ...(ct.resources.limits ? { limits: withCpuUnit(ct.resources.limits) } : {})
}

const specContainer = (ct: TAnyObject) => ({
    name: ct.name, image: ct.image, resources: resourcesOf(ct),
    livenessProbe: !!ct.livenessProbe, readinessProbe: !!ct.readinessProbe, startupProbe: !!ct.startupProbe
})

const templateContainer = (ct: TAnyObject) => ({
    name: ct.name, image: ct.image, resources: resourcesOf(ct),
    livenessProbe: !!ct.livenessProbe, readinessProbe: !!ct.readinessProbe
})

/** Where an environment variable whose value is not set by hand comes from. */
/*
    Provenance of the code: standard OCI annotations, backed by kwirth.io. With this the model can go from a pod — or
    from each rollout revision, through its pod template — to the source that built it. Absent when nobody set them.
*/
const sourceOf = (annotations: TAnyObject | undefined) => {
    const ann = annotations ?? {}
    const repo: string | undefined = ann['org.opencontainers.image.source'] ?? ann['kwirth.io/source-repo']
    if (!repo) return undefined
    const revision: string | undefined = ann['org.opencontainers.image.revision'] ?? ann['kwirth.io/source-ref']
    return { repo, revision }
}

const envSource = (e: TAnyObject): string | undefined =>
    e.valueFrom?.configMapKeyRef ? `configMap:${e.valueFrom.configMapKeyRef.name}/${e.valueFrom.configMapKeyRef.key}`
        : e.valueFrom?.secretKeyRef ? `secret:${e.valueFrom.secretKeyRef.name}/${e.valueFrom.secretKeyRef.key}`
            : e.valueFrom?.fieldRef ? `field:${e.valueFrom.fieldRef.fieldPath}`
                : undefined

const backendOf = (b: TAnyObject | undefined): string | undefined =>
    b?.service ? `${b.service.name}:${b.service.port?.number ?? b.service.port?.name}`
        : b?.resource ? `${b.resource.kind}/${b.resource.name}`
            : undefined

/*
    0.2.4 · read_objects: the objects a call is about, whole, read by the code of a bot (validated 2026-12-12). Never
    offered to a model (codeOnly): a generic read made it choose kind, namespace and name, and it got lost. The manifest
    goes as the cluster has it, without the noise nobody asks about: managedFields and the last-applied annotation. A
    ConfigMap or a Secret goes WITHOUT its values: each key with its size, apart (valuesOmitted). Its values are read
    on purpose (get_configmap), or never (get_secret).
*/
const LAST_APPLIED = 'kubectl.kubernetes.io/last-applied-configuration'

const readObject = async (c: TAnyObject, ref: IToolObjectRef): Promise<TAnyObject> => {
    const { kind, name } = ref
    const namespace = ref.namespace ?? ''
    switch (kind) {
        case 'Pod': return await c.coreApi.readNamespacedPod({ name, namespace })
        case 'Service': return await c.coreApi.readNamespacedService({ name, namespace })
        case 'ConfigMap': return await c.coreApi.readNamespacedConfigMap({ name, namespace })
        case 'Secret': return await c.coreApi.readNamespacedSecret({ name, namespace })
        case 'ResourceQuota': return await c.coreApi.readNamespacedResourceQuota({ name, namespace })
        case 'LimitRange': return await c.coreApi.readNamespacedLimitRange({ name, namespace })
        case 'Namespace': return await c.coreApi.readNamespace({ name })
        case 'Node': return await c.coreApi.readNode({ name })
        case 'Ingress': return await c.networkApi.readNamespacedIngress({ name, namespace })
        case 'HorizontalPodAutoscaler': return await c.crdApi.getNamespacedCustomObject({ ...HPAS, namespace, name })
        case 'Deployment':
        case 'StatefulSet':
        case 'DaemonSet':
        case 'ReplicaSet':
        case 'CronJob':
        case 'Job':
            return await readController(c, kind, name, namespace)
        default: throw new Error(`the kind '${kind}' is not read here`)
    }
}

const sizeOf = (value: unknown, base64: boolean): number =>
    typeof value === 'string' ? (base64 ? Buffer.from(value, 'base64').length : Buffer.byteLength(value, 'utf8')) : 0

export const cleanObject = (kind: string, raw: TAnyObject): { object: TAnyObject, valuesOmitted?: Record<string, number> } => {
    const object: TAnyObject = JSON.parse(JSON.stringify(raw))
    if (object.metadata) {
        delete object.metadata.managedFields
        if (object.metadata.annotations) {
            delete object.metadata.annotations[LAST_APPLIED]
            if (Object.keys(object.metadata.annotations).length === 0) delete object.metadata.annotations
        }
    }
    if (kind !== 'ConfigMap' && kind !== 'Secret') return { object }
    // a Secret's data is base64, as a ConfigMap's binaryData: the size is that of the value, not of its encoding
    const valuesOmitted: Record<string, number> = {}
    for (const [k, v] of Object.entries((object.data ?? {}) as TAnyObject)) valuesOmitted[k] = sizeOf(v, kind === 'Secret')
    for (const [k, v] of Object.entries((object.binaryData ?? {}) as TAnyObject)) valuesOmitted[k] = sizeOf(v, true)
    delete object.data
    delete object.binaryData
    delete object.stringData
    return { object, valuesOmitted }
}

const objectRef = z.object({
    kind: z.string(),
    namespace: z.string().optional(),
    name: z.string()
})

const nsName = z.object({
    namespace: z.string().describe('Namespace of the object'),
    name: z.string().describe('Name of the object')
})

const k8sDescribe: IAiToolset = {
    id: 'k8s-describe',
    version: '0.3.0',
    displayName: 'K8s Describe',
    description: 'Diagnostic detail of a single object: describe and full manifests for pods, controllers, services, ingresses and namespaces',
    requires: [ECapability.K8S],
    tools: [
        defineTool({
            name: 'describe_pod',
            kinds: namespacedKinds('Pod'),
            objectsOf: ({ namespace, name }) => [{ kind: 'Pod', namespace, name }],
            description: 'Returns a diagnostic summary of a pod (equivalent to kubectl describe pod): phase, conditions, and per-container status — waiting reason (CrashLoopBackOff/ImagePullBackOff…), last termination reason + exitCode (137=OOMKilled, 1=app error, 143=SIGTERM), restart count, image, resources and probes. Best first step to categorize a pod failure.',
            effect: EToolEffect.READ,
            sensitivity: EToolSensitivity.PUBLIC,
            inputSchema: z.object({
                namespace: z.string().describe('Namespace of the pod'),
                name: z.string().describe('Name of the pod')
            }),
            execute: async ({ namespace, name }, host) => {
                const c = k8s(host, 'describe_pod', { namespace, name })
                try {
                    const pod: TAnyObject = await c.coreApi.readNamespacedPod({ name, namespace })
                    const spec = pod.spec ?? {}
                    const status = pod.status ?? {}

                    // Who owns the pod (pod → ReplicaSet → Deployment), resolved here so the model can
                    // call get_rollout_history without having to guess the name.
                    let controlledBy: { kind: string, name: string } | undefined
                    const podOwner = (pod.metadata?.ownerReferences ?? [])[0]
                    if (podOwner?.kind === 'ReplicaSet') {
                        try {
                            const rs: TAnyObject = await c.appsApi.readNamespacedReplicaSet({ name: podOwner.name, namespace })
                            const rsOwner = (rs.metadata?.ownerReferences ?? [])[0]
                            controlledBy = rsOwner ? { kind: rsOwner.kind, name: rsOwner.name } : { kind: 'ReplicaSet', name: podOwner.name }
                        }
                        catch { controlledBy = { kind: 'ReplicaSet', name: podOwner.name } }
                    }
                    else if (podOwner) {
                        controlledBy = { kind: podOwner.kind, name: podOwner.name }   // StatefulSet/DaemonSet/Job mandan directamente
                    }

                    const source = sourceOf(pod.metadata?.annotations)

                    return {
                        name, namespace,
                        phase: status.phase, node: spec.nodeName, startTime: status.startTime,
                        reason: status.reason, message: status.message,
                        controlledBy,
                        source,
                        conditions: (status.conditions ?? []).map((x: TAnyObject) => ({ type: x.type, status: x.status, reason: x.reason })),
                        containers: (status.containerStatuses ?? []).map(containerStatus),
                        initContainers: (status.initContainerStatuses ?? []).map(containerStatus),
                        spec: { containers: (spec.containers ?? []).map(specContainer), restartPolicy: spec.restartPolicy }
                    }
                }
                catch (err) { return failed(err) }
            }
        }),
        defineTool({
            name: 'describe_service',
            kinds: namespacedKinds('Service'),
            objectsOf: ({ namespace, name }) => [{ kind: 'Service', namespace, name }],
            description: 'Diagnostic summary of a Service (equivalent to kubectl describe service): type, clusterIP, ports, selector, sessionAffinity, external/loadBalancer, AND its live Endpoints — the pod IPs currently backing it (ready vs not-ready). Best tool to see WHY traffic is not reaching pods (empty/not-ready endpoints = selector mismatch or unready pods).',
            effect: EToolEffect.READ,
            sensitivity: EToolSensitivity.PUBLIC,
            inputSchema: nsName,
            execute: async ({ namespace, name }, host) => {
                const c = k8s(host, 'describe_service', { namespace, name })
                try {
                    const svc: TAnyObject = await c.coreApi.readNamespacedService({ name, namespace })
                    // The endpoints are best-effort: their absence must not hide the service's record.
                    const ep: TAnyObject | undefined = await c.coreApi.readNamespacedEndpoints({ name, namespace }).catch(() => undefined)
                    const address = (a: TAnyObject, ready: boolean, ports: TAnyObject[]) => ({
                        ip: a.ip, ready,
                        targetRef: a.targetRef ? `${a.targetRef.kind}/${a.targetRef.name}` : undefined,
                        ports: ports.map(p => p.port)
                    })
                    const endpoints = (ep?.subsets ?? []).flatMap((ss: TAnyObject) => [
                        ...(ss.addresses ?? []).map((a: TAnyObject) => address(a, true, ss.ports ?? [])),
                        ...(ss.notReadyAddresses ?? []).map((a: TAnyObject) => address(a, false, ss.ports ?? []))
                    ])
                    return {
                        name, namespace,
                        type: svc.spec?.type, clusterIP: svc.spec?.clusterIP, externalIPs: svc.spec?.externalIPs ?? [],
                        loadBalancer: svc.status?.loadBalancer?.ingress ?? [], sessionAffinity: svc.spec?.sessionAffinity,
                        selector: svc.spec?.selector ?? {},
                        ports: svc.spec?.ports?.map((p: TAnyObject) => ({ name: p.name, port: p.port, targetPort: p.targetPort, nodePort: p.nodePort, protocol: p.protocol })) ?? [],
                        endpoints,          // los pods que hay detrás AHORA MISMO; vacío = no sirve nadie
                        endpointCount: endpoints.length
                    }
                }
                catch (err) { return failed(err) }
            }
        }),
        defineTool({
            name: 'describe_ingress',
            kinds: namespacedKinds('Ingress'),
            objectsOf: ({ namespace, name }) => [{ kind: 'Ingress', namespace, name }],
            description: 'Diagnostic summary of an Ingress (equivalent to kubectl describe ingress): ingressClass, the routing rules (host → path → backend service:port), the default backend, TLS (hosts + secret), and the load-balancer address assigned by the controller. Use to see how external traffic is routed to services.',
            effect: EToolEffect.READ,
            sensitivity: EToolSensitivity.PUBLIC,
            inputSchema: nsName,
            execute: async ({ namespace, name }, host) => {
                const c = k8s(host, 'describe_ingress', { namespace, name })
                try {
                    const ing: TAnyObject = await c.networkApi.readNamespacedIngress({ name, namespace })
                    return {
                        name, namespace,
                        ingressClass: ing.spec?.ingressClassName,
                        defaultBackend: backendOf(ing.spec?.defaultBackend),
                        rules: (ing.spec?.rules ?? []).flatMap((r: TAnyObject) =>
                            (r.http?.paths ?? []).map((p: TAnyObject) => ({ host: r.host, path: p.path, pathType: p.pathType, backend: backendOf(p.backend) }))),
                        tls: (ing.spec?.tls ?? []).map((t: TAnyObject) => ({ hosts: t.hosts, secretName: t.secretName })),
                        loadBalancer: ing.status?.loadBalancer?.ingress ?? []
                    }
                }
                catch (err) { return failed(err) }
            }
        }),
        defineTool({
            name: 'describe_controller',
            kinds: namespacedKinds(...CONTROLLER_KINDS),
            objectsOf: ({ namespace, kind, name }) => [{ kind, namespace, name }],
            description: 'Diagnostic summary of a workload controller (equivalent to kubectl describe deployment/statefulset/daemonset/replicaset/cronjob/job). Deployment/StatefulSet/DaemonSet/ReplicaSet: replica counts (desired/ready/available/updated), rollout strategy, conditions (Available/Progressing + reason — why it is not fully rolled out), selector, and its pod template (image, resources, probes). CronJob: schedule, timeZone, whether it is suspended, concurrencyPolicy, last schedule and last successful run, its active Jobs and its template. Job: the CronJob that created it, whether it is suspended, completions/parallelism/backoffLimit, its runs (active/succeeded/failed), start and completion time, conditions (Complete/Failed + reason) and its template. Parametrised by kind, so one call covers any controller type.',
            effect: EToolEffect.READ,
            sensitivity: EToolSensitivity.PUBLIC,
            inputSchema: z.object({
                namespace: z.string().describe('Namespace of the controller'),
                kind: z.enum(CONTROLLER_KINDS).describe('Controller kind'),
                name: z.string().describe('Name of the controller')
            }),
            execute: async ({ namespace, kind, name }, host) => {
                const c = k8s(host, 'describe_controller', { namespace, kind, name })
                try {
                    const obj = await readController(c, kind, name, namespace)
                    if (kind === 'CronJob' || kind === 'Job') return describeBatch(kind, name, namespace, obj)
                    const spec = obj.spec ?? {}
                    const status = obj.status ?? {}
                    const tpl = spec.template?.spec ?? {}

                    // A DaemonSet has no replicas: it has nodes where it is meant to run. Its own counters
                    // are reported instead of leaving the block at zero and looking as if it were down.
                    const replicas = kind === 'DaemonSet'
                        ? { desired: status.desiredNumberScheduled, current: status.currentNumberScheduled, ready: status.numberReady, available: status.numberAvailable, updated: status.updatedNumberScheduled }
                        : { desired: spec.replicas, ready: status.readyReplicas ?? 0, available: status.availableReplicas ?? 0, updated: status.updatedReplicas ?? 0 }

                    return {
                        kind, name, namespace,
                        replicas,
                        strategy: spec.strategy?.type ?? spec.updateStrategy?.type,
                        conditions: (status.conditions ?? []).map((x: TAnyObject) => ({ type: x.type, status: x.status, reason: x.reason, message: x.message })),
                        selector: spec.selector?.matchLabels ?? {},
                        template: {
                            containers: (tpl.containers ?? []).map(templateContainer),
                            initContainers: (tpl.initContainers ?? []).map(templateContainer),
                            serviceAccount: tpl.serviceAccountName
                        }
                    }
                }
                catch (err) { return failed(err) }
            }
        }),
        defineTool({
            name: 'get_namespace_data',
            // the namespace itself, never what it holds (user, 2026-12-12)
            objectsOf: ({ namespace }) => [{ kind: 'Namespace', name: namespace }],
            kinds: [...clusterKinds('Namespace'),...namespacedKinds('Pod', 'Deployment', 'ReplicaSet', 'StatefulSet', 'DaemonSet', 'CronJob', 'Job', 'HorizontalPodAutoscaler', 'Service', 'Ingress', 'ConfigMap', 'Secret', 'ResourceQuota', 'LimitRange',
                'PersistentVolumeClaim', 'ServiceAccount', 'Role', 'RoleBinding', 'NetworkPolicy', 'PodDisruptionBudget')],
            description: 'Describes a Kubernetes namespace (equivalent to kubectl describe namespace plus a rollup): its status and labels, ResourceQuota usage (used vs hard) and LimitRange defaults, plus the resources in it — pods (with restart count), deployments, replicaSets (owner, revision, replicas), statefulSets, daemonSets, cronJobs (schedule, suspended, last run), jobs (runs succeeded/failed/active, the CronJob that created it), horizontalPodAutoscalers (target, min/max/current replicas), services, ingresses (hosts), configMap names and secret names (never their data), persistentVolumeClaims (status, size, storage class, volume), serviceAccounts, roles (their rules), roleBindings (role and subjects), networkPolicies (pods selected, who may reach them) and podDisruptionBudgets (min available / max unavailable, disruptions allowed now). Those are ALL the kinds it lists: a kind not in this list (a custom resource, for example) is not covered, and not seeing it here does not mean it does not exist. A kind that could not be read is a key of `unreadable` (with the reason), never returned as an empty list.',
            effect: EToolEffect.READ,
            sensitivity: EToolSensitivity.PUBLIC,
            inputSchema: z.object({ namespace: z.string().describe('Name of the namespace to retrieve data for') }),
            execute: async ({ namespace }, host) => {
                const c = k8s(host, 'get_namespace_data', { namespace })
                try {
                    /*
                        0.2.3 · every kind a write tool can touch (2026-12-11, the bot battery caught it: it listed five
                        kinds, called itself the namespace's rollup, and a bot read "no CronJob" from it with one there).
                        The new kinds are best-effort, as quota/limits are: missing RBAC for one must not hide the rest.
                        But unlike those, a kind that could not be read is SAID (`unreadable`): an empty list would be
                        read as "there is none", the very mistake this fixes.
                    */
                    /*
                        0.2.3 · a namespace that does not exist is SAID (2026-12-12, the bot battery: missing-18 and
                        chained-11 were told «it exists but is empty» of a namespace that is not there). Kubernetes
                        lists a missing namespace as empty; only reading it tells. Only a 404 says it is not there: any
                        other failure reading it (RBAC on namespaces) does not stop the rollup, as before.
                    */
                    const ns: TAnyObject | undefined | 'missing' = await c.coreApi.readNamespace({ name: namespace })
                        .catch(err => httpCode(err) === 404 ? 'missing' as const : undefined)
                    if (ns === 'missing') return { error: `Namespace '${namespace}' does not exist` }
                    const unreadable: Record<string, string> = {}     // kind → why it could not be read
                    const optional = (kind: string, read: Promise<TAnyObject>): Promise<TAnyObject[]> => read
                        .then(r => (r.items ?? []) as TAnyObject[])
                        .catch(err => { unreadable[kind] = failed(err).error; return [] })
                    const [p, d, s, cm, rq, lr, sts, ds, cj, jobs, hpa, ing, sec] = await Promise.all([
                        c.coreApi.listNamespacedPod({ namespace }),
                        c.appsApi.listNamespacedDeployment({ namespace }),
                        c.coreApi.listNamespacedService({ namespace }),
                        c.coreApi.listNamespacedConfigMap({ namespace }),
                        // 0.3.0 · quotas and limit ranges are objects a tool creates and deletes now: one not read is SAID
                        optional('ResourceQuota', c.coreApi.listNamespacedResourceQuota({ namespace })),
                        optional('LimitRange', c.coreApi.listNamespacedLimitRange({ namespace })),
                        optional('StatefulSet', c.appsApi.listNamespacedStatefulSet({ namespace })),
                        optional('DaemonSet', c.appsApi.listNamespacedDaemonSet({ namespace })),
                        optional('CronJob', c.crdApi.listNamespacedCustomObject({ ...CRONJOBS, namespace })),
                        optional('Job', c.crdApi.listNamespacedCustomObject({ ...JOBS, namespace })),
                        optional('HorizontalPodAutoscaler', c.crdApi.listNamespacedCustomObject({ ...HPAS, namespace })),
                        optional('Ingress', c.networkApi.listNamespacedIngress({ namespace })),
                        optional('Secret', c.coreApi.listNamespacedSecret({ namespace }))
                    ])
                    // 0.3.0 · every kind IRIA K8s Deploy creates, deletes and labels (user, 2026-12-12: CRUD for every object)
                    const [rs, pvc, sa, roles, rb, np, pdb] = await Promise.all([
                        optional('ReplicaSet', c.appsApi.listNamespacedReplicaSet({ namespace })),
                        optional('PersistentVolumeClaim', c.coreApi.listNamespacedPersistentVolumeClaim({ namespace })),
                        optional('ServiceAccount', c.coreApi.listNamespacedServiceAccount({ namespace })),
                        optional('Role', c.crdApi.listNamespacedCustomObject({ ...ROLES, namespace })),
                        optional('RoleBinding', c.crdApi.listNamespacedCustomObject({ ...ROLE_BINDINGS, namespace })),
                        optional('NetworkPolicy', c.networkApi.listNamespacedNetworkPolicy({ namespace })),
                        optional('PodDisruptionBudget', c.crdApi.listNamespacedCustomObject({ ...PDBS, namespace }))
                    ])
                    return {
                        namespace,
                        status: ns?.status?.phase,
                        labels: ns?.metadata?.labels ?? {},
                        resourceQuotas: rq.map(q => ({ name: q.metadata?.name, hard: q.status?.hard ?? q.spec?.hard ?? {}, used: q.status?.used ?? {} })),
                        limitRanges: lr.map(l => ({ name: l.metadata?.name, limits: l.spec?.limits ?? [] })),
                        replicaSets: rs.map(x => ({
                            name: x.metadata?.name,
                            ownedBy: (x.metadata?.ownerReferences ?? []).map((o: TAnyObject) => `${o.kind}/${o.name}`)[0],
                            revision: x.metadata?.annotations?.['deployment.kubernetes.io/revision'],
                            replicas: x.spec?.replicas ?? 0,
                            readyReplicas: x.status?.readyReplicas ?? 0
                        })),
                        persistentVolumeClaims: pvc.map(x => ({
                            name: x.metadata?.name,
                            status: x.status?.phase,
                            size: x.status?.capacity?.storage ?? x.spec?.resources?.requests?.storage,
                            storageClass: x.spec?.storageClassName,
                            volume: x.spec?.volumeName,
                            accessModes: x.spec?.accessModes ?? []
                        })),
                        serviceAccounts: sa.map(x => x.metadata?.name),
                        roles: roles.map(x => ({ name: x.metadata?.name, rules: x.rules ?? [] })),
                        roleBindings: rb.map(x => ({
                            name: x.metadata?.name,
                            role: x.roleRef ? `${x.roleRef.kind}/${x.roleRef.name}` : undefined,
                            subjects: (x.subjects ?? []).map((sub: TAnyObject) => `${sub.kind}/${sub.namespace ? `${sub.namespace}/` : ''}${sub.name}`)
                        })),
                        networkPolicies: np.map(x => ({
                            name: x.metadata?.name,
                            podSelector: x.spec?.podSelector?.matchLabels ?? {},
                            policyTypes: x.spec?.policyTypes ?? [],
                            ingressRules: (x.spec?.ingress ?? []).length,
                            egressRules: (x.spec?.egress ?? []).length
                        })),
                        podDisruptionBudgets: pdb.map(x => ({
                            name: x.metadata?.name,
                            selector: x.spec?.selector?.matchLabels ?? {},
                            minAvailable: x.spec?.minAvailable,
                            maxUnavailable: x.spec?.maxUnavailable,
                            disruptionsAllowed: x.status?.disruptionsAllowed
                        })),
                        pods: p.items.map(x => ({
                            name: x.metadata?.name,
                            phase: x.status?.phase,
                            nodeName: x.spec?.nodeName,
                            ready: x.status?.conditions?.find(c2 => c2.type === 'Ready')?.status === 'True',
                            restartCount: x.status?.containerStatuses?.reduce((sum, cs) => sum + cs.restartCount, 0) ?? 0
                        })),
                        deployments: d.items.map(x => ({ name: x.metadata?.name, replicas: x.spec?.replicas, readyReplicas: x.status?.readyReplicas ?? 0, image: x.spec?.template?.spec?.containers?.[0]?.image })),
                        statefulSets: sts.map(x => ({ name: x.metadata?.name, replicas: x.spec?.replicas, readyReplicas: x.status?.readyReplicas ?? 0, image: x.spec?.template?.spec?.containers?.[0]?.image })),
                        daemonSets: ds.map(x => ({ name: x.metadata?.name, desired: x.status?.desiredNumberScheduled ?? 0, ready: x.status?.numberReady ?? 0, image: x.spec?.template?.spec?.containers?.[0]?.image })),
                        cronJobs: cj.map(x => ({
                            name: x.metadata?.name,
                            schedule: x.spec?.schedule,
                            suspend: x.spec?.suspend === true,
                            lastScheduleTime: x.status?.lastScheduleTime,
                            lastSuccessfulTime: x.status?.lastSuccessfulTime,
                            activeJobs: (x.status?.active ?? []).length
                        })),
                        jobs: jobs.map(x => ({
                            name: x.metadata?.name,
                            createdBy: (x.metadata?.ownerReferences ?? []).find((o: TAnyObject) => o.kind === 'CronJob')?.name,
                            active: x.status?.active ?? 0,
                            succeeded: x.status?.succeeded ?? 0,
                            failed: x.status?.failed ?? 0,
                            completionTime: x.status?.completionTime
                        })),
                        horizontalPodAutoscalers: hpa.map(x => ({
                            name: x.metadata?.name,
                            target: x.spec?.scaleTargetRef ? `${x.spec.scaleTargetRef.kind}/${x.spec.scaleTargetRef.name}` : undefined,
                            minReplicas: x.spec?.minReplicas,
                            maxReplicas: x.spec?.maxReplicas,
                            currentReplicas: x.status?.currentReplicas,
                            desiredReplicas: x.status?.desiredReplicas
                        })),
                        services: s.items.map(x => ({ name: x.metadata?.name, type: x.spec?.type, clusterIP: x.spec?.clusterIP })),
                        ingresses: ing.map(x => ({ name: x.metadata?.name, hosts: (x.spec?.rules ?? []).map((r: TAnyObject) => r.host).filter(Boolean) })),
                        configMaps: cm.items.map(x => x.metadata?.name),
                        // Names and type only: what a Secret holds is k8s-secrets' business, with its own sensitivity.
                        secrets: sec.map(x => ({ name: x.metadata?.name, type: x.type })),
                        unreadable
                    }
                }
                catch (err) { return failed(err) }
            }
        }),
        defineTool({
            name: 'get_rollout_history',
            kinds: namespacedKinds('Deployment', 'ReplicaSet'),
            objectsOf: ({ namespace, name }) => [{ kind: 'Deployment', namespace, name }],
            description: 'Returns the rollout history (revisions) of a Deployment via its ReplicaSets: per revision the image(s), replicas, pod-template summary (env with inline VALUES and their configMap/secret source, resources, command) and `source` (repo + revision of the code it ran, from the OCI annotations of its pod template, when set). Use to see WHAT CHANGED recently — a new image tag, a changed inline env value, a resource/command change, a different source revision — that may have broken the pods. Compare the newest revision against the previous one; when both have a `source`, comparing the code of their two revisions (with a source-code tool, if you have one) says which commit brought the change. NOTE: a change to a ConfigMap/Secret VALUE does NOT create a revision — use get_workload_config_refs for that.',
            effect: EToolEffect.READ,
            // Revisions carry the `env` with their values in the clear: it is READ, but it shows more than a describe.
            sensitivity: EToolSensitivity.INTERNAL,
            inputSchema: z.object({
                namespace: z.string().describe('Namespace of the deployment'),
                name: z.string().describe('Name of the Deployment (the owning workload, e.g. describe_pod.controlledBy.name — NOT the pod name)')
            }),
            execute: async ({ namespace, name }, host) => {
                const c = k8s(host, 'get_rollout_history', { namespace, name })
                try {
                    // 0.2.3 · a Deployment that does not exist is SAID (audit of 2026-12-12): its history came out as
                    // «0 revisions», which reads as a Deployment that never changed
                    const exists = await c.appsApi.readNamespacedDeployment({ name, namespace }).then(() => true).catch(err => httpCode(err) === 404 ? false : true)
                    if (!exists) return { error: `Deployment ${namespace}/${name} does not exist` }
                    const rsList: TAnyObject = await c.appsApi.listNamespacedReplicaSet({ namespace })
                    const owned = (rsList.items ?? []).filter((rs: TAnyObject) =>
                        (rs.metadata?.ownerReferences ?? []).some((o: TAnyObject) => o.kind === 'Deployment' && o.name === name))

                    // The env goes with a value AND with provenance: the value so revisions can be
                    // compared, the provenance to know which ones have to be looked at separately (those
                    // do not change with a revision).
                    const container = (ct: TAnyObject) => ({
                        name: ct.name, image: ct.image, command: ct.command, args: ct.args, resources: resourcesOf(ct),
                        env: (ct.env ?? []).map((e: TAnyObject) => ({ name: e.name, value: e.value, from: envSource(e) }))
                    })

                    const revisions = owned.map((rs: TAnyObject) => {
                        const tmpl = rs.spec?.template?.spec ?? {}
                        return {
                            revision: Number(rs.metadata?.annotations?.['deployment.kubernetes.io/revision'] ?? 0),
                            replicaSet: rs.metadata?.name,
                            createdAt: rs.metadata?.creationTimestamp,
                            replicas: rs.spec?.replicas ?? 0,
                            readyReplicas: rs.status?.readyReplicas ?? 0,
                            // Which commit each revision ran: comparing two of them names the change that broke it.
                            source: sourceOf(rs.spec?.template?.metadata?.annotations),
                            containers: (tmpl.containers ?? []).map(container),
                            serviceAccount: tmpl.serviceAccountName,
                            securityContext: tmpl.securityContext
                        }
                    }).sort((a: { revision: number }, b: { revision: number }) => b.revision - a.revision)   // la más nueva primero

                    return { deployment: name, namespace, revisionCount: revisions.length, revisions }
                }
                catch (err) { return failed(err) }
            }
        }),

        // ── manifests completos ──────────────────────────────────────────────────────────────────────

        defineTool({
            name: 'get_pod_yaml',
            kinds: namespacedKinds('Pod'),
            description: 'Returns the full Kubernetes Pod manifest (equivalent to kubectl get pod -o yaml): complete spec (env, volumes, resources, probes) and status. Use for deeper misconfiguration analysis after describe_pod.',
            effect: EToolEffect.READ,
            sensitivity: EToolSensitivity.INTERNAL,   // el spec trae los env con sus valores en claro
            inputSchema: z.object({
                namespace: z.string().describe('Namespace of the pod'),
                name: z.string().describe('Name of the pod')
            }),
            execute: async ({ namespace, name }, host) => {
                const c = k8s(host, 'get_pod_yaml', { namespace, name })
                try { return await c.coreApi.readNamespacedPod({ name, namespace }) }
                catch (err) { return failed(err) }
            }
        }),
        defineTool({
            name: 'get_deployment_yaml',
            kinds: namespacedKinds('Deployment'),
            description: 'Returns the full Kubernetes Deployment manifest (equivalent to kubectl get deployment -o yaml): the pod template (image, env, resources, probes) and strategy. Use to check if a pod problem comes from the owning workload spec.',
            effect: EToolEffect.READ,
            sensitivity: EToolSensitivity.INTERNAL,
            inputSchema: z.object({
                namespace: z.string().describe('Namespace of the deployment'),
                name: z.string().describe('Name of the deployment')
            }),
            execute: async ({ namespace, name }, host) => {
                const c = k8s(host, 'get_deployment_yaml', { namespace, name })
                try { return await c.appsApi.readNamespacedDeployment({ name, namespace }) }
                catch (err) { return failed(err) }
            }
        }),
        defineTool({
            name: 'get_controller_yaml',
            kinds: namespacedKinds(...CONTROLLER_KINDS),
            description: 'Returns the full manifest of a workload controller (equivalent to kubectl get <kind> -o yaml), for ANY kind — Deployment, StatefulSet, DaemonSet, ReplicaSet, CronJob or Job. Complete metadata (uid, labels, annotations), spec (pod template, strategy) and status. Use when you need a specific field the describe summary does not include.',
            effect: EToolEffect.READ,
            sensitivity: EToolSensitivity.INTERNAL,
            inputSchema: z.object({
                namespace: z.string().describe('Namespace of the controller'),
                kind: z.enum(CONTROLLER_KINDS).describe('Controller kind'),
                name: z.string().describe('Name of the controller')
            }),
            execute: async ({ namespace, kind, name }, host) => {
                const c = k8s(host, 'get_controller_yaml', { namespace, kind, name })
                try { return await readController(c, kind, name, namespace) }
                catch (err) { return failed(err) }
            }
        }),
        defineTool({
            name: 'get_service_yaml',
            kinds: namespacedKinds('Service'),
            description: 'Returns the full Kubernetes Service manifest (equivalent to kubectl get service -o yaml) for a given namespace and service name.',
            effect: EToolEffect.READ,
            sensitivity: EToolSensitivity.PUBLIC,
            inputSchema: z.object({
                namespace: z.string().describe('Namespace where the service lives'),
                name: z.string().describe('Name of the service')
            }),
            execute: async ({ namespace, name }, host) => {
                const c = k8s(host, 'get_service_yaml', { namespace, name })
                try { return await c.coreApi.readNamespacedService({ name, namespace }) }
                catch (err) { return failed(err) }
            }
        }),
        defineTool({
            name: 'get_ingress_yaml',
            kinds: namespacedKinds('Ingress'),
            description: 'Returns the full Kubernetes Ingress manifest (equivalent to kubectl get ingress -o yaml) for a given namespace and ingress name.',
            effect: EToolEffect.READ,
            sensitivity: EToolSensitivity.PUBLIC,
            inputSchema: z.object({
                namespace: z.string().describe('Namespace where the ingress lives'),
                name: z.string().describe('Name of the ingress')
            }),
            execute: async ({ namespace, name }, host) => {
                const c = k8s(host, 'get_ingress_yaml', { namespace, name })
                try { return await c.networkApi.readNamespacedIngress({ name, namespace }) }
                catch (err) { return failed(err) }
            }
        }),
        defineTool({
            name: 'get_namespace_yaml',
            kinds: clusterKinds('Namespace'),
            description: 'Returns the full Kubernetes Namespace manifest (equivalent to kubectl get namespace -o yaml): complete metadata (uid, labels, annotations, creationTimestamp), spec (finalizers) and status. Use when you need a specific field the namespace summary does not include (e.g. its uid).',
            effect: EToolEffect.READ,
            sensitivity: EToolSensitivity.PUBLIC,
            inputSchema: z.object({ name: z.string().describe('Name of the namespace') }),
            execute: async ({ name }, host) => {
                const c = k8s(host, 'get_namespace_yaml', { name })
                try { return await c.coreApi.readNamespace({ name }) }
                catch (err) { return failed(err) }
            }
        }),
        defineTool({
            name: 'read_objects',
            codeOnly: true,
            description: 'Reads objects of the cluster whole, for the code of a bot: the manifest without managedFields and the last-applied annotation; a ConfigMap or a Secret without its values (each key with its size). Never offered to a model.',
            effect: EToolEffect.READ,
            sensitivity: EToolSensitivity.INTERNAL,   // a pod or controller manifest brings its env values
            inputSchema: z.object({ objects: z.array(objectRef) }),
            execute: async ({ objects }, host): Promise<IToolObjectsRead> => {
                const c = k8s(host, 'read_objects', { objects: objects.length })
                const read: IToolObjectRead[] = []
                for (const ref of objects) {
                    try { read.push({ ref, ...cleanObject(ref.kind, await readObject(c, ref)) }) }
                    catch (err) { read.push({ ref, error: failed(err).error }) }
                }
                return { objects: read }
            }
        })
    ]
}

export default k8sDescribe
