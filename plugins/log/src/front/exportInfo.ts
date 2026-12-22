import { ILogExportInfo } from '../common/LogTypes'

/*
    What the Settings dialog tells applications about exporting their logs here.

    The endpoint is the one the back worked out (this Kwirth's Service, see back/exportEndpoint): the url the front
    holds is the browser's, and through a router (Ianus, Bridge) it is the router's, where nobody can export. Only
    when the back does not run as a pod (dev) is there nothing better than the browser's url.

    A log reaches a tab by the Kubernetes attributes of its resource (PRD D3), so the variables carry them too: the
    namespace and the pod from the downward API, the container by its name.
*/

export const exportEndpoint = (exportInfo: ILogExportInfo | undefined, clusterUrl: string | undefined): string =>
    exportInfo?.inClusterEndpoint ?? `${clusterUrl ?? ''}/provider/otlp`

export const exportVariables = (exportInfo: ILogExportInfo | undefined, clusterUrl: string | undefined): string =>
    `OTEL_EXPORTER_OTLP_PROTOCOL=http/protobuf
OTEL_EXPORTER_OTLP_ENDPOINT=${exportEndpoint(exportInfo, clusterUrl)}
OTEL_SERVICE_NAME=<your-service>
OTEL_RESOURCE_ATTRIBUTES=k8s.namespace.name=$(K8S_NAMESPACE),k8s.pod.name=$(K8S_POD),k8s.container.name=<container>`

export const exportNote = (exportInfo: ILogExportInfo | undefined): string =>
    exportInfo?.inClusterEndpoint
        ? 'This is the address of this Kwirth inside its cluster, for applications running there. From outside the cluster, use the public address of this Kwirth\'s ingress, followed by /provider/otlp. The OpenTelemetry provider must be installed.'
        : 'This Kwirth does not run as a pod, so the endpoint is the address your browser uses. The OpenTelemetry provider must be installed.'
