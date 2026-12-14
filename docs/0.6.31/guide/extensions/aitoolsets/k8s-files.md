# K8s Files (AI toolset)

> **Type:** AI toolset<br>
> **Package:** `kwirth-aitoolset-k8s-files`, from a private marketplace<br>
> **Tools:** 1<br>
> **Needs from the host:** cluster access (`K8S`) and 🔴 **running inside containers (`EXEC`)**<br>
> **Settings:** yes — *Protected namespaces*

## What it does

**Reads text files inside the containers of a deployment**, and says where each path falls. With it, an agent can
answer *"what does the nginx in demo serve as index.html?"* or *"show me the config the app actually loaded"*.

It is a separate package on purpose. Reading a file inside a container needs the **`EXEC`** capability —running a
command in the container— and with `EXEC` a toolset could run *anything* there. So it is granted apart, only to
whoever must have it, and [K8s Deploy](k8s-deploy) does not need it.

**It does not write** (0.2.0). A file written inside a running container does not show in the deployment, nobody
sees it in a `kubectl get`, and on most paths it disappears when the pod is recreated. Content that must change
belongs in a ConfigMap (`create_configmap` and `mount_configmap` in K8s Deploy, `set_configmap_data` in K8s Config &
Secrets Ops), in a persistent volume, or in the image.

## The tools

| Tool | Effect | Sensitivity | What it does |
|---|---|---|---|
| `read_file` | read | **secret** | Reads a text file (up to 1 MB) from a container of a running pod of the deployment, and says where its path falls. Any file can hold credentials, so it is only offered to channels that accept sensitive results. |

## Where a path falls

Before reading, the tool looks at the container's mounts and says where the path falls:

| The path is on | Kind | What it means |
|---|---|---|
| a **PersistentVolumeClaim** (or a `hostPath`, network storage) | **persistent** | survives the pod being recreated |
| an **emptyDir**, or no mount at all (the container's own layer) | **ephemeral** | is lost when the pod is recreated — a new image, a restart, a crash |
| a mounted **ConfigMap**, **Secret**, projected or downwardAPI volume, or a mount marked read-only | **read-only** | comes from that source: to change it, change the source |

The mount with the longest path that contains the file decides: a file in `/data/cache` follows the mount at
`/data/cache`, not the one at `/data`.

## Settings: protected namespaces

The same setting as K8s Deploy, in this toolset's **Settings** tab: **Protected namespaces**, a comma-separated
list of exact names (by default `kube-system, kube-public, kube-node-lease, kwirth`; empty means none). The tool
refuses a namespace in the list before calling anything. It is applied by the toolset, so it is not a security
control: the grant and the RBAC are.

## What it needs

- **In the container:** a shell (`sh`, `cat`, `head`). An image without one (*distroless*) cannot be read this way,
  and the answer says so with the reason.
- **In the cluster**, on kwirth's ServiceAccount: `deployments` `get`, `pods` `list`/`get`, and
  **`pods/exec` `create`**. Without `pods/exec` (a read-only deployment of kwirth) the tool fails saying that
  permission is missing.

## What its answers and traces carry

`read_file` returns the content —that is its job, and why it is `secret`— but never traces it. The path goes to
the container as an argument, never pasted into a command, so a path with quotes or `;` cannot become a command.
Every run inside a container is traced by kwirth with the pod, the command and the channel it ran for.

## When to grant it

Rarely, and on purpose: to an agent that diagnoses, `read_file` reveals what is in a container.

## Not in this version

Writing or deleting files, listing directories, binary files, files over 1 MB, and running free commands: the
capability would allow it, the toolset deliberately does not.

---

← Back to [AI toolsets](index)
