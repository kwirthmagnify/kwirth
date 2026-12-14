# K8s Ops (AI toolset)

> **Type:** AI toolset<br>
> **Package:** `kwirth-aitoolset-k8s-ops`, from a private marketplace<br>
> **Tools:** 17<br>
> **Needs from the host:** cluster access (`K8S`) and the source repository credentials (`REPOS`, to open a pull request)

## What it does

**The write set.** Scale a workload, restart it, delete a pod or Jobs, run a Job again or a CronJob now, suspend or
reschedule a CronJob, set an autoscaler's range, change one container's image, variables, resources or probe
timings, and add, remove, stop or start a cluster node. Every tool here **changes the cluster**.

Every tool is a **named operation** with typed arguments, and the ones that change something take the **value it
must end in**, never a step: asked for what it already has, a tool writes nothing and says so.

It exists as a separate package for one reason: so that denying it denies *all* writing in a single move, with
no dependency on anyone getting a per-tool flag right.

## The tools

| Tool | Effect | Sensitivity | What it does |
|---|---|---|---|
| `scale_workload` | **write** | public | Sets the replicas of a Deployment or StatefulSet to the number given (at least 1). Refused when an autoscaler manages it. |
| `restart_workload` | **write** | public | Rollout-restarts a Deployment, StatefulSet or DaemonSet (`kubectl rollout restart`), without changing its definition. |
| `delete_pod` | **write** | public | Deletes a single pod; its controller recreates it. For a whole workload, `restart_workload`. |
| `set_autoscaling` | **write** | public | Sets `minReplicas` / `maxReplicas` of the HorizontalPodAutoscaler that scales a workload. Never creates one. |
| `delete_jobs` | **write** | public | Deletes Jobs of one namespace, with their pods, by names or a prefix (at most 50). |
| `rerun_job` | **write** | public | Runs a finished Job again, as a new Job with the same template. |
| `trigger_cronjob` | **write** | public | Runs a CronJob now (`kubectl create job --from=cronjob/…`). |
| `suspend_cronjob` | **write** | public | Suspends or resumes a CronJob. |
| `set_cronjob_schedule` | **write** | public | Sets a CronJob's schedule and, optionally, its time zone. |
| `set_container_image` | **write** | public | Sets one container's image. |
| `set_container_env` | **write** | public | Adds, changes or removes one container's plain variables. |
| `set_container_resources` | **write** | public | Sets one container's CPU and memory requests and limits. |
| `set_probe_timing` | **write** | public | Sets the timings of an existing probe. |
| `add_node` | **write** | public | Adds a new agent node to the cluster. For k3d uses `k3d node create`. Cloud providers not yet implemented. |
| `remove_node` | **write** | public | Removes a node from the cluster (cordon + delete). For k3d uses `k3d node delete`. Cloud providers not yet implemented. |
| `stop_node` | **write** | public | Stops a running cluster node: cordons it then stops the container. For k3d uses `k3d node stop`. |
| `start_node` | **write** | public | Starts a previously stopped cluster node and uncordons it. For k3d uses `k3d node start`. |

## When to grant it

Only when you want the bot to **act**, not just advise — and only after reading how the two locks work. A
granted toolset is not enough by itself: the person asking must also hold the channel's write permission, or
the tool is denied at invocation and the bot reports that it lacks the permission.

Alerts the bot raises **by itself** always run read-only, whatever is granted. Nobody is on the other side to
take responsibility for a change.

## Notes

- Every tool is `write` and **`public`**: deleting a pod changes the cluster and its answer reveals
  nothing. All of the danger is in the effect, none in the result — the textbook case for two axes.
- `scale_workload` enforces a **minimum of one replica**: scaling a service to zero is not done from a chat.
- A change to an object **GitOps or IaC manages** follows the toolset's setting *Objects managed by GitOps or IaC*:
  by default the cluster is not changed and the tool opens a pull request in its source.
- **A refusal says what happened, and that nothing was changed** (0.6.1). It never names another tool that
  would get around it. When `scale_workload` refuses because an autoscaler manages the workload, the answer
  names the autoscaler and its range, and ends with *"Nothing was changed"*. It no longer says *"use
  set_autoscaling"*: told that, a bot changed the autoscaler of a workload it had only been asked to scale.
  What to do instead is for the user to decide. Failures are given in the API server's own words, not the
  Kubernetes client's *"Unknown API Status Code!"*.
- The **node** tools are implemented for **k3d** today; cloud providers are not wired yet and say so rather
  than pretending to succeed.

---

← Back to [AI toolsets](index)
