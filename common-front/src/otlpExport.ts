/*
    What a channel's Settings (and empty states) tell applications about exporting their OpenTelemetry signals here.

    The endpoint is the one the channel's back worked out (this Kwirth's Service, see inClusterEndpoint in
    kwirth-common-back): the url the front holds is the browser's, and through a router (Ianus, Bridge) it is the
    router's, where nobody can export. Only when the back does not run as a pod (dev) is there nothing better than
    the browser's url.

    Each plugin keeps its own export-info type and passes its inClusterEndpoint; extraLines is what changes per
    plugin (metrics adds OTEL_METRIC_EXPORT_INTERVAL). Copied in traces and log until metrics made three
    (otlp-metrics D11).
*/

export const otlpExportEndpoint = (inClusterEndpoint: string | undefined, clusterUrl: string | undefined): string =>
    inClusterEndpoint ?? `${clusterUrl ?? ''}/provider/otlp`

export const otlpExportVariables = (inClusterEndpoint: string | undefined, clusterUrl: string | undefined, extraLines: string[] = []): string =>
    [
        'OTEL_EXPORTER_OTLP_PROTOCOL=http/protobuf',
        `OTEL_EXPORTER_OTLP_ENDPOINT=${otlpExportEndpoint(inClusterEndpoint, clusterUrl)}`,
        'OTEL_SERVICE_NAME=<your-service>',
        ...extraLines
    ].join('\n')

export const otlpExportNote = (inClusterEndpoint: string | undefined): string =>
    inClusterEndpoint
        ? 'This is the address of this Kwirth inside its cluster, for applications running there. From outside the cluster, use the public address of this Kwirth\'s ingress, followed by /provider/otlp. The OpenTelemetry provider must be installed.'
        : 'This Kwirth does not run as a pod, so the endpoint is the address your browser uses. The OpenTelemetry provider must be installed.'
