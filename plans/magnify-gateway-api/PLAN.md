# Magnify — soporte de Gateway API · PLAN

> Cuelga de [PRD.md](PRD.md) (D1–D8 cerradas el 2026-12-21); no repite su problema ni sus decisiones.
> Estado: **PROPUESTO (2026-12-21)** — pendiente del OK del usuario, incluida la sección «Tipos nuevos».
> Producto: solo `plugins/magnify` (versión de partida `0.3.10`). Append-only.

## 1. Estado verificado del código (2026-12-21)

### Cómo llegan hoy los objetos de un CRD

1. El front pide `LIST CustomResourceDefinition`; por cada CRD, `loadCustomResourceDefinition`
   ([MagnifyChannel.ts:1342](../../plugins/magnify/src/front/MagnifyChannel.ts)) crea la carpeta
   `/custom/<Kind>` y manda `LISTCRD [group, versions[0], plural]`.
2. El back responde en `executeListCrd` ([back/index.ts:1117](../../plugins/magnify/src/back/index.ts)) con
   `listCustomObjectForAllNamespaces` **sin filtrar** (ni `canSee`, ni `canSeeAnyOf`, y fuera de
   `sendDataMessage`, que solo filtra `LIST`).
3. En vivo: el provider `events` vigila `/apis/<group>/<versions[0]>/<plural>` de cada CRD y el back lo
   reenvía tras `canSee` ([back/index.ts:217](../../plugins/magnify/src/back/index.ts)). Llega porque el front
   se suscribe con `'CRD Instances'` (→ `syncInstances: true`).
4. En el front, todo kind desconocido cae en `loadCustomResourceDefinitionInstance`
   ([MagnifyChannel.ts:1400](../../plugins/magnify/src/front/MagnifyChannel.ts)) → `/custom/<Kind>/...`,
   clase `crdInstance`.

⇒ Gateway API ya llega en vivo; lo que falta es **dónde y cómo se pinta**, la autorización y el hueco de
LISTCRD.

### Dónde vive cada pieza de un kind de Network (modelo: Ingress / IngressClass)

| pieza | dónde |
|---|---|
| enrutado por kind | `loadObject` [MagnifyChannel.ts:437](../../plugins/magnify/src/front/MagnifyChannel.ts) |
| loader (`loadIngress`) | [MagnifyChannel.ts:872](../../plugins/magnify/src/front/MagnifyChannel.ts) |
| sección/ruta | `buildPath` [MagnifyChannel.ts:1422](../../plugins/magnify/src/front/MagnifyChannel.ts) |
| entrada del árbol Network | [RFMConfig.tsx:262-317](../../plugins/magnify/src/front/components/RFMConfig.tsx) |
| columnas (`spaces`) | `classIngress`/`Ingress` [RFMConfig.tsx:653](../../plugins/magnify/src/front/components/RFMConfig.tsx) |
| acciones create/details/edit/delete | [RFMSetup.tsx:727-817](../../plugins/magnify/src/front/components/RFMSetup.tsx) |
| detalles y enlaces (`link:$Kind:...`) | [DetailsSections.ts:664-745](../../plugins/magnify/src/front/components/DetailsSections.ts) |
| plantilla de creación | [Templates.ts:415](../../plugins/magnify/src/front/components/Templates.ts) |
| overview de Network | `showNetworkOverview` [RFMSetup.tsx:307](../../plugins/magnify/src/front/components/RFMSetup.tsx) |
| kinds restringibles | `MAGNIFY_KINDS` [MagnifyScopes.ts:45](../../plugins/magnify/src/common/MagnifyScopes.ts) |
| kinds de `cluster` | `CLUSTER_SCOPED` [MagnifyAuth.ts:41](../../plugins/magnify/src/common/MagnifyAuth.ts) |
| aviso "no instalado" (precedente) | `eventsProviderMissing` [MagnifyData.ts](../../plugins/magnify/src/front/MagnifyData.ts) + `Alert` en [RFMSetup.tsx:172](../../plugins/magnify/src/front/components/RFMSetup.tsx) |

Create/apply/delete van por YAML genérico (`KubernetesObjectApi`) y se autorizan por objeto con `canChange`
(`mayChange`, [back/index.ts:466](../../plugins/magnify/src/back/index.ts)): valen para CRDs sin cambios. Se
comprueba en S3.

