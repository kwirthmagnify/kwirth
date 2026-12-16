# Business (provider)

> **Type:** Provider (installable)<br>
> **Package:** `@kwirthmagnify/kwirth-provider-business`

## What it does

The **Business** provider opens an HTTP address in kwirth where **your own systems post events**: an order
shipped, a payment refused, a branch that stopped answering. Kwirth hands each event to the channels that
asked for that kind of event, so business data can be looked at next to what the cluster is doing.

It works the other way round from [HTTP Pull-Push](http-pull-push): there kwirth goes and fetches, here the
other system calls kwirth.

> **It is a demonstration provider**: it shows how business data gets into kwirth, and it is a base for writing
> your own. That is why it asks for no credentials and keeps everything in memory.

## When to use it

- A system that can make an HTTP call when something happens, and you want an LLM channel to read it.
- Relating business figures (orders, payments, customers) to the state of the workloads behind them.

## How it works

Every event carries two labels you choose:

| Label | What it is | Example |
|---|---|---|
| `space` | the business domain | `orders` |
| `type` | the kind of event inside it | `shipped` |

A channel subscribes to a list of spaces and, inside each one, to a list of types. It receives **only** the
events that match both. A space listed with no types receives nothing.

## Configuration

None: the card has no ⚙️ gear. Install it from **☰ → Manage extensions → Providers** and **restart kwirth**,
because it adds an HTTP address and those are opened at startup. Until then the address answers `404`.

What each channel listens to is set in the channel.

## Sending an event

```bash
curl -X POST <kwirth-base-url>/provider/business \
  -H 'Content-Type: application/json' \
  -d '{ "space": "orders", "type": "shipped", "data": { "orderId": "A-1001", "amount": 42.5 } }'
```

`<kwirth-base-url>` includes the root path, if kwirth has one (`https://kwirth.example.com/kwirth`). `data` is
any JSON you like: kwirth passes it on as it is.

| Answer | Meaning |
|---|---|
| `200` | accepted. It does not say that a channel was listening |
| `400` | `space` or `type` is missing |
| `404` | the provider is not installed, or kwirth has not been restarted since |
| `500` | kwirth failed while handling the event; the reason is in its log |

!> **This address asks for no credentials.** Anyone who can reach it can post events, and what they post may
end up in front of an LLM. Limit who gets there, with a rule in your ingress or a NetworkPolicy, and do not
leave it open to the Internet.

## Things to know

- **Events are kept in memory only.** They are lost when kwirth restarts.
- **They are never discarded while it runs**, so memory grows with what you send. It is meant for events, not
  for a high-volume feed: for that, use [Kafka](kafka) or [OpenTelemetry](otel).

## If nothing arrives

1. Post the example above and look at the code it answers.
2. With a `200`, check that the channel is **started** and that its space and type are written exactly as you
   send them: upper and lower case count.
3. [Provider Debug](../plugins/provider-debug) shows the events a provider emits, without any other channel in between.

The contract for developers is in the [Business reference](/0.6.31/providers/reference/business).
