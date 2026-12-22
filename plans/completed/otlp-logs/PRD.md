# Logs OTLP en el canal Log — los logs que las aplicaciones exportan, junto a los del contenedor

> **Estado:** ✅ **decisiones D1–D9 y tipos de D7 validados el 2026-12-22**; D10–D14 añadidas en el QA, con
> `ELogSeverity` e `ILogExportInfo` validados. Implementación: [PLAN.md](PLAN.md).
> Viene de la siguiente fase anunciada en `plans/completed/trace-viewer/PRD.md` §11.

## 1. Resumen ejecutivo

El canal **log** muestra hoy lo que los contenedores escriben en stdout/stderr, leído de Kubernetes. Una aplicación
instrumentada con OpenTelemetry puede además **exportar sus logs por OTLP** al provider `otel` de Kwirth (`/v1/logs`),
con severidad, atributos y el `traceId` del span en curso. Esta fase hace que el canal log **también muestre esos
logs**, mezclados en el mismo stream con los del contenedor al que pertenecen, según lo seleccionado en el resource
selector.

**Criterio de éxito:** con una aplicación que exporta logs OTLP y lleva sus atributos de Kubernetes, al abrir un log
de su pod se ven, en vivo, sus líneas de stdout y sus logs OTLP, distinguibles unos de otros, sin configurar nada más
que el Start.

## 2. El problema

- Lo que una aplicación exporta por OTLP no lo ve nadie en Kwirth: el provider lo recibe y lo tira (no hay
  consumidor de la señal `logs`).
- Hay aplicaciones que **solo** loguean por OTLP (sin stdout, o con stdout mínimo): para ellas el canal log está vacío.
- Los logs OTLP traen lo que stdout no trae: severidad estructurada, atributos y el `traceId` que los ata a una traza.

## 3. Personas

- **Desarrollador / SRE** que ya usa el canal log para mirar un pod y tiene la aplicación instrumentada con
  OpenTelemetry (Java agent, .NET, Python, Node con instrumentación de logging).
- **Quien ya usa Traces** y quiere ver los logs de los mismos servicios.

## 4. Objetivos y no-objetivos

**Objetivos**
- Ingerir en el canal log la señal `logs` del provider `otel`, en vivo.
- Asociar cada log OTLP al contenedor seleccionado por los atributos de resource de Kubernetes.
- Que se distinga, línea a línea, qué es de stdout y qué es OTLP, y la severidad del OTLP.
- Que **log siga funcionando igual sin el provider `otel`** instalado: es opcional.

**No-objetivos (esta fase)**
- Histórico: los logs OTLP no se guardan; solo se ven desde que arranca la pestaña (ni `previous` ni `fromStart`).
- Logs OTLP de aplicaciones de fuera del cluster o sin atributos de Kubernetes (no hay contenedor al que asociarlos).
- Saltar del `traceId` de un log a su traza en Traces (se apunta al backlog).
- Métricas OTLP (otra fase, en el canal de métricas).
- Cambiar el provider `otel` (el filtro por atributos de Kubernetes se hace en el canal; ver D4).

## 5. Conceptos

- **Log OTLP:** un `LogRecord` de OpenTelemetry: `timestamp`, `severityText`/`severityNumber`, `body`, `attributes`,
  `traceId`/`spanId`; agrupado bajo un `resource` (quién lo emite).
- **Atributos de Kubernetes del resource:** `k8s.namespace.name`, `k8s.pod.name`, `k8s.container.name`. Los pone el
  Collector con su procesador `k8sattributes`; **sin Collector no los pone nadie solo**: hay que pasarlos a la
  aplicación con `OTEL_RESOURCE_ATTRIBUTES` y la downward API.
- **Asset:** en el canal log, cada contenedor seleccionado (namespace, pod, container) que la pestaña está siguiendo.

## 6. Cómo encaja con lo que hay

- **Provider `otel`** (público, 0.4.0): ya decodifica `/v1/logs` (JSON y protobuf) y entrega `IOtelLogEvent` a quien
  se suscriba a la señal `logs`. No cambia.
- **Canal `log`** (back): hoy un stream de Kubernetes por asset. Se añade, por instancia, una suscripción al provider
  (si está instalado) con la señal `logs`, y cada record se reparte a los assets cuyo namespace/pod/container casan.
- **Canal `log`** (front): las líneas OTLP entran en el mismo `messages`, con su marca de origen y severidad.
- Patrón ya probado: el canal `traces` (suscripción por instancia, un espacio por instancia, lote cada 500 ms).

## 7. Requisitos funcionales

- **RF1.** Si el provider `otel` está instalado, al arrancar una pestaña log se suscribe a la señal `logs`; si no lo
  está, la pestaña arranca igual, solo con Kubernetes, sin error ni aviso.
