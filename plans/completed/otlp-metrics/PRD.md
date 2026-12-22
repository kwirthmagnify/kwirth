# Métricas OTLP en el canal Metrics — las métricas que las aplicaciones exportan, junto a las de cAdvisor

> **Estado:** ✅ **CERRADO el 2026-12-22** (`plugin/metrics@0.2.0`); D13 y D14 rehechas en el QA, backlog en §11.
> ✅ **decisiones D1–D12 y tipos de D10 validados el 2026-12-22**. **D3 reescrita y validada el mismo
> día** (OTLP no es Kubernetes, como D15 de `otlp-logs`), y con ella D6, D8 y D10 ajustadas; `IMetricsExportInfo`
> validado; `IOtlpMetricSource` y el campo `IMetricsAssets.source` (D10, para D13), validados también el 2026-12-22.
> Implementación: [PLAN.md](PLAN.md).
> Viene del backlog de `plans/completed/otlp-logs/PRD.md` (fase anunciada en `plans/completed/trace-viewer/PRD.md` §11).

## 1. Resumen ejecutivo

El canal **metrics** dibuja hoy lo que mide Kubernetes: CPU, memoria, red y disco de cada contenedor, leídos de
cAdvisor/kubelet por el provider `metrics`. Una aplicación instrumentada con OpenTelemetry puede además **exportar sus
propias métricas por OTLP** al provider `otel` (`/v1/metrics`): peticiones por segundo, latencias, colas, conexiones,
pedidos… Esta fase hace que el canal metrics **también pueda dibujarlas**, en la misma pestaña que las de cAdvisor.

Las métricas OTLP **no son de Kubernetes**: llegan de un pod, de un Node.js en una VM Linux o de cualquier sitio que
exporte a este Kwirth. Se dibujan por **fuente** (el servicio que las emite y, si hay varias, cada instancia), no por
los objetos del resource selector, que siguen siendo los de cAdvisor.

**Criterio de éxito:** con una aplicación que exporta métricas OTLP —en el cluster o fuera de él—, en el Setup de una
pestaña metrics aparecen sus métricas; al elegir, por ejemplo, su contador de peticiones y su histograma de latencia,
se ven en vivo las peticiones por segundo y la latencia media de cada instancia del servicio, en la misma pestaña que
la CPU de los pods elegidos.

## 2. El problema

- Lo que una aplicación exporta por `/v1/metrics` no lo ve nadie: el provider lo recibe y lo tira.
- cAdvisor sabe cuánto consume un contenedor, no **qué hace**: un pod al 80% de CPU puede estar sirviendo 2.000
  peticiones por segundo o atascado en una sola. Las métricas de la aplicación son las que lo dicen.
- Y cAdvisor no ve nada fuera del cluster: un servicio en una VM no tiene ninguna métrica en Kwirth.
- Ver consumo y trabajo juntos hoy obliga a montar Prometheus y Grafana.

## 3. Personas

- **SRE / desarrollador** que ya mira un namespace o un deployment en el canal metrics y tiene la aplicación
  instrumentada (Java agent, .NET, Python, Node, Go), que ya publica sus métricas HTTP, de runtime y de negocio.
- **Quien tiene servicios fuera del cluster** (VMs, máquinas de un CPD) y quiere verlos en el mismo sitio.
- **Quien ya usa Traces y los logs OTLP de Log**: la misma exportación, la tercera señal.

## 4. Objetivos y no-objetivos

**Objetivos**
- Ingerir en el canal metrics la señal `metrics` del provider `otel`, en vivo, **venga de donde venga** (D3).
- Dibujar cada métrica OTLP con una serie por fuente (servicio / instancia), con *aggregate*, *merge*, *stack* y los
  tipos de chart que ya tiene el canal.
- Que el usuario elija las métricas OTLP en el mismo Setup que las de cAdvisor, sabiendo cuáles son de cada origen.
- Filtrar las fuentes OTLP de la pestaña por servicio y, cuando las traen, por sus atributos de Kubernetes (D13).
- Convertir cada tipo de métrica OTLP en algo que se pueda dibujar: un valor, una tasa por segundo, una media.
- Que **metrics siga igual sin el provider `otel`**: es opcional.

