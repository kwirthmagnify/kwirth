import { readFile } from 'fs/promises'
import type { CoreV1Api, V1Pod, V1Service, V1ServicePort } from '@kubernetes/client-node'

/*
    Where the applications of THIS cluster must export their logs: this Kwirth's own Service. A copy of the one in
    plugins/traces (same logic, kept apart so as not to publish a common for it); a fix goes in both.

    The front cannot know it. The url it holds is the one the browser uses, and through a router (Bridge, Ianus)
    that is the router's, with a session ticket, on the user's own Kwirth: no application can export there. The
    back, instead, always runs inside the Kwirth that receives the logs, however the user got to it, so it works
    the address out of itself: the namespace of its pod, the Service that selects the pod, the port of that Service
    that leads to the port this back listens on, and ROOTPATH.

    Not running as a pod (a back started by hand, in dev), there is no such address: undefined.
*/

const NAMESPACE_FILE = '/var/run/secrets/kubernetes.io/serviceaccount/namespace'

// The back's own listening port, as the core reads it.
const listeningPort = (): number => +(process.env.PORT || '3883')

const normalizedRootPath = (): string => {
    const raw = (process.env.ROOTPATH ?? '').trim().replace(/\/+$/, '')
    if (raw === '') return ''
    return raw.startsWith('/') ? raw : `/${raw}`
}

// Whether every label the selector asks for is on the pod.
export const selects = (selector: Record<string, string> | undefined, labels: Record<string, string> | undefined): boolean => {
    if (!selector || Object.keys(selector).length === 0) return false
    return Object.entries(selector).every(([k, v]) => labels?.[k] === v)
}

// The port of the Service that reaches the container port the back listens on (by number or by its name).
export const portToListener = (ports: V1ServicePort[] | undefined, pod: V1Pod, port: number): V1ServicePort | undefined => {
    const portNames = new Set((pod.spec?.containers ?? []).flatMap(c => c.ports ?? []).filter(p => p.containerPort === port && p.name).map(p => p.name!))
    return (ports ?? []).find(p => {
        const target = p.targetPort ?? p.port
        return typeof target === 'number' ? target === port : portNames.has(target) || target === String(port)
    })
}

// The endpoint, from the pod and the services of its namespace. Pure: what the tests exercise.
export const endpointFrom = (namespace: string, pod: V1Pod, services: V1Service[], port: number, rootPath: string): string | undefined => {
    for (const service of services) {
        if (!selects(service.spec?.selector, pod.metadata?.labels)) continue
        const servicePort = portToListener(service.spec?.ports, pod, port)
        if (!servicePort) continue
        return `http://${service.metadata?.name}.${namespace}.svc:${servicePort.port}${rootPath}/provider/otlp`
    }
    return undefined
}

export const inClusterEndpoint = async (coreApi: CoreV1Api | undefined): Promise<string | undefined> => {
    const podName = process.env.HOSTNAME
    if (!coreApi || !podName) return undefined
    let namespace: string
    try { namespace = (await readFile(NAMESPACE_FILE, 'utf8')).trim() }
    catch { return undefined }      // not a pod
    if (namespace === '') return undefined
    const pod = await coreApi.readNamespacedPod({ name: podName, namespace })
    const services = await coreApi.listNamespacedService({ namespace })
    return endpointFrom(namespace, pod, services.items, listeningPort(), normalizedRootPath())
}
