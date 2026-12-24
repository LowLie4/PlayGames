# PartyGames 🎉

Juego multijugador de **minijuegos** para navegador, en español. Un jugador crea una **sala**, comparte el
código de 5 letras y los demás se unen (2–8 jugadores, se puede rellenar con bots). Una partida es una serie
de 3/5/8/10 minijuegos; todos juegan el mismo a la vez y se reparten puntos por posición.

> Nombre provisional. Las claves de `localStorage` usan el prefijo neutro `pg.` para poder renombrar el juego
> sin perder perfiles ni ajustes.

## Cómo jugar

En la pantalla de inicio está tu personaje a un lado y el menú al otro; abajo, una barra con ⚙️ Ajustes,
📊 Estadísticas y las novedades. El botón **👕 Personaje** abre el vestidor (ver más abajo).

- **Crear sala** → comparte el código o el enlace (botón «Copiar enlace»).
- **Unirse** → escribe el código. También vale abrir `index.html?sala=CODIGO`.
- **Partida con bots** → partida completa sin conexión contra bots.
- **Práctica** → cualquier minijuego suelto, con 0–7 bots.

Controles (pensados para teclado y ratón): WASD/flechas para moverte, **ESPACIO** (acción A) y **SHIFT**
(acción B). En los juegos de mesa y el tenis también vale el **ratón**: apunta con el puntero, clic izquierdo = A
y clic derecho = B (si tocas una tecla de movimiento, vuelves al teclado). Los textos del juego dicen ESPACIO,
SHIFT y clic. También funciona un mando (stick/cruceta, A y B). En móvil aparecen un joystick y botones en pantalla (se pueden forzar en Ajustes).

Antes de cada minijuego sale su **presentación** (qué hay que hacer y los controles) durante hasta 30 s, con
una barra de tiempo. Pulsa **«¡Entendido!»** (o ESPACIO; funciona en cuanto sale el cartel) cuando lo hayas leído: si todos los jugadores lo pulsan,
la cuenta atrás empieza antes. Durante la cuenta atrás se vuelve a ver un resumen con los controles, y en pleno
juego el botón **❔** (arriba a la izquierda) abre otra vez las instrucciones.

**Chat**: en las salas en red hay un chat de texto (botón 💬 o tecla **T** para abrirlo, Esc para cerrarlo).
Funciona en el vestíbulo y durante la partida; con el chat cerrado los mensajes salen como burbujas un momento.
Mientras escribes, las teclas no mueven a tu personaje.

**Expulsar**: en el vestíbulo, el anfitrión ve una ✖ en la tarjeta de cada jugador (y de cada bot). El primer
toque pide confirmación («¿Expulsar?») y el segundo lo saca de la sala. Quien es expulsado vuelve a la pantalla de
inicio con un aviso y el botón «Volver a la sala»: puede entrar otra vez cuando quiera (no es un veto). Durante
una partida no se puede expulsar.

**Elegir minijuegos** (anfitrión, en el vestíbulo): «✏️ Elegir» abre la lista de minijuegos. Hay listas rápidas
(🎲 Todos, 🔘 Solo botones, 🕹️ Con joystick, 🧠 De cabeza, 🎯 Puntería y reflejos, ⚡ Cortos) y se puede tocar cada
minijuego para quitarlo o ponerlo (siempre queda al menos uno). La elección se recuerda para la próxima sala; si
era una lista rápida, los minijuegos nuevos que encajen entran solos. Los invitados ven un resumen.

**¿Cómo se elige cada minijuego?** 🎰 **Ruleta** (al azar, como siempre) o 🗳️ **Votación**: antes de cada
minijuego salen 3 candidatos (preferentemente sin jugar todavía en la partida) y todos votan tocando una tarjeta
o con ← → y A. Se puede cambiar el voto hasta que se cierra (12 s, o antes si ya han votado todas las personas;
los bots votan al azar). Gana el más votado; los empates y la falta de votos se sortean con la semilla común.

