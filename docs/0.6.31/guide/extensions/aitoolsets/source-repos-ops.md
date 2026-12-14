# Source Repos Ops (AI toolset)

> **Type:** AI toolset<br>
> **Package:** `kwirth-aitoolset-source-repos-ops`, from a private marketplace<br>
> **Tools:** 1<br>
> **Needs from the host:** source repository credentials (`REPOS`), with a **write token**<br>
> **Settings:** none

## What it does

**Proposes a change in the repository where something is defined, as a pull request (GitHub) or a merge request
(GitLab), for a person to review and merge.**

When an object in the cluster is managed by infrastructure as code or GitOps (Terraform, Helm, Argo CD, Flux,
Fleet), changing it only in the cluster does not last: the next `terraform apply`, `helm upgrade` or
reconciliation writes back what the repository says, sometimes within seconds. The lasting change goes in the
repository. This toolset lets a bot make that proposal. It opens a branch, makes one commit and opens the PR/MR.
The rest is up to your team: review, merge, and your pipeline applies it.

It **never** pushes to the base branch, **never** merges and **never** approves.

## The tool

| Tool | Effect | Sensitivity | What it does |
|---|---|---|---|
| `propose_change` | write | internal | Changes one or more files of a repository and opens the PR/MR: a branch `iria/<title>-<date>`, one commit with every change, and the PR/MR into the base branch. One call opens it, and the answer shows the diff of each file. |

### What it takes

