# Magnify — soporte de Gateway API · PRD

> Documento de definición de producto. **Previo al diseño técnico**: qué tiene que pasar y por qué.
> Estado: **DEFINICIÓN CERRADA (2026-12-21)** — D1–D8 cerradas (D4 y D6 corregidas por el usuario). El cómo
> (streams, tipos nuevos a validar) vive en [PLAN.md](PLAN.md). Append-only.

## 1. Resumen ejecutivo

Gateway API (`gateway.networking.k8s.io`) es el sucesor de Ingress: la forma estándar de exponer tráfico en
Kubernetes con Istio, Cilium, Envoy Gateway, NGINX Gateway Fabric, Traefik, Kong, GKE/AKS/EKS… Hoy Magnify
trata Ingress e IngressClass como ciudadanos de primera en **Network**, pero los objetos de Gateway API solo
aparecen en **Custom** como instancias genéricas de CRD: sin columnas útiles, sin detalles legibles, sin
enlaces entre ellos, sin plantillas de creación y sin poder restringirlos por kind en la access key.

**Criterio de éxito:** en un cluster con Gateway API instalado, un operador abre **Network** en Magnify y ve
GatewayClasses, Gateways y Routes con su estado (Accepted/Programmed, direcciones, listeners, hostnames), salta
de un Route a su Gateway y a sus Services con un clic, y crea/edita/borra cualquiera de ellos con una plantilla
— todo en vivo, igual que con Ingress. En un cluster sin Gateway API, nada cambia.

## 2. El problema

- **Visibilidad pobre.** Un `HTTPRoute` en Custom se ve como nombre + namespace. Lo que importa (¿lo ha
  aceptado el Gateway? ¿a qué Service manda? ¿qué hostnames?) está enterrado en el YAML.
- **Sin relaciones.** El valor de Gateway API es el grafo GatewayClass → Gateway → Route → Service (y
  ReferenceGrant para cruzar namespaces). Hoy ese grafo no se puede recorrer en Magnify.
- **Sin autorización por kind.** `MAGNIFY_KINDS` no incluye estos kinds: un admin no puede ocultar Gateways a
  una key de desarrollador, ni darle Routes sin GatewayClasses (que son infraestructura, como IngressClass).
- **Descubrimiento.** Quien migra de Ingress a Gateway API busca en Network, no en Custom.

## 3. Personas

- **Operador de plataforma** (cluster): instala el controlador, gestiona GatewayClasses y Gateways
  compartidos, depura por qué un listener no está `Programmed`.
- **Desarrollador de aplicación** (read/write en sus namespaces): crea HTTPRoutes/GRPCRoutes que cuelgan de un
  Gateway compartido y necesita ver si su Route está `Accepted` y `ResolvedRefs`.

## 4. Objetivos

1. Los kinds del **canal estándar** de Gateway API aparecen en **Network** con columnas propias, detalles
   legibles, enlaces y plantillas.
2. Vivos: altas, cambios y bajas llegan sin recargar (mismo mecanismo que hoy: provider `events` + LISTCRD).
3. Restringibles por kind en `magnify$read`/`magnify$write`; GatewayClass es de `cluster`.
4. Cluster sin Gateway API → las entradas están y dicen que no está instalado (D4); nada falla.

### No-objetivos (de esta versión)

- Kinds del canal **experimental** (TLSRoute, TCPRoute, UDPRoute, ListenerSet, BackendTrafficPolicy…): siguen
  visibles en Custom como hoy.
- Instalar Gateway API o un controlador desde Magnify.
- Un mapa/topología gráfica del tráfico.
- Políticas específicas de cada implementación (CRDs de Istio, Envoy Gateway, etc.).
- Convertir Ingress → Gateway API (ingress2gateway).

## 5. Conceptos del producto

| Kind | Ámbito | Qué es | Versión servida |
|---|---|---|---|
| GatewayClass | cluster | Plantilla de Gateways; la reclama un controlador (`spec.controllerName`). Análogo a IngressClass | v1 |
| Gateway | namespace | Punto de entrada: listeners (puerto, protocolo, hostname, TLS) y direcciones asignadas | v1 |
| HTTPRoute | namespace | Reglas HTTP: hostnames, matches, filtros, backendRefs → Service | v1 |
| GRPCRoute | namespace | Igual para gRPC (servicio/método) | v1 |
| ReferenceGrant | namespace | Permite que un objeto de otro namespace referencie objetos de este | v1beta1 |
| BackendTLSPolicy | namespace | TLS entre Gateway y backend | v1 (desde Gateway API 1.4) |

El **estado** vive en `status.conditions` (Gateway: `Accepted`, `Programmed`; Route: por cada `parentRef`,
`Accepted` y `ResolvedRefs`). Es lo que más necesita el usuario y lo que hoy no ve.

## 6. Requisitos funcionales

### 6.1 Navegación y listas (Network)

Nuevas entradas en Network, tras Ingress classes: *Gateway classes*, *Gateways*, *HTTP routes*, *gRPC routes*,
*Reference grants*, *Backend TLS policies*. Columnas propuestas:

- GatewayClass: controller, Accepted, age.
- Gateway: namespace, class, addresses, listeners (nº), Programmed, age.
- HTTPRoute / GRPCRoute: namespace, hostnames, parents (Gateways), Accepted (todos los parents), age.
- ReferenceGrant: namespace, from (kinds/namespaces), to (kinds), age.
- BackendTLSPolicy: namespace, targets, hostname, age.

### 6.2 Detalles

