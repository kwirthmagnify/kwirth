# Pestañas en ventana propia (pop-out / pop-in) — PRD

> **ESTADO — PRD validado** (2026-11-29). D4 (el plugin se ejecuta en la ventana nueva; ninguno cambia), D6–D10
> decididas por el usuario. El cómo y en qué orden, en el PLAN.

## El problema

Una pestaña de Kwirth vive dentro de la ventana de Kwirth: para ver a la vez el log de un cluster, la shell de otro y
el Magnify de un tercero hay que ir cambiando de pestaña, o abrir otro Kwirth en otra ventana del navegador y volver a
montar allí la pestaña (con su conexión nueva: el log empieza de cero, la shell es otra sesión). Con dos monitores, el
segundo no sirve de nada.

## Qué se quiere

- **Pop-out**: sacar una pestaña a una **ventana propia del navegador**, que muestra **solo el contenido del canal**
  (sin la barra de Kwirth ni el selector de recursos). Es **la misma pestaña**, viva: el mismo canal, el mismo
  WebSocket, el mismo estado — el log ya recibido sigue ahí y la shell sigue siendo la misma sesión. No reconecta.
- **Varias a la vez**, cada una del cluster que sea: una ventana con el log de `prod`, otra con Magnify de `staging`.
- **Pop-in**: devolver la pestaña a la ventana de Kwirth, en su sitio, igual de viva.

## Cómo (la idea, no el plan)

**El plugin se ejecuta EN la ventana nueva; el canal sigue viviendo en la principal.** Y ningún plugin cambia.

- La ventana nueva es **el mismo front de Kwirth** abierto con `?popout=<pestaña>`. En ese modo no pide login ni pinta
  barra ni selector: carga **solo el `front.js` de ese plugin** (de la caché del navegador, por versión) y sus DCEs, y
  pinta su contenido.
- Como el código del plugin se evalúa **en esa ventana**, su `window`, su `document`, sus `<style>`, sus listeners de
  teclado, sus medidas (`innerHeight`…) y los diálogos, menús y tooltips de MUI son **los de esa ventana**. Medido el
  2026-11-29, 33 de los 41 plugins con front usan `window`/`document` directamente: pintar su componente desde la ventana
  principal con un portal los habría dejado midiendo y escuchando la ventana equivocada, y obligado a tocarlos uno a uno.
- **El canal no se mueve**: el WebSocket, el `channelObject` y sus datos siguen en la ventana principal (no reconecta).
  Las dos ventanas son del mismo origen, así que la nueva usa esos objetos directamente (`window.opener`): el plugin de
  la ventana nueva pinta con **ese** `channelObject`, y cuando llega un mensaje la principal lo procesa como siempre y
  avisa a la ventana para que repinte.
- **Pop-in**: la ventana se cierra y la pestaña vuelve a pintarse en la principal, con el mismo `channelObject`.

⚠️ Al cambiar de ventana el componente del canal **se vuelve a montar**. Lo que el plugin guarda en
`channelObject.data` (la convención de Kwirth) se conserva; lo que guarde solo en estado de React vuelve a su valor
inicial. Es calidad de cada plugin, no rotura; los terminales (ops, Magnify) son los primeros a comprobar, que tienen
que reengancharse a su sesión y no abrir otra.

## Decisiones

- **D1 — Mismo canal, mismo estado.** El pop-out mueve la pestaña viva; no crea otra instancia ni reconecta.
- **D2 — Contenido del canal, nada más.** La ventana lleva el contenido del canal y una barra mínima del core: nombre de
  la pestaña, **cluster** (con su color, para distinguir ventanas de clusters distintos) y el botón **Pop-in**.
- **D3 — Varias ventanas**, cada una con su pestaña y su cluster. Una pestaña está en un solo sitio a la vez.
- **D4 — Todo en el core, ningún plugin cambia.** El plugin se ejecuta en la ventana nueva (ver *Cómo*); no declara
  nada ni recibe nada nuevo. El pop-out se ofrece a todos los canales.
- **D5 — Dónde está el botón.** *Pop out* en el menú de la pestaña, junto a *Full screen*. *Pop-in* en la barra de la
  ventana. Mientras está fuera, la pestaña sigue en la fila de pestañas de Kwirth, marcada como "en otra ventana", y
  elegirla trae esa ventana al frente.

- **D6 — Cerrar la ventana con la ✕ del navegador = *Pop-in*** (2026-11-29): la pestaña vuelve viva, no se pierde nada.
- **D7 — Cerrar o recargar la ventana principal cierra las suyas** (2026-11-29): el canal vive allí. Al volver a entrar,
  las pestañas aparecen dentro, como siempre.
- **D8 — Sin workspaces en esta versión** (2026-11-29): no se guarda que una pestaña estaba fuera. El navegador bloquea
  las ventanas que no abre un clic del usuario.
- **D9 — Sin desktop en esta versión** (2026-11-29): en Electron/Tauri la opción sale deshabilitada, con el motivo.

### Los canales que llevan otros canales dentro (Magnify, tasklist…)

Son los que declaran el requisito `frontChannels`. Tienen dos problemas propios, vistos en el código el 2026-11-29:

1. **Sus canales embebidos se crean con `channelObject.frontChannels`**, el mapa de constructores de la ventana
   principal: aun con el plugin ejecutándose en la ventana nueva, cada canal embebido se pintaría con el código de la
   principal. Lo resuelve el core: la ventana nueva carga también los `front.js` de los demás plugins y el canal recibe
   **su** mapa mientras está fuera.
2. **Lo que crean mientras están fuera pertenece a la ventana nueva y muere con ella**: los WebSocket de las ventanas
   internas de Magnify (`ContentExternal`), el del Terminal de tasklist (`EmbeddedChannel`), sus `setInterval`, los
   xterm. Al cerrarse la ventana el navegador los cierra, pero el plugin los tiene guardados en `channelObject.data`
   (p. ej. `magnifyData.contentWindows`), que vive en la principal: volverían con referencias a conexiones muertas.
   Esto no lo arregla el core sin tocar el plugin.

- **D10 — Salen, y al volver se reinician** (2026-11-29). Un canal con `frontChannels` puede salir a ventana propia y
  funciona completo allí. Al hacer *Pop-in* o cerrar la ventana, la pestaña vuelve **reiniciada**: se para y se arranca
  de nuevo con su configuración; lo que se abrió dentro mientras estaba fuera no vuelve. Los demás canales vuelven vivos.

⚠️ Queda un caso que ninguna regla general cubre: un plugin sin `frontChannels` que abra su propio WebSocket o
temporizador desde el front y lo guarde en `channelObject.data`. No se ha revisado plugin a plugin (a propósito); si
aparece, sale en el QA y se trata en ese plugin.

## Lo que cambia en común

Nada. Ni `kwirth-common-front` ni los plugins: el modo `?popout=` y el enlace con la ventana principal son del core
(front). Si en el PLAN apareciera algún tipo nuevo, se valida allí antes de escribir código.

## Fuera

- Arrastrar una pestaña fuera de la ventana para sacarla (solo menú).
- Pestañas de dos canales en la misma ventana propia.
- Desktop (D9). Workspaces (D8).
