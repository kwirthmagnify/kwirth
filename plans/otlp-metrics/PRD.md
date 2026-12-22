# Métricas OTLP en el canal Metrics — las métricas que las aplicaciones exportan, junto a las de cAdvisor

> **Estado:** ✅ **decisiones D1–D12 y tipos de D10 validados el 2026-12-22**. Implementación: [PLAN.md](PLAN.md).
> Viene del backlog de `plans/completed/otlp-logs/PRD.md` (fase anunciada en `plans/completed/trace-viewer/PRD.md` §11).

## 1. Resumen ejecutivo

El canal **metrics** dibuja hoy lo que mide Kubernetes: CPU, memoria, red y disco de cada contenedor, leídos de
cAdvisor/kubelet por el provider `metrics`. Una aplicación instrumentada con OpenTelemetry puede además **exportar sus
propias métricas por OTLP** al provider `otel` (`/v1/metrics`): peticiones por segundo, latencias, colas, conexiones,
pedidos… Esta fase hace que el canal metrics **también pueda dibujarlas**, en los mismos charts y con las mismas
vistas (namespace, controlador, pod, contenedor), agregadas a los objetos elegidos en el resource selector.

**Criterio de éxito:** con una aplicación que exporta métricas OTLP y lleva sus atributos de Kubernetes, en el Setup de
una pestaña metrics aparecen sus métricas; al elegir, por ejemplo, su contador de peticiones y su histograma de
latencia, se ven en vivo las peticiones por segundo y la latencia media de cada pod, al lado de su CPU.

## 2. El problema

- Lo que una aplicación exporta por `/v1/metrics` no lo ve nadie: el provider lo recibe y lo tira.
- cAdvisor sabe cuánto consume un contenedor, no **qué hace**: un pod al 80% de CPU puede estar sirviendo 2.000
  peticiones por segundo o atascado en una sola. Las métricas de la aplicación son las que lo dicen.
- Ver las dos cosas juntas (consumo y trabajo) hoy obliga a montar Prometheus y Grafana.

## 3. Personas

- **SRE / desarrollador** que ya mira un namespace o un deployment en el canal metrics y tiene la aplicación
  instrumentada (Java agent, .NET, Python, Node, Go), que ya publica sus métricas HTTP, de runtime y de negocio.
- **Quien ya usa Traces y los logs OTLP de Log**: la misma exportación, la tercera señal.

## 4. Objetivos y no-objetivos

**Objetivos**
- Ingerir en el canal metrics la señal `metrics` del provider `otel`, en vivo.
- Asociar cada serie a su contenedor por los atributos de resource de Kubernetes (como Log, D3 de `otlp-logs`), y
  agregarla con las vistas, *aggregate* y *merge* que ya tiene el canal.
- Que el usuario elija las métricas OTLP en el mismo Setup que las de cAdvisor, sabiendo cuáles son de cada origen.
- Convertir cada tipo de métrica OTLP en algo que se pueda dibujar: un valor, una tasa por segundo, una media.
- Que **metrics siga igual sin el provider `otel`**: es opcional.

**No-objetivos (esta fase)**
- Histórico: nada se guarda; un chart empieza a llenarse cuando la pestaña arranca (como hoy con cAdvisor).
- Métricas de aplicaciones de fuera del cluster o sin atributos de Kubernetes.
- Separar una métrica por los atributos de sus puntos (una serie por `http.route` o por código de estado): en esta
  fase se suman (D6). Va al backlog.
- Percentiles de los histogramas exponenciales y los `summary` (el provider no los entrega, ver §6).
- Alertas sobre métricas OTLP (es cosa del plugin Alert).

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
- **Serie:** una métrica de un contenedor con un juego de atributos concreto. Un contenador con un histograma por
  ruta HTTP y código de estado tiene decenas de series de esa métrica.
- **Asset:** como hoy en el canal: cada namespace, controlador, pod o contenedor que se dibuja como una serie del chart.

## 6. Cómo encaja con lo que hay

- **Provider `otel`** (0.4.0): decodifica `/v1/metrics` (JSON y protobuf) y entrega `IOtelMetricEvent`:
  `{ signal:'metric', resource, scope, metrics:[{ name, description, unit, type, isMonotonic,
  aggregationTemporality, dataPoints:[{ startTime, time, attributes, value | count, sum, bucketCounts,
  explicitBounds }] }] }`. Gauge, sum e histograma llegan completos. **Dos huecos:** el histograma exponencial llega
  sin sus buckets (solo `count` y `sum`), y el `summary` llega **sin nada** (se normaliza como un número y no tiene
  `asDouble`). Esta fase **no cambia el provider** (D9).
