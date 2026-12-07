# K8s Deploy (AI toolset)

> **Type:** AI toolset<br>
> **Package:** `kwirth-aitoolset-k8s-deploy`, from a private marketplace<br>
> **Tools:** 13<br>
> **Needs from the host:** cluster access (`K8S`)<br>
> **Settings:** yes — *Protected namespaces*, *Only patch and delete what this toolset created*, *Objects managed by GitOps or IaC*

## What it does

**Creates, changes and deletes** the five kinds of object a workload is made of: Namespaces, Deployments, the
Services in front of them, the Ingresses that publish them, and ConfigMaps — and rolls a deployment back. With
it, an agent can answer *"deploy me an nginx in namespace demo with two replicas, expose it by NodePort and
publish it at shop.example.com"*, *"change its command"*, *"roll it back"* or *"delete the test ingress"*
without the user copying a `kubectl` command by hand.

Every one of the five can be **created, changed in any field, and deleted**:

| Kind | Create | Change | Delete |
|---|---|---|---|
| Namespace | `create_namespace` | `patch_resource` | `delete_resource` |
| Deployment | `create_deployment` | `patch_resource`, `rollback_deployment` · shortcuts: `set_image`, `set_env`, `mount_configmap`, `unmount_configmap` | `delete_resource`, `delete_deployment` |
| Service | `expose_deployment` | `patch_resource` | `delete_resource` |
| ConfigMap | `create_configmap` | `patch_resource` | `delete_resource` |
| Ingress | `create_ingress` | `patch_resource` | `delete_resource` |

It is a separate package from [K8s Ops](k8s-ops) on purpose. K8s Ops acts on what already exists (scale,
restart, delete a pod); creating and deleting is another level of risk, so it is granted apart: denying a
plugin **K8s Deploy** denies it creating and deleting, whatever it may do with K8s Ops.

## The tools

