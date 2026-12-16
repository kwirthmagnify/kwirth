import { PaletteMode } from '@mui/material'
import { ERemoteFrontState, IRemoteFront } from '@kwirthmagnify/kwirth-common-front'
import { Cluster } from '../model/Cluster'
import { addGetAuthorization } from './AuthorizationManagement'
import { isLoginCluster, needsLogin } from './ClusterLogin'
import { resolvedClusterUrl, routeAwaitsTicket, unresolvedRouteMessage } from './ClusterRouting'
import { attachRemoteFront, remoteFrontUrl } from './RemoteFront'

/*
    channelObject.remoteFront (plan: plans/remote): what a tab that shows Kwirth's own front against its cluster gets
    from the core. It keeps the guest supplied with the connection —the url changes every few minutes when the entry
    goes through a router— and tells the tab how the remote Kwirth is doing.
*/

const CHECK_EVERY_MS = 15_000       // well under the minute a route ticket is renewed ahead of its expiry
const CHECK_TIMEOUT_MS = 10_000
const SESSION_EXPIRED = 'Your session in this cluster has expired: press Reconnect to sign in again'
const NO_USER = 'api-key'           // an entry with an API key has no user behind it

/** What the link needs from the application, always read at the moment it is used. */
export interface IRemoteFrontSource {
    cluster: () => Cluster | undefined          // the tab's entry, as it is now in the cluster list
    mode: () => PaletteMode
    signIn: (cluster: Cluster) => Promise<boolean>      // asks the user to sign in to a LOGIN entry; false = cancelled
    links: Set<() => void>      // where each open link leaves how to send the connection again (the mode changed)
}

export const createRemoteFront = (source: IRemoteFrontSource): IRemoteFront => ({
    url: remoteFrontUrl(),
    attach: (frame, onState) => {
        let closed = false
        let guestIn = false
        let reachable = false
        let last = ''

        const say = (state: ERemoteFrontState, detail?: string) => {
            const key = `${state}|${detail ?? ''}`
            if (closed || key === last) return
            last = key
            onState(state, detail)
        }

        const host = attachRemoteFront(frame, () => {
            guestIn = true
            if (reachable) say(ERemoteFrontState.READY)
        })

        const supply = () => {
            const cluster = source.cluster()
            const backendUrl = cluster ? resolvedClusterUrl(cluster) : undefined
            if (closed || !cluster || !backendUrl || !cluster.accessString) return
            host.update({
                backendUrl,
                accessString: cluster.accessString,
                clusterName: cluster.name,
                userName: cluster.remoteUser ?? NO_USER,
                mode: source.mode()
            })
        }

        const check = async (): Promise<void> => {
            const cluster = source.cluster()
            reachable = false
            if (!cluster) return say(ERemoteFrontState.UNREACHABLE, 'This cluster is no longer in your cluster list')
            if (needsLogin(cluster)) return say(ERemoteFrontState.REFUSED, cluster.loginExpired ? SESSION_EXPIRED : 'You are not signed in to this cluster')
            const base = resolvedClusterUrl(cluster)
            if (!base) return say(routeAwaitsTicket(cluster) ? ERemoteFrontState.CONNECTING : ERemoteFrontState.UNREACHABLE, unresolvedRouteMessage(cluster))
            try {
                // /config/cluster and not /config/info, which is public and answers 200 without a key
                const response = await fetch(`${base}/config/cluster`, { ...addGetAuthorization(cluster.accessString), signal: AbortSignal.timeout(CHECK_TIMEOUT_MS) })
                if (response.status === 401 || response.status === 403) {
                    // marked as in recheckCluster (Global): Reconnect, and the selector, ask for the sign-in from now on
                    if (isLoginCluster(cluster)) cluster.loginExpired = true
                    return say(ERemoteFrontState.REFUSED, isLoginCluster(cluster) ? SESSION_EXPIRED : 'Its Kwirth does not accept this credential: it may have expired or been revoked')
                }
                if (!response.ok) return say(ERemoteFrontState.UNREACHABLE, `Its Kwirth answered HTTP ${response.status}`)
            }
            catch {
                return say(ERemoteFrontState.UNREACHABLE, 'Its Kwirth does not answer')
            }
            if (closed) return
            reachable = true
            supply()
            say(guestIn ? ERemoteFrontState.READY : ERemoteFrontState.CONNECTING)
        }

        const start = async (): Promise<void> => {
            const cluster = source.cluster()
            // attaching is something the user just did (opening the tab, Reconnect): the moment to ask for a login
            if (cluster && needsLogin(cluster)) await source.signIn(cluster)
            if (!closed) await check()
        }

        say(ERemoteFrontState.CONNECTING)
        void start()
        const timer = setInterval(() => { void check() }, CHECK_EVERY_MS)
        source.links.add(supply)

        return () => {
            closed = true
            clearInterval(timer)
            source.links.delete(supply)
            host.detach()
        }
    }
})