- Secciones legibles: listeners (tabla), direcciones, condiciones con su motivo/mensaje, reglas de route
  (matches → backends con peso), parentRefs con el estado de cada uno.
- **Enlaces**: Gateway → GatewayClass; Route → Gateway(s) (parentRefs) y Service(s) (backendRefs);
  GatewayClass → sus Gateways; Gateway → Routes que lo referencian (como IngressClass → ingresses hoy).

### 6.3 Acciones

- Crear (plantilla por kind), editar YAML y borrar, por la vía genérica que ya usan los demás kinds.
- GatewayClass: sin acción "default" (Gateway API no tiene concepto de clase por defecto).

### 6.4 Autorización

- Los 6 kinds entran en `MAGNIFY_KINDS` (restringibles en el formulario).
- Los 6 kinds entran en `CLUSTER_SCOPED`: todos piden `cluster` (D6).
- Lo que llega por LISTCRD y por el provider `events` se filtra por `canSee` igual que el resto.

### 6.5 Convivencia con Custom

Los kinds del §5 dejan de mostrarse en Custom > <kind> (aparecen solo en Network). El CRD sigue listado en
*Custom resource definitions*.

## 7. Lo que hay que decir en voz alta

- **Versión vigilada.** El provider `events` vigila `spec.versions[0]` de cada CRD y el front pide LISTCRD con
  esa misma versión. Si un cluster tiene el CRD con `v1beta1` delante de `v1`, se leería en v1beta1. Hay que
  comprobar el orden real en los CRDs oficiales; si es un problema, lo correcto es usar la versión *storage*/
  servida preferida — y eso es cambio en el **provider `events`** (otro producto: se anota en su backlog).
- **Hueco de autorización previo.** `executeListCrd` envía `listCustomObjectForAllNamespaces` sin filtrar por
  `canSee`. Hoy afecta a todas las instancias de CRD; al hacer Gateway API restringible, este hueco lo
  dejaría sin efecto. Hay que cerrarlo como parte de esto (está en Magnify).
- **Clusters sin Gateway API**: el LIST de un CRD inexistente da 404; no puede ensuciar la UI ni los logs.
- **Experimental en el mismo grupo**: TLSRoute & co. comparten grupo; quedarse en Custom es deliberado (D2).

## 8. Decisiones (PROPUESTAS — a validar)

| # | decisión propuesta |
|---|---|
| D1 | ✅ Los kinds de Gateway API viven en **Network**, no en una sección nueva |
| D2 | ✅ Alcance: canal **estándar** (GatewayClass, Gateway, HTTPRoute, GRPCRoute, ReferenceGrant, BackendTLSPolicy). Experimental sigue en Custom. ~~**Aclarado 2026-12-21:** el alcance son ESOS 6 kinds; ListenerSet, TLSRoute, TCPRoute y UDPRoute se quedan en Custom~~ **AMPLIADA 2026-12-21 (usuario):** el criterio es "estándar sí, experimental no", y en Gateway API 1.7 ListenerSet, TLSRoute, TCPRoute y UDPRoute son estándar (`v1`) → **entran: 10 kinds**. Lo demás del grupo (experimental) sigue en Custom |
| D3 | ✅ Ingesta: se **reutiliza** el camino de instancias de CRD (provider `events` + LISTCRD); el front enruta por `apiVersion` del grupo `gateway.networking.k8s.io` a loaders propios. **Sin** watchers nuevos ni cambios en el provider `events` |
| D4 | ✅ (2026-12-21, corregida) Las entradas de Network **están SIEMPRE**. Si el cluster no tiene los CRDs de Gateway API, la lista lo dice ("Gateway API is not installed in this cluster"). Ocultarlas (propuesta inicial, RECHAZADA) no deja al usuario distinguir "no hay Gateway API" de "Magnify no lo soporta" |
| D5 | ✅ Los kinds del §5 **dejan de salir en Custom** (una sola ubicación) |
| D6 | ✅ (2026-12-21, corregida) **Los 6 kinds piden `cluster`** (entran en `CLUSTER_SCOPED`). Propuesta inicial (solo GatewayClass) RECHAZADA |
| D7 | ✅ (2026-12-21) La respuesta de LISTCRD se filtra objeto a objeto con `canSee`, SIEMPRE (no solo con keys que restringen). Sin esto D6 solo se cumple en pantalla: una key con `magnify$user` puede pedir LISTCRD a mano y leerlo todo. Afecta a todas las instancias de CRD |
| D8 | ✅ Primera entrega: se reutilizan los iconos de Ingress/IngressClass |

## 9. Criterios de aceptación

1. Con Gateway API + un controlador en k3d: crear GatewayClass, Gateway y HTTPRoute desde las plantillas;
   aparecen en Network en vivo con sus columnas; los enlaces navegan; borrar los quita en vivo.
2. Un Route no aceptado (parentRef a un Gateway inexistente) muestra `Accepted=False` con su motivo.
3. Una key sin `cluster` no ve ningún objeto de Gateway API, ni por LISTCRD ni por evento. (Corregido
   2026-12-21: "`cluster` + `hideKinds`" no es posible, ocultar kinds solo existe en el scope fino de READ.)
4. En un cluster sin Gateway API: las entradas de Network están y dicen que Gateway API no está instalado;
   ningún error en consola/back.
5. Tests unitarios de loaders, autorización y LISTCRD filtrado; e2e del criterio 1.

## 10. Abierto

- ¿Overview de Network con contadores de Gateway API (como hoy con Ingress)?
- BackendTLSPolicy: ¿entra ya (es v1 desde 1.4) o espera?
