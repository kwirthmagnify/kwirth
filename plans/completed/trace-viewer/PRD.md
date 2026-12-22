# Trace viewer — ver en vivo las trazas que recibe el provider otel

> **Estado:** ✅ **cerrado el 2026-12-22** con `plugin/traces@0.1.0` (y `provider/otel@0.4.0`). Ver §12.
> **Origen:** conversación del 2026-12-22. Kwirth ya recibe trazas OTLP (provider `otel`) y no hay nada que
> las enseñe.
> **Tipo:** plugin open source en `plugins/traces/` del repo `kwirth`, creado con el scaffolder.

## 1. Resumen ejecutivo

Un canal que muestra las trazas OTLP **a medida que llegan** al provider `otel`. Muestra una lista de trazas
y, para cada una, la **cascada de spans** con su detalle. No guarda nada: lo que ves es lo que ha llegado
desde que abriste el canal, hasta un tope.

**Criterio de éxito:** una aplicación Node instrumentada que exporta a `/provider/otlp/v1/traces` hace una
petición que cruza tres servicios. En menos de dos segundos aparece en el canal como **una** traza, con los
tres servicios y sus spans anidados en el orden y la duración correctos. Al pinchar un span se ven sus
atributos, sus eventos y su estado.

## 2. El problema

El provider `otel` es un receptor OTLP/HTTP nativo: una aplicación instrumentada exporta directamente contra
Kwirth, sin Collector. Recibe y reparte trazas, métricas y logs. Pero **ningún canal las consume**: en el
manifest solo `echo` lo declara, y es un plugin de pruebas que no hace nada con lo que recibe.

Así que hoy instalar `otel` no sirve para nada visible. Quien quiere ver una traza tiene que montar Jaeger,
Tempo o similar aparte, que es justo lo que el receptor nativo pretendía ahorrar.

## 3. Personas

- **Desarrollador o SRE depurando una petición lenta o fallida.** Quiere ver ya, mientras reproduce el
  problema, por dónde pasa la petición y dónde se va el tiempo. Necesita la cascada, no un histórico.
- **Quien está instrumentando una aplicación.** Quiere comprobar que las trazas llegan, que los spans se
  anidan bien y que los atributos son los que espera. Necesita el detalle crudo del span.

## 4. Objetivos y no-objetivos

**Objetivos**
- Ver las trazas en vivo, agrupadas por `traceId`, aunque sus spans lleguen en lotes distintos y de
  servicios distintos.
- Cascada de spans con tiempos relativos al inicio de la traza, anidada por `parentSpanId`.
- Detalle del span: nombre, kind, servicio, duración, estado, atributos, eventos, links y resource.
- Filtrar: por servicio, solo con errores, duración mínima y texto libre (nombre de span o valor de atributo).
- Pausar y reanudar el flujo sin perder lo que ya hay en pantalla.

**No-objetivos (MVP)**
- **Persistencia.** Nada se guarda: al cerrar el canal, se pierde. Ver trazas de ayer es otro producto.
- **Mapa de servicios, agregados o percentiles.** Es un visor de trazas, no un APM.
- **Métricas y logs OTLP.** Solo trazas (D3, D11). Los logs van al plugin `log`.
- **gRPC.** El provider recibe OTLP/HTTP, en JSON y en protobuf (D12), pero no gRPC.

## 5. Conceptos

- **Span:** una operación con inicio y fin. Lleva `traceId`, `spanId` y, si no es raíz, `parentSpanId`.
- **Traza:** el conjunto de spans con el mismo `traceId`. **Nunca se sabe si está completa**: un servicio
  puede exportar su parte segundos después que otro. Por eso una traza en pantalla puede crecer.
- **Raíz:** el span sin `parentSpanId`. Una traza puede verse **sin raíz** durante un rato (llegó antes el
  hijo que el padre) o para siempre (el padre no está instrumentado). Los spans cuyo padre no ha llegado se
  cuelgan de la traza como huérfanos, marcados.
- **Servicio:** el atributo de resource `service.name`.

## 6. Cómo encaja con lo que hay

El provider reparte a cada suscriptor según su configuración: una lista de *spaces*, cada uno con sus
señales y, opcionalmente, una lista blanca de servicios. El back del canal se suscribe con un único space
de señal `traces` y le reenvía al front los spans que recibe.

```
app instrumentada ──OTLP/JSON──▶ provider otel ──processProviderEvent──▶ back del canal ──▶ front
                                 /provider/otlp/v1/traces                  (agrupa en lotes)   (agrupa por traceId,
                                                                                               cascada, filtros)
```