## 2. Diseño

- **Identificación:** un objeto es "de Gateway API soportado" si `apiVersion` empieza por
  `gateway.networking.k8s.io/` **y** su `kind` está en la lista de §3. Lo demás del grupo (TLSRoute…) sigue
  el camino genérico (D2).
- **Front, ingesta:** en `loadObject`, antes del `else` genérico, los kinds de §3 van a un loader propio que
  escribe en `/network/<Kind>/...` (`buildPath` los añade a `network`; GatewayClass sin namespace en la ruta).
- **Front, Custom (D5):** `loadCustomResourceDefinition` sigue mandando LISTCRD para esos CRDs pero **no** crea
  la carpeta `/custom/<Kind>`.
- **Front, "no instalado" (D4):** las carpetas de Network están siempre. Si el kind no tiene objetos, la
  carpeta muestra un aviso según el caso:
  1. el CRD del kind está entre los CRDs recibidos → lista vacía normal;
  2. la lista de CRDs llegó y el CRD no está → *"<Kind> is not installed in this cluster (Gateway API CRD
     `<plural>.gateway.networking.k8s.io`)"*;
  3. la lista de CRDs **no** llegó (la key no ve CRDs, o el usuario quitó `CustomResourceDefinition` de sus
     preferencias de datos) → *"Magnify cannot tell whether Gateway API is installed: your access key does not
     reach CustomResourceDefinitions"*. Así no se afirma "no instalado" cuando no se sabe.

  Para distinguir 2 de 3 hace falta saber que la lista de CRDs llegó, aunque viniera vacía → campo nuevo (§3).
  Cómo se pinta el aviso dentro de una carpeta `list` del file manager está **por verificar** en S2 (opciones:
  `layout:'own'` + `setPathFunction` cuando no hay CRD, como las overviews; o un `Alert` encima del
  FileManager según `currentPath`). Se elige la que funcione con la librería sin tocarla.
- **Back, D6:** los 6 kinds a `CLUSTER_SCOPED` y a `MAGNIFY_KINDS`.
- **Back, D7:** `executeListCrd` filtra `items` con `canSee(accessKey, item.kind, item.metadata?.namespace)`
  **siempre**; un item sin `kind` no sale (mismo criterio que `filterListPayload`). La lógica va como función
  pura en `MagnifyAuth.ts` para poder testearla. ~~De paso se captura el error dentro de `throttleExcute`~~ —
  CORRECCIÓN 2026-12-21: `throttleExcute` (common-back `KubernetesTools.ts:476`) ya captura y registra; no se toca.

## 3. Tipos y símbolos nuevos (A VALIDAR antes de escribir código)

| símbolo | dónde | definición |
|---|---|---|
| `GATEWAY_API_GROUP` | `src/common/MagnifyScopes.ts` | `export const GATEWAY_API_GROUP = 'gateway.networking.k8s.io'` |
| `GATEWAY_API_KINDS` | `src/common/MagnifyScopes.ts` | `export const GATEWAY_API_KINDS: string[] = ['GatewayClass', 'Gateway', 'HTTPRoute', 'GRPCRoute', 'ReferenceGrant', 'BackendTLSPolicy']` — se usa en `MAGNIFY_KINDS`, `CLUSTER_SCOPED` y en el enrutado del front, para que no diverjan |
| `IMagnifyData.crdListReceived` | `src/front/MagnifyData.ts` | `crdListReceived: boolean` (en `MagnifyData`: `= false`). Se pone a `true` al recibir `CustomResourceDefinitionList` (aunque venga vacía); se resetea en `onUserPreferencesReload`. Para el caso 2 vs 3 de D4 |
| `filterCrdItems` | `src/common/MagnifyAuth.ts` | `export const filterCrdItems = <T extends { kind?: string, metadata?: { namespace?: string } }>(accessKey: AccessKey \| undefined, items: T[]): T[]` — D7, función, no tipo; se lista por si acaso |

No hay enums nuevos ni valores nuevos de `EMagnifyCommand`. Si durante la implementación aparece otro, **se
para y se pregunta**.

## 4. Streams (cada uno se puede entregar por separado)

