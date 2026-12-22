# Métricas OTLP en el canal Metrics — PLAN

> **Estado:** ✅ **CERRADO el 2026-12-22** — `plugin/metrics@0.2.0`, `plugin/log@0.3.4`, `plugin/traces@0.1.3`
> (ver S7 abajo). Reescrito el 2026-12-22 con la D3 nueva (OTLP no es Kubernetes). ✅ **S0 hecho** (2026-12-22):
> `kwirth-common-back@0.6.23` (`inClusterEndpoint`, `src/OtlpExport.ts`) y `kwirth-common-front@0.5.103`
> (`otlpExportEndpoint`, `otlpExportVariables`, `otlpExportNote`; lleva también el arreglo de `ChannelAppBar` que
> estaba sin publicar). `otlpExportNote` no recibe la señal: el texto es el mismo para las tres.
> ✅ **S1 hecho** (2026-12-22): tipos de D10 en `src/common/MetricsTypes.ts`; `src/back/otlpStore.ts` (`OtlpStore`:
> `ingest`, `catalogInfo`, `sweep`, `sourceAssets`); `tests/back/otlpStore.test.ts` (18 casos) contra
> `tests/fixtures/otel-metric-events.json`, capturados del dist real del provider. Harness 39/39; `otlpStore.ts`
> 99.69 % líneas / 87.15 % ramas; tsc limpio. Core 0.6.155 publicado por el usuario con los commons.
> ✅ **S2 hecho** (2026-12-22): `src/back/index.ts` con `optionalProviders: ['otel']`, una suscripción para todo el
> canal (al arrancar y, si otel llegó después, al arrancar una pestaña o pedir el catálogo), `sweep` cada 60 s,
> endpoint `otlpcatalog`, START con `IMetricsExportInfo` y las fuentes al final de `fillData`. Se adelantó de S4 la
> subida de commons (`common ^0.5.100`, `common-back ^0.6.23`, `common-front ^0.5.103`): S2 los necesita. Arreglado de
> paso: un ciclo que fallaba dejaba la instancia `working` y muda para siempre. `tests/back/otlpChannel.test.ts`
> (9 casos); harness 48/48; tsc limpio. Start dialog y Magnify concretados (PRD D14).
> ✅ **S3 hecho** (2026-12-22): `otlpCatalog.ts` (el Setup pide el riId por el socket del tab, escucha la respuesta en
> el propio socket —sin depender de un re-render— y llama a `otlpcatalog`); `otlpDefinitions.ts`; `sourceFilter.ts`;
> `HiddenValuesSelect.tsx` copiado de Log; el Setup en dos grupos (D14); la pestaña con definiciones OTLP y la barra
> Service / Namespace / Pod, que solo sale si la pestaña pide métricas OTLP. `MetricsChannel` guarda `ri` y
> `exportInfo`. `tests/front/otlpFront.test.ts` (7 casos); harness 55/55; tsc y build limpios.
> ✅ **S4 hecho en código** (2026-12-22): `MetricsSettingsDialog.tsx` (commons, con `OTEL_METRIC_EXPORT_INTERVAL=15000`),
> ⋮ a la derecha de una barra propia (con los filtros si la pestaña pide OTLP), `ChannelAppBar` con drawer y versiones
> en pantalla completa; `build.mjs`/`watch.mjs` de traces, `resolveJsonModule`, versión 0.2.0. Build limpio (front.js
> 78 KB). Falta verlo en dev: va con S6, que necesita metrics en `kwirth-dev.json` (reinicia el back).
> ✅ **S5 hecho en código** (2026-12-22): Log 0.3.4 y Traces 0.1.3 usan `inClusterEndpoint` (common-back) y
> `otlpExportVariables`/`otlpExportNote` (common-front); sus copias y su test de `exportEndpoint` borrados. En los tres
> plugins la llamada a `inClusterEndpoint` va dentro del `try`: en un core < 0.6.155 no existe y el throw sería un
> unhandled rejection que tumba el core. **Los tres piden core ≥ 0.6.155** (guía y changelog). Log: el embebido de
> Magnify arranca sin OTLP (`externalInstanceConfig`, D14). Harness Log 47/47, Traces 21/21; e2e Log 01 10/10, Traces
> 12/12. Falta: bbpm de los dos (cuando el usuario lo pida).
> ✅ **S6 hecho** (2026-12-22): `e2e/tests/04-otlp.spec.ts` (5/5), con metrics en `kwirth-dev.json`. Un exportador
> OTLP/HTTP JSON de fondo (nombres con el id de la ejecución) manda gauge, counter e histograma desde dos fuentes: un
> pod (`k8s.*`) y una VM (solo `host.name`). Valida el Setup en dos grupos, los valores exactos (gauge 7.5 y 3,
> counter 2, avg 0.2, rate 0.4, p95 0.46), la VM como fuente, los filtros Service/Namespace/Pod, Settings y Stop. El
> título de la tarjeta OTLP pasa a `OTLP · <nombre>` (`Chart.tsx`). Regresión 01–03 en verde (10/10): sus clics en
> `Start` van ahora al `menuitem`, porque `ChannelNotStarted` de common-front ya trae un botón Start propio. La
> caducidad y el agregado de dos instancias quedan cubiertos por el harness, no por el e2e.
> ✅ **S7 hecho y PLAN CERRADO** (2026-12-22): `plugin/metrics@0.2.0`, `plugin/log@0.3.4` y `plugin/traces@0.1.3`
> publicados. Guía de Metrics (secciones *Filtering the charts* y *OpenTelemetry metrics*, con 3 capturas de
> `zz-capture-otlp`), página del provider otel, changelog, `docs/plugins.html`, README de metrics y el aviso de
> core ≥ 0.6.155 en Metrics, Log y Traces. Cambios que salieron del QA:
> - **Setup** en dos pestañas con contador (`EMetricsSetupTab`, validado) en vez de dos grupos, en tres cards; el
>   diálogo un 30 % más ancho; sin **Mode** (siempre stream); Chart, Depth, Width e Interval en la columna de opciones.
>   La pestaña OpenTelemetry pone `· …` mientras lee el catálogo, y un 404 (back reiniciado, ri viejo) pide un ri
>   nuevo y reintenta una vez en la misma apertura.
> - **Barra del tab como en Log** (D13 rehecha): Source, Namespace → Controller → Pod en cascada sobre cAdvisor
>   (`IMetricsAssets.kube`, `IMetricsKubeAsset`, `EMetricsSource`, validados; `controller.ts` copiado de Log) y
>   Service sobre OTLP; una línea la separa de los charts. Fuera Namespace y Pod sobre OTLP (OTLP no es Kubernetes);
>   `IOtlpMetricSource` pierde `namespace`, `pod` y `container`.
> - Aggregate de OTLP sigue por servicio (D6): el usuario lo deja así de momento; al backlog del PRD §11.
>
> Harness 61/61; e2e 4 specs · 15 casos en verde.
>
> Cuelga de [PRD.md](PRD.md) (decisiones D1–D13 y todos los tipos de D10, validados el 2026-12-22). Aquí solo el cómo: estado verificado del código, cambios por
> fichero, streams y pruebas.
> Versiones objetivo: `plugin/metrics@0.2.0` (funcionalidad nueva); `kwirth-common-back` y `kwirth-common-front`,
> versión siguiente (D11); `plugin/traces@0.1.3` y `plugin/log@0.3.4` (patch: pasan a usar los commons). El provider
> `otel` (0.4.0) **no cambia**.

