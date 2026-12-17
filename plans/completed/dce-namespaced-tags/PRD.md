# PRD · Tags con espacio de nombres en las DCE

> **Estado**: ✅ **cerrado el 2026-12-17, en el core 0.6.154.** `kwirth-common@0.5.100` publicado (`TNamespacedTag`,
> `TDceTag`, `isNamespacedTag`, `dceTagsOf`, `IDceMeta.tags: TDceTag[]`, harness 85/85) y `DceManager` con
> `dceTagsOf`. El e2e es el `80-lenses` de Excubitor (sube una DCE con `excubitor:lens` y la ve en
> `listInstalled()`). Con él salió el arreglo de `GET /core/dces`, que daba 500 con una DCE cuya instancia no se
> puede serializar (`serializableStatus`). · **Ámbito**: core (`common`, `back`)
>
> Lo pide un plugin que quiere encontrar, entre las DCE instaladas, las que son *suyas* (M31 de Excubitor: una
> lente de terceros se entrega como una DCE con un tag `excubitor:lens`). Decidido con el usuario el 2026-12-17:
> **no hay tipo de extensión nuevo en el core**; basta con que el core no tire esos tags.

## El problema

Una DCE declara `tags` en su `package.json`, pero el core se queda solo con los del catálogo del marketplace:
`DceManager` (`back/src/tools/DceManager.ts:313`) hace `tags: extensionTagsOf(pkg.tags)`, y `extensionTagsOf`
(`common/src/ExtensionTag.ts:85`) descarta todo lo que no esté en `EExtensionTag`. Un plugin que lista las DCE con
`clusterInfo.dces.listInstalled()` nunca ve otra cosa.

## Lo que se pide

Que los `tags` de una DCE admitan, además de las categorías del catálogo, **tags con espacio de nombres** de la
forma `<espacio>:<valor>`, que el core **conserva sin interpretar**.

- **Solo en las DCE** (los demás tipos siguen con `extensionTagsOf`).
- El marketplace y la UI de extensiones siguen pintando como categorías **solo** las del enum (`isExtensionTag`).
- Formato: minúsculas, dígitos y guiones a los dos lados de **un** `:`. Lo demás se descarta, igual que hoy.

## Tipos (validados por el usuario el 2026-12-17)

```ts
// common/src/ExtensionTag.ts
/** A tag of a namespace, `<namespace>:<value>`: the core keeps it and never reads it. */
export type TNamespacedTag = `${string}:${string}`
export type TDceTag = EExtensionTag | TNamespacedTag

/** Lower case, digits and hyphens on both sides of ONE colon. */
export const isNamespacedTag = (value: unknown): value is TNamespacedTag

/** The tags of a DCE: the catalogue ones AND the namespaced ones; the rest is dropped, repeats too. */
export const dceTagsOf = (raw: unknown): TDceTag[]

// common/src/Dce.ts — IDceMeta
tags?: TDceTag[]          // was EExtensionTag[]
```

`DceManager`: `tags: dceTagsOf(pkg.tags)`.

## Pruebas

Harness de `dceTagsOf`: del catálogo, con espacio de nombres, basura (`a:b:c`, `:x`, `X:Y`, no strings, no
lista), repetidos. Un e2e que instala una DCE con un tag `ns:value` y lo ve en `listInstalled()`.

## Publicación

`kwirth-common` y el back del core. Una extensión que dependa de esto se instala en un core viejo **sin error**: su
tag se pierde y no la encuentra quien la busca. Lo dice la guía de esa extensión.
