# Canal `remote`: el front del core contra un cluster remoto, en una pestaña — PRD

> **ESTADO — PRD validado** (2026-12-16). El cómo y en qué orden, en [PLAN.md](PLAN.md). Sin código. Nada de lo que sigue se ha probado: sale de leer el código.

## El problema

Desde un Kwirth se llega a otros por tres conectividades: directa, `bridge` e `ianus`. Pero esa conexión solo se
aprovecha con **canales**: la gestión del remoto (extensiones, usuarios, access keys, AI) no está al alcance, porque
los gestores hablan siempre con el Kwirth en el que se ha entrado.

Y lo que hay confunde:

- *Settings* de Kwirth, *Export* e *Import* actúan sobre **el cluster elegido en el resource selector**.
- *Manage extensions*, usuarios, access keys y AI actúan sobre **el Kwirth propio**.
- El botón *Manage* de las preferencias de Magnify abre los gestores del Kwirth **propio**, aunque la pestaña sea de un
  cluster remoto.

Un Kwirth al que solo se llega por un router no se puede gestionar sin otra vía de acceso.

## Qué se quiere

Entrar en **mi** Kwirth, elegir un cluster en el **resource selector**, elegir el canal **`remote`** y pulsar
*ADD*. La pestaña que se abre contiene **el front del core completo trabajando contra ese cluster**: su menú, sus
gestores, sus usuarios, sus pestañas.

- **Una pestaña por cluster**, tantas como se quiera a la vez.
- Por la conectividad que tenga la entrada: **directa o a través de un router**.
- Lo que se abre dentro, diálogos incluidos, **se queda dentro de la pestaña**: se ve qué es del remoto y qué es mío.

## Cómo funciona (lo que ya hay y se aprovecha)

- **El escritorio ya arranca el front contra otro Kwirth** (`onContextSelectorRemote` en `App.tsx`): fija la URL y la
  access key del remoto y entra. Solo con URL directa.
- **Toda la gestión sale de un sitio**: los gestores leen `backendUrl` y `accessString` de `SessionContext`.
- **Los routers llevan HTTP y WebSocket** y el remoto autentica la petición como si viniera de un navegador.
- **`channelObject.clusterUrl` es viva**: en una entrada enrutada lleva siempre el ticket de ruta vigente.

El plugin pinta un `iframe` con el front **del Kwirth propio**, arrancado en **modo remoto**. Un `iframe` tiene su propio
`window`, así que los plugins, temas y DCE del remoto no se mezclan con los de la ventana principal.

## Cambios en el core

| # | cambio | por qué |
|---|---|---|
| C1 | **Modo remoto del front**: arrancado con un parámetro en la URL (como `?popout=`), toma la conexión de la ventana que lo contiene y entra sin login | La URL y la key no pueden ir en la dirección: acabarían en logs e historial |
| C2 | **Canal solo de front**: se ofrece en **cualquier** cluster de la lista si está instalado en el Kwirth **propio**, y su pestaña no abre WebSocket ni arranca instancia en el remoto | Hoy el selector ofrece los canales que **anuncia el cluster elegido**: habría que instalar el plugin en cada remoto, que es justo lo que no se puede hacer sin llegar a él |
| C3 | **Pestañas que siguen montadas** al cambiar a otra | Hoy solo se monta la pestaña visible: el `iframe` se recargaría al volver y se perdería lo abierto en el remoto |
| C4 | **Ticket de ruta renovado** dentro del modo remoto | Caduca a los 10 minutos y va en la URL. `backendUrl` es hoy un estado del que cuelgan efectos que recargan plugins: renovarlo no puede volver a lanzarlos |
| C5 | **`localStorage` aparte por remoto** | El `iframe` comparte origen con la ventana principal: sin separarlo, tema, homepage y pestañas recientes se pisarían. `installScopedStorage` ya sabe hacerlo con otro ámbito |

C1, C2 y C3 necesitan contrato nuevo en `common-front` (cómo declara un canal que es solo de front y que debe seguir
montado). **Los tipos se proponen en el PLAN y se validan antes de escribir código.**

## Reglas

1. **La credencial es la de la entrada** (API key o login). Para gestionar hace falta que tenga `admin`; quien decide
   es siempre el remoto.
2. **Siempre se ve dónde se está**: franja fija dentro de la pestaña, con el nombre y el color del cluster.
3. **Nada de lo que se hace dentro toca el Kwirth propio**: instalar, reiniciar, cambiar tema o ajustes es del remoto.
4. **Sin recursión**: dentro de un `remote` no se puede abrir `remote`.
5. **Remoto inalcanzable, key caducada o rechazada**: la pestaña dice el motivo y deja reintentar. Con *Login*, se
   vuelve a pedir la credencial con el diálogo que ya existe.
6. **Si el remoto es más antiguo** y no tiene una función, el gestor lo dice; no sale una pantalla vacía.

## Decisiones

| # | decisión | propuesta | estado |
|---|---|---|---|
| D1 | De dónde sale el cluster | Del **resource selector**, sin selector propio en la pestaña | **decidido** (2026-12-16) |
| D2 | Forma | **Plugin** que se abre en una pestaña, una por cluster | **decidido** (2026-12-16) |
| D3 | Qué front se carga | El **del Kwirth propio** contra el back del remoto, como el escritorio. El del remoto, servido por el router, correría en nuestro origen igual y obligaría a que supiera arrancar sin login en versiones ya desplegadas | **decidido** (2026-12-16) |
| D4 | Dónde se instala | **Solo en el Kwirth propio** (C2) | **decidido** (2026-12-16) |
| D5 | *Settings*, *Export* e *Import* de la ventana principal | Que actúen **siempre sobre el Kwirth propio**: para el remoto está la pestaña | **decidido** (2026-12-16) |
| D6 | Botón *Manage* de Magnify en una pestaña de un cluster remoto | **Deshabilitado**, diciendo que se gestiona desde `remote` | **decidido** (2026-12-16) |
| D7 | Workspaces, lista de clusters y preferencias del remoto | Con **API key** no hay un usuario detrás: **deshabilitados** en la V1 | **decidido** (2026-12-16) |
| D8 | Nombre e id | `remote`, *Remote* | **decidido** (2026-12-16) |

## Seguridad

- ⚠️ **Se ejecuta en el navegador código del remoto** (los fronts de sus plugins) en el **mismo origen** que el Kwirth
  propio: puede leer lo que este guarda en el navegador. Hoy, en la web, eso no pasa. La guía y la primera apertura de
  cada remoto tienen que decirlo: abre solo los Kwirth en los que confías.
- Un `iframe` aislado (`sandbox` sin `allow-same-origin`) cerraría eso. Hay que mirar en el PLAN si el front y los
  plugins funcionan así; si funcionan, es la opción buena.
- La credencial del remoto ya está hoy en el navegador (lista de clusters): no se expone nada nuevo con ella.

## Cómo se comprueba

E2e contra dos Kwirth: abrir el remoto **directo** y **por `bridge`**; instalar y quitar un plugin en el remoto y ver
que el propio no cambia; dos remotos abiertos a la vez; cambiar de pestaña y volver sin perder lo abierto; seguir
trabajando por un router **pasados 10 minutos**; key sin `admin`; remoto caído. Y lo mismo en el escritorio.

## V2

- Sacar la pestaña a una ventana propia (*Pop out*): mover un `iframe` lo recarga.
- Ajustes personales en el remoto cuando se entra con *Login*, que sí tiene usuario.
