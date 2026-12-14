# K8s Deploy (AI toolset)

> **Type:** AI toolset<br>
> **Package:** `kwirth-aitoolset-k8s-deploy`, from a private marketplace<br>
> **Tools:** 34<br>
> **Needs from the host:** cluster access (`K8S`) and the source repository credentials (`REPOS`, to open a pull request)<br>
> **Settings:** yes — *Protected namespaces*, *Only patch and delete what this toolset created*, *Objects managed by GitOps or IaC*

## What it does

**Creates, changes and deletes** the objects of Kubernetes (0.7.0: every kind but custom resources): Namespaces,
workloads, the Services in front of them, the Ingresses that publish them, ConfigMaps, volume claims, identities and
their permissions, network policies, quotas, limit ranges and disruption budgets — and rolls a Deployment,
StatefulSet or DaemonSet back.
With it, an agent can answer *"deploy me an nginx in namespace demo with two replicas, expose it by NodePort and
publish it at shop.example.com"*, *"add /api to that ingress"*, *"roll it back"* or *"delete the test ingress"*
without the user copying a `kubectl` command by hand.

**Every change is a named operation** (0.6.0), with typed arguments — never "any field". The ones that change
something take the **value it must end in**: asked for what an object already has, a tool writes nothing and says
*"nothing to change"*. What no tool offers cannot be done from a chat.

| Kind | Create | Change | Delete |
|---|---|---|---|
| Namespace | `create_namespace` | `set_namespace_labels` | `delete_namespace` (says first what is inside, which goes with it) |
| Deployment | `create_deployment` | `rollback_workload`, `mount_configmap`, `unmount_configmap`, `set_labels` · its image, variables, resources, probes and replicas: [K8s Ops](k8s-ops) | `delete_resource`, `delete_deployment` |
| StatefulSet | `create_statefulset` | `rollback_workload`, `set_labels` · the rest: [K8s Ops](k8s-ops) | `delete_resource` |
| DaemonSet | `create_daemonset` | `rollback_workload`, `set_labels` · the rest: [K8s Ops](k8s-ops) | `delete_resource` |
| ReplicaSet | — (a Deployment makes them) | `set_labels` | `delete_resource` |
| Job | `create_job` | `set_labels` · rerun it: [K8s Ops](k8s-ops) | `delete_resource` (with its pods) |
| CronJob | `create_cronjob` | `set_labels` · trigger, suspend, schedule: [K8s Ops](k8s-ops) | `delete_resource` (with its Jobs) |
| HorizontalPodAutoscaler | — | `set_labels` · its limits: [K8s Ops](k8s-ops) | `delete_resource` |
| Service | `expose_deployment` | `set_service_ports`, `set_service_type`, `set_labels` | `delete_resource` |
| Ingress | `create_ingress` | `set_ingress_rule`, `remove_ingress_rule`, `set_ingress_tls`, `set_labels` | `delete_resource` |
| ConfigMap | `create_configmap` | `set_labels` · its keys: `set_configmap_data` in K8s Config & Secrets Ops | `delete_resource` |
| Secret | `create_secret` in K8s Config & Secrets Ops | its keys: K8s Config & Secrets Ops | `delete_secret` in K8s Config & Secrets Ops |
| PersistentVolumeClaim | `create_pvc` | `set_labels` | `delete_resource` |
| ServiceAccount | `create_service_account` | `set_labels` | `delete_resource` |
| Role, RoleBinding | `create_role`, `create_role_binding` | `set_labels` | `delete_resource` |
| NetworkPolicy | `create_network_policy` | `set_labels` | `delete_resource` |
| ResourceQuota, LimitRange | `create_resource_quota`, `create_limit_range` | `set_labels` | `delete_resource` |
| PodDisruptionBudget | `create_pdb` | `set_labels` | `delete_resource` |
| ClusterRole, ClusterRoleBinding | `create_cluster_role`, `create_cluster_role_binding` | `set_cluster_labels` | `delete_cluster_resource` |
| PersistentVolume, StorageClass | — (they depend on the storage behind the cluster) | `set_cluster_labels` | `delete_cluster_resource` |
| Node | — | cordon, labels, taints: [K8s Ops](k8s-ops) | — |

