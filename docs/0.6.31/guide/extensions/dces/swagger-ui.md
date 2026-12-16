# Swagger UI DCE

A **library** [dynamic core extension](index): it lets any extension with an HTTP API serve the [Swagger UI](https://swagger.io/tools/swagger-ui/) page, where people read that API and try it from the browser.

| | |
|---|---|
| id | `swagger-ui` |
| package | `@kwirthmagnify/kwirth-dce-swagger-ui` |
| sides | back only |
| source | `dces/swagger-ui` in the kwirth repo |

Swagger UI takes 1.5 MB. With the DCE the core holds it once, instead of every extension bundling its own copy. Its files travel **inside** the DCE, so the page works in a cluster with no way out to the Internet.

## What it provides

```ts
interface ISwaggerUi {
    readonly id: string
    readonly swaggerUiVersion: string
    handler(options: { specUrl: string, title: string }): RequestHandler   // express
}
```

- **`handler(options)`** answers the page at the path where you mount it, and its files under that path. Anything else it passes on with `next()`.
- **`specUrl`** is where the page gets your OpenAPI document from: absolute, or relative to the page.
- **`swaggerUiVersion`** says which Swagger UI is inside.

## Consuming it

```json
"requiresExtension": [{ "extensionType": "dce", "id": "swagger-ui", "minVersion": "0.1.0" }]
```

On the back end, from your extension's own router:

```ts
import { getDce, hasDce } from '@kwirthmagnify/kwirth-common-back'
import type { ISwaggerUi } from '@kwirthmagnify/kwirth-dce-swagger-ui'   // types only

router.use('/v1/docs', (req, res, next) => {
    if (!hasDce('swagger-ui')) { res.status(503).send('Install the swagger-ui DCE'); return }
    getDce<ISwaggerUi>('swagger-ui').handler({ specUrl: '../openapi.json', title: 'My API' })(req, res, next)
})
```

⚠️ **The DCE does not protect the page.** Whoever reaches the path sees your API's description, so put your own check in front of it if that matters.