- **El back no guarda trazas.** Recibe, acumula unos cientos de milisegundos y manda un lote. Así una
  ráfaga de miles de spans no se convierte en miles de mensajes por el websocket.
- **El front es quien agrupa y quien pone el tope:** las últimas N trazas (por defecto 1000, D10). Al superarlo,
  descarta las más antiguas.
- **El filtro por servicio va al provider** (su lista blanca `services`), para no mover lo que no se va a ver.
  El resto de filtros son de pantalla: se aplican sobre lo que ya hay, y al quitarlos vuelve a aparecer.

## 7. Requisitos funcionales

**RF1 — Arranque.** Se arranca como canal de cluster, sin elegir recursos. El diálogo de arranque deja
elegir servicios (vacío = todos). Si el provider `otel` no está instalado, el canal lo dice en lugar de
quedarse en blanco.

**RF2 — Lista de trazas.** Una fila por traza: hora de inicio, servicio y nombre del span raíz (o *"(sin
raíz)"*), duración total, número de spans, servicios que cruza y un indicador de error si algún span tiene
estado de error. Ordenable y redimensionable, como el resto de tablas de Kwirth. Las trazas que siguen
recibiendo spans se actualizan en su sitio, sin saltos.

**RF3 — Cascada.** Al elegir una traza: un span por línea, sangrado por profundidad, con una barra
proporcional a su duración y colocada en su instante relativo al inicio de la traza. Color por servicio. Los
spans con error se distinguen. Los nodos se pliegan y despliegan.

**RF4 — Detalle del span.** Nombre, kind, servicio, inicio, duración, estado y mensaje, atributos, eventos
(con su instante), links y atributos del resource. Los valores se pueden copiar.

**RF5 — Filtros.** Por servicio, solo errores, duración mínima y texto libre. Indican cuántas trazas se
están ocultando.

**RF6 — Pausa.** Pausar congela la pantalla. Lo que llega mientras tanto se acumula (contando para el tope)
y aparece al reanudar. Un contador dice cuántas trazas nuevas esperan.

**RF7 — Vaciar.** Un botón borra lo que hay en pantalla y sigue recibiendo.

**RF8 — Estado vacío útil.** Sin trazas, el canal explica a qué URL exportar (con el `ROOTPATH` de esta
instalación incluido) y que el formato tiene que ser `http/json`. Es el fallo más probable de quien empieza
(§9.1).

## 8. Decisiones cerradas

- **D1 — Open source**, en `plugins/traces/` dentro del repo `kwirth` (como `remote`), publicado como
  `@kwirthmagnify`, creado con el scaffolder. Corregido el 2026-12-22: no lleva repo propio.
- **D2 — Solo en vivo.** Sin persistencia ni Postgres. El tope vive en el front.
- **D3 — Solo trazas.** Ni métricas ni logs en el MVP.
- **D4 — El back no agrupa ni guarda: agrupa el front.** El back solo reenvía en lotes y aplica la
  suscripción al provider.
- **D5 — Id del plugin: `traces`.** Es público: el nombre dice lo que hace.
- **D6 — El provider deja de guardar lo que recibe (§9.2).** Se quitan `this.data` y el campo `all` de
  cada entrega: el evento lleva solo `last`. Nadie consume `all` (comprobado en todos los repos el
  2026-12-22: solo aparece en tests y en `provider-debug`, que enseña el evento tal cual). Va **antes** que
  el visor, como versión del provider.
- **D7 — Nanosegundos en los spans (§9.3).** Los spans del evento del provider ganan `startTimeUnixNano` y
  `endTimeUnixNano`, como texto (son enteros de 64 bits, no caben en un `number`). `startTime`, `endTime` y
  `durationMs` se quedan como están, para no romper a nadie. Lo mismo para el `time` de los eventos del span.
- **D8 — Los tipos van en el common del plugin (§9.4):** `src/common/` del propio plugin `traces`, con la
  forma del evento que entrega el provider. El plugin no depende del paquete del provider.
- **D9 — Scope propio del canal (§9.6).** El canal `traces` declara su scope y la autorización se comprueba
  en el back del canal.
