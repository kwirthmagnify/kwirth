# Traces (plugin) — histórico de métricas de test

> Registro **incremental** de la suite del plugin, una fila por **CL9 / tag**. En cada cierre se **añade**
> una fila arriba (punto 2 de la CL9); **no se sobrescribe**, porque es un histórico.
>
> **De dónde sale cada dato:**
> - **Harness**: los tests que cuenta `npm test` (`node --test` sobre los bundles de esbuild) en `plugins/traces/`.
> - **Cobertura**: `COVERAGE=1 npm test`, medida con **c8** y llevada a `src/` con los source maps. El back (canal y
>   aplanado de los eventos del provider), los tipos y la lógica del front (`traceStore`) entran enteros. Los
>   componentes React (`TracesTabContent`, `TracesSetup`) y el canal del front los cubre el e2e.
> - **e2e**: `plugins/traces/e2e/`, un Playwright aislado con su propio `.creds.json`. Se lanza con
>   `node_modules/.bin/playwright test` desde ese directorio, contra el dev con el provider `otel` instalado. No es
>   destructivo: exporta trazas solo de servicios propios de cada corrida (`e2e-<id>-*`), arranca la pestaña con
>   esos servicios en la lista, y el provider no guarda nada.

| Fecha | Versión / tag | Harness | Cobertura (líneas / ramas / funcs) | e2e (specs / casos) | Notas |
|---|---|---|---|---|---|
| 2026-12-22 | `plugin/traces@0.1.3` | **21** | **98,36% / 91,01% / 94,00%** | 2 / 12 | **El endpoint de exportación sale de los commons** (plan `otlp-metrics`, S5): `inClusterEndpoint` de `kwirth-common-back@0.6.23` y `otlpExportVariables`/`otlpExportNote` de `kwirth-common-front@0.5.103`, los mismos que usan Log y Metrics; se borran la copia propia (`exportEndpoint.ts`, `exportInfo.ts`) y sus 5 tests. La llamada a `inClusterEndpoint` va dentro del `try` (en un core < 0.6.155 no existe y el throw tumbaría el core). **Pide core ≥ 0.6.155.** |
| 2026-12-22 | `plugin/traces@0.1.2` | **26** | **97,15% / 90,90% / 91,52%** | 2 / 12 | **El endpoint de exportación, bien también por Ianus.** Por un router la `clusterUrl` del front es la del router con su ticket, donde nadie puede exportar. Ahora la calcula el back, que corre siempre dentro del Kwirth que recibe las trazas: namespace de su pod, el Service que lo selecciona, el puerto que lleva a su puerto de escucha y `ROOTPATH` → `http://<service>.<namespace>.svc:<puerto><rootpath>/provider/otlp`, en el `data` de la respuesta de START (`ITracesExportInfo`, validado). Sin pod (dev) se usa la URL del navegador. 5 tests nuevos de la dirección y 1 del START; la cobertura baja porque el camino dentro de un pod real (leer el pod y sus Services) no lo cubre el harness: lo validó el usuario por Ianus. Solo se importan los tipos de `@kubernetes/client-node`: el back sigue en 14,9 kB. |
| 2026-12-22 | `plugin/traces@0.1.1` | **21** | **99,23% / 91,35% / 93,87%** | 2 / 12 | Menú **⋮** a la derecha de todo con **Settings**: diálogo de solo lectura con las variables de exportación (las mismas que la pantalla vacía, de una sola función). En pantalla completa, la `ChannelAppBar` común con la hamburguesa y un drawer con las versiones de Traces y Kwirth al pie. Nuevo caso e2e del ⋮ → Settings (sin campos editables); la pantalla completa la validó el usuario a mano. Solo front: el harness no cambia. |
| 2026-12-22 | `plugin/traces@0.1.0` | **21** | **99,23% / 91,35% / 93,87%** | 2 / 12 | **Primera versión.** Trazas OTLP en vivo del provider `otel` (0.4.0): la lista, la cascada de spans y el detalle; filtros por servicio, errores, duración mínima y texto; pausa con contador; límite de 1000 trazas. Ámbito propio `traces$view`. El e2e destapó que el buscador no miraba el mensaje de error de los spans (`deadlock` no encontraba la traza que había fallado): ahora busca nombres, servicios, mensajes de error, eventos y atributos, en una sola función (`searchTexts`). El e2e también exporta 1.100 trazas de golpe: la pestaña se queda con las 1.000 últimas y sigue respondiendo; y un segundo spec saca las capturas de la guía. Además del e2e, un test de integración puntual (no versionado) pasó el provider real, el canal real y trazas del SDK oficial en protobuf y JSON con gzip. |