- **RF2.** Un log OTLP se muestra en la pestaña si su resource casa con un asset seleccionado: mismo
  `k8s.namespace.name` y `k8s.pod.name`, y mismo `k8s.container.name` cuando lo trae (D3).
- **RF3.** Cada línea OTLP se distingue de las de stdout (D5) y muestra su severidad.
- **RF4.** El texto de la línea es el `body` (texto tal cual; si es estructurado, en JSON compacto). Los atributos y
  el `traceId` no se pintan en la línea en esta fase (D6).
- **RF5.** Las líneas OTLP respetan lo que ya hace la pestaña: pausa, orden por tiempo o por pod, límites de mensajes,
  mostrar nombres y timestamps.
- **RF6.** Al parar o cerrar la pestaña, la suscripción al provider se cancela.
- **RF7.** El Start dialog permite desactivar los logs OTLP en esa pestaña (D2).

## 8. Decisiones cerradas

*(validadas el 2026-12-22)*

- **D1. Dónde vive.** En el plugin `log`, no en uno nuevo: el valor está en ver los dos orígenes juntos en el mismo
  stream del mismo contenedor.
- **D2. Activación.** Activo por defecto cuando el provider está instalado, con un switch **"Include OpenTelemetry
  logs"** en el Start dialog para quitarlo en esa pestaña. Va en `ILogInstanceConfig` (campo nuevo, D7).
- **D3. Asociación.** Por los atributos de resource `k8s.namespace.name` + `k8s.pod.name` (obligatorios) y
  `k8s.container.name` (si viene). Si el record no trae contenedor, va al **primer asset seleccionado de ese pod**
  (en un pod de un contenedor, que es lo normal, es exacto). Sin namespace o sin pod, el record se descarta.
- **D4. Filtrado en el canal, no en el provider.** El provider solo filtra por `service.name`; la suscripción pide la
  señal `logs` sin filtro y el canal descarta lo que no casa. Ampliar el provider para filtrar por atributos de
  resource queda en el backlog si el volumen lo pide.
- **D5. Marca de origen.** La línea OTLP lleva delante su severidad entre corchetes con color (`[ERROR]`, `[WARN]`,
  `[INFO]`…) y un indicador **OTLP**; las de stdout no cambian.
- **D6. Contenido.** Solo `body` (y severidad). Atributos, `traceId` y `spanId` viajan al front para usarlos más
  adelante (detalle de línea, salto a Traces), pero no se pintan en esta fase.
- **D7. Tipos.** Cambios en el common del plugin (`src/common/LogTypes.ts`), **a validar antes de programar**:

  ```ts
  export interface ILogInstanceConfig {
      previous: boolean
      timestamp: boolean
      fromStart: boolean
      startTime?: number
      otlp?: boolean                 // D2: include the logs the applications export through the otel provider (absent = true)
  }

  // Where a line comes from.
  export enum ELogSource {
      KUBERNETES = 'kubernetes',     // the container's stdout/stderr
      OTLP = 'otlp'                  // exported by the application to the otel provider
  }

  export interface ILogMessage extends IInstanceMessage {
      msgtype: 'logmessage'
      timestamp?: Date
      text: string
      namespace: string
      pod: string
      container: string
      source?: ELogSource            // absent = KUBERNETES (what the back sent before)
      severity?: string              // OTLP severityText, or the name of its severityNumber
      traceId?: string               // OTLP: the span the log was written in (D6: not drawn yet)
      spanId?: string
      attributes?: Record<string, unknown>
  }
  ```
  Y en el front, `ILogLine` gana los mismos `source`, `severity`, `traceId`, `spanId`, `attributes` opcionales.
- **D8. Provider opcional.** `otel` va en `requirements.optionalProviders` (existe en el core para esto: lo arranca
  si está, y si falta lo dice sin error), no en `providers`, que lo volvería obligatorio. El canal lo pide con
  `getProvider('otel')` al arrancar y, si no está, sigue sin él. En el `package.json`, `otel` como uso, no como
  `requiresExtension`.
- **D9. Lotes.** Como en Traces: los records se juntan y se envían cada 500 ms, para que una ráfaga sean pocos
  mensajes.

### Añadido en el QA (2026-12-22)

- **D10. El timestamp primero.** Con timestamps, una línea OTLP se pinta `<time> OTLP [SEV] texto`, en la columna
  de tiempo de las de stdout; sin timestamps, las marcas encabezan la línea.