**Premios del podio**: al final de la partida se reparten hasta 5 premios graciosos según cómo ha ido (🚂 Imparable,
🚀 La gran remontada, 🧠 Cerebrito, ⚡ Rayo veloz, 🤸 Atleta olímpico, 🎢 Montaña rusa, 😩 Casi, casi, 📌 Fijo en el
podio, 🎬 Final de película, 🎈 Salida en falso, 📏 Regularidad suiza, 🏮 Farolillo rojo, ⚔️ Duelo a muerte), como
mucho 2 por jugador. Se calculan igual en todos los equipos a partir del historial y cuentan en tus estadísticas.
En el podio, solo el anfitrión tiene el botón «Volver a la sala»; los demás ven que se está esperando a que lo pulse.

### Personaje y accesorios

En **👕 Personaje** cambias nombre, animal y color, y te pones accesorios en cuatro huecos: 🎩 sombrero, 👓 gafas,
🎀 cuello y ✨ piel. Arrastra sobre el personaje para girarlo. Hay piezas libres desde el principio y otras que se
**desbloquean jugando** (las bloqueadas muestran 🔒 y lo que falta, con su progreso):

| Hueco | Piezas y cómo se consiguen |
|---|---|
| Sombrero | Gorro de fiesta (libre) · Gorra (1 partida) · Gorro de lana (5 partidas) · Chistera (gana 1 partida) · Gorro con hélice (juega 15 minijuegos distintos) · Sombrero vaquero (gana 2 veces Carrera de carretillas) · Casco de obra (gana 2 veces Torre de cajas) · Corona (gana 10 partidas) |
| Gafas | Redondas (libres) · De sol (gana 5 minijuegos) · De corazón (gana 2 veces Parejas) · De buceo (gana 2 veces Pesca rápida) · Monóculo (gana 2 veces Subasta relámpago) · Antifaz (gana 2 veces Linterna) · De estrella (5 premios) |
| Cuello | Pajarita (libre) · Bufanda (3 partidas) · Collar de flores (1 premio) · Medalla (sube al podio 3 veces) · Capa de héroe (gana 3 partidas) |
| Piel | Lisa (libre) · Manchas (juega 20 minijuegos) · Rayas (gana 10 minijuegos) · Lunares (sube al podio 5 veces) · Brillante (gana 25 minijuegos) · Detalles de oro (15 premios) |

Al conseguir una pieza sale un aviso 🎁 y una insignia en el botón 👕 hasta que entras a verla. Los demás jugadores
ven tus accesorios (van en el perfil de la sala) y los bots se visten al azar. Los desbloqueos salen de las
estadísticas locales.

**Parkour**: cuando llegas a la meta puedes **mirar a los demás corredores**; ◀ ▶ (o tocar la pantalla)
cambia a quién sigues.

### Puntos

| Posición | 1.º | 2.º | 3.º | 4.º | resto |
|---|---|---|---|---|---|
| Puntos | 10 | 7 | 5 | 3 | 1 |

Los empates dentro de un minijuego comparten posición y puntos (1, 1, 3…). Si al final hay empate en cabeza,
se juega un **desempate** rápido solo entre los empatados (hasta 3 veces; después, sorteo con la semilla común).

## Minijuegos