**No-objetivos (esta fase)**
- Histórico: nada se guarda; un chart empieza a llenarse cuando la pestaña arranca (como hoy con cAdvisor).
- Separar una métrica por los atributos de sus puntos (una serie por `http.route` o por código de estado): en esta
  fase se suman (D6). Va al backlog.
- Percentiles de los histogramas exponenciales y los `summary` (el provider no los entrega, ver §6).
- Alertas sobre métricas OTLP (es cosa del plugin Alert).
- Una pestaña **solo OTLP** sin elegir nada en el resource selector: el core rechaza un START sin recursos (backlog de
  `otlp-logs`, mismo arreglo).

## 5. Conceptos

- **Métrica OTLP:** un nombre (`http.server.request.duration`), una unidad (`s`), una descripción y un **tipo**, con
  **puntos** (`dataPoints`); cada punto lleva sus atributos (`http.route=/checkout`) y su tiempo. Todo bajo un
  `resource` (quién la emite).
- **Tipos** (los del modelo de datos de OpenTelemetry):
  - **Gauge**: un valor instantáneo (temperatura, tamaño de una cola).
  - **Sum monotónica** (*counter*): un total que solo crece (peticiones servidas). Lo útil es su **tasa**.
  - **Sum no monotónica** (*up-down counter*): un total que sube y baja (conexiones abiertas). Se lee como un gauge.
  - **Histograma**: cuenta, suma y buckets de una distribución (latencias). Lo útil es la **media**, la **tasa** de
    observaciones y los **percentiles**.
  - **Histograma exponencial** y **summary**: variantes que el provider hoy no entrega completas (§6).
- **Temporalidad:** una sum o un histograma llega **acumulado** (el total desde que arrancó la aplicación; lo normal en
  Java, .NET, Python y Node) o en **delta** (lo de este intervalo). Una tasa se calcula distinto en cada caso.
- **Fuente:** quién emite una métrica, sacado del `resource`: su **servicio** (`service.name`) y su **instancia**
  (`service.instance.id`; si no viene, `k8s.pod.name`; si no, `host.name`). Dos réplicas de un servicio son dos
  fuentes; una VM es una fuente.
- **Serie:** una métrica de una fuente con un juego de atributos de punto concreto. Una fuente con un histograma por
  ruta HTTP y código de estado tiene decenas de series de esa métrica.
- **Asset:** como hoy en el canal, cada namespace, controlador, pod o contenedor de cAdvisor que se dibuja como una
  serie del chart. Una fuente OTLP viaja como un asset más, con solo sus métricas `otlp:` (D3).

## 6. Cómo encaja con lo que hay

- **Provider `otel`** (0.4.0): decodifica `/v1/metrics` (JSON y protobuf) y entrega `IOtelMetricEvent`:
  `{ signal:'metric', resource, scope, metrics:[{ name, description, unit, type, isMonotonic,
  aggregationTemporality, dataPoints:[{ startTime, time, attributes, value | count, sum, bucketCounts,
  explicitBounds }] }] }`. Gauge, sum e histograma llegan completos. **Dos huecos:** el histograma exponencial llega
  sin sus buckets (solo `count` y `sum`), y el `summary` llega **sin nada** (se normaliza como un número y no tiene
  `asDouble`). Esta fase **no cambia el provider** (D9).
- **Canal `metrics`** (back): se suscribe al provider `metrics` al arrancar el canal (`startChannel`, no por pestaña),
  guarda las últimas 100 lecturas y, cada `interval` segundos de cada pestaña, calcula un valor por asset y métrica
  (sumando los contenedores del asset) y lo manda en **un mensaje por ciclo**. Se añade una segunda fuente, `otel`.
