# K8s Inventory (AI toolset)

> **Type:** AI toolset<br>
> **Package:** `@kwirthmagnify/kwirth-aitoolset-k8s-inventory`<br>
> **Tools:** 8<br>
> **Needs from the host:** cluster access (`K8S`)

## What it does

**What there is.** This is the toolset that lets the model *name things*: which namespaces exist, which
workloads run in them, what services and ingresses expose them, how big the cluster is. Nothing here changes
anything, and nothing here diagnoses anything — it answers *what*, not *why*.

It is the first toolset to grant, and the one whose absence is most obvious: without it an AI channel cannot
so much as tell you how many pods are running, because it has no way to look.

## The tools

| Tool | Effect | Sensitivity | What it does |
|---|---|---|---|
| `list_namespaces` | read | public | Lists all namespaces in the cluster with their status and labels. |
| `get_cluster_data` | read | public | Returns general cluster info: name, flavour (AKS/EKS/GKE/k3s/k3d), total vCPUs, total memory, node count and readiness status. |
| `get_node_data` | read | public | Returns configuration info about all Kubernetes nodes (name, IP, max pods). Configuration only — not workload or usage data. |
| `get_workload_data` | read | public | Returns all workloads in the cluster: deployments, replicasets (owner, revision, replicas — the old revisions of a Deployment stay at 0 replicas), statefulsets, daemonsets, cronjobs (schedule, suspended, last run), jobs (runs succeeded/failed/active, the CronJob that created it), horizontalPodAutoscalers (target, min/max/current replicas), pods and services. Optionally filter by namespace. A kind that could not be read is a key of `unreadable` (with the reason), never returned as an empty list. |
| `list_services` | read | public | Lists all Services in the cluster with full details (type, clusterIP, ports, selector). Optionally filter by namespace. |
| `list_ingresses` | read | public | Lists all Ingresses in the cluster (hosts, paths, TLS, backend services). Optionally filter by namespace. |
| `list_cluster_resources` | read | public | Lists the objects with no namespace: persistentVolumes (status, size, reclaim policy, storage class, the claim bound to it), storageClasses (provisioner, which is the default), clusterRoles (their rules) and clusterRoleBindings (role and subjects). Kubernetes' own roles and bindings (`system:…` or bootstrapped) are left out unless `includeSystem` is true, and `systemHidden` says how many. A kind that could not be read is a key of `unreadable`. |
| `get_workload_config_refs` | read | internal | Given a Deployment, lists the ConfigMaps and Secrets its pods consume (via envFrom, env valueFrom and volumes), each with its lastModified time and resourceVersion. Use it on a crash to find a config source that CHANGED WITHOUT A ROLLOUT: editing a ConfigMap/Secret value keeps the same env spec (no new revision) yet can break the pod — compare each reference lastModified against when the pods started crashing. |

## When to grant it

**Always**, to any AI channel you expect to answer questions about the cluster. It is the floor, not an
option: every other toolset assumes the model can already find the object it is being asked about.

## Notes

- Everything is `read` and, with one exception, `public`.
- **`get_workload_config_refs` is `internal`** even though it returns only *names*. Knowing that a Deployment
  consumes a Secret called `payments-db-credentials` tells you something about the deployment that a list of
  pods does not — the names are the map of where the sensitive material lives.
- From 0.2.1, `get_workload_data` also lists CronJobs, Jobs and autoscalers: everything *K8s Ops* can trigger,
  suspend, rerun or resize. Before, a bot searching the cluster for "the report" did not see the CronJob and
  answered that there was nothing. It also lists ReplicaSets, each with the object that owns it and its revision:
  asked for them, a bot deduced them from the pod names, missed the old revisions (they have no pod) and misspelled
  one. It lists exactly the kinds named in the table: ConfigMaps, Secrets, Ingresses
  and custom resources are elsewhere, and not seeing them here does not mean they do not exist.
- From 0.2.2, given a namespace that does not exist, `get_workload_data`, `list_services` and `list_ingresses`
  answer *"Namespace 'shop' does not exist"*. Before, Kubernetes listed it as empty, and a bot told the user it
  existed and had nothing in it. When nothing runs in a namespace, `get_workload_data` adds a `note`: no
  workload does not make it empty, because ConfigMaps, Secrets and Ingresses are not listed here.
  `get_workload_config_refs` of a Deployment that does not exist says so.
- From 0.2.3, each tool declares the objects its answer is about: each node of `get_node_data` and
  `get_cluster_data`, each namespace, service and ingress of the lists, the Deployment of `get_workload_config_refs`.
  A bot that has *K8s Describe* 0.2.4 can then read them whole (`read_objects`) and give them to its model with the
  summary: asked whether a node is the control plane, it reads the node's labels instead of guessing from its name.
  `get_workload_data`, a rollup of many kinds, declares none.
- From 0.3.0, `list_cluster_resources` lists the objects with no namespace that *K8s Deploy* creates, labels and
  deletes, so a bot sees a volume, a storage class or a cluster role before changing it. Each one is an object its
  answer is about.
- This is the **worked example** for writing your own toolset: small package, every tool read-only, and that
  one `internal` among `public`s showing why effect and sensitivity are separate fields.

---

← Back to [AI toolsets](index)