| # | Minijuego | Tipo | Idea |
|---|---|---|---|
| 0 | 🥤 Trileros | Observación | Sigue la bola bajo los vasos. 5 rondas: más vasos, más velocidad, cruces dobles y amagos. Elige en secreto. |
| 1 | ⚖️ Equilibrio | Caos físico | Plataforma que se inclina y encoge; embiste a los demás. Último en pie gana. |
| 2 | 🏃 Parkour | Habilidad | Carrera lateral: plataformas móviles, ascensores, martillos, pistones, trampolines. Por orden de llegada. |
| 3 | ⚡ Reflejos | Reflejos | Pulsa al ver el verde; adelantarse penaliza; señales trampa. Menos milisegundos gana. **Es el desempate** (3 rondas). |
| 4 | 🟨 Baldosas | Habilidad | Si te quedas quieto, la baldosa se agrieta y cae; salta los huecos. Último en pie gana. |
| 5 | 🪙 Monedas | Habilidad | Recoge monedas (gemas = 3); embiste para que los demás suelten las suyas. |
| 6 | 🎹 Secuencia | Memoria | Repite la serie de cuatro pulsadores; cada ronda crece. Cada acierto suma y completar la serie da +2; si fallas pierdes esa ronda, pero vuelves en la siguiente. |
| 7 | 🍉 Lluvia de cosas | Esquivar | Caen sandías, yunques y rocas; sus sombras avisan. Dos vidas; aguanta más que nadie. |
| 8 | 🎨 Pintura | Territorio | Pinta el suelo pisándolo; chapuzón con A y botes de pintura. Más casillas gana. |
| 9 | 🥔 Patata bomba | Caos | Pasa la patata tocando a otro antes de que estalle. El último que quede gana. |
| 10 | 🐑 Cuenta ovejas | Observación | Oleadas de animales mezclados (pastan, van y vienen, se esconden tras arbustos). Cuenta solo la especie pedida; a veces la pregunta es sorpresa. Exacto 5, a uno 3, a dos 2, a tres 1. |
| 11 | 🔍 El intruso | Observación | Encuentra el objeto distinto (color, postura, tamaño o detalle). Fallar te deja sin ronda. La 6.ª ronda es la final: un tono casi igual o una pieza diminuta de menos, más tiempo y puntos dobles. |
| 12 | 🎈 Globos | Puntería | Mirilla propia: globos normales +1, dorados +3, enfadados −3. |
| 13 | 🥁 Ritmo | Ritmo | Pulsa al compás cuando la nota llega al tambor: perfecto 3, bien 1, pulsar sin nota −1. |
| 14 | 🎣 Pesca rápida | Reflejos / timing | Lanza con A; cuando el corcho se hunde, engancha y acierta la barra de tensión. Pez 1, gordo 2, dorado 5, bota 0. |
| 15 | 🦉 Estatuas | Nervios | Corre mientras el búho duerme; cuando se gira, ¡quieto! Si te ve moverte, vuelves atrás. Amaga. Por orden de llegada. |
| 16 | 🔨 Topos | Reflejos | Agujeros compartidos: el primer martillazo se lleva el topo. Con casco dos golpes, dorado 3, bomba −3 y aturde. |
| 17 | 🎯 Petanca loca | Precisión | Todos lanzan a la vez hacia el boliche con barra de fuerza; las bolas chocan. 3 rondas (con rocas). 5/3/2/1. |
| 18 | 🔦 Linterna | Exploración | Laberinto a oscuras con linterna: coge las llaves que destellan (doradas 3). El destello deslumbra a quien tengas delante. |
| 19 | 🐌 Carrera de caracoles | Machacar botones | Alterna A y B; repetir botón resbala. Las rachas empujan más; cuesta a mitad. Por orden de llegada. |
| 20 | 🃏 Parejas | Memoria | Por turnos: levanta dos cartas; si son pareja te la llevas y repites, si no pasa el turno (10 s por jugada). Tablero de 20 cartas (24 con 4 o más jugadores); la dorada vale 3. |
| 21 | 🚀 Aterrizaje | Habilidad | Motor (A) y empuje lateral con combustible limitado. Suave, centrado y rápido = más puntos. 5 rondas: la plataforma se estrecha y desde la 2.ª sopla viento, cada vez más fuerte. |
| 22 | 🪢 Comba gigante | Ritmo | Dos animales dan a la cuerda: salta (A) cuando pasa por el suelo. Cada vez más rápida, con pausas trampa y cambios de sentido. Tres vidas; gana quien más salta. |
| 23 | 🛒 Carrera de carretillas | Equipo | Por parejas: uno dirige (←/→) y el otro empuja alternando A y B. Conos que te paran y barro que frena. Si sois impares, uno va solo. |
| 24 | 🪓 Esquiva el péndulo | Esquivar | Cruza un pasillo con 9 hachas que se balancean cada vez más rápido. Un golpe te echa atrás; pasar «por los pelos» desempata. |
| 25 | 🎩 ¿Quién falta? | Memoria | Mira la fila de animalitos con sombrero; tras el apagón, di quién falta o quién ha cambiado. Acertar primero da más; fallar te deja sin ronda. |
| 26 | 👤 Sombras | Observación | ¿Cuál de las cuatro figuras que giran proyecta la sombra de la pantalla? Cada ronda se parecen más y la sombra sale más girada. |
| 27 | ⏱️ Para el reloj | Precisión | Para el cronómetro (A) en el número objetivo. En las últimas rondas el reloj se apaga a mitad: cuenta de cabeza. Clavarlo da extra. |
| 28 | 🍰 Cortar la tarta | Precisión | Un cuchillo va y viene: corta en 2, 3, 4, 5 trozos iguales (y 3 a toda prisa). Hasta 100 puntos de precisión por ronda. |
| 29 | 🔨 Subasta relámpago | Estrategia | 6 cajas a subasta con 12 monedas: A +1, B +3; cada puja reinicia la cuenta atrás. Se ve el tipo de caja pero no el premio (¡algunos restan!). Las monedas que sobran puntúan. |
| 30 | 🏗️ Torre de cajas | Precisión | Por turnos, todos en la misma torre: suelta tu caja desde la grúa. Si el peso de arriba se sale de la caja de abajo, se derrumba. +1, clavada +2; tirar tu caja −1, derribar la torre −3. |
| 31 | 🚪 Muro de puertas | Carrera | Carrera hacia delante cruzando 8 muros de puertas: unas se abren y otras son de pega y te rebotan (y quedan marcadas para todos). Salto con A. |
| 32 | 🛝 Tobogán | Carrera | Bajas solo por un tobogán larguísimo: esquiva rocas y vallas (salta con A), evita el barro y pisa los turbos y rampas. |
| 33 | 🪨 Avalancha | Carrera | Sube la cuesta mientras ruedan bolas de nieve: escóndete tras los pilares, salta las pequeñas (A) y empuja a los demás (B). |
| 34 | 🏓 Ping pong | Duelo (ratón) | Liga de 3 rondas por mesas, cada ronda un partido a 3 tantos contra otro rival (si sois impares, a uno le toca la máquina). A los 40 s gana quien vaya delante; empatados, punto de oro. Cuentan las victorias y luego los tantos. Pala con el ratón o ←/→; clic o ESPACIO justo al golpear = remate. |
| 35 | 🏒 Hockey de mesa | Torneo (ratón) | Eliminatoria por parejas en mesas a la vez: a 3 goles o 30 s (luego gol de oro). El mazo sigue al ratón o a WASD. Campeón arriba del todo. |
| 36 | 🎾 Tenis por equipos | Equipos (ratón) | Dos equipos en una pista: corre hacia donde va a botar la bola (la marca del suelo avisa) y la raqueta golpea sola. Apunta con el ratón; ESPACIO/clic = remate, SHIFT/clic derecho = globo. |
| 37 | 👑 Rey de la colina | Caos físico | Todos en una colina: quien está solo en la cima dorada suma 1 punto por segundo; si compartís la cima, casi nada. La ladera resbala, la cima se encoge y con ESPACIO embistes. |
| 38 | ⛵ Barco que se hunde | Caos físico | El barco se escora hacia donde hay más peso (y con las olas). Si se inclina demasiado, los de ese lado caen al agua; por los costados no hay barandilla. Empuja con ESPACIO. El último a bordo gana. |
| 39 | 🎯 Tiro al plato | Puntería (ratón) | Las lanzadoras disparan platos de arcilla en parábola (cada vez más dobles). Apunta con el ratón (o WASD) y haz clic/ESPACIO: normal +1, dorado +3, los rojos con mecha restan 2. El primer acierto se lo lleva; recarga de 0,35 s. |
| 40 | ✏️ Dibuja la forma | Precisión (ratón) | Sale una figura en la pizarra y todos la repasan a la vez (mantén clic, o WASD + ESPACIO). Nota 0–100 por cobertura y precisión; garabatear no puntúa. 5 rondas; en las dos últimas la guía desaparece: ¡de memoria! |
| 41 | 🪢 Tira y afloja | Equipos | Dos equipos tiran de una cuerda sobre el barro: solo cuenta pulsar ESPACIO (o clic) al ritmo del tambor; fuera de ritmo tropiezas. Al mejor de 3 rondas, con el tambor cada vez más rápido. El equipo pequeño no sale perjudicado. |
| 42 | 🗺️ Mapa a ciegas | Memoria | El camino seguro brilla unos segundos y luego se apaga: crúzalo de memoria saltando de baldosa en baldosa. Pisar una trampa te tira y vuelves a la salida (y queda marcada en rojo para todos). 3 rondas con mapas cada vez más grandes; llegar antes da 5/3/2/1. |
| 43 | 🟦 Suelo de colores | Caos físico | Se anuncia un color y tienes unos segundos para subirte a una baldosa de ese color: las demás se hunden y quien esté encima cae al vacío. Cada ronda hay menos baldosas buenas y menos tiempo; empuja con ESPACIO. El último en pie gana. |
| 44 | 🧲 Imanes | Caos físico | Eres un imán sobre una plataforma flotante: con ESPACIO cambias de polo (iguales se repelen, distintos se atraen) y el cambio da un latigazo a los que tienes cerca. Echa a los demás al vacío; la plataforma se encoge. Puntos por aguantar y +2 por cada caída que provoques. |
| 45 | 🎭 El farol | Engaño | Por turnos, uno es el cajero: ve qué hay en los 3 cofres (💰 +3, 🪙 +1, 💣 −2) y anuncia dónde está el tesoro… diciendo la verdad o no. Los demás eligen a la vez qué cofre abren y se llevan lo que haya; el cajero gana por cada uno que abre la bomba o la moneda. |
| 46 | 🧩 Puzle exprés | Rapidez (ratón) | Todos tenéis la misma imagen desordenada: ponla bien intercambiando piezas (clic en una y clic en otra, o arrastra; también WASD + ESPACIO). Primero un 3×3 y luego un 4×4, con miniatura de ayuda. Terminar antes da 5/3/2/1. |
| 47 | ➗ Cálculo relámpago | Cabeza | Sale una cuenta en la pizarra y cuatro respuestas (flechas, 1-4 o clic). Acertar da 1 punto y los tres más rápidos +3/+2/+1; fallar resta 1. Las cuentas se complican (prioridad de operaciones, paréntesis) y la última vale doble. |
| 48 | 🏃 Relevos | Equipos | Carrera de relevos con vallas: con el testigo, alterna ← → para correr y salta con ESPACIO. El siguiente pulsa ESPACIO cuando su compañero entra en la zona amarilla (cerca de la línea es relevo perfecto); si se adelanta, tropieza. Mismos tramos para los dos equipos: en el pequeño alguien repite. |

