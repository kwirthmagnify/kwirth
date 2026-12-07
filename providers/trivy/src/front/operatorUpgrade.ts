import { versionGreaterThan } from '@kwirthmagnify/kwirth-common'
import { ITrivyOperatorStatus } from '../TrivyTypes'

/*
    Whether the gear's dialog offers UPGRADE.

    An installed operator OLDER than the one this provider ships can be upgraded: the same apply as
    installing (server-side apply, forced), which updates what is there in place and keeps the CRDs and
    the reports — removing and installing again would lose them. An unknown installed version (the
    deployment could not be read) is offered too: re-applying is how a half-broken install gets fixed.
    A NEWER one is not: the button would be a downgrade.

    0.4.5 · the SAME operator with another manifest is offered it too (the scan Jobs' memory limit raised to 2Gi with
    0.36.1 unchanged): its revision, stamped on the Deployment, differs from the one this provider applies. An install
    without a revision (by this provider ≤0.4.4, or by hand) is offered it once; after applying it carries one.
*/
/*  An operator installed by HELM is never offered it, by version or by revision: the release owns those resources, and
    applying our manifest over them is a fight with the next `helm upgrade` (QA 2026-12-07: DEV's Helm install had its
    trivy.command and limits changed by the button). It is upgraded with helm; the status says so. */
export const canUpgrade = (status: ITrivyOperatorStatus | undefined): boolean => {
    if (!status?.installed) return false
    if (status.helmRelease) return false
    if (!status.installedVersion) return true
    if (versionGreaterThan(status.bundledVersion, status.installedVersion)) return true
    return status.installedVersion === status.bundledVersion && status.installedRevision !== status.bundledRevision
}