## 1. Estado verificado del código (2026-12-22)

**Provider `otel`** (`providers/otel/src/index.ts`)
- Entrega a cada suscriptor `{ last: { event: { space, type: 'metrics', data: IOtelMetricEvent } } }`.
  `IOtelMetricEvent { resource, scope, metrics[] }`, cada métrica `{ name, description?, unit?, type, isMonotonic?,
  aggregationTemporality?, dataPoints[] }` y cada punto `{ startTime?, time?, attributes, value?, count?, sum?,
  bucketCounts?, explicitBounds? }`. `resource` es un mapa plano (lo mismo que ya lee Log).
- Los tiempos (`time`, `startTime`) llegan ya como **ISO** (`nsToIso`, precisión de milisegundos), no en nanos.
  `aggregationTemporality`: 1 = DELTA, 2 = CUMULATIVE (OTLP). ✅ Comprobado en S1 con eventos reales; además, el
  histograma exponencial llega con `count`/`sum` y `bucketCounts: []` (sin p95) y el *summary* llega sin valores (no se ofrece).

**Plugin `metrics`** (0.1.4)
- **back** (`src/back/index.ts`, 867 líneas): `requirements = { storage:false, providers:['metrics'] }`, sin
  `optionalProviders`, `endpoints: []`. `startChannel` → `addSubscriber('metrics', this, {})`; `stopChannel` →
  `removeSubscriber`. `processProviderEvent` guarda las 100 últimas `IMetricsCluster`.