El número es su posición en el registro `MINIGAMES`, que solo crece al final. Todos los circuitos, mezclas y
señales salen de la semilla compartida.

Las carreras comparten piezas en `js/minigames/carrera.view.js` (pista, meta, cámara de persecución), y el ping
pong y el hockey en `js/minigames/mesas.js` (liga y cuadro) y `js/minigames/mesa.view.js` (marcador, máquina,
cámaras). Ideas en cartera: escondite de cajas, malabares, pinta tu muro.

Si dos jugadores eligen el mismo color, el anfitrión le asigna otro libre al que llega después (en Pintura
el color es tu territorio).

## Tecnología

- **Three.js 0.160** con módulos ES nativos y `importmap`. **Sin compilación** ni npm en el cliente.
- **Trystero 0.21.8** (WebRTC P2P, señalización por trackers públicos de BitTorrent), vendorizado en `vendor/trystero/`.
  Lleva un parche propio (marcado con «PARCHE PartyGames» en `strategy.js` y `torrent.js`) que cierra las ofertas
  de conexión que nadie contesta; sin él, tras unos minutos se llegaba al límite de RTCPeerConnection del navegador.
- Fuentes **Bungee**, **Lilita One** y **Nunito** (SIL OFL 1.1) en `vendor/fonts/`.
- Sonido 100 % sintetizado con WebAudio. Sin archivos de audio.
- Física propia simple a 60 Hz con paso fijo (`MAX_DT = 1/30`).