- **D10 — Tope por defecto: 1000 trazas.**
- **D12 — El provider `otel`, público, acepta OTLP/HTTP en JSON y en protobuf** (2026-12-22). Decodifica
  `application/x-protobuf` con los `.proto` oficiales de OTLP y lo convierte a la misma forma que el JSON
  (los ids, que en protobuf llegan como bytes, pasan a hexadecimal). Acepta también `Content-Encoding: gzip`,
  que muchos exportadores usan por defecto. Va en la misma versión del provider que D6 y D7, antes que el
  visor. gRPC queda fuera.
- **D11 — `traces` no consume logs** (2026-12-22, sustituye a la versión anterior de D11). El canal se
  suscribe solo a `traces`. Los logs OTLP, correlacionados o no, son cosa del plugin `log`, que pasa a
  aceptarlos como fuente (§11, siguiente fase). Cada plugin muestra su señal.

## 9. Lo que hay que decir en voz alta

### 9.1 Hoy solo entran trazas en JSON: el provider tiene que aceptar protobuf (D12)

El provider responde **415** a `application/x-protobuf`. OTLP hace obligatorio protobuf y deja JSON como
opcional, así que hoy **solo los exportadores de Node** llegan sin más; Java, .NET, Python y Go exportan en
protobuf. Un visor que solo ve Node da como primera impresión *"no funciona"*. Por eso el provider pasa a
aceptar también `http/protobuf` (D12), sin Collector. Lo que sigue fuera es **gRPC** (puerto 4317): un
router express no lo sirve, pero todos esos SDKs saben exportar por `http/protobuf`, y el estado vacío
(RF8) tiene que decirlo.

### 9.2 El provider guarda todo lo que recibe, para siempre

`dispatch()` mete cada evento en `this.data` (space → señal → array) y **nunca lo vacía**. Lo pasa entero
como `all` en cada entrega. Con un visor conectado y una aplicación con tráfico, la memoria del back crece
sin límite y cada entrega lleva un objeto cada vez más grande. Hoy no se nota porque nadie consume. **Es un
bug del provider que este canal destaparía**, y hay que arreglarlo antes: con un tope o quitando `all`, que
el visor no necesita.

### 9.3 Las duraciones vienen redondeadas a milisegundos

El provider convierte los nanosegundos de OTLP a `startTime`/`endTime` en ISO (precisión de milisegundo) y
a `durationMs` entero. Un span de 300 µs sale con duración 0, y varios spans rápidos se apilan en el mismo
instante. Para una cascada legible hace falta que el provider entregue también los nanosegundos originales.
**Es un cambio en un tipo del provider**: se valida aparte antes de tocarlo (§11).

### 9.4 Los tipos de los eventos viven dentro del provider

`IOtelTraceEvent` y compañía se declaran en `providers/otel/src/index.ts`. Un plugin no debe depender del
paquete de un provider. O se mueven a un common, o el plugin los tipa estructuralmente (una interfaz local
con lo que usa, como ya se hizo con `setLogger` y `getStats` para evitar la cascada de versiones). **Tipo
nuevo: se valida antes** (§11).

### 9.5 La ingesta no pide credencial

El router del provider tiene `requiresApiKeyApi = false`: cualquiera que llegue a `/provider/otlp` puede
inyectar trazas, y aparecerían en el visor. Con el visor, eso pasa de "inyectar en el vacío" a "inyectar en
la pantalla de alguien". No lo resuelve este canal, pero hay que documentarlo.

### 9.6 Quién puede ver qué

Las trazas llevan atributos que pueden ser sensibles: URLs con parámetros, cabeceras, SQL. El canal no puede
filtrarlas por el RBAC de Kubernetes, porque una traza no pertenece a un namespace aunque a veces lo diga en
su resource. Propuesta: el canal exige un scope de cluster propio y la autorización se comprueba en el
canal, no en la UI (§11).

### 9.7 Volumen

Una aplicación con tráfico real genera miles de spans por segundo. El lote del back (§6) y el tope del front
contienen el websocket y la memoria del navegador, pero **no hay muestreo**: si la aplicación manda todo, el
canal lo recibe todo. El muestreo se configura en el SDK de la aplicación, y la guía debe decirlo.

## 10. Criterios de aceptación

1. Con la aplicación Node de prueba (tres servicios), una petición aparece como **una** traza con los tres
   servicios y sus spans correctamente anidados, en menos de 2 s.