### S1 · Back: autorización (D6 + D7)
- `GATEWAY_API_*` en `MagnifyScopes.ts`; los 6 kinds a `MAGNIFY_KINDS` y `CLUSTER_SCOPED`.
- `filterCrdItems` + su uso en `executeListCrd`; error capturado dentro de `throttleExcute`.
- Tests en `tests/back/magnifyAuth.test.ts`: key `magnify$user` → LISTCRD vacío; `magnify$read` sin
  `cluster` → sin Gateway API, pero sí instancias de un CRD genérico namespaced; `cluster` → todo; `cluster` +
  `hideKinds: Gateway` → sin Gateways; item sin `kind` → fuera.

**S1 — HECHO (2026-12-21), pendiente de QA/commit.** `MagnifyScopes.ts` (`GATEWAY_API_GROUP`,
`GATEWAY_API_KINDS`, `MAGNIFY_KINDS` + `.sort()`), `MagnifyAuth.ts` (`CLUSTER_SCOPED`, `filterCrdItems`),
`back/index.ts` (`executeListCrd`: si un item no trae `kind` se le pone el de la lista antes de filtrar —
verificado en k3d que la API sí lo trae: `AddonList` → items `Addon`). 8 tests nuevos; 30/30 verdes; `tsc` limpio.
- ⚠️ CORRECCIÓN: el caso "`cluster` + `hideKinds: Gateway`" **no existe**: ocultar kinds solo lo hace el scope
  fino de `magnify$read`, y `cluster` es ancho (gana el ancho). Igual que hoy IngressClass/Node: están en el
  formulario pero ocultarlos no cambia nada. El test lo fija así.
- **Entrega:** cierra el hueco de LISTCRD para todas las instancias de CRD. ⚠️ Cambio de comportamiento: una
  key solo `magnify$user` deja de recibir instancias de CRD por LISTCRD (antes no debía recibirlas).

### S2 · Front: Gateway API en Network (ver)
- Loaders de los 6 kinds (con columnas del PRD §6.1, calculadas en el loader como hace `loadIngress`),
  enrutado en `loadObject`, `buildPath`.
- Entradas del árbol tras *Ingress classes*: *Gateway classes*, *Gateways*, *HTTP routes*, *gRPC routes*,
  *Reference grants*, *Backend TLS policies*; `spaces` con columnas; iconos de Ingress/IngressClass (D8).
- D5: no crear `/custom/<Kind>` para esos CRDs.
- D4: `crdListReceived` y el aviso por carpeta.
- Acciones details/edit/delete en RFMSetup (details usa el genérico hasta S3).
- **Entrega:** se ven en vivo en Network con sus columnas y el aviso correcto en un cluster sin Gateway API.

**S2 — CÓDIGO HECHO (2026-12-21), pendiente de QA.** Nuevo `src/front/components/GatewayApi.tsx`
(`isGatewayApiObject`, `isGatewayApiCrd`, `syncGatewayApiFolders` + aviso). `MagnifyChannel.ts`: enrutado por
GRUPO en `loadObject`, `loadGatewayApiObject`, `buildPath`, D5 en `loadCustomResourceDefinition`,
`crdListReceived` + sync al llegar la lista de CRDs y en ADDED/MODIFIED/DELETED de CRDs, y borrado de un kind
homónimo de otro grupo (Istio `Gateway`) por la ruta de Custom. `RFMConfig.tsx`: 6 carpetas + 6 spaces.
`RFMSetup.tsx`: acciones details/edit/delete, sync inicial y reset en `onUserPreferencesReload`.
`MagnifyTabContent.tsx`: detalles caen a `#crdInstance#` si el kind no tiene secciones (hasta S3).
- Hallazgos: (1) Istio tiene kind `Gateway` → todo se decide por grupo, no por kind. (2) Las carpetas del menú
  son objetos COMPARTIDOS entre pestañas → `syncGatewayApiFolders` sustituye, no modifica.
- Columna *Accepted* de Routes: `True` / `False` (algún parent lo rechaza) / `Pending` (falta respuesta de
  algún parent) — no se da por rechazado lo que nadie ha contestado.