- **Canal `metrics`** (front): la lista de métricas del Setup **no es del plugin**: es `channelObject.metricsList`, que
  el front del core carga una vez por cluster del provider `metrics` (`MetricDefinition`: `metric`, `type`, `help`).
  Las métricas OTLP no están ahí ni pueden estar (cambian según lo que se exporte): el plugin tiene que servirlas él
  (D4). La pestaña ya dibuja assets que llevan solo algunas métricas (la serie `Cluster`), que es lo que permite que
  las fuentes OTLP viajen como assets.
- Patrón ya probado: Log (`otlp-logs`), con `optionalProviders`, D15 (OTLP no es Kubernetes), los filtros de su barra y
  el ⋮ con Settings.

## 7. Requisitos funcionales

- **RF1.** Si el provider `otel` está instalado, el canal metrics se suscribe a su señal `metrics`; si no, todo
  funciona como hoy, sin error ni aviso.
- **RF2.** El Setup lista las métricas OTLP recibidas, distinguibles de las de cAdvisor, con su tipo, unidad y
  descripción (D4, D5).
- **RF3.** Una métrica OTLP elegida se dibuja como cualquier otra: un chart, una serie por fuente, con *aggregate*,
  *merge*, *stack*, los tipos de chart y el ⋮ de cada chart.
- **RF4.** El valor de cada fuente suma todas las series de sus puntos (D6); con *aggregate*, una serie por servicio.
- **RF5.** Cada tipo se convierte según D7: gauge y up-down counter, su valor; counter, tasa por segundo;
  histograma, media, tasa y percentil.
- **RF6.** Una fuente que deja de exportar deja de dibujarse (D8).
- **RF7.** Pausa, intervalo, modo snapshot/stream y profundidad funcionan igual con las métricas OTLP.
- **RF8.** Un ⋮ con **Settings** muestra, de solo lectura, cómo exportar las métricas a este Kwirth (D11).
- **RF9.** La barra de la pestaña filtra las fuentes OTLP por servicio, namespace y pod (D13).

## 8. Decisiones

- **D1. Vive en el plugin metrics**, no en uno nuevo: el valor está en ver consumo y trabajo en el mismo sitio.
  `otel` va en `requirements.optionalProviders`; `metrics` sigue siendo obligatorio.
- **D2. Suscripción permanente, en `startChannel`.** El canal se suscribe a `otel` al arrancar, como ya hace con
  `metrics`, no por pestaña: el Setup necesita conocer las métricas **antes** de que exista ninguna pestaña, y un
  counter necesita dos puntos para dar una tasa. El back guarda en memoria, por serie, **los dos últimos puntos**
  (nada más), y el catálogo de métricas vistas. Coste: todo lo que se exporte pasa por el back aunque nadie lo mire.
- **D3. OTLP no es Kubernetes** (reescrita y validada el 2026-12-22; como D15 de `otlp-logs`). **Toda** métrica OTLP
  que entrega el provider entra, venga de un pod, de una VM o de donde sea; ninguna se descarta por faltarle atributos
  `k8s.*`, ni se valida contra los objetos seleccionados.
  - La serie se identifica por **fuente** (servicio + instancia, §5) + nombre de la métrica + atributos del punto.
    Sin `service.name`, el servicio es `unknown_service` (lo que ponen los SDK por defecto).
  - Los `k8s.*` del resource, si vienen, son **etiquetas** de la fuente (namespace, pod, contenedor) para filtrar
    (D13); no deciden si la métrica entra.
  - Las métricas OTLP **no cuelgan de los objetos del selector** (una VM no está en él): cada fuente viaja en el
    mensaje del ciclo como un asset más, con solo sus valores `otlp:`. Las de cAdvisor siguen como hoy, por objeto
    seleccionado y con sus vistas.
- **D4. Catálogo en el back del plugin**, servido por un endpoint del canal (`GET .../channel/metrics/otlpcatalog`,
  con access key): la lista de métricas OTLP vistas, con su tipo, unidad y descripción. El Setup lo pide al abrirse y
  lo junta con `metricsList`. Una métrica entra en el catálogo con su primer punto y sale cuando lleva **10 minutos**
  sin llegar (D8). Como en Log, los filtros de objetos de la access key **no** recortan el catálogo ni las fuentes
  (§9).
