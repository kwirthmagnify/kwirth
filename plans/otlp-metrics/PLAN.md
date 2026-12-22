# Métricas OTLP en el canal Metrics — PLAN

> **Estado:** 📝 **escrito el 2026-12-22, sin empezar.**
>
> Cuelga de [PRD.md](PRD.md) (decisiones D1–D12, tipos de D10 **validados el 2026-12-22**). Aquí solo el cómo: estado
> verificado del código, cambios por fichero, streams y pruebas.
> Versiones objetivo: `plugin/metrics@0.2.0` (funcionalidad nueva); `kwirth-common-back` y `kwirth-common-front`,
> versión siguiente (D11); `plugin/traces@0.1.3` y `plugin/log@0.3.1` (patch: pasan a usar los commons). El provider
> `otel` (0.4.0) **no cambia**.

## 1. Estado verificado del código (2026-12-22)

**Provider `otel`** (`providers/otel/src/index.ts`)
- Entrega a cada suscriptor `{ last: { event: { space, type: 'metrics', data: IOtelMetricEvent } } }`.
  `IOtelMetricEvent { resource, scope, metrics[] }`, cada métrica `{ name, description?, unit?, type, isMonotonic?,
  aggregationTemporality?, dataPoints[] }` y cada punto `{ startTime?, time?, attributes, value?, count?, sum?,
  bucketCounts?, explicitBounds? }`. `resource` es un mapa plano (lo mismo que ya lee Log).
- ⚠️ A comprobar en S1 con eventos reales: los tiempos (`time`, `startTime`) llegan en nanos como string, y el valor de
  `aggregationTemporality` (1 = DELTA, 2 = CUMULATIVE en OTLP).

**Plugin `metrics`** (0.1.4)
- **back** (`src/back/index.ts`, 867 líneas): `requirements = { storage:false, providers:['metrics'] }`, sin
  `optionalProviders`, `endpoints: []`. `startChannel` → `addSubscriber('metrics', this, {})`; `stopChannel` →
  `removeSubscriber`. `processProviderEvent` guarda las 100 últimas `IMetricsCluster`.
  `getAssetMetrics(instanceConfig, assets, usePrev)` recorre `metrics: string[]`: por cada métrica, suma
  `extractContainerMetrics` de cada asset (en vistas que no son CONTAINER, deduplica por pod y suma sus contenedores)
  y después post-procesa los `kwirth_container_*` con un `switch`. **Devuelve `undefined` si hay menos de dos
  lecturas de cAdvisor**: el envío entero depende de que el provider `metrics` haya leído dos veces.
  El reparto por vista (NAMESPACE, GROUP con la heurística replicaset → deployment, POD, CONTAINER; *aggregate* o
  por asset) está en `sendMetricsDataInstance` (líneas ~700–770), que llama a `getAssetMetrics` con el grupo de
  assets que toca. `clusterInfo` ya es un tipo estructural (`IMetricsClusterInfo`).
- **front**: `MetricsSetup.tsx` lista `channelObject.metricsList` (el del core, `Map<string, MetricDefinition>`);
  `MetricsTabContent.tsx` busca cada métrica recibida en ese mismo `metricsList` y, si no está, pinta *"Metrics
  definition not found"* (líneas 127 y 160). `requirements.webSocket: true`, así que el socket de la pestaña está en
  `channelObject.webSocket` **antes** del Start (el core lo abre al crear la pestaña).
- `watch.mjs`/`build.mjs` **viejos**: les falta el mapa de `react-dom`, `common-front/icons`, las codemirror y el
  `publisher` en el nombre (el mismo problema que tenía Log). Dependencias de commons atrasadas (`common ^0.5.76`,
  `common-back ^0.6.18`, `common-front ^0.5.75`).
- Harness: `tests/back/metrics.test.ts`, `tests/front/channel.test.ts`. e2e: 12 casos en 4 specs + capturas.