Kubernetes' own objects (the ClusterRoles and bindings named `system:…` or bootstrapped by the cluster) are never
created, changed nor deleted here: the cluster's components run on them.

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
| `create_configmap` | **write** | public | Creates a ConfigMap. It **only creates**: an existing one is refused, never replaced — its keys are changed with `set_configmap_data` (K8s Config & Secrets Ops). |
| `rollback_workload` | **write** | public | Takes a Deployment (default), StatefulSet or DaemonSet back to an earlier revision, like `kubectl rollout undo` (by default, the one before the current). See [Rolling back](#rolling-back-rollback_workload). |
| `set_service_ports` | **write** | public | Sets the **whole list** of a Service's ports (`name`, `port`, `targetPort`, `protocol`, `nodePort`). Names are required when there is more than one. |
| `set_service_type` | **write** | public | Sets a Service's type: ClusterIP, NodePort or LoadBalancer. To ClusterIP, its node ports go. |
| `set_ingress_rule` | **write** | public | Adds or changes one route of an Ingress: host + path → Service:port. Checks the Service and port, and that no other Ingress serves that host and path. |
| `remove_ingress_rule` | **write** | public | Removes one route of an Ingress. Never the last one: that is deleting the Ingress (`delete_resource`). |
| `set_ingress_tls` | **write** | public | Serves one host of an Ingress with HTTPS from a TLS Secret that exists (checked), or —without a Secret— without HTTPS. |
| `set_labels` | **write** | public | Sets (a value) or removes (`null`) labels of a Deployment, StatefulSet, DaemonSet, Service, ConfigMap or Ingress — the object's own labels, never its pods'. System labels (`…kubernetes.io/…`, `…k8s.io/…`) are refused. |
| `delete_resource` | **write** | public | Deletes a Deployment, Service, ConfigMap or Ingress (never a Namespace), saying what goes with it or breaks. See [Deleting](#deleting-delete_resource). |
| `delete_deployment` | **write** | public | Deletes a deployment and its pods. With `alsoService`, also the Services in front of it that **this toolset** created. |
| `mount_configmap` | **write** | public | Mounts an existing ConfigMap, **read-only**, at a path of one container of a deployment — for instance its `index.html` over nginx's web root. With `subPath`, a single key as a single file. Refuses a path already in use, and a ConfigMap that does not exist. |
| `unmount_configmap` | **write** | public | Removes a ConfigMap mounted at a path, and its volume when nothing else mounts it. Only ConfigMaps: it never unmounts a PVC or any other volume. |
| `delete_namespace` | **write** | public | Deletes a namespace, saying first what is inside it (it all goes with it). A protected one is refused. |
| `set_namespace_labels` | **write** | public | Sets or removes labels of a namespace. System labels are refused. |
| `delete_cluster_resource` | **write** | public | Deletes a PersistentVolume, StorageClass, ClusterRole or ClusterRoleBinding, saying what goes with it (the storage of a volume with reclaim policy Delete, the default storage class). Kubernetes' own are refused. |
| `set_cluster_labels` | **write** | public | Sets or removes labels of one of those four. |
| `create_statefulset` | **write** | public | Creates a StatefulSet with **one** container, optionally with a volume of its own per pod (size, mount path, storage class). It does not create the headless Service it names. |
| `create_daemonset` | **write** | public | Creates a DaemonSet with **one** container: one pod on every node that can take it. |
| `create_job` | **write** | public | Creates a Job with **one** container (command and arguments optional): it runs once; its pods are never restarted in place. Retries and how long it stays once finished are optional. |
| `create_cronjob` | **write** | public | Creates a CronJob: a Job on a schedule (`0 3 * * *`), what to do if the previous run is still going (Allow, Forbid, Replace), and whether it is born suspended. |
| `create_pvc` | **write** | public | Creates a PersistentVolumeClaim: size, access modes (ReadWriteOnce by default) and storage class (the default one if none). It does not mount it. |
| `create_service_account` | **write** | public | Creates a ServiceAccount. It has no permissions until a binding gives them. |
| `create_role` | **write** | public | Creates a Role: rules (API groups, resources, verbs, optionally names) inside one namespace. A `*` is **warned** about. |
| `create_role_binding` | **write** | public | Gives a Role or ClusterRole, inside one namespace, to users, groups or ServiceAccounts. Binding `admin`, `edit` or `cluster-admin` is **warned** about. |
| `create_cluster_role` | **write** | public | Creates a ClusterRole. A `system:` name is refused. |
| `create_cluster_role_binding` | **write** | public | Gives a ClusterRole in **every** namespace. `cluster-admin` is warned about as full control of the cluster. |
| `create_network_policy` | **write** | public | Restricts the **incoming** traffic of some pods (all the namespace's by default) to the pods and namespaces it allows, optionally on some ports. With nothing allowed, all incoming traffic is cut — and the answer says so. It only takes effect if the cluster's network plugin enforces policies. |
| `create_resource_quota` | **write** | public | Caps what a namespace may use in total (`pods`, `requests.cpu`, `limits.memory`…). |
| `create_limit_range` | **write** | public | Per container of a namespace: the requests and limits it gets when it declares none, and the least and most it may ask. |
| `create_pdb` | **write** | public | Creates a PodDisruptionBudget for the pods of an existing Deployment or StatefulSet (its selector is copied): `minAvailable` **or** `maxUnavailable`, a number or a percent. |

**Creating never replaces.** An object with that name is reported as existing, never overwritten; a namespace that
does not exist is said as such (create it first with `create_namespace`). Everything created carries the
toolset's label, so *Only patch and delete what this toolset created* lets it be changed and deleted later.
What is legitimate but risky is **warned**, not refused: a binding that gives everything, a rule with `*`, a network
policy that cuts all traffic, a quota on cpu or memory (pods that do not declare them are refused then).

`create_configmap` and `mount_configmap` together cover *"serve this content"* without leaving the
conversation: create the ConfigMap and mount it once; later changes to its keys are `set_configmap_data`.
Mounting or unmounting changes the pod template, so the deployment's pods are **recreated** (a rollout) — the
answer says so.

**Images without a tag.** `create_deployment` accepts any image, but one with neither a tag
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

## Changing: named operations, and the answer is the diff

*(0.6.0)* There is no "change any field" tool: each change is its own tool, with its own arguments, and
something no tool offers (a container's command, a probe's type, an annotation) is not done from a chat — it goes
through the object's source (IaC/GitOps) or by hand.

**The answer is the diff.** The API server computes the resulting object — with its defaults, validation and
admission webhooks — and the answer lists every field that changed, with its value **before** and **after**:
`spec.type: NodePort → ClusterIP`. The values of environment variables and of ConfigMap data are shown as
`(value hidden)`: that they change, never what they hold. A change that ends where the object already is writes
nothing: *"Service demo/web: nothing to change"*.

**What it never changes**, and says so: the name or the namespace of an object, the label
`app.kubernetes.io/managed-by` (it is what the switch reads, see [Settings](#settings)), and a workload's
selector (Kubernetes refuses it too: delete and create again).

## Rolling back: `rollback_workload`

Takes a Deployment (default), a StatefulSet or a DaemonSet back to an earlier **revision**, like
`kubectl rollout undo`: its pod template (image, command, env, everything) goes back to that revision's, and
Kubernetes rolls it out. A Deployment's revisions are its ReplicaSets; a StatefulSet's or DaemonSet's, its
ControllerRevisions. By default it goes to the revision before the current one; `revision` picks another. The
answer says *"from revision 2 to 1"* and shows the diff between the two templates. As with `kubectl`, the restored
revision gets a new number (revision 1 becomes 3). Asked for the revision it already runs, it changes nothing.

## Deleting: `delete_resource`

Deletes an object of any namespaced kind of the table above (0.7.0). A Namespace has its own tool,
`delete_namespace`, that says first everything inside; a Secret is deleted by K8s Config & Secrets Ops; the objects
with no namespace by `delete_cluster_resource`. Its answer says what goes with it, or breaks:

| Kind | The answer says |
|---|---|
| Deployment | Its pods, and the Services left with no pods behind them (they stay). |
| Service | The Ingresses that route to it — those routes would answer 503. |
| ConfigMap | The deployments that mount it or read it in their env — their new pods would not start. |
| Ingress | The URLs that stop answering. |
| ReplicaSet, Job, CronJob | Their pods (and a CronJob's Jobs): deleted with them, never left orphaned. |
| The rest | What depends on it: the permissions of a binding, the volume of a claim, the limits of a quota. |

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
- **A refusal says what happened, and that nothing was changed** (0.6.1). It never names another tool that
  would get around it: *"ConfigMap shop/cfg already exists: it is not replaced. Nothing was changed"*. It no
  longer adds *"use set_configmap_data"*: told that, a bot overwrote a ConfigMap it had only been asked to
  create. In the same way, a namespace that does not exist is no longer followed by *"create it first with
  create_namespace"*. What to do instead is for the user to decide.
- **A ConfigMap with no keys is not created** (0.6.1): *"… would have no keys: nobody said what it holds"*. A bot
  asked to fix a pod that needed a missing ConfigMap created it empty and called it solved; an empty one only hides
  the error the pod was giving.

## Settings

All in the toolset's **Settings** tab (☰ → Manage extensions → AI toolsets → ⚙ on its card). All are read on
**every** call: a change applies from the next one, without restarting anything. Each is **one setting for the
whole installation**, the same for every plugin the toolset is granted to.

### Only patch and delete what this toolset created

A switch for **every tool that changes or deletes**: `rollback_workload`, `mount_configmap`, `unmount_configmap`,
`set_service_ports`, `set_service_type`, `set_ingress_rule`, `remove_ingress_rule`, `set_ingress_tls`,
`set_labels`, `delete_resource` and `delete_deployment`.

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
| **Propose a PR only** *(default)* | is **not made** in the cluster —a delete deletes nothing, not even the Services `delete_deployment` would take along—. The tool opens the PR/MR in the object's source itself, and the answer carries its link; when it cannot be opened, nothing at all is done and the answer says why |
| **Change the cluster and propose a PR** | is made, and the tool opens the PR/MR too, so that the change reaches the source and the next reconciliation does not undo it |

The PR/MR is opened *(0.5.1)* in the same call, before writing, with the source repository credentials lent to the
toolset: the change goes to the object's YAML or Kustomize source by code, never written by the agent.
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

All thirty-four are **`public`**: none returns the object the API server answers, because an existing deployment
may carry credentials in clear in its environment. They return a **summary** of what they touched — names,
image, replicas, ports, and the **keys** of environment variables and ConfigMap data, never their values. The
diffs show those values as `(value hidden)`. The invocation trace does not carry them either.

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
| `statefulsets`, `daemonsets` (apps) | `get`, `patch` — `rollback_workload` and `set_labels` |
| `replicasets`, `controllerrevisions` (apps) | `list` — `rollback_workload` reads the revisions |
| `services` | `get`, `list`, `create`, `patch`, `delete` |
| `configmaps` | `get`, `list`, `create`, `patch`, `delete` |
| `namespaces` | `get`, `create` |
| `ingresses` (networking.k8s.io) | `get`, `list`, `create`, `patch`, `delete` |
| `ingressclasses` (networking.k8s.io) | `list` — `create_ingress` and `set_ingress_rule` |
| `secrets` | `get` — `create_ingress` and `set_ingress_tls` check a TLS Secret's type, never return its data |
| `pods` | `list` — the ready pods behind a Service, and what a deletion takes along |
| `namespaces` | also `patch`, `delete` — `set_namespace_labels`, `delete_namespace` |
| `statefulsets`, `daemonsets`, `replicasets` (apps) | also `create`, `delete` |
| `jobs`, `cronjobs` (batch) | `get`, `create`, `patch`, `delete` |
| `horizontalpodautoscalers` (autoscaling) | `get`, `patch`, `delete` |
| `persistentvolumeclaims`, `serviceaccounts`, `resourcequotas`, `limitranges` | `get`, `list`, `create`, `patch`, `delete` |
| `networkpolicies` (networking.k8s.io) | `get`, `create`, `patch`, `delete` |
| `poddisruptionbudgets` (policy) | `get`, `create`, `patch`, `delete` |
| `roles`, `rolebindings`, `clusterroles`, `clusterrolebindings` (rbac.authorization.k8s.io) | `get`, `create`, `patch`, `delete` — and Kubernetes only lets kwirth's ServiceAccount grant permissions it holds itself (or with the `bind`/`escalate` verbs) |
| `persistentvolumes`, `storageclasses` (storage.k8s.io) | `get`, `patch`, `delete` |

## When to grant it

Only to an agent that has to **deploy**, and with the tools it needs. A typical split: everything but
`delete_resource` and `delete_deployment` for an agent that deploys and fixes but does not remove (*"deploys but
does not delete"*).
As with K8s Ops, the person asking must also hold the channel's write permission, or the tool is denied at
invocation.

## Not in this version

- Creating from a free manifest (*apply this YAML*), or changing any field: creating and changing go by the tool of
  each operation.
- Custom resources (CRDs), of any kind.
- Creating a PersistentVolume or a StorageClass (they depend on the storage behind the cluster), a ReplicaSet (a
  Deployment makes them) or a HorizontalPodAutoscaler.
- Workloads with more than one container, and network policies on outgoing traffic.
- Environment variables from Secrets, and waiting for a rollout to finish (ask the read toolsets for its state).
- Creating the TLS certificate (or asking cert-manager for it), the Gateway API, and checking that the URL
  answers after creating an Ingress.
- Mounting a Secret or a PVC: `mount_configmap` mounts ConfigMaps only.
- Editing a file inside a running container: that needs to execute in the container, and goes in a toolset
  of its own.

---

← Back to [AI toolsets](index)