- **Un mensaje por ciclo:** `sendMetricsDataInstance` arma un `IMetricsMessageResponse` y llama a `fillData`, que mete
  un asset por grupo de la vista (con `getAssetMetrics`), **quita los assets sin valores** y al final **añade la serie
  `Cluster`** (`getClusterMetrics`). Se manda si hay algún asset. Las fuentes OTLP entran igual que `Cluster`: al final
  de `fillData`.
- `getAssetMetrics(instanceConfig, assets, usePrev)` recorre `metrics: string[]` y suma `extractContainerMetrics`;
  **devuelve `undefined` si hay menos de dos lecturas de cAdvisor**. `getClusterMetrics` recorre las mismas métricas.
  Los dos tienen que **saltarse** los nombres `otlp:`.
- **front**: `MetricsSetup.tsx` lista `channelObject.metricsList` (el del core, `Map<string, MetricDefinition>`).
  `MetricsTabContent.tsx` agrupa `assetName → metricName → muestras` y ya dibuja assets que llevan **solo algunas**
  métricas (comentario de la línea ~120, por `Cluster`); busca cada métrica en `metricsList` y, si no está, pinta
  *"Metrics definition not found"* (líneas 127 y 160). `MetricsChannel` **sustituye** el mensaje en modo snapshot
  (`assetMetricsValues[0] = …`): por eso las fuentes van en el mismo mensaje del ciclo y no en uno aparte.
  `requirements.webSocket: true`: el socket de la pestaña está en `channelObject.webSocket` **antes** del Start.
- `watch.mjs`/`build.mjs` **viejos** (sin `react-dom`, `common-front/icons`, codemirror ni el `publisher` en el
  nombre, como tenía Log). Commons atrasados (`common ^0.5.76`, `common-back ^0.6.18`, `common-front ^0.5.75`).
- Harness: `tests/back/metrics.test.ts`, `tests/front/channel.test.ts`. e2e: 12 casos en 4 specs + capturas.

**Cómo llega el front al back sin instancia (D4).** Los endpoints de canal se montan en
`<rootPath>/<riId>/channel/<id>/<endpoint>`, con `riId` **nuevo en cada arranque**, y el front no lo conoce antes del
Start. El core responde a la acción `EInstanceMessageAction.RI` por el socket **sin instancia** (`processClientMessage`,
antes de mirar canales); excubitor, fileman y spectrum ya lo usan. Así que el catálogo va por un endpoint de canal
normal, con access key, y el front pide antes el `riId` por el socket. Uso puntual dentro del mismo arranque: no se
persiste (🔴 sin riId en URLs persistidas).

## 2. Diseño

