# Logs OTLP en el canal Log — PLAN

> **Estado:** ✅ **cerrado el 2026-12-22, `plugin/log@0.3.0`.** S1–S6 hechos; en el QA se añadieron D10–D14 (ver PRD).
>
> Cuelga de [PRD.md](PRD.md) (decisiones D1–D9, tipos de D7 **validados el 2026-12-22**). Aquí solo el cómo: estado
> verificado del código, cambios por fichero, streams y pruebas.
> Versiones objetivo: `plugin/log@0.3.0` (funcionalidad nueva). El provider `otel` (0.4.0) **no cambia**.

## 1. Estado verificado del código (2026-12-22)

**Provider `otel`** (`providers/otel/src/index.ts`)
- Señal `logs` ya decodificada (JSON y protobuf). Entrega a cada suscriptor `{ last: { event: { space, type: 'logs',
  data: IOtelLogEvent } } }`, con `IOtelLogEvent { resource, scope, records[] }` y cada record con `timestamp`
  (nanos en string), `severityNumber`, `severityText`, `body`, `attributes`, `traceId`, `spanId`.
- Suscripción por espacios: `{ spaces: [{ name, signals: ['logs'], services? }] }`. Filtra solo por `service.name`.
- ⚠️ A comprobar en S1: el formato exacto de `resource` (¿mapa plano `{ 'k8s.pod.name': 'x' }` o lista de `KeyValue`?)
  y de `body` (¿`AnyValue` ya desenvuelto?). `plugins/traces/src/back/flatten.ts` ya resolvió lo mismo para spans: se
  reutiliza su criterio.

**Plugin `log`** (0.2.28)
- **back** (`src/back/index.ts`, 290 líneas): `addObject(ws, config, ns, pod, container)` abre un stream de
  Kubernetes por asset (`startKubernetesStream`). Cada trozo de texto sale como `ILogMessage` con `text` (trozo, no
  línea). La instancia se crea **en el primer `addObject`**, no hay hook de "instancia creada". `requirements =
  { storage: false, providers: [] }`. `pauseContinueInstance` pone `instance.paused`; `removeInstance` destruye los
  streams. `clusterInfo: any`.
- **front** (`src/front/LogChannel.ts`): por cada DATA concatena el texto en `buffers[ns/pod/container]` hasta un
  `\n` y lo parte en líneas → `ILogLine`. Ordena por tiempo sacando el epoch del **primer token del texto**
  (`getMsgEpoch`), que es el timestamp RFC3339 que Kubernetes antepone con `timestamps: true`.
  `startChannel` **reconstruye `instanceConfig` campo a campo** (`fromStart`, `previous`, `timestamp`, `startTime`).
- **front** (`LogSetup.tsx`): el Start dialog; (`LogTabContent.tsx`): `formatLogLine(line)` pinta cada línea.
- **Sin harness ni e2e** propios. Ningún e2e del core prueba el canal log.

## 2. Diseño

### Back
1. **Suscripción (D8, RF1).** `requirements.optionalProviders = ['otel']`. Al crear la instancia (primer
   `addObject`), si `config.otlp !== false` y `clusterInfo.getProvider('otel', this)` devuelve un handle, se suscribe
   con `{ spaces: [{ name: instanceId, signals: ['logs'] }] }` (sin `services`: D4). Sin handle, nada: ni error ni
   aviso. La instancia guarda `otel?: { handle, subscriber, pending: ILogMessage[] }`.
2. **Reparto (D3, RF2).** Por cada record: `ns = resource['k8s.namespace.name']`, `pod = resource['k8s.pod.name']`,
   `container = resource['k8s.container.name']`. Sin `ns` o sin `pod` → fuera. Con `container`, el asset exacto; sin
   él, el **primer asset** de ese `ns/pod`. Sin asset que case → fuera.
3. **Mensaje (D5, D6, D7).** Un `ILogMessage` por record, con `namespace/pod/container` del asset, `source: OTLP`,
   `severity` (`severityText`, o el nombre de `severityNumber`: 1–4 TRACE, 5–8 DEBUG, 9–12 INFO, 13–16 WARN,
   17–20 ERROR, 21–24 FATAL), `traceId`, `spanId`, `attributes`, y `text` = `body` (string tal cual; si no, JSON
   compacto), **una línea**: los `\n` del body se sustituyen por `⏎` para que no se parta. Si la instancia pidió
   timestamps, el `text` empieza por el timestamp ISO del record, igual que una línea de Kubernetes (así el orden por
   tiempo y la columna de tiempo funcionan sin tocar `getMsgEpoch`).
4. **Envío (D9).** Los mensajes se acumulan en `pending` y un temporizador (500 ms, uno para el canal) los vacía: sin
   ráfagas que bloqueen el bucle por cada record. Pausa: lo que llega en pausa se descarta, como hace stdout
   (`sendBatch` no envía si `paused`).
   ⚠️ **Matiz de D9:** con los tipos validados, cada record sigue siendo **un mensaje WebSocket**; el lote es en el
   tiempo, no en el número de mensajes. Juntar varios records en un mensaje pediría un tipo nuevo (no validado). Si
   el volumen lo pide, se propone aparte.
