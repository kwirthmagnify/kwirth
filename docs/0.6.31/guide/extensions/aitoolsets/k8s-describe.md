# K8s Describe (AI toolset)

> **Type:** AI toolset<br>
> **Package:** `@kwirthmagnify/kwirth-aitoolset-k8s-describe`<br>
> **Tools:** 13 (12 offered to a model, 1 for a bot's code)<br>
> **Needs from the host:** cluster access (`K8S`)

## What it does

**What is wrong with this one.** Where *Inventory* lists, *Describe* goes deep into a single object: the
`kubectl describe` view of a pod, service, ingress, controller or namespace, the full manifests, and the
rollout history of a Deployment.

This is where most root causes are actually found. A pod in CrashLoopBackOff tells you almost nothing from a
list; its describe output names the exit code, the failing probe, the image that cannot be pulled.

## The tools

| Tool | Effect | Sensitivity | What it does |
|---|---|---|---|
| `describe_pod` | read | public | Returns a diagnostic summary of a pod (equivalent to kubectl describe pod): phase, conditions, and per-container status — waiting reason (CrashLoopBackOff/ImagePullBackOff…), last termination reason + exitCode (137=OOMKilled, 1=app error, 143=SIGTERM), restart count, image, resources and probes. Best first step to categorize a pod failure. |
| `describe_service` | read | public | Diagnostic summary of a Service (equivalent to kubectl describe service): type, clusterIP, ports, selector, sessionAffinity, external/loadBalancer, AND its live Endpoints — the pod IPs currently backing it (ready vs not-ready). Best tool to see WHY traffic is not reaching pods (empty/not-ready endpoints = selector mismatch or unready pods). |
| `describe_ingress` | read | public | Diagnostic summary of an Ingress (equivalent to kubectl describe ingress): ingressClass, the routing rules (host → path → backend service:port), the default backend, TLS (hosts + secret), and the load-balancer address assigned by the controller. Use to see how external traffic is routed to services. |
| `describe_controller` | read | public | Diagnostic summary of a workload controller (equivalent to kubectl describe deployment/statefulset/daemonset/replicaset/cronjob/job). Deployment/StatefulSet/DaemonSet/ReplicaSet: replica counts (desired/ready/available/updated), rollout strategy, conditions (Available/Progressing + reason), selector, and its pod template (image, resources, probes). CronJob: schedule, timeZone, whether it is suspended, concurrencyPolicy, last schedule and last successful run, its active Jobs and its template. Job: the CronJob that created it, whether it is suspended, completions/parallelism/backoffLimit, its runs (active/succeeded/failed), start and completion time, conditions (Complete/Failed + reason) and its template. Parametrised by kind, so one call covers any controller type. |
| `get_namespace_data` | read | public | Describes a Kubernetes namespace (equivalent to kubectl describe namespace plus a rollup): its status and labels, ResourceQuota usage (used vs hard) and LimitRange defaults, plus the resources in it — pods (with restart count), deployments, statefulSets, daemonSets, cronJobs (schedule, suspended, last run), jobs (runs succeeded/failed/active, the CronJob that created it), horizontalPodAutoscalers (target, min/max/current replicas), services, ingresses (hosts), configMap names and secret names (never their data); from 0.3.0 also replicaSets (owner, revision, replicas), persistentVolumeClaims (status, size, storage class, volume), serviceAccounts, roles (their rules), roleBindings (role and subjects), networkPolicies and podDisruptionBudgets — every kind K8s Deploy creates and deletes. A kind that could not be read (ResourceQuotas and LimitRanges included, from 0.3.0) is a key of `unreadable` (with the reason), never returned as an empty list. |
| `get_rollout_history` | read | internal | Returns the rollout history (revisions) of a Deployment via its ReplicaSets: per revision the image(s), replicas and pod-template summary (env with inline VALUES and their configMap/secret source, resources, command). Use to see WHAT CHANGED recently — a new image tag, a changed inline env value, a resource/command change — that may have broken the pods. Compare the newest revision against the previous one. NOTE: a change to a ConfigMap/Secret VALUE does NOT create a revision — use get_workload_config_refs for that. |
| `get_pod_yaml` | read | internal | Returns the full Kubernetes Pod manifest (equivalent to kubectl get pod -o yaml): complete spec (env, volumes, resources, probes) and status. Use for deeper misconfiguration analysis after describe_pod. |
| `get_deployment_yaml` | read | internal | Returns the full Kubernetes Deployment manifest (equivalent to kubectl get deployment -o yaml): the pod template (image, env, resources, probes) and strategy. Use to check if a pod problem comes from the owning workload spec. |
| `get_controller_yaml` | read | internal | Returns the full manifest of a workload controller (equivalent to kubectl get <kind> -o yaml), for ANY kind — Deployment, StatefulSet, DaemonSet, ReplicaSet, CronJob or Job. Complete metadata (uid, labels, annotations), spec (pod template, strategy) and status. Use when you need a specific field the describe summary does not include. |
| `get_service_yaml` | read | public | Returns the full Kubernetes Service manifest (equivalent to kubectl get service -o yaml) for a given namespace and service name. |
| `get_ingress_yaml` | read | public | Returns the full Kubernetes Ingress manifest (equivalent to kubectl get ingress -o yaml) for a given namespace and ingress name. |
| `get_namespace_yaml` | read | public | Returns the full Kubernetes Namespace manifest (equivalent to kubectl get namespace -o yaml): complete metadata (uid, labels, annotations, creationTimestamp), spec (finalizers) and status. Use when you need a specific field the namespace summary does not include (e.g. its uid). |

## When to grant it

Together with **Inventory**, for any channel meant to *diagnose* rather than merely report. A bot that
can list but not describe will keep telling you that something is wrong without ever being able to say why.

## Notes

- The `*_yaml` tools and the rollout history are **`internal`**: a full manifest carries environment
  variables, image references, node selectors and internal hostnames. Nothing secret by definition, but not
  something to hand around either.
- `get_namespace_data` lived in *Inventory* until it moved here — describing one namespace is "what is wrong with
  this", not "what there is".
- Up to version 0.2.1 it was called `get_space_data`. A bot, agent or prompt that names the tool by its old name
  must use `get_namespace_data` from 0.2.2 on.
- From 0.2.3, everything a write toolset can change can also be read here: CronJobs and Jobs in
  `describe_controller` and `get_controller_yaml`, and StatefulSets, DaemonSets, CronJobs, Jobs, autoscalers,
  Ingresses and Secret names in `get_namespace_data`. Before, a bot asked "is there a CronJob?" read the namespace,
  did not see one, and answered "no" with one there.
- `get_namespace_data` lists exactly the kinds named above. A kind it does not list (a custom resource, for
  example) is not covered, and a kind it could not read (missing permissions) is named in `unreadable`: an empty
  list always means "there is none", never "I could not look".
- From 0.2.3, `get_namespace_data` of a namespace that does not exist answers *"Namespace 'shop' does not
  exist"*, instead of describing an empty namespace (Kubernetes lists a missing namespace as empty: a bot told the
  user it existed and had nothing in it). And `get_rollout_history` of a Deployment that does not exist says so,
  instead of returning zero revisions. Only a "not found" counts: any other refusal (missing permissions) leaves
  them as before.