### Commons (D11)
1. **`kwirth-common-back`**, fichero nuevo `OtlpExport.ts`: `inClusterEndpoint(coreApi)` y sus piezas puras
   (`selects`, `portToListener`, `endpointFrom`), movidas tal cual desde `plugins/traces/src/back/exportEndpoint.ts`
   (la copia de Log es idéntica). Ya depende de `@kubernetes/client-node`. Exportado desde `index.ts`.
2. **`kwirth-common-front`**, fichero nuevo `otlpExport.ts`: `otlpExportEndpoint(inClusterEndpoint, clusterUrl)`,
   `otlpExportVariables(inClusterEndpoint, clusterUrl, extraLines: string[])` y
   `otlpExportNote(inClusterEndpoint, signal: string)`. Reciben el endpoint como `string | undefined`, **no un tipo
   nuevo**: cada plugin sigue con su `I…ExportInfo` y le pasa `exportInfo?.inClusterEndpoint`. `extraLines` es lo que
   cambia por plugin: Log y Traces, ninguna; Metrics, `OTEL_METRIC_EXPORT_INTERVAL=15000` (D12). Ninguno lleva
   `OTEL_RESOURCE_ATTRIBUTES` (D3; Log desde 0.3.2).
3. Traces y Log quitan su copia y su harness de `exportEndpoint` (los tests pasan a los commons).

### Back de metrics
4. **Suscripción (D1, D2).** `requirements.optionalProviders = ['otel']`. En `startChannel`, además de `metrics`:
   `this.otel = clusterInfo.getProvider?.('otel', this)`; si hay handle, se suscribe con
   `{ spaces: [{ name: 'metrics', signals: ['metrics'] }] }`. Sin handle, nada. `stopChannel` hace `unsubscribe`
   (🔴 invariante de `cleanup()`). `IMetricsClusterInfo` gana `getProvider?`.
5. **Almacén, fichero nuevo `src/back/otlpStore.ts`** (puro, sin Kubernetes ni WebSocket, para el harness):
   - `sourceOf(resource): IOtlpMetricSource`: `service` = `service.name` o `unknown_service`; `instance` =
     `service.instance.id`, si no `k8s.pod.name`, si no `host.name`; `namespace`/`pod`/`container` de los `k8s.*` si
     vienen (D3). **Nada se descarta** por faltar atributos.
   - `ingest(event, now)`: por cada métrica y punto, clava la serie en
     `<service>/<instance>/<nombre>/<atributos de punto ordenados>` y guarda **los dos últimos puntos** (D2) y la
     fuente.
   - Catálogo: `Map<nombre, { info: IOtlpMetricInfo, lastSeen }>`. El `kind` (D10) sale de `type` + `isMonotonic`:
     gauge y sum no monotónica → GAUGE; sum monotónica → COUNTER; histogram → HISTOGRAM; exponentialHistogram →
     EXPHISTOGRAM; summary y unknown → no entran.
   - `sweep(now)` (D8): borra series de más de 10 min y métricas del catálogo sin puntos en 10 min. Tope de 20.000
     series: las nuevas se ignoran y se avisa **una vez** (`logWarning`).
   - `sourceAssets(metricNames, aggregate, now): IMetricsAssets[]`: un asset por fuente con series vivas de alguna de
     esas métricas (por servicio con *aggregate*), con `assetName` de D10, `source` y un valor por métrica (ver 6).