| Argument | Meaning |
|---|---|
| `repo` | The repository: a URL (`https://github.com/acme/infra`, `https://gitlab.acme.com/ops/infra`) or `owner/name` for GitHub. |
| `baseBranch` | The branch the PR/MR goes into. By default, the repository's default branch. If you name another one, the answer warns about it. |
| `title` | The title of the PR/MR and the commit message. The branch name is made from it. |
| `description` | Why: what was seen, and what the change fixes. |
| `emergencyFix` | The fix already made in the cluster, if there was one (see [below](#an-emergency-fix-and-the-pr)). |
| `changes` | From 1 to 20. Each one is a `path`, the exact text there now (`find`) and what replaces it (`replace`). |

### Find and replace, never a whole file

Each change names the **exact text** to replace, and that text must appear **exactly once** in the file. If it does
not appear, or appears more than once, nothing is written and the answer says how many times it was found, so
the model can add surrounding lines to make it unique. A file is never rewritten whole: the PR/MR touches only
what was asked, and the rest of the file stays as it is, comments and formatting included.

Several changes may touch the same file. They apply in order, each one on what the previous one left.

## One call opens the PR/MR

*(0.1.4)* The bot calls the tool **once**. The tool reads each file at the head of the base branch and applies every
change; if any of them is refused (a `find` not found, a binary file, no write token…), **nothing is written** and
the answer says why. Otherwise, in the same call, it creates the branch `iria/<title>-<date>` from that same commit,
one commit with every change, and the PR/MR into the base branch.

The answer gives the **link** to the PR/MR, the repository, the base branch, the new branch and the **unified diff
of each file**, and the bot shows them to you.

**The review is the PR/MR itself.** Nothing reaches the base branch until a person of your team reviews and merges
it; the tool never does either. That is why there is no confirmation step and no setting: when a change must be
reviewed before it is applied, the object is managed with IaC or GitOps, and the bot only proposes it here.

## A 404 says which of the three it is

*(0.1.5)* Before writing anything the tool reads, in this order, the repository, the base branch and each file at
that branch. When one of them is missing, the answer says which, and everything before it is known to exist:

| What is missing | What the answer says |
|---|---|
| The repository | `GitHub 404: the repository org/infra does not exist, or the write token of github.com cannot see it` |
| The base branch | `GitHub 404: the branch 'main' does not exist in org/infra (its default branch is 'master'). Nothing was written` |
| The file | `GitHub 404: the file 'gitops/api.yaml' does not exist in org/infra at 'master' (the repository and the branch do). Nothing was written` |

On GitLab they read the same, starting with `GitLab 404:`. A repository the token cannot see reads like one that
does not exist: the provider answers 404 to both, so that a token does not learn what it may not read. Check that
the repository's **write token** covers it (see [Configuring credentials](#configuring-credentials-the-write-token)).

Without `baseBranch` the PR/MR goes into the repository's default branch, so a guessed `main` or `master` is never
needed.

## An emergency fix and the PR

When something is down and the object is managed by IaC, the right order is:

1. **The emergency fix in the cluster**, with [K8s Ops](k8s-ops) or [K8s Deploy](k8s-deploy) (`set_container_image`,
   `rollback_workload`…). The tool says in its answer who manages the object, and where its source is when the cluster tells (an Argo CD
   Application, a Flux Kustomization or HelmRelease, a Fleet GitRepo).
2. **The PR/MR with the same change**, with this toolset. The bot passes what it did in `emergencyFix`, and the
   PR/MR body says it: *"Emergency fix already applied in the cluster: … until this is merged and applied, the next
   apply or reconciliation undoes that fix."*

Without step 2, the next apply undoes the fix. When there is no emergency, step 1 is skipped: the change goes only
through the PR/MR.

Every PR/MR also says who asked: *"Proposed by IRIA (asked by &lt;user&gt;)"*.

## Finding the file

The bot needs the path and the exact text. With [Source Repos](source-repos) granted too, it finds them:
`search_code` for the current value (the image tag, the release name), `get_source_file` to read it. When there is
more than one candidate file (a `values.yaml` and a `values-prod.yaml`, say), the bot should ask you which one before
proposing anything.

## Configuring credentials: the write token

This toolset uses the same Git host credentials as [Source Repos](source-repos), but **only their write token**:

| Field | Used by |
|---|---|
| **Read token** | Source Repos, to read. Never used here. |
| **Write token** | This toolset, and only this toolset. Every call goes with it, the reads of the files included. |

A host **without a write token takes no proposals**: the tool answers *"has no write token configured"*. Writing is
opt-in per host, and removing the write token turns it off without touching reading.

The permissions the write token needs:

| Host | Write token |
|---|---|
| GitHub | A *fine-grained* token on the repositories the bot may propose to, with **Contents: read and write** and **Pull requests: read and write**. |
| GitLab | A token with the **`api`** scope, from a user (or a project or group token) with at least the **Developer** role. |

Protect the base branch as you would against any contributor: the token can create branches and open PRs/MRs, and
the tool never writes to the base branch, but **branch protection is what guarantees it**.

When the token lacks a permission, the error says which one (*"A fine-grained token needs, on this repository,
Contents: read and write and Pull requests: read and write"*). An expired or invalid token says so (401).

## What it does not edit

- Binary files (anything that is not UTF-8 text), and files over **1 MB**.
- Directories, symbolic links and submodules.
- More than **20 changes** in one proposal.

## What it does not do

- **Run Terraform or Helm.** `terraform apply` and `helm upgrade` need the state, the credentials and the pipeline
  of whoever owns them. The change goes in through the PR/MR, like any other.
- Merge or approve a PR/MR, or push to the base branch.
- Create or delete files: it changes existing ones.

## If something goes half way

If the branch and the commit are created but the PR/MR cannot be opened (for example, the token may push but not
open pull requests), the answer says so: the branch is there, with the commit, and only the PR/MR is missing. Open
it by hand from the branch, or delete the branch.

## When to grant it

To the channels that diagnose and fix things managed by IaC or GitOps, together with [Source Repos](source-repos)
(to find the file) and [K8s Deploy](k8s-deploy) (for the emergency fix). Not granting it means the bot cannot
propose a change in a repository, even when the host has a write token.

## Notes

- `write` and `internal`: it changes something outside the cluster, and the code it reads is not public.
- Like every toolset that needs `REPOS`, the credentials come from the channel that uses it — see that channel's
  own documentation for where the **Write token** field is.