- **D11. Filtros OpenTelemetry** en la barra de la pestaña, deshabilitados si la pestaña arrancó sin OTLP:
  **Source** (multi-select con checks: Kubernetes / OpenTelemetry), **Severity** (multi-select TRACE…FATAL; la
  severidad libre de los exportadores se normaliza a esos seis niveles, y una que no encaja solo se ve con todos
  marcados), **Trace ID** (contiene) y **Attribute** (`clave=valor` contiene, `clave` sola = la tiene). Con un
  filtro de severidad, traza o atributo activo, las líneas de stdout se ocultan. Estado local de la pestaña, no se
  guarda. Tipo nuevo validado: `ELogSeverity`.
- **D12. `attributes` lleva también los del resource** (los del record ganan en una clave repetida): `service.name`
  y casi todo lo que se filtra está en el resource.
- **D13. Contadores.** Warning y Error cuentan una línea OTLP por su severidad normalizada (FATAL cuenta como
  error), no por su texto; las de stdout, por su texto como siempre.
- **D14. ⋮ con Settings y pantalla completa, como Traces.** El ⋮ al final de la barra abre **Settings**: las
  variables de exportación de solo lectura, con `OTEL_RESOURCE_ATTRIBUTES` y los atributos k8s. El endpoint lo
  calcula el back (el Service de este Kwirth, bien también por un router) y lo manda en un START propio al crear la
  instancia (`ILogExportInfo`, validado; `exportEndpoint.ts` es una copia del de Traces). En pantalla completa,
  `ChannelAppBar` con ☰ y un drawer con las versiones de Log y Kwirth.

## 9. Lo que hay que decir en voz alta

- **Sin atributos de Kubernetes no se ve nada.** Es la condición más probable de "no salen mis logs OTLP". La guía
  tiene que dar el bloque de `env` con la downward API:
  ```yaml
  - name: POD_NAME
    valueFrom: { fieldRef: { fieldPath: metadata.name } }
  - name: POD_NAMESPACE
    valueFrom: { fieldRef: { fieldPath: metadata.namespace } }
  - name: OTEL_RESOURCE_ATTRIBUTES
    value: k8s.namespace.name=$(POD_NAMESPACE),k8s.pod.name=$(POD_NAME),k8s.container.name=<container>
  ```
- **Duplicados.** Una aplicación que loguea a stdout **y** exporta por OTLP saldrá dos veces (una por origen). Es
  correcto (son dos fuentes) y la marca OTLP lo deja ver, pero hay que decirlo; el switch de D2 lo evita.
- **No todas las SDK exportan logs por defecto.** Java agent sí (2.x); Python necesita
  `OTEL_PYTHON_LOGGING_AUTO_INSTRUMENTATION_ENABLED=true`; Node necesita instrumentar su logger (pino, winston,
  bunyan) además del SDK de logs. La guía lo resume.
- **Volumen.** Sin filtro en el provider (D4), cada pestaña log recibe todos los logs OTLP del cluster y descarta los
  que no son suyos. Con pocas pestañas y volúmenes normales no importa; con mucho tráfico OTLP, es CPU del back.
- **Sin histórico.** Lo exportado antes de abrir la pestaña no se ve, a diferencia de stdout (`fromStart`).

## 10. Criterios de aceptación

1. Sin provider `otel`, el canal log se comporta exactamente como hoy (e2e existente en verde).
2. Con el provider y una aplicación que exporta logs OTLP con atributos k8s, al abrir su pod se ven sus logs OTLP en
   vivo, con su severidad y la marca OTLP.
3. Un log OTLP de otro pod, o sin atributos k8s, no aparece.
4. Un record sin `k8s.container.name` aparece en el contenedor del pod (D3).
5. Con el switch de D2 apagado, no llega ningún log OTLP a esa pestaña.
6. Pausa, orden y límites funcionan igual con líneas OTLP.
7. Parar la pestaña cancela la suscripción al provider (harness).
8. Los cuatro filtros de D11 dejan ver solo lo marcado, y salen deshabilitados con el switch de D2 apagado (e2e).
9. Con timestamps, el tiempo encabeza la línea OTLP; sin ellos, las marcas (e2e).

## 11. Abierto

Nada: D1–D14 validadas y entregadas en `plugin/log@0.3.0`.

**Backlog (fuera de esta fase):**
- Clic en una línea OTLP → su detalle (atributos, traceId) y salto a la traza en Traces. Hoy los atributos solo
  se ven a través del filtro Attribute.
- Filtro por atributos de resource en el provider `otel`, si el volumen lo pide.
- `exportEndpoint.ts` (back) y `exportInfo` (front) están copiados en Log y Traces: moverlos a
  `kwirth-common-back`/`kwirth-common-front` cuando haya otro consumidor (metrics OTLP lo será) o se toquen.
- Un log OTLP que llega en el primer momento tras Start, antes de que se abra el stream de su contenedor, se
  descarta (D3). Si molesta, guardar unos segundos los que no tienen destino.
