import type { V1Pod } from '@kubernetes/client-node'

/*
    The controller of a pod, as the Controller filter of the tab shows it: '<Kind>/<name>' (Deployment/shop,
    StatefulSet/db, DaemonSet/fluentd, Job/backup-2912). Undefined for a pod with no owner.
    A copy of Log's (plugins/log/src/back/controller.ts), so both tabs name a controller the same way: if a third plugin
    needs it, to kwirth-common-back.

    A Deployment does not own its pods: it owns a ReplicaSet named '<deployment>-<pod-template-hash>', which owns them.
    The pod carries that hash as a label, so the Deployment's name is read off the ReplicaSet's without asking the API
    for it. A ReplicaSet whose name does not end in the pod's hash (created by hand) stays a ReplicaSet.
*/
export const controllerOf = (pod: V1Pod): string | undefined => {
    const owners = pod.metadata?.ownerReferences ?? []
    const owner = owners.find(o => o.controller) ?? owners[0]
    if (!owner?.kind || !owner.name) return undefined
    if (owner.kind === 'ReplicaSet') {
        const hash = pod.metadata?.labels?.['pod-template-hash']
        if (hash && owner.name.endsWith(`-${hash}`)) return `Deployment/${owner.name.slice(0, -(hash.length + 1))}`
    }
    return `${owner.kind}/${owner.name}`
}