- **Canal `metrics`** (back): se suscribe al provider `metrics` al arrancar el canal (`startChannel`, no por pestaña),
  guarda las últimas 100 lecturas y, cada `interval` segundos de cada pestaña, calcula un valor por asset y métrica
  (sumando los contenedores del asset) y lo manda. Se añade una segunda fuente, `otel`, con el mismo esquema.
- **Canal `metrics`** (front): la lista de métricas del Setup **no es del plugin**: es `channelObject.metricsList`, que
  el front del core carga una vez por cluster del provider `metrics` (`MetricDefinition`: `metric`, `type`, `help`).
  Las métricas OTLP no están ahí ni pueden estar (cambian según lo que se exporte): el plugin tiene que servirlas él
  (D4).
- Patrón ya probado: Log (`otlp-logs`), con `optionalProviders`, el reparto por atributos `k8s.*` y el ⋮ con Settings.

## 7. Requisitos funcionales

- **RF1.** Si el provider `otel` está instalado, el canal metrics se suscribe a su señal `metrics`; si no, todo
  funciona como hoy, sin error ni aviso.
- **RF2.** El Setup lista las métricas OTLP recibidas, distinguibles de las de cAdvisor, con su tipo, unidad y
  descripción (D4, D5).
- **RF3.** Una métrica OTLP elegida se dibuja como cualquier otra: un chart, una serie por asset, con *aggregate*,
  *merge*, *stack*, los tipos de chart y el ⋮ de cada chart.
- **RF4.** El valor de cada asset suma los contenedores que lo forman y todas las series de cada contenedor (D6).
- **RF5.** Cada tipo se convierte según D7: gauge y up-down counter, su valor; counter, tasa por segundo;
  histograma, media, tasa y percentil.
- **RF6.** Una serie que deja de llegar deja de contar (D8); un contenedor que no exporta esa métrica vale 0, como
  hoy con cAdvisor.
- **RF7.** Pausa, intervalo, modo snapshot/stream y profundidad funcionan igual con las métricas OTLP.
- **RF8.** Un ⋮ con **Settings** muestra, de solo lectura, cómo exportar las métricas a este Kwirth (D11).

## 8. Decisiones (a validar)

- **D1. Vive en el plugin metrics**, no en uno nuevo: el valor está en ver consumo y trabajo en el mismo sitio, con
  las mismas vistas. `otel` va en `requirements.optionalProviders`; `metrics` sigue siendo obligatorio.
- **D2. Suscripción permanente, en `startChannel`.** El canal se suscribe a `otel` al arrancar, como ya hace con
  `metrics`, no por pestaña: el Setup necesita conocer las métricas **antes** de que exista ninguna pestaña, y un
  counter necesita dos puntos para dar una tasa. El back guarda en memoria, por serie, **los dos últimos puntos**
  (nada más), y el catálogo de métricas vistas. Coste: todo lo que se exporte pasa por el back aunque nadie lo mire.
- **D3. Reparto por los atributos `k8s.*` del resource**, como en Log: `k8s.namespace.name` y `k8s.pod.name`
  obligatorios, `k8s.container.name` si viene (sin él, la serie es del pod: cuenta en las vistas namespace,
  controlador y pod, y en la vista contenedor va al primer contenedor del pod). Sin ellos, la métrica no se ve.
- **D4. Catálogo en el back del plugin**, servido por un endpoint del canal (`GET .../channel/metrics/otlpcatalog`,
  con access key): la lista de métricas OTLP vistas, con su tipo, unidad y descripción. El Setup lo pide al abrirse y
  lo junta con `metricsList`. Una métrica entra en el catálogo con su primer punto y sale cuando lleva **10 minutos**
  sin llegar (D8).
- **D5. Nombres con prefijo `otlp:`** en `IMetricsInstanceConfig.metrics` (que no cambia: sigue siendo `string[]`):
  `otlp:<nombre>` para gauge, up-down counter y counter, y `otlp:<nombre>:avg`, `otlp:<nombre>:rate` y
  `otlp:<nombre>:p95` para un histograma. El prefijo evita choques con los nombres de cAdvisor y le dice al back de
  qué fuente leer. En el Setup se ven como `OTLP · http.server.request.duration (avg, s)`.
