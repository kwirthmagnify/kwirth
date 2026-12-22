import { Alert, Box } from '@mui/material'
import { IMagnifyData } from '../MagnifyData'
import { GATEWAY_API_GROUP, GATEWAY_API_KINDS } from '../../common/MagnifyScopes'

/*
    Gateway API in Magnify (plans/magnify-gateway-api).

    Its objects are CRD instances, and they arrive the way every CRD instance does (LISTCRD and the 'events'
    provider). What makes one "ours" is the GROUP and not the kind: Istio has a 'Gateway' of its own
    (networking.istio.io), and it must stay a generic CRD instance under Custom.
*/
export const isGatewayApiObject = (obj: any): boolean =>
    typeof obj?.apiVersion === 'string' && obj.apiVersion.startsWith(GATEWAY_API_GROUP + '/') && GATEWAY_API_KINDS.includes(obj.kind)

// Same question about a CRD: does it define one of the kinds Magnify shows in Network?
export const isGatewayApiCrd = (crd: any): boolean =>
    crd?.spec?.group === GATEWAY_API_GROUP && GATEWAY_API_KINDS.includes(crd?.spec?.names?.kind)

// The '<plural>.<group>' of a Gateway API CRD: the name Kubernetes gives it, and the key of crdListForbidden
const crdName = (crd: any): string => crd.spec.names.plural + '.' + crd.spec.group

const GatewayApiMissing = (props: { kind: string, crdListReceived: boolean }) =>
    // the theme's background at full height, like the overviews: the own layout area has none of its own
    <Box sx={{ width: '100%', height: '100%', p: 2, bgcolor: 'background.default', borderBottomRightRadius: '8px' }}>
        <Alert severity='info'>
            {props.crdListReceived
                ? `${props.kind} is not installed in this cluster: its Gateway API CRD (${GATEWAY_API_GROUP}) is not there.`
                : `Magnify cannot tell whether ${props.kind} (Gateway API) is installed in this cluster: your access key does not reach CustomResourceDefinitions, or they are not loaded in your data preferences.`
            }
        </Alert>
    </Box>

const GatewayApiForbidden = (props: { kind: string, crd: string }) =>
    <Box sx={{ width: '100%', height: '100%', p: 2, bgcolor: 'background.default', borderBottomRightRadius: '8px' }}>
        <Alert severity='warning'>
            {`${props.kind} is installed in this cluster, but Kwirth's service account cannot list it (${props.crd}): its ClusterRole does not include the API group ${GATEWAY_API_GROUP}. Add it to the ClusterRole Kwirth runs with (the manifests and the Helm chart of Kwirth include it).`}
        </Alert>
    </Box>

/** What the Network overview counts for a Gateway API kind: its objects, or why it cannot. */
export const gatewayApiCount = (magnifyData: IMagnifyData, kind: string): number | string => {
    const crd = magnifyData.files.find(f => f.class === 'CustomResourceDefinition' && isGatewayApiCrd(f.data?.origin) && f.data.origin.spec.names.kind === kind)
    if (!crd) return magnifyData.crdListReceived ? 'not installed' : 'unknown'
    if (magnifyData.crdListForbidden.has(crdName(crd.data.origin))) return 'no permission'
    return magnifyData.files.filter(f => f.class === kind).length
}

/*
    🔴 PRD D4: the Network folders of Gateway API are ALWAYS there. When the CRD of a kind is in the cluster the
    folder is a normal list; when it is not, the folder shows why it is empty instead — hiding it would not let
    the user tell "there is no Gateway API" from "Magnify does not support it".

    The file manager decides list or own content from the folder's 'layout' every time 'files' changes, so
    this only has to be called when the CRDs change (their list arrives, one is added or deleted).

    The folder is REPLACED and not modified: the menu's folders are shared by every Magnify tab, and one
    cluster with Gateway API must not switch the folder of another one without it.
*/
export const syncGatewayApiFolders = (magnifyData: IMagnifyData): void => {
    // kind → the name of its CRD, for the kinds whose CRD is in the cluster
    const installed = new Map<string, string>(
        magnifyData.files
            .filter(f => f.class === 'CustomResourceDefinition' && isGatewayApiCrd(f.data?.origin))
            .map(f => [f.data.origin.spec.names.kind, crdName(f.data.origin)])
    )
    for (const kind of GATEWAY_API_KINDS) {
        const index = magnifyData.files.findIndex(f => f.isDirectory && f.path === '/network/' + kind)
        if (index < 0) continue
        const folder = magnifyData.files[index]
        const crd = installed.get(kind)
        if (crd && magnifyData.crdListForbidden.has(crd))
            magnifyData.files[index] = { ...folder, layout: 'own', children: () => <GatewayApiForbidden kind={kind} crd={crd} /> }
        else if (crd)
            magnifyData.files[index] = { ...folder, layout: 'list', children: kind }
        else
            magnifyData.files[index] = { ...folder, layout: 'own', children: () => <GatewayApiMissing kind={kind} crdListReceived={magnifyData.crdListReceived} /> }
    }
}
