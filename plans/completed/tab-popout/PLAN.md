# Pestañas en ventana propia (pop-out / pop-in) — PLAN

> ✅ **ESTADO — CERRADO el 2026-11-29** (core, solo front). F1–F5 entregadas y **QA del usuario validado**. e2e
> `tab-popout.spec.ts` 4/4; guía *A tab in a window of its own* (capturas por `capture-popout.spec.ts`) y changelog.
>
> **Lo que salió al implementarlo:**
> - El `Proxy` del `channelObject` se usa en **todas** las ventanas propias, no solo con `frontChannels`: también tapa la
>   pantalla completa de la ventana principal (`isFullscreen`, `enterFullscreen`), que allí no tiene sentido.
> - La ventana propia **sigue el modo claro/oscuro** de la principal (evento `storage`). Salió en las capturas: Magnify
>   aplica su paleta a Kwirth (`setPalette`) al pintarse, y la ventana se quedaba con el modo del momento de abrirse.
> - `channelVersion` va vacío: `App` no guarda la versión de cada plugin, y la ventana baja el `front.js` sin caché.
> - El tema de Kwirth salió de `App.tsx` a `tools/kwirthTheme.ts` (lo comparten las dos ventanas), y la detección de
>   desktop a `tools/runtime.ts`.
> - El código de la ventana propia es un chunk aparte (`import()`): no está en lo que se descarga al entrar. Cuelga de [PRD.md](PRD.md) (D1–D10). Todo es **front del
> core**: ni el back, ni `kwirth-common-front`, ni ningún plugin.

## Lo que hay hoy (los enganches)

- `front/src/index.tsx`: arranca el front — globales `window.__kwirth__` (React, MUI, commons…), `installScopedStorage`,
  `backendUrl`, y pinta `<App>`.
- `App.tsx`: las pestañas (`tabs.current: ITabObject[]`), su WebSocket (`tab.ws`), el procesado de mensajes y el repintado
  con `setChannelMessageAction({ action: REFRESH })`. La pestaña elegida se pinta con `<TabContent channel channelObject>`
  (`App.tsx` ~3110), donde ya se ponen `isFullscreen`, `enterFullscreen` y `exitFullscreen` en el `channelObject` vivo.
- Carga de fronts: `loadPluginFront` (con `?v=` por versión), `loadThemeFront`, `ensureDcesLoaded` (`tools/DceLoader`).
- Menú de la pestaña: `menus/MenuTab.tsx` (`MenuTabOption`), con *Full screen*.
- Arranque y parada de un canal: `onClickChannelStart` / `onClickChannelStop`.

## Tipos nuevos (a validar ANTES de escribir código)

```ts
// front/src/menus/MenuTab.tsx — un valor más en el enum existente
enum MenuTabOption { ..., PopOut }

// front/src/model/ITabObject.ts — en ITabObject
popout?: Window            // la ventana propia de la pestaña mientras está fuera (D3: una pestaña, un sitio)

// front/src/tools/Popout.ts — lo que la ventana principal deja a cada ventana propia (mismo origen, window.opener)
interface IPopoutBridge {
    backendUrl: string
    accessString: string
    channelId: string                       // qué plugin cargar en la ventana nueva
    channelVersion?: string                 // su versión, para el front.js de la caché
    usesFrontChannels: boolean              // D10 y PRD §"canales que llevan otros canales"
    channelObject: IChannelObject           // el VIVO, el de la ventana principal (D1)
    tabName: string
    clusterName: string                     // la barra mínima (D2)
    themeId?: string                        // el tema activo, para pintar igual
    onRefresh: (repaint: () => void) => void   // la ventana nueva se apunta a los repintados
    popIn: () => void                       // D6: lo llama también el cierre de la ventana
}
// window.__kwirth_popouts__: Record<string, IPopoutBridge>   (clave = id de la ventana)
```

## Fases

| # | fase | qué |
|---|---|---|
| F1 | **Modo popout del front** | `index.tsx`: con `?popout=<id>`, en vez de `<App>` se pinta `<PopoutApp>` con el `IPopoutBridge` de `window.opener.__kwirth_popouts__[id]` (si no hay opener o puente: un aviso y nada más). `PopoutApp` carga las DCEs y el `front.js` del canal (por versión) — y, si `usesFrontChannels`, los de **todos** los plugins instalados —, el tema activo, y pinta la barra mínima (D2: pestaña, cluster con su color, botón *Pop-in*) y `<TabContent>` con un componente **de esta ventana** (`createChannelInstance(window.__kwirth_plugins__[id])`) y el `channelObject` vivo. Si `usesFrontChannels`, el `channelObject` va envuelto en un `Proxy` que devuelve el `frontChannels` **de esta ventana** y reenvía todo lo demás (lecturas y escrituras) al original |
| F2 | **Sacarla** | `MenuTabOption.PopOut` junto a *Full screen*; **deshabilitada con el motivo** en desktop (D9). Abre `window.open('…?popout=<id>')` desde el clic (si el navegador la bloquea, se dice), registra el puente y guarda `tab.popout`. La pestaña sigue en la fila, marcada "en otra ventana"; su contenido en la principal es un aviso con *Bring it back*; elegirla trae la ventana al frente (D5) |
| F3 | **Repintar** | Cada repintado de la pestaña en la principal (los `REFRESH` de sus mensajes) llama también a los `repaint` apuntados por su ventana. Comprobar el coste con un log de mucho volumen |
| F4 | **Volver** | `popIn()`: cierra la ventana, quita `tab.popout` y el puente, y la pestaña se vuelve a pintar en la principal. Sin `frontChannels`, viva (D1). Con `frontChannels`, **reiniciada** (D10): parar y arrancar con su configuración. La ✕ de la ventana (`pagehide`) hace lo mismo (D6). Cerrar o recargar la principal cierra todas sus ventanas (D7) |
| F5 | **Pruebas y guía** | e2e: sacar una pestaña de log y comprobar que sigue recibiendo en la ventana nueva y que vuelve con lo recibido; dos ventanas de clusters distintos a la vez; *Pop-in* desde el botón y desde la ✕; Magnify fuera, abrir una ventana interna, volver → reiniciado (D10); deshabilitado en desktop. Guía de usuario (pestañas) y changelog |

## Requisito: sin pestañas fuera, todo igual que hoy (usuario, 2026-11-29)

Ni más lento ni distinto. Concretamente:

- `index.tsx` solo mira si hay `?popout=`; sin él pinta `<App>` como siempre.
- `PopoutApp` se carga **bajo demanda** (`import()`): no está en lo que se descarga al entrar en Kwirth.
- El aviso de repintado solo recorre las pestañas con `tab.popout`; sin ninguna fuera, no hace nada.
- El `Proxy` del `channelObject` solo existe en la ventana propia de un canal con `frontChannels`.
- Lo único visible es la opción *Pop out* en el menú de la pestaña.

F5 lo comprueba: la regresión de pestañas y selector en verde sin tocar ninguna ventana.

## Riesgos a mirar primero (F1)

- **Remontaje**: al cambiar de ventana el componente del canal se monta de nuevo. Los terminales de **ops** (sin
  `frontChannels`, vuelven vivos) tienen que reengancharse a su sesión: es lo primero que se prueba.
- **Objetos de dos ventanas**: el `channelObject` y sus datos son de la principal y los pinta código de la nueva. `Array.isArray`
  funciona entre ventanas; `instanceof` no. Si un plugin compara con `instanceof` datos que creó la principal, fallará: sale
  en el QA, no se revisa a priori (PRD).