**Cómo llega el front al back sin instancia (D4).** Los endpoints de canal se montan en
`<rootPath>/<riId>/channel/<id>/<endpoint>`, con `riId` **nuevo en cada arranque**, y el front no lo conoce antes del
Start. Pero el core ya responde a la acción `EInstanceMessageAction.RI` por el socket **sin instancia**
(`processClientMessage`, antes de mirar canales); excubitor, fileman y spectrum ya lo usan. Así que el catálogo va por
un endpoint de canal normal, con access key, y el front pide antes el `riId` por el socket. Uso puntual dentro del
mismo arranque: no se persiste (🔴 sin riId en URLs persistidas).

## 2. Diseño

### Commons (D11)
1. **`kwirth-common-back`**, fichero nuevo `OtlpExport.ts`: `inClusterEndpoint(coreApi)` y sus piezas puras
   (`selects`, `portToListener`, `endpointFrom`), movidas tal cual desde `plugins/traces/src/back/exportEndpoint.ts`
   (la copia de Log es idéntica). Ya depende de `@kubernetes/client-node`. Exportado desde `index.ts`.
2. **`kwirth-common-front`**, fichero nuevo `otlpExport.ts`: `otlpExportEndpoint(inClusterEndpoint, clusterUrl)`,
   `otlpExportVariables(inClusterEndpoint, clusterUrl, extraLines: string[])` y
   `otlpExportNote(inClusterEndpoint, signal: string)`. Reciben el endpoint como `string | undefined`, **no un tipo
   nuevo**: cada plugin sigue con su `I…ExportInfo` y le pasa `exportInfo?.inClusterEndpoint`. `extraLines` es lo que
   cambia por plugin (Log y Metrics: `OTEL_RESOURCE_ATTRIBUTES` con los `k8s.*`; Metrics además
   `OTEL_METRIC_EXPORT_INTERVAL=15000`).
3. Traces y Log quitan su copia y su harness de `exportEndpoint` (los tests pasan a los commons).

### Back de metrics
4. **Suscripción (D1, D2).** `requirements.optionalProviders = ['otel']`. En `startChannel`, además de `metrics`:
   `this.otel = clusterInfo.getProvider?.('otel', this)`; si hay handle, se suscribe con
   `{ spaces: [{ name: 'metrics', signals: ['metrics'] }] }`. Sin handle, nada. `stopChannel` hace `unsubscribe`
   (🔴 invariante de `cleanup()`). `IMetricsClusterInfo` gana `getProvider?` y `coreApi` ya está.
5. **Almacén, fichero nuevo `src/back/otlpStore.ts`** (puro, sin Kubernetes ni WebSocket, para el harness):
   - `ingest(event, now)`: por cada métrica y punto, saca `ns/pod/container` del resource (D3; sin `ns` o `pod` →
     fuera), clava la serie en `ns/pod/container/<nombre>/<atributos ordenados>` y guarda **los dos últimos puntos**
     (D2). `container` vacío si no viene.
   - Catálogo: `Map<nombre, { info: IOtlpMetricInfo, lastSeen, namespaces: Set<string> }>`. El `kind` (D10) sale de
     `type` + `isMonotonic`: gauge y sum no monotónica → GAUGE; sum monotónica → COUNTER; histogram → HISTOGRAM;
     exponentialHistogram → EXPHISTOGRAM; summary y unknown → no entran.
   - `sweep(now)` (D8): borra series de más de 10 min y métricas del catálogo sin puntos en 10 min. Tope de 20.000
     series: las nuevas se ignoran y se avisa **una vez** (`logWarning`).
   - `valueFor(metricName, assets, view, now)`: el valor de un grupo de assets (ver 6).