### Red

- **Anfitrión autoritativo**: el anfitrión simula, decide resultados y manda instantáneas a 20 Hz; los invitados
  mandan su input (30 Hz, con contadores de pulsaciones para no perder ninguna) y predicen localmente su personaje.
- Eventos en `NET_EVENTS` (`js/net.js`): lista indexada que **solo crece al final**. `expulsar` lleva `{motivo}`:
  `llena` (sala completa) o `expulsado` (lo ha sacado el anfitrión). El índice es el nombre de la
  acción en el cable (`e0`, `e1`…). `listo` = «¡Entendido!» en la presentación; `chat` = mensaje de texto (el
  nombre de quien lo envía lo pone quien lo recibe, según la sala). `voto` = `{r, c}` voto de un invitado en la
  votación del minijuego (el anfitrión manda el estado de la votación dentro de `partida`, campo `vt`).
- Instantáneas = `[cabecera[], jugadores[][], extra]`, arrays con índices fijos que **solo crecen al final**.
- **Semilla compartida** para todo lo aleatorio (orden de minijuegos, mezcla de vasos, inclinación…).
- **Reconexión**: cada jugador tiene una clave persistente (`pg.clave`); si se cae y vuelve con el mismo código
  recupera su hueco y su puntuación. El menú ofrece «Volver a la sala» durante 30 minutos.