2. Si los servicios exportan en momentos distintos, la traza crece en su sitio: no aparecen dos filas.
3. Un span hijo que llega antes que su padre se ve como huérfano y se recoloca al llegar el padre.
4. Con 10.000 trazas recibidas, el front se queda en el tope configurado y sigue respondiendo.
5. Pausar congela la lista y el contador cuenta lo que llega. Reanudar lo muestra.
6. Un span con estado de error marca su traza en la lista y se distingue en la cascada.
7. Con el filtro de servicio, el provider no entrega spans de otros servicios a este canal (comprobado en
   el back).
8. Sin el provider `otel` instalado, el canal lo dice al arrancar.
9. Sin trazas, el estado vacío muestra la URL de exportación correcta de esta instalación, con `ROOTPATH`.
10. Tras una hora con tráfico y el visor abierto, la memoria del back no crece sin límite (§9.2 arreglado).

## 11. Abierto

Nada de esta fase. Cerrado el 2026-12-22: nombre (D5), arreglo del provider (D6), nanosegundos (D7), tipos
(D8, validados), scope `traces$view` (D9), tope fijo en 1000 (D10), sin logs (D11) y protobuf en el provider (D12).

**Backlog del plugin:**
- **Tope configurable** en el diálogo de arranque. Hoy es fijo en 1000 (D10); nadie lo ha pedido.
- **Colores de servicio que se parecen.** El color sale de un hash del nombre y dos servicios pueden caer en tonos
  casi iguales: en el QA, `frontend` y `payments` salían los dos verdes. Una paleta fija por orden de aparición, o
  separar los tonos, lo resolvería.
- ~~**La URL de exportación con un cluster enrutado.**~~ ✅ Resuelto en 0.1.2: el endpoint lo calcula el back (el
  Service de su pod), no el `clusterUrl` del front, que por un router es la URL del router con su ticket.

**Siguiente fase, fuera de este plugin: logs OTLP en el plugin `log`.** Se suscribe a `otel` (señal
`logs`) como otra fuente, junto a los logs de Kubernetes, y muestra los que correspondan a lo
seleccionado en el resource selector por los atributos de resource `k8s.namespace.name`, `k8s.pod.name` y
`k8s.container.name`. Sin Collector esos atributos no los pone nadie solo: hay que pasarlos con
`OTEL_RESOURCE_ATTRIBUTES` y la downward API. Un log sin ellos no tiene pod al que asociarse. Lleva su
propio PRD.

## 12. Entregado (2026-12-22)

- **`provider/otel@0.4.0`**: OTLP/HTTP en protobuf (decodificador propio, sin dependencias) y JSON, con o sin gzip;
  nanosegundos en los spans; ya no guarda nada (§9.2).
- **`plugin/traces@0.1.0`**: canal de cluster con su scope `traces$view`; el back se suscribe por instancia, con los
  servicios del diálogo como lista blanca en el provider, y manda los spans en lotes cada 500 ms; el front agrupa
  por traza, con el tope de 1000 por última actualización, la lista, la cascada, el detalle, los filtros, la pausa
  con contador y el estado vacío con la URL de esta instalación. Icono propio en SVG.
- **Pruebas**: 21 tests de harness (99,23 % de líneas); e2e de 2 specs y 12 casos contra dev, que destapó que el
  buscador no miraba los mensajes de error; un test de integración puntual con el provider real, el canal real y
  trazas del SDK oficial en protobuf y JSON con gzip. Guía en el docsify con tres capturas.

**Criterios de aceptación (§10):** 2, 3, 5, 6, 7, 8 y 9 los cubre el e2e; el 4 también, con 1.100 trazas (no con
10.000). El 1 se comprobó con trazas generadas por el SDK oficial y por un emisor de tres servicios, no con una
aplicación Node instrumentada de verdad. El 10 se cumple por construcción, porque el provider ya no guarda nada;
no se ha medido una hora con tráfico.

**0.1.1 (2026-12-22, pedido en el QA de la 0.1.0):** menú ⋮ a la derecha de todo con **Settings**, un diálogo de
solo lectura con las variables de exportación (donde irán los settings que vengan). En pantalla completa, la
`ChannelAppBar` común con la hamburguesa y un drawer con las versiones de Traces y Kwirth al pie.

**0.1.2 (2026-12-22, pedido en el QA de la 0.1.1 por Ianus):** el endpoint de exportación lo calcula el back, que
corre siempre dentro del Kwirth que recibe las trazas: `http://<service>.<namespace>.svc:<puerto><rootpath>/provider/otlp`,
enviado en el `data` de la respuesta de START (`ITracesExportInfo`, validado). Validado por el usuario a través de Ianus.