6. **Valor de un grupo (D6, D7)**, en `otlpStore.ts`. El nombre de D5 se parte en `otlp:` + nombre + sufijo
   (`:avg`, `:rate`, `:p95` solo en histogramas). Para no sumar medias, cada serie aporta **componentes** y se
   divide al final:
   - GAUGE: aporta su último valor (sum no monotónica delta: la suma de sus deltas desde que se vio). Se suma.
   - COUNTER: aporta su tasa (acumulado: (v₂−v₁)/(t₂−t₁), si v₂<v₁ → v₂/(t₂−start); delta: v/(time−start)). Se suma.
   - HISTOGRAM/EXPHISTOGRAM `:rate`: tasa de `count`, igual que un counter. Se suma.
   - `:avg`: aporta Δsum y Δcount (acumulado: diferencia de sus dos puntos; delta: el punto). Resultado
     ΣΔsum / ΣΔcount (0 si ΣΔcount = 0).
   - `:p95`: aporta Δbuckets con sus `explicitBounds`; se suman los de igual frontera (los de otras fronteras se
     descartan con un aviso una vez) y se interpola dentro del bucket que cruza el 95%. El último bucket (sin
     frontera superior) devuelve su frontera inferior.
   - Una serie caducada (2 × su intervalo, o 5 min con un punto) no aporta. Una serie con un solo punto no da tasa
     acumulada (aporta 0, no un valor inventado).
   - Qué series casan con un asset: vista CONTAINER, `ns/pod/container` exacto (y las series sin contenedor de ese
     pod, al **primer contenedor** del pod, D3); las demás vistas, todas las series de `ns/pod`.
7. **Encaje en `getAssetMetrics`.** Al recorrer `metrics`, un nombre con `otlp:` va a `otlpStore.valueFor(...)` con
   los assets de esa llamada y se salta el resto del bucle (ni `sourceMetricName`, ni el `switch`, ni `usePrev`). El
   `undefined` por menos de dos lecturas de cAdvisor se mantiene (con `metrics` obligatorio, se tarda un ciclo).
8. **Endpoint del catálogo (D4).** `endpoints: [{ name: 'otlpcatalog', methods: ['GET'], requiresAccessKey: true }]`.
   `endpointRequest('otlpcatalog', req, res, accessKey)` devuelve `IOtlpMetricInfo[]`, **solo de las métricas vistas
   en namespaces que la access key alcanza** (🔴 la autorización es del canal: con `parseResources` de
   `kwirth-common`; `''`/`*` = todos). Sin provider `otel`: `[]`.
9. **Settings (D11).** Como Log: al crear la instancia, `sendExportInfo` manda una respuesta START con
   `data: IMetricsExportInfo` (`inClusterEndpoint` de `inClusterEndpoint(coreApi)`, cacheado). ⚠️ **Tipo nuevo:**
   `IMetricsExportInfo { inClusterEndpoint?: string }`, gemelo de `ILogExportInfo` y `ITracesExportInfo` — **a
   validar** (alternativa: mandar el string a pelo, sin tipo).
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
15. **⋮ Settings y pantalla completa (D11).** Como Log: ⋮ a la derecha, `MetricsSettingsDialog` de solo lectura con
    las variables (`otlpExportVariables` con las líneas extra) y la nota; `ChannelAppBar` con drawer y versiones en
    pantalla completa. `LogChannel` como referencia para leer el `data` del START.

### Paquete
16. `package.json` de metrics: 0.2.0; commons a la última; `otel` sigue **sin** ir en `requiresExtension`
    (opcional). `watch.mjs`/`build.mjs` sustituidos por los del scaffolder (copia de los de traces), y
    `resolveJsonModule` en `tsconfig` para leer la versión.

## 3. Streams