- ~~⚠️ Tests del front NO compilan~~ — RESUELTO: el runner de Magnify (copiado del de censor, sin tests de
  front) no tenía el stub de librerías de UI que ya usan metrics y santacrash; se le añade igual. Sin cambiar
  fuente. 37/37 verdes (7 nuevos de front).

### S3 · Front: detalles, enlaces y creación
- `objectSections` de los 6 kinds: listeners (tabla), direcciones, condiciones (tipo/estado/motivo/mensaje),
  reglas de Route (matches → backendRefs con peso), parentRefs con su estado.
- Enlaces: Gateway → GatewayClass; Route → Gateway(s) y Service(s); GatewayClass → sus Gateways;
  Gateway → Routes que lo referencian (patrón `@object[]` de IngressClass → ingresses).
- Plantillas en `Templates.ts` + acción `create` en cada carpeta.
- Verificar create/apply/delete por la vía genérica con un CRD.
- **Entrega:** el criterio de aceptación 1 y 2 del PRD.

**S3 — CÓDIGO HECHO (2026-12-21), pendiente de QA.** `DetailsSections.ts`: secciones de los 6 kinds;
condiciones coloreadas por STATUS (la razón de una sana es su propio tipo); parents y backends de las Routes
calculados con `invoke` aplicando los defaults de Gateway API (kind Gateway/Service, namespace de la route), para
que el enlace llegue. `RFMSetup.tsx`: create por kind + enlaces inversos GatewayClass→Gateways y
Gateway→Routes. `Templates.ts`: 6 plantillas, validadas con `kubectl apply --dry-run=server` en k3d (la de
ReferenceGrant usaba el namespace `backend`, inexistente: pasa a `default`). Create/apply/delete van por
`objectsApi` genérico: sirven para CRDs sin cambios.

**Entorno (2026-12-21):** instalados en k3d-kwirth los CRDs de Gateway API **v1.7.1 standard**
(`--server-side`), con GO del usuario. Sin controlador: los objetos se quedan sin status (Pending).
- 🔴 HALLAZGO que toca D2: en la v1.7.1 el canal **estándar** trae 10 kinds, no 6: **ListenerSet, TCPRoute,
  TLSRoute y UDPRoute** son ya `v1` estándar. ~~Decidido: quedan fuera~~ → **ENTRAN** (usuario, 2026-12-21:
  "si no son experimentales los añadimos"). Hecho: `GATEWAY_API_KINDS` con 10 kinds; carpetas *Listener sets*,
  *TLS routes*, *TCP routes*, *UDP routes*; columnas (TCP/UDP sin Hostnames; ListenerSet: Gateway, Listeners,
  Programmed); detalles (TLS/TCP/UDP: parents, backends, status; ListenerSet: enlace a su Gateway y la sección de
  listeners compartida con Gateway); Gateway → sus ListenerSets y sus 5 tipos de route; 4 plantillas validadas con
  `--dry-run=server`. Tests 37/37, `tsc` limpio. Nota: en clusters con Gateway API < 1.7 estos 4 son
  experimentales con el mismo grupo y kind: también salen en Network (los loaders solo leen campos comunes).
- `versions[0]` es `v1` en todos los CRDs de la 1.7.1 → el riesgo de §5 no aplica a esta versión.

**QA manual (2026-12-21):** bloques A (preparación), B (Network vacío: 10 carpetas, columnas, overview, Custom)
y C (crear los 10 con plantilla, filas en vivo, overview a 1) → ✅ OK del usuario. Cambio pedido en QA: Gateways
antes que Gateway classes (como Ingresses / Ingress classes), en el árbol y en el overview. Pendientes: D
(detalles y enlaces), E (editar), F (en vivo desde kubectl), G (borrar), H (aviso y tema oscuro en el cluster
remoto), I (permisos con `qa-read`).
- D (detalles y enlaces) → ✅ OK tras tres cambios pedidos en QA: (1) Rules es UNA tabla (regla, matches,
  backends con enlace; sin la tabla Backends aparte); (2) toda tabla de Gateway API va en su propia sección a
  todo el ancho (Parents, Listener status, From, To, Targets, CA certificates, Status); (3) el peso de un
  backend solo se dice si la regla reparte o no es 1 (el CRD lo rellena a 1 por defecto). Además, el aviso de
  "no instalado" pinta el fondo del tema (salía blanco en dark). Pendientes: E, F, G, H, I.
