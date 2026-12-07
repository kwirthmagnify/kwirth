import { createHash } from 'crypto'

/*
    The revision of the operator manifest this provider applies.

    UPGRADE compared only the operator VERSION, so a change of the manifest with the same operator — the scan Jobs'
    memory limit raised from 500M to 2Gi in 0.4.5, after OOMKilled scans — never reached a cluster that already had
    0.36.1: the dialog had nothing to offer. The revision is a short hash of the manifest itself (nobody bumps it by
    hand, so nobody forgets to), stamped on the operator Deployment as an annotation when it is applied, and read back
    by /status.

    The manifest carries a placeholder where the revision goes; the hash is of the manifest WITH the placeholder, so
    stamping it does not change what is hashed.
*/

export const MANIFEST_REVISION_ANNOTATION = 'kwirth.io/trivy-manifest-revision'
export const MANIFEST_REVISION_PLACEHOLDER = '__KWIRTH_MANIFEST_REVISION__'

/** The revision of a manifest: the first 12 hex characters of its sha256. */
export const manifestRevisionOf = (yaml: string): string => createHash('sha256').update(yaml).digest('hex').slice(0, 12)

/** The manifest as it is applied: its placeholder replaced by its own revision. */
export const stampManifestRevision = (yaml: string): string => yaml.split(MANIFEST_REVISION_PLACEHOLDER).join(manifestRevisionOf(yaml))
