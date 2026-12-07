export const TRIVY_API_VERSION = 'v1alpha1'
export const TRIVY_API_GROUP = 'aquasecurity.github.io'
export const TRIVY_API_VULN_PLURAL = 'vulnerabilityreports'
export const TRIVY_API_AUDIT_PLURAL = 'configauditreports'
export const TRIVY_API_SBOM_PLURAL = 'sbomreports'
export const TRIVY_API_EXPOSED_PLURAL = 'exposedsecretreports'
export const TRIVY_API_RBAC_PLURAL = 'rbacassessmentreports'                // namespaced (Role/RoleBinding)
export const TRIVY_API_CLUSTER_RBAC_PLURAL = 'clusterrbacassessmentreports'  // cluster-scoped (ClusterRole/binding)

export interface ITrivyAsset {
    namespace: string
    podName: string
    containerName: string
}

export interface ITrivySubscriptionData {
    // The only provider-level filter: which report types the channel wants
    // (the equivalent of `kinds` in EventsProvider). The provider forwards ALL
    // reports of these types, from the whole cluster. Filtering by a concrete
    // asset (which pod or container is of interest) is the subscribing channel's
    // responsibility, not the provider's — the provider is neither cluster nor resourced.
    reportTypes: string[]
}

export interface ITrivyProviderEvent {
    namespace: string
    podName: string
    containerName: string
    plural: string
    event: 'add' | 'update' | 'delete'
    report?: any
    // Type of the resource that owns the report (Pod, ReplicaSet, Deployment…), taken
    // from the `trivy-operator.resource.kind` label. It is only filled in on the
    // cluster-wide dispatch; resourced consumers ignore it.
    kind?: string
}

// ─── The "meta" event: info about the Trivy installation (not a report) ──────
// The provider pushes it to the subscriber in the initial state (see index.ts). That way
// the provider is the single source of truth for the cluster's Trivy version, and
// consumers do not re-derive configmaps or deployments from the trivy-operator.

/** Class of event the provider pushes to the subscriber. */
export enum ETrivyEventKind {
    REPORT = 'report',   // CRD report event (the default: a report event carries no eventKind)
    META = 'meta'        // metadata about the Trivy installation
}

/** The cluster's Trivy version (scanner + operator). */
export interface ITrivyMeta {
    trivyVersion?: string      // scanner tag (the trivy.tag configmap) — governs the check catalogue
    operatorVersion?: string   // trivy-operator image tag — metadata
}

/*
    What '/status' of the config router answers, and what the gear's dialog paints.

    It carries BOTH versions — the one running in the cluster and the one this provider installs —
    because the button that upgrades depends on comparing them: an operator installed by an older
    provider stays on its version forever unless somebody re-applies the manifest, and the dialog had no
    way to say so (until 0.4.3 the detail printed the bundled version as if it were the installed one).
*/
export interface ITrivyOperatorStatus {
    installed: boolean
    detail: string
    installedVersion?: string   // operator running in the cluster (image tag of the trivy-operator deployment)
    trivyVersion?: string       // trivy.tag of the configmap
    bundledVersion: string      // operator version this provider installs
    installedRevision?: string  // the manifest revision stamped on the installed operator Deployment (annotation kwirth.io/trivy-manifest-revision); absent = not installed by this provider ≥0.4.5
    bundledRevision: string     // the revision of the manifest this provider applies: short sha256 of the embedded YAML
    helmRelease?: string        // meta.helm.sh/release-name of the operator Deployment; present = installed by Helm:
                                // UPGRADE is never offered (neither by version nor by revision) — it would fight Helm over its resources
}

/** Meta event: delivers the Trivy installation info on subscribing. */
export interface ITrivyMetaEvent {
    eventKind: ETrivyEventKind.META
    meta: ITrivyMeta
}