- E (editar), F (en vivo desde `kubectl patch`) y G (borrar los 10 en vivo, overview a 0) → ✅ OK del usuario.
  Pendientes: H (aviso y tema oscuro en el cluster remoto) e I (permisos con `qa-read`).
- H (aviso "not installed" con fondo del tema en el cluster remoto, overview) e I (`magnify$read`: carpetas
  "cannot tell", overview "unknown") → ✅ OK del usuario. **QA manual de S1+S2+S3 COMPLETA (A–I).** Sigue S4.

### S4 · Pruebas e2e, documentación y cierre
- e2e (Playwright, `plugins/magnify/e2e`) en k3d con los CRDs estándar de Gateway API + un controlador:
  instala lo que necesita y lo quita al acabar. Criterios 1, 2 y 4 del PRD (el 4, antes de instalar los CRDs).
- Guía: `docs/0.6.31/guide/extensions/plugins/magnify.md` (Network) y README.
- Versión **una vez** al cerrar: `0.3.10 → 0.4.0` (funcionalidad nueva).

Orden: S1 → S2 → S3 → S4. S1 y S2 no comparten ficheros salvo `MagnifyScopes.ts` (S1 lo escribe primero).

## 5. Riesgos y comprobaciones

- **`versions[0]`**: front (LISTCRD) y provider `events` leen la primera versión del CRD. Se comprueba en S2
  el orden real en los CRDs oficiales instalados en k3d (ReferenceGrant es `v1beta1`; puede llevar una versión
  más vieja delante). Los loaders no dependen de la versión (solo leen campos comunes). Si el provider `events`
  vigila una versión no servida, eso es del **provider `events`** → se anota en su backlog, no se toca aquí.
- **Instancias de CRD genéricas y D7:** pasan a filtrarse por `canSee` con su kind, que no está en
  `CLUSTER_SCOPED`: una key con namespaces ve solo las de sus namespaces y ninguna cluster-scoped. Es lo
  coherente con la ruta de eventos, que ya hace eso.
- **Preferencias de datos:** si el usuario quita `CustomResourceDefinition` o `CRD Instances` de sus
  preferencias, Gateway API deja de cargarse/vivir; el aviso del caso 3 lo explica.

## 6. Abierto

- ~~Contadores de Gateway API en el overview de Network (PRD §10): no entra salvo que se pida.~~ PEDIDO en QA
  (2026-12-21) y HECHO: tarjeta *Status* de `showNetworkOverview` con una línea por kind; si su CRD no está,
  "not installed" (no 0, por D4); sin lista de CRDs, "unknown".

## 7. S4 — e2e, docs, versión (2026-12-21)

- **e2e** `plugins/magnify/e2e/tests/02-gateway-api.spec.ts`: **9 pass, 1 skip**. Crea con kubectl su
  namespace `e2e-gwapi` + GatewayClass `e2e-gwapi-class` (Gateway, HTTPRoute, TCPRoute dentro) y en afterAll
  borra solo lo que creó (verificado: no quedan). Los CRDs los instala solo si faltan y solo entonces los
  borra. Cubre: 10 carpetas en orden tras Ingress classes; carpeta pasa a lista en vivo; columnas
  (clase, Unknown, hostnames, parents, Pending); D5 (no en Custom); detalles con enlace ruta → Gateway → clase
  y rutas de vuelta; cambio externo en vivo; contador en Network → Overview; Create abre la plantilla (NO se
  aplica: escribiría `sample-*` en `default`); Delete desde Magnify.
  - **Skip**: el aviso "not installed" (D4) solo se comprueba si los CRDs no estaban; en k3d ya están
    (instalados en S2), y el spec no quita CRDs que no instaló. D4 lo cubren los tests unitarios y la QA C.
  - Regresión: `01-channel.spec.ts` 7/7.
- **Docs**: guía `docs/0.6.31/guide/extensions/plugins/magnify.md` (sección *Gateway API*, fila Network,
  permisos) y `plugins/magnify/README.md`.
- **Versión** 0.3.10 → **0.4.0** (package.json + lock). `dist/package.json` sigue en 0.3.10: lo escribe
  `build.mjs`, no el watch.