| Stream | Qué | Ficheros | Hecho cuando |
|---|---|---|---|
| **S0** | Commons | `common-back/src/OtlpExport.ts`, `common-front/src/otlpExport.ts`, sus `index.ts`, tests movidos | harness de los commons en verde; publicados (`bbpm` del common, con la cascada que toque) |
| **S1** | Almacén puro | `src/common/MetricsTypes.ts` (D10), nuevo `src/back/otlpStore.ts` | harness: kinds, reparto k8s, tasas acumulado/delta, reinicio, avg y p95 con varios contenedores, caducidad, tope; con eventos **reales** del provider |
| **S2** | Back: suscripción, endpoint, export info | `src/back/index.ts` | harness con provider falso: sin `otel` arranca igual; unsubscribe en stop; `otlp:` en `getAssetMetrics`; catálogo filtrado por la access key |
| **S3** | Front: catálogo, Setup, tab | `MetricsData.ts`, `MetricsChannel.ts`, nuevo `otlpDefinitions.ts`, `MetricsSetup.tsx`, `MetricsTabContent.tsx` | build sin errores; el Setup lista las OTLP tras pedir el riId |
| **S4** | Settings, pantalla completa, paquete | nuevo `MetricsSettingsDialog.tsx`, `MetricsTabContent.tsx`, `watch.mjs`, `build.mjs`, `package.json`, `tsconfig.json` | el diálogo muestra el endpoint del cluster |
| **S5** | Traces y Log a los commons | `plugins/traces/src/{back,front}`, `plugins/log/src/{back,front}`, sus tests | sus harness y e2e de Settings en verde; patch publicado de cada uno |
| **S6** | e2e | `e2e/tests/04-otlp.spec.ts` y siguientes, capturas | criterios de aceptación 1–7 del PRD |
| **S7** | Guía y web | `docs/0.6.31/guide/extensions/plugins/metrics.md` (sección OTLP), página del provider `otel`, changelog, `docs/plugins.html`, README | CL9 |

Orden: S0 → S1 → S2 → S3 → S4 → S6 → S7. S5 puede ir en cuanto S0 esté publicado, sin bloquear al resto.

## 4. Pruebas

- **Harness** (c8): `otlpStore.ts` al completo — es donde está el riesgo (tasas, reinicios, temporalidad, medias por
  componentes, percentil con fronteras distintas, caducidad, tope) — y el canal con un provider `otel` falso (como
  `plugins/log/tests/back.test.ts`). `otlpDefinitions.ts` también puro.
- **e2e contra dev** (sin contenedores de prueba): elige un pod estable de dev y **exporta métricas OTLP falsas con
  los atributos de ese pod** a `/provider/otlp/v1/metrics`. Casos: el Setup las lista con su tipo y unidad; un gauge
  pinta su valor; un counter acumulado exportado dos veces pinta su tasa; un histograma pinta avg/rate/p95; una
  métrica de otro pod no suma; cAdvisor y OTLP en la misma pestaña; ⋮ Settings con el endpoint. Los valores se
  comprueban con el ⋮ del chart o el tooltip, no a ojo. Sin provider `otel` (criterio 1): en el harness, como en Log.
- **Integración real** (puntual, no versionada): una app con el SDK de métricas exportando contra dev cada 15 s.

## 5. Riesgos de implementación

- **Sumar medias:** el `switch` de `getAssetMetrics` suma valores ya calculados por asset. Para `:avg` y `:p95` eso es
  incorrecto: por eso `valueFor` recibe **todos los assets de la llamada** y agrega componentes antes de dividir.
  Comprobarlo con *aggregate* activado, que es donde varios pods caen en una sola llamada.
- **El Setup sin `ri`:** si el re-render no llega (punto 11), la lista sale sin OTLP la primera vez. Probarlo en el e2e
  con una pestaña recién creada.
- **Volumen:** todo `/v1/metrics` pasa por `ingest`. Mantenerlo O(puntos), sin copias de mapas; medirlo en el harness
  con un evento de varios miles de puntos.
- **Cambio en Traces y Log (S5):** tocar dos plugins publicados por un refactor. Va separado, con su propio patch, y
  sus e2e de Settings deciden.