- **D6. Los atributos de los puntos se suman.** Todas las series de una métrica en un contenedor dan un valor (las
  peticiones de todas las rutas). Separar por un atributo es lo siguiente que se pedirá, pero multiplica las series
  de un chart y su configuración: backlog.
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
  últimos puntos; 5 minutos si solo hay uno) deja de sumar: un pod que se fue no se queda congelado en el chart. A
  los **10 minutos** se borra de memoria. Tope de **20.000 series** en memoria: pasado, las nuevas se ignoran y se
  avisa una vez en el log del back.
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
  ```
  El endpoint de D4 devuelve `IOtlpMetricInfo[]`. Para el front, cada nombre de D5 se convierte en un
  `MetricDefinition` de los que ya usa el chart (`metric`, `type`, `help` con la descripción y la unidad): no hace
  falta otro tipo.
- **D11. ⋮ con Settings y pantalla completa, como Traces y Log**, con las variables de exportación
  (`OTEL_METRIC_EXPORT_INTERVAL` incluida, D12) y la dirección dentro del cluster calculada en el back. El cálculo
  (`exportEndpoint`/`exportInfo`) ya está copiado en Traces y Log: con un tercer consumidor **se mueve a
  `kwirth-common-back` y `kwirth-common-front`**, y Log y Traces pasan a usarlo en su próxima versión (patch).
  Alternativa: una tercera copia. Recomendado: moverlo.
- **D12. Intervalo de exportación.** Los SDK exportan cada **60 s** por defecto: con eso un chart que pinta cada 15 s
  repite el valor cuatro veces. La guía y Settings recomiendan `OTEL_METRIC_EXPORT_INTERVAL=15000` (lo que pinta
  por defecto el canal).

## 9. Lo que hay que decir en voz alta

- **Sin atributos de Kubernetes no se ve nada**, como en Log: el mismo bloque `env` con la downward API.
- **Cardinalidad.** Una aplicación con un histograma por ruta, método y código de estado exporta cientos de series.
  Todas pasan por el back (D2) aunque se sumen (D6). El tope de D8 protege la memoria, no la CPU.
- **Los charts de OTLP van a saltos** si el exportador manda menos a menudo que lo que pinta la pestaña (D12).
- **La primera tasa tarda dos exportaciones** en salir (hacen falta dos puntos), salvo que el back ya los tuviera
  porque la suscripción es permanente (D2): en la práctica sale al momento si la aplicación ya llevaba un rato
  exportando.
- **Sumar no siempre tiene sentido.** Sumar un gauge de temperatura de tres pods da un número sin significado; para
  colas, conexiones o memoria sí lo tiene. Es lo que ya hace el canal con cAdvisor (suma por asset), y *merge* sigue
  dejando ver cada pod por separado.
- **Unidades:** no se convierten. Una latencia en segundos se dibuja en segundos (0,035), no en milisegundos.

## 10. Criterios de aceptación

1. Sin provider `otel`, el canal metrics se comporta exactamente como hoy (e2e existente en verde).
2. Con una aplicación que exporta métricas OTLP con atributos k8s, el Setup lista sus métricas, marcadas como OTLP,
   con tipo y unidad.
3. Un gauge se dibuja con su valor; un counter acumulado, con su tasa por segundo (correcta también tras un reinicio
   de la aplicación); un histograma, con su media, su tasa y su p95.
4. Las vistas namespace, controlador, pod y contenedor, *aggregate* y *merge* reparten y suman bien las series OTLP.
5. Una serie de otro pod, o sin atributos k8s, no aparece; una que deja de llegar deja de sumar (D8).
6. Métricas de cAdvisor y OTLP conviven en la misma pestaña.
7. ⋮ → Settings muestra las variables de exportación con la dirección dentro del cluster.

## 11. Abierto

- Validar D1–D12, en especial los tipos de **D10**, el prefijo de **D5**, la suscripción permanente de **D2** y si se
  mueve el cálculo del endpoint a los commons (**D11**).

**Backlog (fuera de esta fase):**
- Separar una métrica por un atributo de sus puntos (una serie por ruta o por código).
- Percentiles configurables (p50/p99) y unidades convertidas (s → ms, By → MB).
- Provider `otel`: buckets del histograma exponencial y `count`/`sum`/cuantiles del `summary`.