- **D5. Nombres con prefijo `otlp:`** en `IMetricsInstanceConfig.metrics` (que no cambia: sigue siendo `string[]`):
  `otlp:<nombre>` para gauge, up-down counter y counter, y `otlp:<nombre>:avg`, `otlp:<nombre>:rate` y
  `otlp:<nombre>:p95` para un histograma. El prefijo evita choques con los nombres de cAdvisor y le dice al back de
  qué fuente leer. En el Setup se ven como `OTLP · http.server.request.duration (avg, s)`.
- **D6. Los atributos de los puntos se suman por fuente.** Todas las series de una métrica en una fuente dan un valor
  (las peticiones de todas las rutas). Con *aggregate*, las fuentes de un mismo servicio se suman en una serie por
  servicio. Separar por un atributo de punto es lo siguiente que se pedirá, pero multiplica las series de un chart y
  su configuración: backlog.
- **D7. Conversión por tipo:**

  | Tipo | Se dibuja | Acumulado | Delta |
  |---|---|---|---|
  | Gauge | el valor | — | — |
  | Sum no monotónica | el valor | el valor | la suma de los deltas desde el arranque de la pestaña |
  | Sum monotónica (counter) | tasa por segundo | (v₂−v₁)/(t₂−t₁) entre sus dos últimos puntos; si baja (reinicio), v₂/(t₂−start) | valor/(time−start) |
  | Histograma: `avg` | sum/count del último intervalo | (sum₂−sum₁)/(count₂−count₁) | sum/count |
  | Histograma: `rate` | observaciones por segundo | (count₂−count₁)/(t₂−t₁) | count/(time−start) |
  | Histograma: `p95` | percentil 95 del último intervalo | por la diferencia de buckets, interpolando dentro del bucket | por sus buckets |
  | Histograma exponencial | solo `avg` y `rate` | (el provider no entrega sus buckets) | |
  | Summary | no se ofrece | (el provider no entrega nada) | |

  Las tasas se calculan con los **tiempos de los puntos**, no con el intervalo de la pestaña: un exportador que manda
  cada 60 s y una pestaña que pinta cada 15 s dan la misma tasa, que cambia cada 60 s.
- **D8. Caducidad.** Una serie sin puntos nuevos en **2 × su intervalo de exportación** (medido entre sus dos
  últimos puntos; 5 minutos si solo hay uno) deja de sumar, y una fuente sin series vivas deja de enviarse: una
  instancia que se fue no se queda congelada en el chart. A los **10 minutos** se borra de memoria. Tope de **20.000
  series** en memoria: pasado, las nuevas se ignoran y se avisa una vez en el log del back.
- **D9. El provider no cambia.** Los huecos del histograma exponencial y del `summary` se apuntan al backlog del
  provider; esta fase ofrece lo que llega completo.