| Tool | Effect | Sensitivity | What it does |
|---|---|---|---|
| `create_namespace` | **write** | public | Creates a namespace if it does not exist. An existing one is reported as such, not as an error. |
| `create_deployment` | **write** | public | Creates a Deployment with **one** container: image, replicas (1 by default), ports, plain environment variables, requests and limits. It does not create the namespace, and does not replace an existing deployment. |
| `expose_deployment` | **write** | public | Creates a Service (ClusterIP or NodePort) in front of an existing Deployment, copying the deployment's own selector — so it works with deployments this toolset did not create. With NodePort it returns the node port Kubernetes assigned. |
| `create_ingress` | **write** | public | Creates an Ingress that publishes Services that **already exist**, by host and path, optionally with HTTPS from a TLS Secret that already exists. Checks everything first, and creates nothing if a check fails — see [Publishing a Service: `create_ingress`](#publishing-a-service-create_ingress). |
| `set_image` | **write** | public | Changes the image of one container (like `kubectl set image`), keeping the rest of the spec. Returns the **previous** image, so it can be undone with another `set_image`. |
| `set_env` | **write** | public | Adds or changes environment variables of one container, leaving every other variable and container as they are. Plain values only. |
| `create_configmap` | **write** | public | Creates a ConfigMap, or **replaces it whole** if it exists. |
| `patch_resource` | **write** | public | Changes **any field** of a Namespace, Deployment, Service, ConfigMap or Ingress — a container's command, args, probes, resources, replicas, a port, an Ingress rule, a ConfigMap key, labels… Its answer is the **diff**, field by field. See [Changing anything: `patch_resource`](#changing-anything-patch_resource). |
| `rollback_deployment` | **write** | public | Takes a deployment back to an earlier revision, like `kubectl rollout undo` (by default, the one before the current). See [Rolling back](#rolling-back-rollback_deployment). |
| `delete_resource` | **write** | public | Deletes a Namespace, Deployment, Service, ConfigMap or Ingress, saying first what goes with it or breaks. See [Deleting](#deleting-delete_resource). |
| `delete_deployment` | **write** | public | Deletes a deployment and its pods. With `alsoService`, also the Services in front of it that **this toolset** created. |
| `mount_configmap` | **write** | public | Mounts an existing ConfigMap, **read-only**, at a path of one container of a deployment — for instance its `index.html` over nginx's web root. With `subPath`, a single key as a single file. Refuses a path already in use, and a ConfigMap that does not exist. |
| `unmount_configmap` | **write** | public | Removes a ConfigMap mounted at a path, and its volume when nothing else mounts it. Only ConfigMaps: it never unmounts a PVC or any other volume. |

`create_configmap` and `mount_configmap` together cover *"serve this content"* without leaving the
conversation: create (or replace) the ConfigMap, mount it once, and later changes are a new
`create_configmap`. Mounting or unmounting changes the pod template, so the deployment's pods are
**recreated** (a rollout) — the answer says so.

**Images without a tag.** `create_deployment` and `set_image` accept any image, but one with neither a tag
nor a digest (`nginx`) resolves to `latest`, which changes over time and can be slow to pull: the answer
carries a **warning** asking for an explicit tag. It does not block it.

## Publishing a Service: `create_ingress`

`expose_deployment` puts a Service in front of the pods; `create_ingress` gives that Service a **URL** through
the cluster's ingress controller. The agent says *what* to publish, never a manifest:

| What | Rules |
|---|---|
| `namespace`, `name` | The name must be free: an existing Ingress is never replaced. |
| `routes` (1 to 20) | Each one: `host` (optional — without it the route answers to any name), `path` (starts with `/`), `pathType` (`Prefix` by default, or `Exact`), `service` and `port` (its number or its name). |
| `ingressClass` | Optional. Without it, the cluster's **default** class, or the only one there is. With several and no default, it refuses and lists them. |
| `tls` | Optional: `secretName` and the `hosts` it covers. The Secret must exist in the namespace and be of type `kubernetes.io/tls`. Only its type is looked at, never its data. |

No annotations: they depend on the controller (nginx, Traefik…) and some of them inject configuration into it.

**Before creating, it checks** — and refuses, saying why — that the name is free, that each Service and port
exist, that the class exists, that the TLS Secret exists and is a TLS one, and that **no other Ingress already
serves the same host and path** with the same class, in any namespace (two Ingresses on one route leave one of
them silently unserved; the refusal names the other).

**The answer says what answers.** For each route, the full URL and where it goes, with the pods ready
behind it — `http://shop.example.com/ → demo/web:80 (2 pods ready)` — and the class and, when the cluster
knows it, the **address the DNS has to point to**. It also **warns**, without refusing, when a route has no
TLS, has no host, goes to a Service with no ready pod (it would answer 503), when a host does not resolve yet
(add it to the DNS, or to `/etc/hosts` to try it locally), and when the Service is managed by Argo CD, Flux,
Fleet or Helm: an Ingress created here is not in their repository or chart, and lives only in the cluster.

Like every tool of this toolset, it creates the Ingress in **one call**, after the API server has validated it (see
[One call per change](#one-call-per-change)). If somebody takes the name meanwhile, Kubernetes refuses it and the
answer says so.

The Ingress carries the toolset's label, like everything it creates, and an annotation saying who asked for
it: `iria.operae/created-by: IRIA k8s-deploy create_ingress (asked by <user>)`.

## Changing anything: `patch_resource`

One tool changes **any field** of the five kinds — not one tool per field. The agent writes a **merge patch**:
the same JSON the YAML would have, with **only what changes**. For example, to change the command of the
container `web` of a deployment:

```json
{ "spec": { "template": { "spec": { "containers": [ { "name": "web", "command": ["nginx", "-g", "daemon off;"] } ] } } } }
```

- **Lists of objects with a name** — containers, env, volumes, volumeMounts, named ports — merge **by name**,
  like `kubectl`: the example changes that container's command and keeps its image, its env and the other
  containers. `{ "name": "X", "$patch": "delete" }` removes that element.
- **`null` removes a field**; any other list (a command, args) is replaced whole.
- For anything a merge patch cannot say, `patchType: json` takes **JSON Patch** operations (`add`, `remove`,
  `replace`, `test`…).

**The answer is the diff.** The API server computes the resulting object — with its defaults, validation and
admission webhooks — and the answer lists every field that changed, with its
value **before** and **after**: `spec.template.spec.containers[0].command: ["sh","-c","…"] → ["nginx","-g","daemon off;"]`.
The values of environment variables and of ConfigMap data are shown as `(value hidden)`: that they change, never
what they hold.

**What it never changes**, and says so: the name or the namespace of an object, the label
`app.kubernetes.io/managed-by` (it is what the switch reads, see [Settings](#settings)), and a deployment's
selector (Kubernetes refuses it too: delete and create again).

`set_image`, `set_env`, `mount_configmap` and `unmount_configmap` stay as **shortcuts** for the most common
changes: they pick the container, create the volume, and warn about an image without a tag.

## Rolling back: `rollback_deployment`

Takes a deployment back to an earlier **revision**, like `kubectl rollout undo`: its pod template (image,
command, env, everything) goes back to that revision's, and Kubernetes rolls it out — the old revision's pods
come back. By default it goes to the revision before the current one; `revision` picks another. The answer
says *"from revision 2 to 1"* and shows the diff between the two templates. As with `kubectl`, the restored
revision gets a new number (revision 1 becomes 3).

## Deleting: `delete_resource`

Deletes a Namespace, Deployment, Service, ConfigMap or Ingress. Its answer says what goes with it, or breaks:

| Kind | The answer says |
|---|---|
| Namespace | **Everything inside goes with it**, and how many deployments, services, configmaps, ingresses, secrets and pods. A protected namespace is never deleted. |
| Deployment | Its pods, and the Services left with no pods behind them (they stay). |
| Service | The Ingresses that route to it — those routes would answer 503. |
| ConfigMap | The deployments that mount it or read it in their env — their new pods would not start. |
| Ingress | The URLs that stop answering. |

`delete_deployment` stays for deleting a deployment **together with** the Services this toolset created for it.

## One call per change

*(0.4.4)* The agent calls each tool **once**, and that call **makes the change**. Inside it, the toolset first has the
**API server itself** validate the operation with its dry run — admission, validation, defaults, quotas, admission
webhooks such as Kubewarden or Kyverno. If the API server refuses, **nothing is written** and the answer says why.
Otherwise, in the same call, it writes **exactly** what was validated — the object, the patch, and the values the
patch replaces — and the answer says what was done. If somebody changes those fields in between, the write is
refused (*"the object changed while the change was being made"*); a controller updating the object's status
meanwhile (a rollout, a pod restarting) does not stop it.

The agent never handles any of this: the internal steps are not among the arguments it is given. There is no
confirmation step and no setting for one: **when a change must be reviewed before it is applied, manage that object
with IaC or GitOps**, and let the bot propose the change as a pull request with
[Source Repos Ops](source-repos-ops) (see [Objects managed by infrastructure as code](#objects-managed-by-infrastructure-as-code)).

Two things worth knowing:

- **A new namespace.** While a namespace does not exist yet, nothing can be created inside it: a deployment or a
  service there fails with *not found*. The agent creates the namespace first, and then what goes in it.
- **Validation is not a guarantee.** The API server validates what it can; whether the pods start (the image
  exists, the probes pass) is only known once the change is made.

## Settings

All in the toolset's **Settings** tab (☰ → Manage extensions → AI toolsets → ⚙ on its card). All are read on
**every** call: a change applies from the next one, without restarting anything. Each is **one setting for the
whole installation**, the same for every plugin the toolset is granted to.

### Only patch and delete what this toolset created

A switch for **every tool that changes or deletes**: `patch_resource`, `rollback_deployment`, `set_image`,
`set_env`, `mount_configmap`, `unmount_configmap`, `delete_resource`, `delete_deployment`, and
`create_configmap` when it replaces an existing one.

- **On (the default):** they only touch objects that carry the toolset's label (see
  [What it creates is labelled](#what-it-creates-is-labelled)). Anything else is refused before writing:
  *"Ingress kwirth/ingress-kwirth was not created by this toolset, and its settings only allow patching and
  deleting what it created"*. The agent can change and delete what it created, and nothing else.
- **Off:** they touch any object outside the protected namespaces. The answer **says** when the object was not
  created by this toolset.

### Objects managed by infrastructure as code

When **Argo CD, Flux, Fleet, Helm or Terraform** manage an object —or it is an add-on that **k3s or RKE2** put back
as they ship it—, a change made only in the cluster does not last: the next reconciliation, `helm upgrade` or
`terraform apply` puts back what their source says. So, on the real write, every tool that changes or deletes an
existing object looks at **who manages it** — by the labels and annotations those tools leave, and Terraform and
Helm also by the field manager Kubernetes records for whoever wrote the object — and, when the cluster knows it
(Argo CD's Application, Flux's Kustomization or HelmRelease and their GitRepository, Fleet's GitRepo), **the
repository, path, branch and values files it comes from**.

The setting **Objects managed by GitOps or IaC** decides what happens then. It is decided by the toolset, never by
the agent:

| Value | The change to a managed object… |
|---|---|
| **Propose a PR only** *(default)* | is **not made** in the cluster —a delete deletes nothing, not even the Services `delete_deployment` would take along—. The answer says so and carries the change (`managedChange`) |
| **Change the cluster and propose a PR** | is made, and the answer carries the change too, so that it reaches the source and the next reconciliation does not undo it |

`managedChange` is the object, its source and each field that changes with its value before and after (a delete:
the whole object), for the agent to pass, as it is, to [Source Repos Ops](source-repos-ops)' `propose_change`. It
carries the values —they are what goes to the source—, except for a Secret, whose change carries only the paths.
An object that **Helm installed by hand** (no GitOps tool reconciling it) is changed with either value, and the
answer says that the next `helm upgrade` undoes it unless the release's values change too. A change that touches
nothing the source declares (the change history, the revision) is made as always.

This is also **where a change gets reviewed**: an object whose changes must be reviewed before they are applied
belongs in IaC or GitOps, where the review is the PR/MR.

Creating is not affected: the tools that create make new objects, which carry the label.

### Protected namespaces

**Protected namespaces** is a comma-separated list of namespace names. Every tool **refuses** to touch a namespace in the
list before calling the API server, with *"Namespace 'kube-system' is protected by this
toolset's settings (Protected namespaces)"*. `create_namespace` also refuses to create one with such a name.

- **By default:** `kube-system, kube-public, kube-node-lease, kwirth`.
- **Empty means nothing is protected.** It is a valid value, and your decision.
- Names are **exact**: `prod` does not protect `prod-2`.
- A protected namespace cannot be patched nor deleted either (`patch_resource` / `delete_resource` with
  `kind: Namespace`).

⚠️ **`kwirth` is an assumption.** The toolset does not know in which namespace kwirth runs. If yours runs in
another one, add it to the list.

⚠️ **Neither setting is a security control.** The toolset applies them itself. What does not depend on the toolset
is the **grant** and, for a hard limit, the **RBAC** of kwirth's ServiceAccount (see below).

## What it creates is labelled

Everything this toolset **creates** carries `app.kubernetes.io/managed-by: kwirth-k8s-deploy`, and a
deployment and its service share `app.kubernetes.io/name: <deployment>`. So you can always tell what the AI
created:

```bash
kubectl get deploy,svc,ing,cm,ns -A -l app.kubernetes.io/managed-by=kwirth-k8s-deploy
```

That label is what the switch *Only patch and delete what this toolset created* reads, and no tool lets it be
changed. It is also what makes `delete_deployment` safe with `alsoService`: it deletes **only** the Services
that select the deployment's pods **and** carry the label. A Service created in any other way is never
deleted as a side effect, even if it selects the same pods; the answer reports it as kept.

## What its answers reveal

All thirteen are **`public`**: none returns the object the API server answers, because an existing deployment
may carry credentials in clear in its environment. They return a **summary** of what they touched — names,
image, replicas, ports, and the **keys** of environment variables and ConfigMap data, never their values. The
diffs of `patch_resource` and `rollback_deployment` show those values as `(value hidden)`. The invocation trace
does not carry them either: of a patch, only the kind, the object and the patch type are traced.

## Permissions it needs in the cluster

Granting the toolset does **not** give anybody permissions in the cluster: it lets the agent **try**. Who
writes is **kwirth's ServiceAccount**, and the default deployment gives it what it needs. With a read-only
deployment (`kwirth-full-ro`, `kwirth-zero`, or the Helm chart's `readOnly`) **every tool fails**, and says
which permission is missing — for example *"Kwirth's ServiceAccount is not allowed to create deployments in
namespace 'demo'. Kwirth may be deployed read-only (kwirth-full-ro)"*.

The minimum, if you write your own role:

| Resource | Verbs |
|---|---|
| `deployments` (apps) | `get`, `list`, `create`, `patch`, `delete` |
| `replicasets` (apps) | `list` — `rollback_deployment` reads the revisions |
| `services` | `get`, `list`, `create`, `patch`, `delete` |
| `configmaps` | `get`, `list`, `create`, `update`, `patch`, `delete` |
| `namespaces` | `get`, `create`, `patch`, `delete` |
| `ingresses` (networking.k8s.io) | `get`, `list`, `create`, `patch`, `delete` |
| `ingressclasses` (networking.k8s.io) | `list` — only for `create_ingress` |
| `secrets` | `get` — `create_ingress` with TLS checks its type, never returns its data · `list` — deleting a namespace counts them |
| `pods` | `list` — the ready pods behind a Service, and what a deletion takes along |

## When to grant it

Only to an agent that has to **deploy**, and with the tools it needs. A typical split: everything but
`delete_resource` and `delete_deployment` for an agent that deploys and fixes but does not remove (*"deploys but
does not delete"*).
As with K8s Ops, the person asking must also hold the channel's write permission, or the tool is denied at
invocation.

## Not in this version

- Creating from a free manifest (*apply this YAML*): creating goes by the tool of each kind.
- Kinds other than the five: StatefulSets, DaemonSets, Jobs, Secrets, volumes, custom resources.
- Environment variables from Secrets, and waiting for a rollout to finish (ask the read toolsets for its state).
- Creating the TLS certificate (or asking cert-manager for it), the Gateway API, and checking that the URL
  answers after creating an Ingress.
- Mounting a Secret or a PVC: `mount_configmap` mounts ConfigMaps only.
- Editing a file inside a running container: that needs to execute in the container, and goes in a toolset
  of its own.

---

← Back to [AI toolsets](index)
