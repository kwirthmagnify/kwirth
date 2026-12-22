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

// The Kubernetes object a cAdvisor asset is, for the tab's Namespace → Controller → Pod filters: as far as the view goes
export interface IMetricsKubeAsset {
    namespace: string
    controller?: string            // '<Kind>/<name>' (Deployment/shop), in the group, pod and container views
    pod?: string                   // in the pod and container views
}

export interface IMetricsAssets {
    assetName: string
    values: IMetricsAssetsValue[]
    source?: IOtlpMetricSource      // only on the assets that are OTLP sources (plans/otlp-metrics D3, D13)
    kube?: IMetricsKubeAsset        // only on cAdvisor assets of one object: not with aggregate, not on 'Cluster'
}

// Where the series of a tab come from: the Source selector of its bar, as in Log
export enum EMetricsSource {
    KUBERNETES = 'kubernetes',
    OTLP = 'otlp'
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

// Who emits an OTLP asset (D3, D13): the tab's Service filter reads it
export interface IOtlpMetricSource {
    service: string                // service.name; 'unknown_service' when absent
    instance?: string              // service.instance.id, else k8s.pod.name, else host.name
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