- **D10. Tipos** (en `plugins/metrics/src/common/MetricsTypes.ts`):
  ```ts
  // How an OTLP metric is drawn (D7); from its OTLP type and, for a sum, isMonotonic
  export enum EOtlpMetricKind {
      GAUGE = 'gauge',           // gauge, and non-monotonic sum: its value
      COUNTER = 'counter',       // monotonic sum: a rate per second
      HISTOGRAM = 'histogram',   // explicit-bucket histogram: avg, rate, p95
      EXPHISTOGRAM = 'exphistogram'  // exponential histogram: avg, rate (no buckets from the provider)
  }

  // One OTLP metric the back has seen (D4): what the Setup lists
  export interface IOtlpMetricInfo {
      name: string               // as exported: 'http.server.request.duration'
      kind: EOtlpMetricKind
      unit?: string
      description?: string
  }

  // What the Settings dialog needs (D11), sent in a START response when the instance is created
  export interface IMetricsExportInfo {
      inClusterEndpoint?: string // this Kwirth's address inside its cluster; absent when it does not run as a pod
  }

  // Who emits an OTLP asset (D3, D13): the tab's filters read it
  export interface IOtlpMetricSource {
      service: string            // service.name; 'unknown_service' when absent
      instance?: string          // service.instance.id, else k8s.pod.name, else host.name
      namespace?: string         // k8s.namespace.name, when the resource carries it
      pod?: string               // k8s.pod.name
      container?: string         // k8s.container.name
  }
  ```
  Y un campo nuevo, opcional, en el que ya existe: `IMetricsAssets.source?: IOtlpMetricSource` (validado): presente
  solo en los assets que son fuentes OTLP. El `assetName` de una fuente es
  `<servicio>` o `<servicio> · <instancia>` (solo `<servicio>` con *aggregate*).
  El endpoint de D4 devuelve `IOtlpMetricInfo[]`. Para el front, cada nombre de D5 se convierte en un
  `MetricDefinition` de los que ya usa el chart (`metric`, `type`, `help` con la descripción y la unidad).
- **D11. ⋮ con Settings y pantalla completa, como Traces y Log**, con las variables de exportación
  (`OTEL_METRIC_EXPORT_INTERVAL` incluida, D12; **sin** `OTEL_RESOURCE_ATTRIBUTES`, como Log desde 0.3.2) y la dirección
  dentro del cluster calculada en el back (`IMetricsExportInfo`). El cálculo (`exportEndpoint`/`exportInfo`) ya está
  copiado en Traces y Log: con un tercer consumidor **se mueve a `kwirth-common-back` y `kwirth-common-front`**, y Log y
  Traces pasan a usarlo en su próxima versión (patch).
- **D12. Intervalo de exportación.** Los SDK exportan cada **60 s** por defecto: con eso un chart que pinta cada 15 s
  repite el valor cuatro veces. La guía y Settings recomiendan `OTEL_METRIC_EXPORT_INTERVAL=15000` (lo que pinta
  por defecto el canal).
- **D13. La barra de la pestaña, como en Log** (rehecha en el QA del 2026-12-22): **Source** (Kubernetes /
  OpenTelemetry, `EMetricsSource`), **Namespace → Controller → Pod** en cascada sobre las series de **cAdvisor** (cada
  asset lleva su objeto en `IMetricsAssets.kube?: IMetricsKubeAsset`, hasta donde llega la vista; con *aggregate* no lo
  lleva y los filtros se deshabilitan; `Cluster` nunca se oculta; el controller como en Log, `Deployment/shop`) y
  **Service** sobre las fuentes **OTLP**. Tipos validados por el usuario el 2026-12-22. Multi-selects que guardan los
  valores desmarcados (un valor nuevo sale marcado); estado local de la pestaña, no se guarda. **Descartado:**
  Namespace y Pod sobre las fuentes OTLP, sacados de sus `k8s.*` (la primera versión): OTLP no es Kubernetes (D3) —un
  JBoss en una VM no tiene namespace ni pod— y los pods ya se miden con cAdvisor. `IOtlpMetricSource` pierde
  `namespace`, `pod` y `container`.
- **D14. Start dialog sin switches; Magnify, solo Kubernetes** (decidido por el usuario el 2026-12-22).
  - El Setup **no** lleva *Include Kubernetes / OpenTelemetry metrics* como Log (D16 de `otlp-logs`): cada métrica ya
    dice de dónde viene. La lista se parte en **dos pestañas**, *Kubernetes (cAdvisor) · n* y *OpenTelemetry · n*,
    cada una con cuántas métricas pasan el filtro; elegir basta, y un grupo sin métricas elegidas no se dibuja. El
    diálogo es un 30 % más ancho. (En el QA del 2026-12-22 el usuario descartó la primera versión, una lista con dos
    cabeceras: no se distinguían de los elementos, y no se sabía si había métricas OTLP sin hacer scroll hasta el
    final.)
  - **Log embebido en Magnify** arranca con `otlp: false`: Magnify trata objetos de Kubernetes y, desde D15 de
    `otlp-logs`, las líneas OTLP no son de ningún contenedor (hoy se mezclan las de todas las aplicaciones). Patch de
    Log 0.3.4, con S5.
  - **Metrics embebido en Magnify** no cambia: sigue con las 6 de cAdvisor.