5. **Fin (RF6).** `removeInstance` (y por tanto stop, cierre y desconexión) hace `handle.unsubscribe(subscriber)`.
   Cuando no quedan instancias con OTLP, se para el temporizador.

### Front
6. **Tipos.** `ILogLine` gana `source?`, `severity?`, `traceId?`, `spanId?`, `attributes?` (validados).
7. **Proceso.** En `processChannelMessage`, un DATA con `source === OTLP` **no pasa por `buffers`**: es ya una línea
   entera → un `ILogLine` directo, que entra por el mismo camino de orden/límites que las de stdout (se extrae ese
   tramo a una función `addLine` para no duplicarlo).
8. **Pintado (D5).** `formatLogLine`: si `source === OTLP`, delante del texto un chip pequeño **OTLP** y la severidad
   entre corchetes con color (ERROR/FATAL rojo, WARN ámbar, INFO por defecto, DEBUG/TRACE gris).
9. **Start dialog (D2, RF7).** Switch **"Include OpenTelemetry logs"** (por defecto encendido) que escribe
   `instanceConfig.otlp`. `startChannel` conserva `otlp` al reconstruir `instanceConfig` (hoy se perdería).
   `LogInstanceConfig` gana `otlp = true`.

### Paquete
10. `package.json` de log: versión 0.3.0; `otel` declarado como uso opcional (no `requiresExtension`); commons al día
    (`common ^0.5.100`, `common-back ^0.6.22`, `common-front ^0.5.102`), MUI 9.5.0 ya está.

## 3. Streams

| Stream | Qué | Ficheros | Hecho cuando |
|---|---|---|---|
| **S1** | Tipos y reparto puro | `src/common/LogTypes.ts`, `src/front/LogData.ts`, nuevo `src/back/otlp.ts` (record → `ILogMessage`, severidad, body, reparto por asset) | harness de `otlp.ts` en verde, con eventos reales del provider (capturados del `send-traces`/SDK, no inventados) |
| **S2** | Back: suscripción, lote, pausa, fin | `src/back/index.ts` | harness del canal con provider falso: sin provider arranca igual; con `otlp:false` no se suscribe; reparto; pausa; unsubscribe en stop/cierre |
| **S3** | Front: proceso y pintado | `LogChannel.ts`, `LogTabContent.tsx`, `LogConfig.ts` | build sin errores; las OTLP no pasan por `buffers` |
| **S4** | Start dialog | `LogSetup.tsx`, `LogChannel.ts` (`startChannel`) | el switch llega al back (`otlp:false` → sin suscripción) |
| **S5** | Harness y e2e | `tests/run.mjs` (copia del de traces), `tests/*.test.ts`, nuevo `e2e/` (copia del de traces: login, abrir log de un pod, exportar logs OTLP por HTTP al provider con atributos k8s de ese pod) | criterios de aceptación 1–7 del PRD |
| **S6** | Guía y web | `docs/0.6.31/guide/...` página del canal log (sección OTLP con el bloque de downward API y la tabla por SDK), changelog, `docs/plugins.html` (tarjeta de Log), captura | CL9 |

Orden: S1 → S2 → S3 → S4 → S5 → S6. S3 y S4 pueden ir juntos.

## 4. Pruebas

- **Harness** (nuevo, c8): `otlp.ts` al completo (severidades, body string/objeto/multilínea, timestamps, reparto
  con y sin contenedor, sin atributos k8s) y el canal con un provider falso (como `plugins/traces/tests/back.test.ts`).
- **e2e** contra dev (no contenedores de prueba): el e2e elige un pod que exista en dev (el del propio back de
  Kwirth u otro estable del namespace), abre su log, y **exporta logs OTLP falsos con los atributos de ese pod** al
  `/provider/otlp/v1/logs` del back. No hace falta ninguna aplicación instrumentada: el provider no distingue. Casos:
  aparecen con OTLP y severidad; otro pod no aparece; sin contenedor va al del pod; switch apagado → nada; pausa.
  El criterio 1 (sin provider) se cubre en el harness: en dev el provider está instalado y quitarlo reinicia cosas.
- **Integración real** (puntual, no versionada, como en traces): una app con el SDK de logs exportando contra dev.

## 5. Riesgos de implementación

- `processChannelMessage` mezcla buffer, orden y límites en un solo bloque: extraer `addLine` sin cambiar el
  comportamiento de stdout es lo más delicado de S3. Verificar con el e2e que stdout sigue igual.
- `clusterInfo: any` en el back: se sustituye por un tipo estructural mínimo (`getProvider`, `logApi`), como en traces.
- El orden por tiempo depende de que el back anteponga el timestamp solo cuando la instancia lo pidió: probarlo con
  timestamps encendidos y apagados.
