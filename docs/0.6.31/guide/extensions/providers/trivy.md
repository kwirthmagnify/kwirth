# Trivy (provider)

> **Type:** Provider (installable)<br>
> **Package:** `@kwirthmagnify/kwirth-provider-trivy`

## What it does

The **Trivy** provider **watches the Trivy Operator's CRDs** in the cluster (vulnerability, config-audit, exposed-secret and SBOM reports) and streams those **security findings** to subscribing channels. It's the **data path behind the [Trivy channel](../plugins/trivy)** — the channel visualises what this provider feeds it.

## When to use it

- It's pulled in whenever you use the **Trivy channel** — you don't normally interact with it directly.
- Any channel can subscribe to `trivy` to consume security findings.

## Managing the Trivy Operator

This provider reads what the **Trivy Operator** writes as CRDs, so without the operator there is nothing
to read and the Trivy channel shows an empty screen. **Installing and removing it is done here**, from
this provider's gear:

☰ → **Manage extensions → Providers → Trivy → the gear** (the ⚙ on its card).

The dialog shows whether the operator is **installed**, and which version, and offers **INSTALL** — or
**UPGRADE**, see below — and **REMOVE**. It re-reads the status after every action instead of assuming it
worked — applying a hundred manifests can fail halfway, and a dialog that claims success because a button was
pressed is worse than one that says nothing.

> ⚠️ **Installing deploys the operator, its CRDs and its RBAC across the whole cluster**; removing takes
> them away, and every report with them.

### What it installs

Since `provider/trivy@0.4.3`, **Trivy Operator 0.36.1**, which runs **Trivy 0.76.1** (up to `0.4.2` it was
operator 0.30.1 with Trivy 0.69.3). It is the project's own manifest with a few settings changed for a cluster
that is also doing other things:

- at most **5 scan jobs** at a time;
- vulnerabilities **without a fix** are left out of the reports;
- each scan job may use up to **2Gi** of memory (since `0.4.5`). With the original 500M, scans of big images
  were killed for lack of memory.

### Upgrading the operator

When the operator in the cluster is **older** than the one this provider carries, or its version cannot be read,
the **INSTALL** button becomes **UPGRADE**. Upgrading applies the new version **over** the installed one, so the
CRDs and **every report already written stay** where they are.

> ⚠️ **Never upgrade by removing and installing again.** REMOVE deletes the CRDs, and Kubernetes deletes every
> report with them.

**UPGRADE can also appear with the same version.** Since `0.4.5` the provider stamps the operator's Deployment
with the revision of the manifest it applied (the annotation `kwirth.io/trivy-manifest-revision`). If the
installed one has another — the 2Gi above is a change of configuration, not of version — the status says *with a
different configuration* and the upgrade is offered. An operator installed by `0.4.4` or earlier, or by hand,
carries no revision, so it is offered the upgrade once.

An operator **newer** than the provider's is left alone: the button would be a downgrade.

### An operator installed with Helm

If the operator belongs to a **Helm release**, kwirth does not upgrade it. The status reads *managed by Helm
release '…' — upgrade it with helm*, and there is no UPGRADE. Applying another manifest over a release changes
its values without Helm knowing, and the next `helm upgrade` would undo it. **REMOVE still works**, so be sure
before you press it.

![The Trivy Operator dialog over an operator installed with Helm](../../../_media/guide/provider-config-trivy.png)

After installing, upgrading or removing from here, every open Trivy channel gets the new Trivy version at once.
A change made **outside** kwirth — with `helm` or `kubectl` — is not noticed until kwirth restarts.

### Who can do it

🔴 **It asks for `admin`**, and that check lives in the provider, not in the screen. The providers
manager is an admin-only page, but a page is not a door: what the core puts in front of these routes is
*authentication* — proof that you hold a valid kwirth key — so without the check any key at all could
deploy or delete the operator with a single HTTP call.

> **This moved in `provider/trivy@0.4.0`.** It used to be a **MANAGE TRIVY** button inside the Trivy
> *channel*. The operator is what produces this provider's data, so it belongs to the provider; and the
> channel no longer has to carry a permission ladder of its own just to decide whether to light a button.
> The matching channel version is `plugin/trivy@0.3.0`, which **requires this provider at 0.4.0 or
> later** — otherwise you could end up with a channel without the button and a provider without the
> gear, and nowhere at all to install the operator from.

## Configuration

Beyond managing the operator there is nothing to configure: the provider watches the CRDs and forwards
what it finds. Once the operator produces its reports, this provider picks them up automatically.

## Notes

- Findings originate from the **Trivy Operator**; the provider just watches its CRDs and forwards changes live.
- See the **[Trivy channel](../plugins/trivy)** for the full user experience (cards, filters, reports).

---

← Back to [Providers](index)