- From 0.2.4, an object that does not exist is said for what it is, instead of the Kubernetes client's
  *"Unknown API Status Code!"*. The answer is one of three:
  - *"Namespace 'shop' does not exist"*, when it is the namespace that is missing.
  - The name belongs to another kind. A Deployment's name passed to `describe_pod` or `get_pod_yaml` answers
    *"Pod shop/web does not exist: web is a Deployment. Its pods: web-7d9-a, web-7d9-b"*, so the next call can
    take one of them. A wrong kind in `describe_controller` names the right one.
  - *"Pod shop/ghost does not exist"*.

  Any other refusal is given in the API server's own words.
- From 0.2.4, `read_objects` reads objects of the cluster whole — the manifest without `managedFields` and the
  `last-applied-configuration` annotation; a ConfigMap or a Secret **without its values** (each key with its size in
  bytes). It is **never offered to a model**: a generic read made a model choose the kind, namespace and name, and it
  got lost. A bot's own code calls it with the object it already knows. Agora's engine 2 does: every read a model
  makes there comes back with the objects it is about read whole (the pod of `describe_pod`, the namespace of
  `get_namespace_data` — never what it holds), so what the summary leaves out is read, not guessed. It needs the same
  grant as the rest of the toolset.

---

← Back to [AI toolsets](index)