## 9. Lo que hay que decir en voz alta

- **Autorización.** Como en Log (D15 de `otlp-logs`): los filtros de objetos de la access key no limitan las métricas
  OTLP. Quien puede arrancar una pestaña metrics ve las métricas de todo lo que exporte a este Kwirth. La guía de admin
  lo dice.
- **Cardinalidad.** Una aplicación con un histograma por ruta, método y código de estado exporta cientos de series.
  Todas pasan por el back (D2) aunque se sumen (D6). El tope de D8 protege la memoria, no la CPU.
- **Muchas fuentes, muchos charts.** Sin *merge*, cada fuente tiene su fila de charts; un servicio con 20 réplicas son
  20 filas. *merge*, *aggregate* (una serie por servicio) y el filtro de Service lo resuelven.
- **Los charts de OTLP van a saltos** si el exportador manda menos a menudo que lo que pinta la pestaña (D12).
- **La primera tasa tarda dos exportaciones** en salir (hacen falta dos puntos), salvo que el back ya los tuviera
  porque la suscripción es permanente (D2): en la práctica sale al momento si la aplicación ya llevaba un rato
  exportando.
- **Sumar no siempre tiene sentido.** Sumar un gauge de temperatura de varias rutas o instancias da un número sin
  significado; para colas, conexiones o memoria sí lo tiene. *merge* sigue dejando ver cada fuente por separado.
- **Unidades:** no se convierten. Una latencia en segundos se dibuja en segundos (0,035), no en milisegundos.
- **Hay que elegir algo en el selector** para arrancar la pestaña, aunque solo se quieran métricas OTLP (§4).

## 10. Criterios de aceptación

1. Sin provider `otel`, el canal metrics se comporta exactamente como hoy (e2e existente en verde).
2. Con una aplicación que exporta métricas OTLP, el Setup lista sus métricas, marcadas como OTLP, con tipo y unidad.
3. Un gauge se dibuja con su valor; un counter acumulado, con su tasa por segundo (correcta también tras un reinicio
   de la aplicación); un histograma, con su media, su tasa y su p95.
4. Una métrica **sin atributos de Kubernetes** (una VM) se ve, como fuente de su servicio; dos instancias de un servicio
   son dos series, y con *aggregate* una.
5. Una fuente que deja de exportar deja de dibujarse (D8).
6. Métricas de cAdvisor y OTLP conviven en la misma pestaña, y los filtros de D13 solo tocan las OTLP.
7. ⋮ → Settings muestra las variables de exportación con la dirección dentro del cluster.

## 11. Abierto

Nada: D1–D14 y los tipos de D10 validados el 2026-12-22.

**Backlog (fuera de esta fase):**
- **Aggregate de las fuentes OTLP en una sola serie**, como cAdvisor. Hoy (D6) suma por servicio: `checkout` y
  `billing` siguen en dos series. El usuario lo dejó así «de momento» en el QA del 2026-12-22.
- e2e de los filtros de Kubernetes de la barra (Namespace → Controller → Pod, en cascada) contra series reales de
  cAdvisor; hoy los cubre el harness (`tests/front/otlpFront.test.ts`, `tests/back/otlpChannel.test.ts`).
- Separar una métrica por un atributo de sus puntos (una serie por ruta o por código).
- Percentiles configurables (p50/p99) y unidades convertidas (s → ms, By → MB).
- Provider `otel`: buckets del histograma exponencial y `count`/`sum`/cuantiles del `summary`.
- Pestaña solo OTLP sin recursos en el selector (pide al core, como en `otlp-logs`).