## 8. Revisión de los listados (pedida por el usuario, 2026-12-21)

Fuera de Gateway API, pedida tras S4: "revisa las tablas de la derecha (orden, quitar columna…) y adapta".
- `configurable: true` en los 50 espacios con columnas (antes solo Pod; Node tenía `false` sin motivo
  registrado): columnas redimensionables + selector de columnas (mostrar/ocultar, Reset). Regla del
  proyecto: toda tabla ordena y se ajusta.
- `sortable: true` en las columnas de texto que no ordenaban: Service ClusterIP/Ports/ExternalIP, Endpoints,
  NetworkPolicy Policy types, ConfigMap/Secret Keys, Namespace Labels, Node Roles, DaemonSet Node selector,
  CronJob Schedule, (Cluster)RoleBinding Bindings. Las pintadas por función (Service Selector, Ingress Rules,
  Pod Container/Status, Deployment Status, Job Conditions, PVC Pods) NO pueden ordenar: la librería ordena
  por `data[source]` y ahí `source` es la función.
- Columnas que salían SIEMPRE vacías (el loader no rellenaba el campo), arregladas: HPA (Metrics, Min/Max
  pods, Replicas, Status), PriorityClass (Value, Global default), RuntimeClass (Handler), Namespace (Labels),
  DaemonSet (Node selector), PV (Capacity: leía `status.capacity`, que es de PVC; `size` huérfano quitado),
  PVC (Pods: función en vivo, pods del namespace que montan el claim), Deployment (Status: "n/a" siempre →
  condiciones True, la función de Job renombrada `showTrueConditions`). Endpoints pasa a string (era array:
  no ordenaba y no separaba subsets).
- e2e nuevo `03-lists.spec.ts` (3/3, solo lectura); 01+02 sin regresión (16 pass, 1 skip).
- (pedido después) La "x" de quitar columna (`removable`), que solo tenía Pod: una regla única al final de
  `RFMConfig.tsx` la pone en toda columna que no declare `removable`, salvo Namespace (como en Pod). Node
  tenía `removable: false` explícito en 6 columnas, quitado. e2e 03 con el caso nuevo: 4/4.

## 9. 0.4.1 — RBAC de Gateway API y el 403 de LISTCRD (2026-12-22)

Visto en un cluster real tras publicar la 0.4.0: la `kwirth-sa` no llega a `gateway.networking.k8s.io` (ni a
los grupos de terceros: crossplane, kyverno, argo…). Cada LISTCRD daba 403 y `throttleExcute`
(kwirth-common-back) lo escribía como dos ERROR con stack por CRD; el front no recibía respuesta y la carpeta
de Gateway API quedaba vacía, como si no hubiera ninguno (lo que D4 quería evitar).

- **RBAC**: `gateway.networking.k8s.io` en `manifests/kwirth.yaml`, en el bloque STRICT-RULES de
  `kwirth-full-ro.yaml` (la regla activa ya es `*`), en `rbac.apiGroups` del chart (0.4.0 → 0.4.1, READMEs
  y test del chart) y en los seis `test/*.yaml`. `kwirth-zero.yaml` no concede nada a propósito. La guía de
  despliegue (lista de grupos) se puso al día con `node`, `scheduling` y `admissionregistration`, que faltaban.
- **Back**: el 403 se captura dentro de la llamada, antes de `throttleExcute`: un warning por CRD y trace
  al repetirse; al front se contesta con el `Status` 403 de Kubernetes (`details.group` / `details.kind` =
  plural). Otros errores siguen como antes.
- **Front**: `IMagnifyData.crdListForbidden` (`<plural>.<group>`); el `Status` ya no dispara "Unexpected
  list". Una carpeta de Gateway API con CRD instalado pero prohibido dice que la cuenta de servicio no puede
  listarlo; el contador del overview dice *no permission* (`gatewayApiCount`). Los CRD de Custom: solo log.
- Tests: `tests/back/listCrd.test.ts` (con el `throttleExcute` real: cero `console.error`) y dos casos en
  `tests/front/gatewayApi.test.ts`. 40/40. El test de manifiestos tiene 1 fallo PREVIO (Secrets), igual sin
  este cambio. El 403 no se reproduce en dev (el back usa el kubeconfig).
