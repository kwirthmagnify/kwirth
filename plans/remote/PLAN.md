# Canal `remote` — PLAN

> **ESTADO — implementado, pendiente de QA y de publicar** (2026-12-16). F0 a F5 y F7 hechas, en la rama `feature/remote`.
> De F6 falta abrirlo en las aplicaciones de escritorio. El qué y el porqué, en [PRD.md](PRD.md).

## Lo que cambió al hacerlo

- **F0: aislado, sí.** El front entra, carga los plugins y Magnify trae datos en un `iframe` sin `allow-same-origin`. Solo
  hubo que darle un `localStorage` en memoria (`front/src/tools/memoryStorage.ts`). Por eso **no hay aviso de confianza**
  (lo de dentro no llega a lo propio) ni separación de `localStorage` (C5).
- 🔴 **El front se niega a arrancar como remoto si no está aislado.** Quien lo incrusta decide a qué Kwirth habla y, con
  eso, qué plugins ejecuta: en el origen propio, cualquier página podría ejecutar código en él.
- 🔴 **Sin `allow-popups-to-escape-sandbox`**: por un router, las páginas del remoto se sirven desde el origen propio.
- **Tipos**: los tres campos de `IChannelRequirements` van en `common`, que es donde vive. `IRemoteFrontConnection` lleva
  además `userName`.
- **Sobre el cluster propio** el canal sale **deshabilitado con su motivo**, no oculto. Igual dentro de otra pestaña remota.
- **Bug previo arreglado de paso**: al cambiar de cluster se vaciaba la vista, y volver a elegir el mismo canal autónomo
  no la reponía: *ADD* quedaba apagado.
- **Otro**: parar una pestaña en segundo plano (la para su back) paraba la que se estaba viendo.

## Medido

- **Memoria**: cada pestaña remota cuesta unos 35-45 MB (209 MB el front solo, 314 MB con tres remotos).
- **Motores**: Chromium (la batería entera) y WebKit, que es el de Tauri en Linux (entrar, Magnify con datos y reabrir
  desde *Last tabs*). También con el Kwirth propio servido bajo `/kwirth`.
- **Descargas**: funcionan (*Kwirth export* dentro de la pestaña).

## Limitaciones conocidas

- **Documentación abierta desde dentro**: se lee, pero hereda el aislamiento y un complemento de docsify se queja en la
  consola. Por un router, la dirección lleva un ticket que caduca a los 10 minutos.
- **Aplicaciones de escritorio** (Electron y Tauri): sin abrir. Sirven el front por `http://localhost`, como la web.

## Cómo encaja

```
Ventana de mi Kwirth                           iframe (front de MI Kwirth, ?remote=1)  
┌──────────────────────────────┐  MessagePort  ┌──────────────────────────────┐
│ core: URL viva + credencial  │ ────────────► │ modo remoto: entra sin login │
│ plugin: franja + iframe      │ ◄──────────── │ estado (listo, 401, error)   │
└──────────────────────────────┘               └──────────────┬───────────────┘
                                                              │ HTTP + WS
                                      directo, o por el router de MI Kwirth
                                                              ▼
                                                     back del Kwirth remoto
```

**El plugin no ve la credencial**: pinta el `iframe` y la franja, y el core hace la entrega. La URL del `iframe` no
lleva ni la URL del remoto ni la key.

## Tipos nuevos (validados el 2026-12-16)

En `common-front`, dentro de los contratos que ya existen:

```typescript
// en IChannelRequirements, los tres opcionales: un canal que no los declara no cambia
frontOnly?: boolean      // no usa el back del cluster: se ofrece en cualquiera y su pestaña no abre WebSocket
keepMounted?: boolean    // su contenido sigue montado (oculto) cuando se mira otra pestaña
remoteFront?: boolean    // pide channelObject.remoteFront

// en IChannelObject
remoteFront?: IRemoteFront

// el front del core contra el cluster de la pestaña
export interface IRemoteFront {
    url: string                                                  // el src del iframe
    attach: (frame: HTMLIFrameElement, onState: (state: ERemoteFrontState, detail?: string) => void) => () => void
}

export enum ERemoteFrontState {
    CONNECTING = 'connecting',
    READY = 'ready',
    REFUSED = 'refused',            // key caducada, revocada o sin permiso
    UNREACHABLE = 'unreachable'
}
```

Solo en el front del core (no se publica): lo que viaja por el `MessagePort`.

```typescript
interface IRemoteFrontConnection {
    backendUrl: string              // la resuelta: directa, o la del router con el ticket vigente
    accessString: string
    clusterName: string
    mode: PaletteMode
}
```

`attach` devuelve la función que lo suelta. Cuando cambia la conexión (ticket renovado, nuevo login), el core vuelve a
enviar `IRemoteFrontConnection` por el mismo puerto.

## Fases

