import { IChannelObject } from '@kwirthmagnify/kwirth-common-front'
import { EInstanceMessageAction, EInstanceMessageFlow, EInstanceMessageType, IInstanceMessage, ISignalMessage } from '@kwirthmagnify/kwirth-common'
import { IOtlpMetricInfo } from '../common/MetricsTypes'
import { IMetricsData } from './MetricsData'

/*
    The OTLP metrics the back has seen, for the Setup (plans/otlp-metrics D4). The catalog is a channel endpoint,
    mounted under '<root>/<ri>/channel/metrics/otlpcatalog', and the ri is new on every start of the back: the tab asks
    the core for it over its socket (the core answers without an instance) and then calls the endpoint with its key.
    Anything that fails leaves the catalog empty: the Setup lists cAdvisor's metrics, as it always did.
*/

const CHANNEL_ID = 'metrics'
const RI_TIMEOUT_MS = 5000

// The ri, asked over the tab's socket; the response is caught here and, as any message, by processChannelMessage too
const requestRi = (webSocket: WebSocket): Promise<string | undefined> => new Promise(resolve => {
    let done = false
    const finish = (ri: string | undefined) => {
        if (done) return
        done = true
        clearTimeout(timer)
        webSocket.removeEventListener('message', onMessage)
        webSocket.removeEventListener('open', send)
        resolve(ri)
    }
    const onMessage = (event: MessageEvent) => {
        try {
            const msg = JSON.parse(event.data) as ISignalMessage
            if (msg.action === EInstanceMessageAction.RI && msg.flow === EInstanceMessageFlow.RESPONSE && msg.channel === CHANNEL_ID) finish(typeof msg.data === 'string' ? msg.data : undefined)
        }
        catch { /* not ours */ }
    }
    const send = () => {
        const request: IInstanceMessage = { action: EInstanceMessageAction.RI, flow: EInstanceMessageFlow.REQUEST, type: EInstanceMessageType.SIGNAL, channel: CHANNEL_ID, instance: '' }
        try { webSocket.send(JSON.stringify(request)) }
        catch { finish(undefined) }
    }
    const timer = setTimeout(() => finish(undefined), RI_TIMEOUT_MS)
    webSocket.addEventListener('message', onMessage)
    if (webSocket.readyState === WebSocket.OPEN) send()
    else webSocket.addEventListener('open', send)
})

export const loadOtlpCatalog = async (channelObject: IChannelObject, retried = false): Promise<IOtlpMetricInfo[]> => {
    const data = channelObject.data as IMetricsData
    try {
        if (!data.ri && channelObject.webSocket) data.ri = await requestRi(channelObject.webSocket)
        if (!data.ri || !channelObject.clusterUrl) return []
        const response = await fetch(`${channelObject.clusterUrl}/${data.ri}/channel/${CHANNEL_ID}/otlpcatalog`, {
            headers: { Authorization: `Bearer ${channelObject.accessString ?? ''}`, 'X-Kwirth-App': 'true' }
        })
        if (!response.ok) {
            // a back restarted since the ri was asked: its ri is another one, asked again right now (once)
            if (response.status === 404) {
                data.ri = undefined
                if (!retried) return loadOtlpCatalog(channelObject, true)
            }
            return []
        }
        const catalog = await response.json() as IOtlpMetricInfo[]
        data.otlpCatalog = Array.isArray(catalog) ? catalog : []
        return data.otlpCatalog
    }
    catch {
        return []
    }
}
