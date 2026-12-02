import { versionGreaterThan } from '@kwirthmagnify/kwirth-common'
import { ITrivyOperatorStatus } from '../TrivyTypes'

/*
    Whether the gear's dialog offers UPGRADE.

    An installed operator OLDER than the one this provider ships can be upgraded: the same apply as
    installing (server-side apply, forced), which updates what is there in place and keeps the CRDs and
    the reports — removing and installing again would lose them. An unknown installed version (the
    deployment could not be read) is offered too: re-applying is how a half-broken install gets fixed.
    A NEWER one is not: the button would be a downgrade.
*/
export const canUpgrade = (status: ITrivyOperatorStatus | undefined): boolean => {
    if (!status?.installed) return false
    if (!status.installedVersion) return true
    return versionGreaterThan(status.bundledVersion, status.installedVersion)
}
