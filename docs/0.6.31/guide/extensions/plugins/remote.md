# 🪟 Remote (plugin)

> **Type:** Plugin (channel)<br>
> **Package:** `@kwirthmagnify/kwirth-plugin-remote`<br>
> **Needs:** kwirth 0.6.152 or later on **your** side (Remote 0.1.2 or later). Nothing on the other side.

## Overview

**Remote** opens the **whole of another kwirth inside a tab of yours**: its menu, its managers, its users and API
keys, its channels. You choose the cluster in the resource selector, as for any channel, and the tab is that
cluster's kwirth.

![A remote tab: the kwirth of 'lab' inside a tab of one's own](../../../_media/guide/channel-remote.png)

## When to use it

Adding a cluster to your [cluster list](../../admin/06-cluster-management) lets you open **channels** on it: its logs,
its metrics, Magnify. What it does not give you is **its administration**. The menu of your kwirth is always your
kwirth's: *Manage extensions* installs plugins in yours, *User security* edits your users.

| You want to… | Use |
|---|---|
| Watch or operate another cluster next to yours | Its channels, directly: choose the cluster and the channel |
| Install an extension in the other kwirth, or manage its users, its keys or its settings | **Remote** |
| Work on that cluster for a while, with everything in one place | **Remote** |

## Opening one

1. In the resource selector, choose the **Cluster** and the channel **remote**. There is nothing else to choose: the
   view becomes *none* by itself.
2. Press **ADD**. The start dialog asks which credential to enter with:

   | Option | |
   |---|---|
   | **Use the credential of the cluster entry** | The API key, or the session, that the entry has in your cluster list |
   | **Sign in as a user of that Kwirth** | A user and password of the other kwirth. The sign-in goes through the entry's connection, router included. The password is not kept: opening the tab again asks for it |

3. Press **Start**. A wrong password keeps the dialog open, with the reason.

Open as many as you like, **one tab per cluster**. They all stay alive while you look at another tab, with everything
you have open inside them.

Inside, it works like any kwirth. Its resource selector is that of the other kwirth, and the channels you open there
run against its cluster, in tabs of its own.

| In the tab's bar | |
|---|---|
| **The cluster's name** | The name of the entry in your cluster list. The kwirth inside has a stripe with the same colour as the cluster's dot in your tabs, so it cannot be mistaken for yours |
| **State** | *Connecting*, *Connected*, *No connection* or *Access refused*, with the reason beside it |
| **as *user*** | Who you signed in as, when you did it from the start dialog |
| **Reconnect** | Loads it again from scratch. What was open inside is closed. With a sign-in whose session has ended it becomes **Sign in again**, which opens the start dialog |

After a cut it recovers by itself, and what you had open inside is still there. *Reconnect* is for when you want to
start again.

## What you can do there

**What the credential allows**, and it is the other kwirth that decides. With an API key with the `admin` scope, or a
user who is an administrator there, you administer it; with less, its administration options do not appear.

The connection is the one the entry has. If it goes through a [router](../routers/index) such as Bridge, **everything**
goes through it: your browser never talks to the other kwirth directly.

If the entry uses a [login](../../admin/06-cluster-management#signing-in-to-a-cluster), its credential is that session.
When the session has ended, the tab says *Access refused*: sign in again in your cluster list, or open the tab with
**Sign in as a user**.

## What is different inside

With a **user** behind the tab —a sign-in from the start dialog, or an entry that uses a login— it is that user's kwirth:
*Workspaces*, *User settings* and *Manage cluster list* work, and what you save there is saved in the other kwirth,
for that user. With an **API key** there is no user, and those three are shown disabled: *no user behind this session*.

| Option | Inside a remote tab |
|---|---|
| *Exit Kwirth* | Asks for confirmation and closes the tab |
| *Pop out*, in the tab's menu | Not available: the remote tab keeps its content mounted, and inside it there is no window to move to |

The light or dark mode follows your kwirth's.

On your own cluster, and inside another remote tab, the tab opens with a message saying why it cannot be used there.

## Security

The kwirth inside runs **isolated from yours**. The other kwirth's extensions run their code in your browser, and from
the tab they can reach neither your session, nor your API keys, nor what your kwirth keeps in the browser. The
credential is handed to the tab with a message and never appears in an address.

## If something goes wrong

| What you see | What it means |
|---|---|
| *… is your own Kwirth* | You have chosen your own cluster. Choose another one |
| **Access refused** | The entry's key has expired or has been deleted there, or the session has ended. Replace the key, or sign in again, in *Manage cluster list*; or open the tab signing in as a user |
| *Invalid user or password* in the start dialog | Wrong user or password. Users who sign in to that kwirth through an identity provider (SSO) cannot sign in from here |
| **No connection** · *Its Kwirth does not answer* | The other kwirth is stopped, or the network or the router does not reach it. It is tried again every 15 seconds |
| Something inside fails although it says *Connected* | The tab uses **your** version of the kwirth application against **its** server. If one is much older than the other, update it |