6. **Valor de una fuente (D6, D7)**, en `otlpStore.ts`. El nombre de D5 se parte en `otlp:` + nombre + sufijo
   (`:avg`, `:rate`, `:p95` solo en histogramas). Para no sumar medias, cada serie aporta **componentes** y se
   divide al final, sobre todas las series de la fuente (o del servicio, con *aggregate*):
   - GAUGE: aporta su último valor (sum no monotónica delta: la suma de sus deltas desde que se vio). Se suma.
   - COUNTER: aporta su tasa (acumulado: (v₂−v₁)/(t₂−t₁), si v₂<v₁ → v₂/(t₂−start); delta: v/(time−start)). Se suma.
   - HISTOGRAM/EXPHISTOGRAM `:rate`: tasa de `count`, igual que un counter. Se suma.
   - `:avg`: aporta Δsum y Δcount (acumulado: diferencia de sus dos puntos; delta: el punto). Resultado
     ΣΔsum / ΣΔcount (0 si ΣΔcount = 0).
   - `:p95`: aporta Δbuckets con sus `explicitBounds`; se suman los de igual frontera (los de otras fronteras se
     descartan con un aviso una vez) y se interpola dentro del bucket que cruza el 95%. El último bucket (sin
     frontera superior) devuelve su frontera inferior.
   - Una serie caducada (2 × su intervalo, o 5 min con un punto) no aporta; una fuente sin series vivas no sale. Una
     serie con un solo punto no da tasa acumulada (aporta 0, no un valor inventado).
7. **Encaje en el ciclo.** `getAssetMetrics` y `getClusterMetrics` **se saltan** los nombres `otlp:`. Al final de
   `fillData`, tras `Cluster`: `responseMessage.assets.push(...otlpStore.sourceAssets(otlpNames, aggregate, now))`.
   No depende del `undefined` de cAdvisor: si cAdvisor aún no tiene dos lecturas, el mensaje sale solo con las fuentes
   OTLP. Las vistas (namespace, grupo, pod, contenedor) no tocan las fuentes (D3).
8. **Endpoint del catálogo (D4).** `endpoints: [{ name: 'otlpcatalog', methods: ['GET'], requiresAccessKey: true }]`.
   `endpointRequest('otlpcatalog', req, res, accessKey)` devuelve `IOtlpMetricInfo[]`: el catálogo entero, **sin
   recortar por los filtros de objetos** de la access key (§9 del PRD: como Log). Sin provider `otel`: `[]`.
9. **Settings (D11).** Como Log: al crear la instancia, `sendExportInfo` manda una respuesta START con
   `data: IMetricsExportInfo` (validado) con `inClusterEndpoint` de `inClusterEndpoint(coreApi)`, cacheado.
10. Temporizador de `sweep` cada 60 s, arrancado en `startChannel` y parado en `stopChannel`.

### Front de metrics
11. **riId y catálogo.** `MetricsData` gana `ri?: string`, `otlpCatalog?: IOtlpMetricInfo[]` y
    `exportInfo?: IMetricsExportInfo`. Al abrirse el Setup, si no hay `ri`, manda la petición RI por
    `channelObject.webSocket`; `processChannelMessage` guarda la respuesta en `ri`. Con `ri`, el Setup hace
    `GET ${clusterUrl}/${ri}/channel/metrics/otlpcatalog` con la `accessString` y guarda el catálogo. Fallo o vacío:
    la lista queda solo con cAdvisor, sin error.
    ⚠️ El Setup tiene que re-renderizar cuando llega `ri` (lo trae un mensaje de la pestaña, no del diálogo):
    comprobarlo en S3; si no, el Setup espera a `ri` con un sondeo corto (como `waitTabStarted` del core).
12. **Definiciones.** Función pura `otlpDefinitions(catalog): Map<string, MetricDefinition>` (fichero nuevo
    `src/front/otlpDefinitions.ts`): GAUGE y COUNTER → `otlp:<nombre>`; HISTOGRAM → `:avg`, `:rate`, `:p95`;
    EXPHISTOGRAM → `:avg`, `:rate`. `type` = `gauge` para todas (lo que dibuja el chart ya es el valor final), `help` =
    descripción + unidad (y `/s` en las tasas).
13. **Setup (RF2).** La lista es `metricsList` + `otlpDefinitions(catalog)`; las OTLP se ven como
    `OTLP · <nombre> (<sufijo>, <unidad>)`. El filtro de texto existente las encuentra igual.