| # | fase | qué | se acepta cuando |
|---|---|---|---|
| F0 | **Prueba del aislamiento** | Prototipo desechable: el front en un `iframe` con `sandbox` **sin** `allow-same-origin`. Ver qué se rompe: `localStorage` (lanza excepción; se sustituye por uno en memoria), carga de scripts de plugins, `fetch` y WebSocket con origen `null`, descargas, portapapeles, y el escritorio (Tauri) | Hay respuesta con datos: **aislado sí o no**. Se trae aquí y se decide contigo antes de F1 |
| F1 | **Modo remoto del front** | `index.tsx`: con `?remote=` espera la conexión por el puerto y arranca `App` ya dentro, con el camino de `onContextSelectorRemote` extraído a una función común. Deshabilitados, con su motivo: workspaces, lista de clusters, preferencias personales y cerrar sesión (D7). Sin `remote` en su selector | El front entra en un remoto **directo**; menú, gestores y canales hablan con él |
| F2 | **URL viva** | El efecto de arranque de `App` depende hoy de `[logged, backendUrl]`: pasa a depender de la **sesión**, no de la URL. Al llegar una URL nueva se actualizan el contexto y `cluster.url` del home, que es de donde la leen las pestañas (`bindClusterUrl`) | Por `bridge`, **pasados 10 minutos**, se abre un canal y un gestor sin recargar ningún plugin |
| F3 | **Contrato del canal** | `frontOnly`: el selector suma a los canales del cluster los `frontOnly` del home; `populateTabObject` y el arranque no abren WebSocket. `keepMounted`: la zona de contenido pinta además, ocultas, las pestañas que lo piden. `common-front` sube de versión | Un canal de los de siempre se comporta igual; el nuevo se ofrece en un remoto que no lo tiene |
| F4 | **El plugin** | Con `create-kwirth-plugin`. Franja con nombre y color del cluster, estado, *Reconnect* y aviso de confianza la primera vez. Back mínimo: solo para que el home lo anuncie. Icono SVG propio y README | Dos remotos abiertos a la vez, cada uno en su pestaña; cambiar entre ellas no pierde nada |
| F5 | **Quitar la confusión** | *Settings*, *Export* e *Import* actúan siempre sobre el **home** (D5). Magnify: en la pestaña de otro cluster, *Manage* **deshabilitado** diciendo que se usa `remote` (D6) | Con un remoto elegido en el selector, *Settings* enseña y guarda los del propio |
| F6 | **Escritorio** | Comprobar el `iframe` en Tauri con los contextos locales y con un remoto | Lo mismo de F4, en Windows y Linux |
| F7 | **Guía y cierre** | Página del plugin, *Cluster management*, la página de routers, website y changelog. Capturas solo del cluster local | CL9 y bbpm, cuando esté validado |

**Orden:** F0 decide si la separación de `localStorage` (C5 del PRD) hace falta: aislado, no hay nada compartido. Sin
aislar, entra en F1 con `installScopedStorage` y un ámbito por **uid del cluster**.

## Comportamientos que se fijan ahora

- **Sobre el cluster propio** no se ofrece: sería mi Kwirth dentro de mi Kwirth.
- **Vista**: el canal no necesita recursos, así que solo se puede añadir con la vista que no pide ninguno. Al elegir el
  canal hay que ver que el selector lleva a ella sin pasos de más.
- **Key sin `admin`**: se entra igual y se usan los canales que permita. La gestión la rechaza el remoto, y el gestor
  enseña ese motivo.
- **Key caducada** en una entrada *Login*: la franja dice *session expired* y abre el `ClusterLoginDialog` de siempre, en
  la ventana principal. Al entrar, el `iframe` recibe la key nueva.
- **Restart dentro del remoto**: la franja pasa a *unreachable* y vuelve sola cuando responde.
- **Quitar la pestaña** suelta el puerto y destruye el `iframe`: se cierran sus WebSocket.

## Lo que hay que revisar en el front

Sitios que usan la **dirección de la página** y no la del Kwirth conectado. En modo remoto apuntarían al propio:

| sitio | qué pasa |
|---|---|
| `LoginDescriptor.ts` (abrir una página de login) | Abriría la del Kwirth propio. Deshabilitado en modo remoto: no hay URL pública segura si se llega por router |
| `DocsDescriptor.ts` (abrir una guía) | Usa `backendUrl`: funciona, pero por router la dirección lleva un ticket que caduca a los 10 minutos |
| `Popout.ts` (sacar una pestaña) | La ventana nueva busca a su dueña por `window.opener`. Con el `iframe` aislado no puede: deshabilitado dentro del remoto en la V1 |
| `Login.tsx`, `LoginExtensionPage.tsx` | No se llega a ellos en modo remoto |

## Pruebas

- **Unitarias**: la entrega por el puerto (solo acepta mensajes de su `iframe`), el reenvío al renovar el ticket y la
  lista de canales con `frontOnly`.
- **E2e**, contra el dev y un segundo Kwirth, directo y por `bridge`:
  1. 🔴 **Ninguna petición de la pestaña va al Kwirth equivocado**: se registran todas las del `iframe`. Al propio solo
     pueden ir los ficheros del front y lo que pase por `/router/`.
  2. Instalar y quitar un plugin en el remoto; el propio no cambia. Se deja como estaba.
  3. Dos remotos a la vez; cambiar de pestaña y volver.
  4. Key sin `admin`, key revocada en caliente y remoto parado.
  5. La key no aparece en ninguna URL.
- **El segundo Kwirth** se levanta solo con tu visto bueno.

## Riesgos

| riesgo | qué se hace |
|---|---|
| El aislamiento no funciona | Se queda sin aislar, con el aviso de confianza del PRD. Lo decides tú al acabar F0 |
| F2 toca el arranque del front, por donde pasa todo el mundo | Va sola, en su commit, con los e2e de arranque antes y después |
| El front propio es más nuevo que el back del remoto | Los gestores dicen qué falta (regla 6 del PRD). Se prueba con una versión anterior |
| Memoria: cada pestaña es otro front completo | Se mide en F4 con tres remotos abiertos |
