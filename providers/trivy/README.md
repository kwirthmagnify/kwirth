# Trivy Provider

A Kwirth **provider** that watches the Kubernetes CRDs written by
[Trivy Operator](https://github.com/aquasecurity/trivy-operator) and streams each security report to
the channels that asked for it.

It reports facts and nothing else: no severity policy, no thresholds, no alerting. What a finding
*means* belongs to whatever subscribes.

Part of [Kwirth](https://kwirthmagnify.dev) — real-time Kubernetes observability.

## Requirements

**Trivy Operator has to be running in the cluster**: this provider does not scan anything, it reads
the reports Trivy Operator produces. Without it there is simply nothing to watch.

**And it can install it for you.** Since `0.4.0` this provider manages the operator from its gear in
Kwirth — ☰ → *Manage extensions → Providers → Trivy → ⚙* — with INSTALL, REMOVE and the current status.
It used to be a `Manage` button inside the Trivy *channel*; the operator writes the CRDs this provider
reads, so it belongs here. 🔴 It asks for the **`admin`** scope: installing deploys a workload, its CRDs
and its RBAC across the whole cluster, and removing takes them away.

⚠️ The matching channel is `plugin/trivy` **0.3.0 or later** — the one that no longer carries the button.

**What it installs**: Trivy Operator **0.36.1**, which runs Trivy **0.76.1** — upstream's static manifest
with five local changes: scan jobs run as user 0, at most 5 scan jobs at a time, `trivy.command:
filesystem`, `trivy.ignoreUnfixed: true` and, since `0.4.5`, a scan job memory limit of **2Gi** (upstream's
500M got big images OOMKilled). Up to `0.4.2` it installed operator 0.30.1 with Trivy 0.69.3.

**Upgrading.** The status shows the operator and Trivy versions actually running in the cluster next to
the one this provider installs. When the running operator is older (or its version cannot be read), the
INSTALL button becomes **UPGRADE**: it applies the newer manifest over the installed one (server-side
apply), so the CRDs and every report already written stay where they are. Never upgrade by removing and
installing again — REMOVE deletes the CRDs, and the reports with them. An operator newer than the bundled
one is left alone: the button would be a downgrade.

Since `0.4.5` UPGRADE is also offered when the operator version is the same but the **manifest** is not (a
change of configuration, like the 2Gi above). The provider stamps the revision of its manifest — a short
hash of it — on the operator Deployment as the annotation `kwirth.io/trivy-manifest-revision`, and the status
says `with a different configuration` when the installed one differs. An operator installed by `0.4.4` or
earlier, or by hand, carries no revision and is offered the upgrade once.

**Installed with Helm.** When the operator Deployment belongs to a Helm release (`meta.helm.sh/release-name`),
the provider does not touch it: no UPGRADE in the dialog, `/install` answers 409, and the status says
`managed by Helm release '<name>' — upgrade it with helm`. Applying this manifest over a release changes its
values under Helm's feet, and the next `helm upgrade` fights it back. REMOVE still works.

After installing, upgrading or removing from the gear, the provider sends the new Trivy version to every
channel already subscribed (since `0.4.4`; before, they kept the old one until the back restarted). A
change made outside Kwirth — `helm`, `kubectl` — is not seen until the back restarts: the configmap is
not watched.

It also expects the standard installation layout to read the Trivy version — namespace
`trivy-system`, configmap `trivy-operator-trivy-config`, deployment `trivy-operator`. A
non-standard install still delivers reports; only the version metadata goes missing.

## Install

From the Kwirth extension manager, or directly:

```
https://registry.npmjs.org/@kwirthmagnify/kwirth-provider-trivy/-/kwirth-provider-trivy-<version>.tgz
```

It exposes no HTTP router and needs no core restart.

## What it watches

Every report type Trivy Operator produces, in `aquasecurity.github.io/v1alpha1`:

| Plural | What it carries |
|---|---|
| `vulnerabilityreports` | CVEs found in a container image |
| `configauditreports` | workload misconfiguration checks |
| `sbomreports` | the image's bill of materials |
| `exposedsecretreports` | secrets found inside an image |
| `rbacassessmentreports` | RBAC findings on Roles / RoleBindings (namespaced) |
| `clusterrbacassessmentreports` | the same for ClusterRoles / ClusterRoleBindings |

## How a channel subscribes

The only provider-level filter is **which report types you want**:

```ts
{
  reportTypes: ['vulnerabilityreports', 'exposedsecretreports']
}
```

The provider then forwards **every** report of those types, from the whole cluster. Narrowing down
to a given pod or container is the subscriber's job, deliberately: this provider is neither cluster-
nor resource-scoped, and filtering here would hide from one channel what another one needs.

## What a subscriber receives

Two kinds of event. A **report** event carries no `eventKind` — it is the default:

```ts
{
  namespace: 'shop',
  podName: 'api-5f2',
  containerName: 'api',
  plural: 'vulnerabilityreports',
  event: 'add',          // add | update | delete
  report: { ... }        // the CRD object as Trivy wrote it
}
```

A **meta** event (`eventKind: 'meta'`) carries the cluster's Trivy version — the scanner tag and the
operator version. It matters more than it looks: the scanner tag governs which checks exist, so two
clusters on different versions are not reporting the same catalogue, and a consumer comparing them
without knowing that is comparing two different things.

On subscription the provider replays the current reports as `add` events, so a channel that starts
late still sees the existing state instead of waiting for the next change.

## Development

```
npm install
npm run build      # writes dist/
npm test
```

The build produces `dist/`, which is what gets published.
