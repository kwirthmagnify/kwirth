# Log (plugin) — histórico de métricas de test

> Registro **incremental** de la suite del plugin, una fila por **CL9 / tag**. En cada cierre se **añade**
> una fila arriba (punto 2 de la CL9); **no se sobrescribe**, porque es un histórico.
>
> **De dónde sale cada dato:**
> - **Harness**: los tests que cuenta `npm test` (`node --test` sobre los bundles de esbuild) en `plugins/log/`.
> - **Cobertura**: `COVERAGE=1 npm test`, medida con **c8** y llevada a `src/` con los source maps. Entran el back
>   (canal, reparto de los logs OTLP, dirección de exportación), los tipos y la lógica pura del front (filtros,
>   contadores, variables de exportación). Los componentes React y el canal del front los cubre el e2e.
> - **e2e**: `plugins/log/e2e/`, un Playwright aislado con su propio `.creds.json`. Se lanza con
>   `node_modules/.bin/playwright test` desde ese directorio, contra el dev con el provider `otel` instalado. No es
>   destructivo: solo **exporta** logs OTLP con los atributos k8s del pod `coredns` (como haría una aplicación de
>   ese pod), cada texto con el id de la corrida, y el provider no guarda nada. El último spec saca las capturas de
>   la guía.

| Fecha | Versión / tag | Harness | Cobertura (líneas / ramas / funcs) | e2e (specs / casos) | Notas |
|---|---|---|---|---|---|
| 2026-12-22 | `plugin/log@0.3.3` | **50** | **88,35% / 91,52% / 75,00%** | 5 / 16 | Settings con ancho fijo y el alto de su texto: es de solo lectura y no cambia estando abierto, así que no hay salto que evitar, y el alto fijo de la 0.3.2 (medido con la nota corta de dev) cortaba la nota de un Kwirth dentro del cluster. |
| 2026-12-22 | `plugin/log@0.3.2` | **50** | **88,35% / 91,52% / 75,00%** | 5 / 16 | Settings sin `OTEL_RESOURCE_ATTRIBUTES`: con D15 los atributos `k8s.*` son opcionales y la guía da el bloque `env`. El diálogo sigue el patrón (contenido fijo 900×200, el diálogo se adapta), en vez de un Paper de 960×440 medio vacío. |
| 2026-12-22 | `plugin/log@0.3.1` | **50** | **88,36% / 91,52% / 75,00%** | 5 / 16 | **OpenTelemetry deja de ser Kubernetes** (D15–D16 del PRD `otlp-logs`). Todo log OTLP llega a la pestaña, de cualquier pod o sin atributos `k8s.*`: ya no se busca su contenedor (adiós a la carrera de la 0.3.0). Switch *Include Kubernetes logs* en el Start (diálogo fijo 560×430; sin Kubernetes no se abre ningún stream ni salen los "Container ADDED"). Filtros de la barra: Service (`service.name`) y Namespace / Controller / Pod, este último leído por el back del owner del pod (`Deployment/<name>` a través del ReplicaSet), en cascada (un namespace desmarcado deshabilita sus controllers y pods; un controller, sus pods); Severity / Service / Trace se deshabilitan sin OTLP a la vista; fuera el filtro attribute=value. Contadores: Lines a la izquierda y tres grupos que cubren todas las líneas (Info / Warning / Error). Spec nuevo `04-kubernetes-off`. Pendiente en backlog: un START sin recursos (necesita al core). |
| 2026-12-22 | `plugin/log@0.3.0` | **35** | **86,67% / 89,03% / 69,09%** | 4 / 12 | **Primera fila: logs OpenTelemetry** (plan `otlp-logs`). Con el provider `otel` (opcional, `optionalProviders`), los logs que las aplicaciones exportan por OTLP salen en el stream de su contenedor por los atributos `k8s.*` del resource, con marca OTLP y severidad en color, el timestamp delante; switch *Include OpenTelemetry logs* en el Start. En el QA: filtros Source / Severity (normalizada) / Trace ID / Attribute (los del resource incluidos), contadores Warning/Error por severidad, y ⋮ con Settings (variables de exportación con la dirección dentro del cluster, calculada en el back) y pantalla completa con drawer, como Traces. El e2e destapó una carrera (un log que llega antes de que se abra el stream del contenedor se descarta, como dice el PRD) y la captura, que los contadores no contaban las líneas OTLP. `watch.mjs`/`build.mjs` regenerados del scaffolder: el watch viejo metía los commons en el `back.js` (112 kB → 24 kB). La cobertura de `index.ts` (79%) es baja por el código de streams de Kubernetes anterior a este plan, que cubre el e2e. |