- **Migración de anfitrión**: si el anfitrión se va, el jugador conectado más antiguo pasa a serlo y repite el
  minijuego en curso. Si quedan menos de 2 jugadores, la partida termina limpiamente con el podio.
- `?red=local` usa `BroadcastChannel` en vez de WebRTC: varias pestañas del mismo navegador forman una sala
  (útil para probar sin internet; cada pestaña es un jugador distinto).

### Estructura

```
index.html            página (nunca vacía) con importmap
css/style.css
js/main.js            arranque, menús y bucle de paso fijo
js/game.js            sala, flujo de partida, anfitrión/invitado, reconexión y migración
js/net.js             Trystero + sala local + NET_EVENTS
js/match.js           rondas, desempates y votación (lógica pura)
js/selection.js       qué minijuegos entran y listas rápidas (lógica pura)
js/awards.js          premios graciosos del podio (lógica pura)
js/cosmetics.js       accesorios y desbloqueos (lógica pura; ids guardados, ¡no renombrar!)
js/points.js          reparto de puntos y clasificaciones (lógica pura)
js/rng.js             aleatorio determinista con semilla
js/input.js           teclado, ratón (apuntar), mando y táctil
js/render.js          Three.js: escena, partículas, confeti, animales y sus accesorios
js/showcase.js        escenas de menú, vestidor, vestíbulo y podio
js/audio.js           efectos y música con WebAudio
js/ui.js              interfaz DOM
js/chat.js            chat de texto de la sala
js/profile.js         perfil (preparado para cuentas Supabase en el futuro)
js/storage.js         claves de localStorage (¡no renombrar!)
js/stats.js           estadísticas locales
js/analytics.js       PostHog opcional
js/version.js         versión y CHANGELOG
js/minigames/         un módulo de lógica pura + una vista por minijuego; index.js = registro MINIGAMES
tests/                node --test
vendor/               three, trystero y fuentes, con sus licencias
```