14. **Tab (RF3).** `MetricsTabContent` busca la definición en `metricsList` y, si no está y empieza por `otlp:`, en
    `otlpDefinitions(otlpCatalog)`. Si una métrica elegida salió del catálogo (D8), la definición se genera del nombre
    (sin descripción) en vez de pintar *"Metrics definition not found"*.
15. **Filtros (D13).** En la barra de la pestaña, **Service / Namespace / Pod** sobre los assets con `source`:
    `HiddenValuesSelect` copiado de Log (`plugins/log/src/front/HiddenValuesSelect.tsx`; si un tercero lo pide, a
    `common-front`), y una función pura `passesSourceFilters(asset, hiddenServices, hiddenNamespaces, hiddenPods)`
    (fichero nuevo `src/front/sourceFilter.ts`) que deja pasar todo asset sin `source` (cAdvisor y `Cluster`). Se
    aplica al agrupar los mensajes, antes de dibujar. Deshabilitados mientras no haya fuentes OTLP.
16. **⋮ Settings y pantalla completa (D11).** Como Log: ⋮ a la derecha, `MetricsSettingsDialog` de solo lectura con
    las variables (`otlpExportVariables` con `OTEL_METRIC_EXPORT_INTERVAL`) y la nota, con **ancho fijo y el alto de
    su texto** (es de solo lectura, como el de Log 0.3.3); `ChannelAppBar` con drawer y versiones en pantalla
    completa. `LogChannel` como referencia para leer el `data` del START.

### Paquete
17. `package.json` de metrics: 0.2.0; commons a la última; `otel` sigue **sin** ir en `requiresExtension`
    (opcional). `watch.mjs`/`build.mjs` sustituidos por los del scaffolder (copia de los de traces), y
    `resolveJsonModule` en `tsconfig` para leer la versión.

## 3. Streams

| Stream | Qué | Ficheros | Hecho cuando |
|---|---|---|---|
| **S0** | Commons | `common-back/src/OtlpExport.ts`, `common-front/src/otlpExport.ts`, sus `index.ts`, tests movidos | harness de los commons en verde; publicados (`bbp` del common, con la cascada que toque) |
| **S1** | Almacén puro | `src/common/MetricsTypes.ts` (D10), nuevo `src/back/otlpStore.ts` | harness: kinds, fuentes (con y sin `k8s.*`, instancia por `service.instance.id` / pod / host), tasas acumulado/delta, reinicio, avg y p95 con varias series y fuentes, *aggregate* por servicio, caducidad, tope; con eventos **reales** del provider |
| **S2** | Back: suscripción, ciclo, endpoint, export info | `src/back/index.ts` | harness con provider falso: sin `otel` arranca igual; unsubscribe en stop; las fuentes salen al final del mensaje, también sin dos lecturas de cAdvisor; `getAssetMetrics`/`getClusterMetrics` ignoran `otlp:`; catálogo entero |
| **S3** | Front: catálogo, Setup, tab, filtros | `MetricsData.ts`, `MetricsChannel.ts`, nuevos `otlpDefinitions.ts`, `sourceFilter.ts`, `HiddenValuesSelect.tsx`, `MetricsSetup.tsx`, `MetricsTabContent.tsx` | build sin errores; el Setup lista las OTLP tras pedir el riId; harness de `otlpDefinitions` y `sourceFilter` |
| **S4** | Settings, pantalla completa, paquete | nuevo `MetricsSettingsDialog.tsx`, `MetricsTabContent.tsx`, `watch.mjs`, `build.mjs`, `package.json`, `tsconfig.json` | el diálogo muestra el endpoint del cluster |
| **S5** | Traces y Log a los commons | `plugins/traces/src/{back,front}`, `plugins/log/src/{back,front}`, sus tests | sus harness y e2e de Settings en verde; patch publicado de cada uno |
| **S6** | e2e | `e2e/tests/04-otlp.spec.ts` y siguientes, capturas | criterios de aceptación 1–7 del PRD |
| **S7** | Guía y web | `docs/0.6.31/guide/extensions/plugins/metrics.md` (sección OTLP), página del provider `otel`, changelog, `docs/plugins.html`, README | CL9 |

