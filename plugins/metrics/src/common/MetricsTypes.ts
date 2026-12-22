import { IInstanceMessage } from '@kwirthmagnify/kwirth-common'

export enum EMetricsConfigMode {
    SNAPSHOT='snapshot',
    STREAM='stream'
}

// What travels to the back inside instanceConfig.data
export interface IMetricsInstanceConfig {
    mode: EMetricsConfigMode
    aggregate: boolean
    interval: number
    metrics: string[]
}

export interface IMetricsAssetsValue {
    metricName: string
    metricValue: number
}

export interface IMetricsAssets {
    assetName: string
    values: IMetricsAssetsValue[]
    source?: IOtlpMetricSource      // only on the assets that are OTLP sources (plans/otlp-metrics D3, D13)
}

/*
    OpenTelemetry metrics (plans/otlp-metrics/PRD.md, D10, validated on 2026-12-22). They live here, not in
    kwirth-common: whoever does not use OTLP does not carry them.
*/

// How an OTLP metric is drawn (D7); from its OTLP type and, for a sum, isMonotonic
export enum EOtlpMetricKind {
    GAUGE = 'gauge',               // gauge, and non-monotonic sum: its value
    COUNTER = 'counter',           // monotonic sum: a rate per second
    HISTOGRAM = 'histogram',       // explicit-bucket histogram: avg, rate, p95
    EXPHISTOGRAM = 'exphistogram'  // exponential histogram: avg, rate (no buckets from the provider)
}

// One OTLP metric the back has seen (D4): what the Setup lists
export interface IOtlpMetricInfo {
    name: string                   // as exported: 'http.server.request.duration'
    kind: EOtlpMetricKind
    unit?: string
    description?: string
}

// What the Settings dialog needs (D11), sent in a START response when the instance is created
export interface IMetricsExportInfo {
    inClusterEndpoint?: string     // this Kwirth's address inside its cluster; absent when it does not run as a pod
}

// Who emits an OTLP asset (D3, D13): the tab's filters read it
export interface IOtlpMetricSource {
    service: string                // service.name; 'unknown_service' when absent
    instance?: string              // service.instance.id, else k8s.pod.name, else host.name
    namespace?: string             // k8s.namespace.name, when the resource carries it
    pod?: string                   // k8s.pod.name
    container?: string             // k8s.container.name
}

export interface IMetricsMessageResponse extends IInstanceMessage {
    msgtype: 'metricsmessageresponse'
    id?: string
    command?: string
    timestamp: number
    namespace: string
    group: string
    pod: string
    container: string
    assets: IMetricsAssets[]
}
