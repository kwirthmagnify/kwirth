import { IInstanceMessage } from "@kwirthmagnify/kwirth-common"
import { IMetricsAssets, IMetricsExportInfo, IOtlpMetricInfo } from "../common/MetricsTypes"

export enum EMetricsEventSeverity {
    INFO = 'info',
    WARNING = 'warning',
    ERROR = 'error'
}

export interface IAssetMetricsValues extends IInstanceMessage {
    assets: IMetricsAssets[]
    timestamp: number
}

export interface IMetricsData {
    assetMetricsValues: IAssetMetricsValues[]
    events: { severity:EMetricsEventSeverity, text:string }[]
    paused:boolean
    started:boolean
    ri?: string                         // the back's running instance id, asked over the socket: the catalog's url needs it (D4)
    otlpCatalog?: IOtlpMetricInfo[]     // the OTLP metrics the back has seen, read when the Setup opens
    exportInfo?: IMetricsExportInfo     // where the applications export (Settings, D11), sent by the back on START
}

export class MetricsData implements IMetricsData{
    assetMetricsValues = []
    events = []
    paused = false
    started = false
    ri?: string
    otlpCatalog?: IOtlpMetricInfo[]
    exportInfo?: IMetricsExportInfo
}