Orden: S0 → S1 → S2 → S3 → S4 → S6 → S7. S5 puede ir en cuanto S0 esté publicado, sin bloquear al resto.

**Concretado con el usuario el 2026-12-22 (PRD D14):**
- **Start dialog de metrics:** sin switches; la lista del Setup en dos pestañas con contador, *Kubernetes (cAdvisor)
  · n* y *OpenTelemetry · n* (enum local `EMetricsSetupTab`, validado), y el diálogo un 30 % más ancho. Va en S3
  (`MetricsSetup.tsx`); las pestañas sustituyen a los dos grupos tras el QA de S7.
- **Magnify:** el Log embebido arranca con `otlp: false` (`plugins/log/src/front/LogChannel.tsx`,
  `prepareExternalChannel`), en el patch de Log 0.3.4 de S5. El Metrics embebido no cambia.

## 4. Pruebas

- **Harness** (c8): `otlpStore.ts` al completo —donde está el riesgo: fuentes, tasas, reinicios, temporalidad, medias
  por componentes, percentil con fronteras distintas, *aggregate*, caducidad, tope— y el canal con un provider `otel`
  falso (como `plugins/log/tests/back.test.ts`). `otlpDefinitions.ts` y `sourceFilter.ts`, puros.
- **e2e contra dev** (sin contenedores de prueba): **exporta métricas OTLP falsas** a `/provider/otlp/v1/metrics`, una
  fuente **sin ningún atributo `k8s.*`** (como una VM) y otra con los de un pod de dev. Casos: el Setup las lista con
  su tipo y unidad; un gauge pinta su valor; un counter acumulado exportado dos veces pinta su tasa; un histograma
  pinta avg/rate/p95; la fuente sin `k8s.*` aparece; dos instancias de un servicio son dos series y una con
  *aggregate*; los filtros Service/Namespace/Pod quitan fuentes OTLP y no tocan los assets de cAdvisor; cAdvisor y
  OTLP en la misma pestaña; ⋮ Settings con el endpoint. Los valores se comprueban con el ⋮ del chart o el tooltip, no
  a ojo. Sin provider `otel` (criterio 1): en el harness, como en Log.
- **Integración real** (puntual, no versionada): una app con el SDK de métricas exportando contra dev cada 15 s.

## 5. Riesgos de implementación

- **Sumar medias:** `:avg` y `:p95` no se pueden sumar ya calculados; por eso `sourceAssets` agrega componentes de
  todas las series de la fuente (o del servicio) antes de dividir. Comprobarlo con *aggregate*, que es donde varias
  fuentes caen en una.
- **Snapshot:** el front sustituye el mensaje en modo snapshot; si una fuente fuera en un mensaje aparte, borraría los
  assets de cAdvisor. Van en el mismo (punto 7); el e2e lo cubre en los dos modos.
- **Nombres de asset:** una fuente `checkout` y un pod llamado `checkout` chocarían en el `Map` del front. El `assetName`
  de una fuente lleva el prefijo visual de D10 (`<servicio> · <instancia>`) y, si hace falta, `OTLP · ` delante:
  decidirlo en S3 viendo cómo queda la leyenda.
- **El Setup sin `ri`:** si el re-render no llega (punto 11), la lista sale sin OTLP la primera vez. Probarlo en el e2e
  con una pestaña recién creada.
- **Volumen:** todo `/v1/metrics` pasa por `ingest`. Mantenerlo O(puntos), sin copias de mapas; medirlo en el harness
  con un evento de varios miles de puntos.
- **Cambio en Traces y Log (S5):** tocar dos plugins publicados por un refactor. Va separado, con su propio patch, y
  sus e2e de Settings deciden.