### Añadir un minijuego

1. `js/minigames/mijuego.js`: exporta por defecto `{ id, name, icon, kind, desc, controls, duration, createSim, loadView }`.
   `createSim(seed, pids, opts)` devuelve la simulación pura descrita en `js/minigames/common.js`
   (`step`, `action`, `results`, `snapshot`, `applySnapshot`, `botInput`, `dropPlayer`, `hud`, `fx`).
2. `js/minigames/mijuego.view.js`: `createView(ctx)` → `{ update(dt, input, jugando), onTap?, dispose }`.
   `ctx.ui.layer` es la capa DOM del juego por si necesitas controles propios (p. ej. el selector de número
   de Cuenta ovejas); quítalos en `dispose`. `music: false` en la definición apaga la música de fondo.
   En `controls`, `mouse: '…'` activa el ratón: la vista expone `aimAt(sx, sy)` (normalmente con
   `gfx.groundPoint`) y la entrada llega con `aim`, `tx`, `tz`. En los textos usa `[A]`, `[B]` y `[CLIC]`:
   la interfaz los cambia por ESPACIO, SHIFT y clic (o A, B y toca en móvil).
3. Añádelo **al final** de `MINIGAMES` en `js/minigames/index.js`. Los tests genéricos lo prueban solos.

Piezas reutilizables: `js/minigames/quiz.js` monta un juego de preguntas con opciones (acertar primero da más
puntos y fallar bloquea la ronda; lo usan ¿Quién falta? y Sombras). En los juegos de «pulsa en el momento
justo» (Comba, Para el reloj, Cortar la tarta, Torre) la acción lleva el instante que vio quien pulsó y el
anfitrión lo acepta solo dentro de un margen hacia atrás, para que la latencia no castigue a los invitados.

## Desarrollo

Cualquier servidor estático vale:

```bash
python3 -m http.server 8000
```

Tests de la lógica pura:

```bash
node --test tests/*.test.mjs
```

Pruebas en navegador: con `?red=local` se puede montar una sala con varias pestañas del mismo navegador
(cada pestaña es un jugador). Así se han comprobado con Playwright (Chromium sin interfaz) el flujo completo de
partida, la sincronización de los 6 minijuegos entre anfitrión e invitado, la reconexión y la migración de
anfitrión. La conexión WebRTC real entre máquinas distintas (Trystero) hay que probarla a mano.

### Analítica (opcional)

Pon la clave pública de PostHog en `POSTHOG_KEY` (`js/analytics.js`). Sin clave no se envía nada. Se usa la API
HTTP directa (sin autocapture ni grabación de sesiones) y el jugador puede desactivarla en Ajustes.
Eventos: `sala_creada`, `partida_inicio`, `minijuego_fin`, `partida_fin`.

### Cuentas en el futuro

`js/profile.js` define un proveedor de perfil con `load()`, `save()` y `playerKey()`. Para usar Supabase basta
con otro proveedor con la misma interfaz; la clave del jugador sigue siendo la identidad en red.

## Publicación

Es un sitio estático: se puede publicar en **GitHub Pages** (rama/carpeta raíz; incluye `.nojekyll`) o en
cualquier hosting estático. Todas las rutas son relativas.

## Licencias de terceros

- three.js — MIT (`vendor/three/LICENSE`)
- Trystero — MIT (`vendor/trystero/LICENSE`)
- Bungee, Lilita One, Nunito — SIL Open Font License 1.1 (`vendor/fonts/LICENSE-*.txt`)

Todo el contenido del juego (personajes, minijuegos, sonidos) es original.
