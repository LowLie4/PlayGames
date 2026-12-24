// Versión del juego y registro de cambios (en español, lo más reciente primero).
export const VERSION = '0.12.0';
export const GAME_NAME = 'PartyGames';

export const CHANGELOG = [
  {
    version: '0.12.0',
    fecha: '2026-12-24',
    cambios: [
      'Seis minijuegos nuevos (ya son 49): Suelo de colores, Imanes, El farol, Puzle exprés, Cálculo relámpago y Relevos.',
      'Suelo de colores: se anuncia un color y hay que subirse a una baldosa de ese color antes de que las demás se hundan; cada ronda, menos baldosas y menos tiempo.',
      'Imanes: cada jugador es un imán; cambia de polo para repeler o atraer a los demás y échalos de una plataforma que se encoge.',
      'El farol: por turnos, uno sabe qué hay en los tres cofres y anuncia dónde está el tesoro; los demás deciden si se lo creen. ¡Abrir la bomba resta!',
      'Puzle exprés: la misma imagen desordenada para todos; intercambia piezas con el ratón (clic-clic o arrastrando) y termina antes que nadie. Primero 3×3 y luego 4×4.',
      'Cálculo relámpago: resuelve la cuenta de la pizarra antes que nadie eligiendo entre cuatro respuestas (con trampas de prioridad de operaciones); la última pregunta vale doble.',
      'Relevos: carrera por equipos con vallas; alterna ← → para correr, salta con ESPACIO y coge el testigo dentro de la zona amarilla (¡sin adelantarte!).',
      'Arreglado: con los controles táctiles activados, tocar la pantalla ya funciona en Tiro al plato y en los juegos que se juegan tocando.',
      'Arreglado: un error al limpiar la escena entre minijuegos con objetos de varios materiales.',
    ],
  },
  {
    version: '0.11.0',
    fecha: '2026-12-24',
    cambios: [
      'Seis minijuegos nuevos (ya son 43): Rey de la colina, Barco que se hunde, Tiro al plato, Dibuja la forma, Tira y afloja y Mapa a ciegas.',
      'Rey de la colina: quédate solo en la cima dorada para sumar puntos; la ladera resbala, la cima se encoge y puedes embestir.',
      'Barco que se hunde: el barco se escora hacia donde hay más peso; si se inclina demasiado, los de ese lado caen al agua. El último a bordo gana.',
      'Tiro al plato: las lanzadoras disparan platos de arcilla; apunta con el ratón y rómpelos (dorados +3). ¡Cuidado con los rojos, que restan 2!',
      'Dibuja la forma: repasa la figura de la pizarra con el ratón (nota de 0 a 100 según lo parecida que quede); en las dos últimas rondas hay que dibujarla de memoria.',
      'Tira y afloja: dos equipos tiran de una cuerda sobre un charco de barro; solo cuenta pulsar al ritmo del tambor, que acelera en cada ronda (al mejor de 3).',
      'Mapa a ciegas: memoriza el camino seguro mientras brilla y crúzalo a oscuras saltando de baldosa en baldosa; las trampas que alguien pisa quedan marcadas para todos.',
    ],
  },
  {
    version: '0.10.3',
    fecha: '2026-12-12',
    cambios: [
      'Arreglado: tras un rato con la sala abierta, el navegador daba el error «Cannot create so many PeerConnections» y dejaba de conectar. La librería P2P abría conexiones nuevas en cada aviso a los trackers y nunca cerraba las que nadie usaba; ahora se cierran.',
    ],
  },
  {
    version: '0.10.2',
    fecha: '2026-12-12',
    cambios: [
      'Secuencia: si fallas, solo pierdes esa ronda; en la siguiente vuelves a jugar. Cada acierto suma 1 y completar la serie, +2.',
      'Aterrizaje: ahora son 5 rondas, con la plataforma cada vez más estrecha y el viento cada vez más fuerte.',
      'Ping pong: cada ronda es un partido a 3 tantos (ya no se corta por tiempo a mitad de partido). Si se alarga, a los 40 s gana quien vaya delante, y si van empatados, punto de oro. La liga la gana quien más partidos gane.',
    ],
  },
  {
    version: '0.10.1',
    fecha: '2026-12-11',
    cambios: [
      'En el podio final, el botón «Volver a la sala» solo le sale al anfitrión; los demás ven «Esperando a que el anfitrión vuelva a la sala…».',
      '«¡Entendido!» en la presentación del minijuego responde en cuanto aparece el cartel (antes no hacía caso hasta pasados unos segundos).',
    ],
  },
  {
    version: '0.10.0',
    fecha: '2026-12-11',
    cambios: [
      'Seis minijuegos nuevos (ya son 37): tres carreras 3D hacia delante, ping pong, hockey de mesa y tenis por equipos.',
      'Muro de puertas: cruza 8 muros eligiendo puerta; las de pega te rebotan y quedan marcadas para todos.',
      'Tobogán: bajas solo a toda velocidad; esquiva rocas y vallas, evita el barro y pisa turbos y rampas.',
      'Avalancha: sube la cuesta escondiéndote de las bolas de nieve tras los pilares; puedes saltar y empujar.',
      'Ping pong: liga de 3 rondas en mesas a la vez, cada ronda contra otro rival (o contra la máquina si sois impares).',
      'Hockey de mesa: torneo por eliminatorias con varias mesas a la vez, a 3 goles con gol de oro.',
      'Tenis por equipos: muévete hacia donde va a botar la bola; apunta, remata o tira un globo.',
      'Ratón: en ping pong, hockey y tenis se apunta con el puntero; clic izquierdo y derecho son las acciones.',
      'Los textos de controles ahora hablan de teclado y ratón (ESPACIO, SHIFT, clic) en vez de botones de mando; en móvil siguen diciendo A, B y toca.',
      'El intruso tiene una ronda final dificilísima (un tono casi igual o una pieza diminuta de menos) que vale el doble.',
    ],
  },
  {
    version: '0.9.0',
    fecha: '2026-12-10',
    cambios: [
      'Menú principal nuevo: tu personaje a un lado, los botones al otro y una barra abajo con ajustes, estadísticas y novedades.',
      'Pantalla 👕 Personaje: nombre, animal, color y accesorios (sombreros, gafas, cosas para el cuello y pieles). Arrastra para girarlo.',
      'Accesorios desbloqueables jugando: gorra, chistera, corona, gafas de sol, capa de héroe, rayas, piel brillante, detalles de oro… Cada uno dice qué falta para conseguirlo.',
      'El anfitrión puede elegir qué minijuegos entran en la partida, con listas rápidas (solo botones, de cabeza, cortos…) o uno a uno. Se recuerda para la próxima vez.',
      'Nuevo modo de elección: votación. Antes de cada minijuego salen 3 candidatos y todos votan (se puede cambiar de idea hasta que se cierra).',
      'Premios graciosos en el podio final: Imparable, La gran remontada, Cerebrito, Farolillo rojo, Casi casi… Cuentan para desbloquear accesorios.',
      'Los bots también se visten con accesorios al azar.',
    ],
  },
  {
    version: '0.8.1',
    fecha: '2026-12-08',
    cambios: [
      'Arreglado: a veces no se podía pulsar en el menú de la sala. El texto grande invisible que queda tras un «¡PERFECTO!» o similar tapaba una franja de la pantalla.',
      'Arreglado: los paneles e indicaciones de los minijuegos (y la zona de los botones táctiles) ya no se comen los toques sobre la escena.',
    ],
  },
  {
    version: '0.8.0',
    fecha: '2026-12-08',
    cambios: [
      'Nueve minijuegos nuevos (ya son 31): Comba gigante, Carrera de carretillas, Esquiva el péndulo, ¿Quién falta?, Sombras, Para el reloj, Cortar la tarta, Subasta relámpago y Torre de cajas.',
      'Comba gigante: salta la cuerda cuando pasa por el suelo; acelera, hace pausas trampa y cambia de sentido. Tres vidas.',
      'Carrera de carretillas: por parejas, uno dirige y el otro empuja alternando A y B entre conos y barro.',
      'Esquiva el péndulo: cruza un pasillo de hachas que se balancean; pasar por los pelos desempata.',
      '¿Quién falta?: memoriza la fila de animalitos con sombrero y, tras el apagón, di quién falta o quién ha cambiado.',
      'Sombras: adivina cuál de las cuatro figuras que giran proyecta la sombra.',
      'Para el reloj: para el cronómetro en el número objetivo; al final se apaga a mitad y hay que contar de cabeza.',
      'Cortar la tarta: corta trozos iguales con un cuchillo que va y viene cada vez más rápido.',
      'Subasta relámpago: puja +1 o +3 por cajas de premio desconocido (algunas restan); las monedas que sobran puntúan.',
      'Torre de cajas: por turnos, apila cajas en la misma torre con una grúa; si queda descompensada, se derrumba.',
    ],
  },
  {
    version: '0.7.2',
    fecha: '2026-12-08',
    cambios: [
      'El anfitrión puede expulsar jugadores (y bots) en la sala: ✖ en su tarjeta y un segundo toque para confirmar.',
      'Quien es expulsado vuelve al inicio con un aviso y el botón «Volver a la sala» para entrar de nuevo cuando quiera.',
    ],
  },
  {
    version: '0.7.1',
    fecha: '2026-12-08',
    cambios: [
      'Parejas ahora es por turnos: en tu turno levantas dos cartas; si son pareja te la llevas y vuelves a jugar, si no le toca al siguiente.',
      'Parejas: 10 s por jugada (con barra de tiempo), aviso de a quién le toca y aro bajo su personaje; si se acaba el tiempo pasa el turno.',
      'Parejas: un solo tablero más grande (20 cartas, 24 con 4 o más jugadores) y mucho más tiempo: termina al llevarse la última pareja (tope de 170 s).',
    ],
  },
  {
    version: '0.7.0',
    fecha: '2026-12-08',
    cambios: [
      'La presentación de cada minijuego dura ahora hasta 30 s (antes 14): hay tiempo de sobra para leerla. «¡Entendido!» se puede pulsar a partir de 4 s.',
      'Durante la cuenta atrás se repiten la descripción y los controles del minijuego.',
      'Botón ❔ en pleno juego para volver a ver las instrucciones.',
      'Chat de texto en las salas en red (botón 💬 o tecla T): en el vestíbulo y durante la partida, con burbujas y aviso de mensajes sin leer.',
      'Parkour: al llegar a la meta puedes mirar a los corredores que siguen en carrera y cambiar con ◀ ▶.',
    ],
  },
  {
    version: '0.6.0',
    fecha: '2026-12-07',
    cambios: [
      'Tres minijuegos nuevos (ya son 22): Carrera de caracoles, Parejas y Aterrizaje.',
      'Carrera de caracoles: alterna A y B; repetir botón te hace resbalar, las rachas empujan más y hay una cuesta.',
      'Parejas: un tablero común boca abajo; todos levantan a la vez y quien completa una pareja se la lleva (estrellas doradas = 3). Tres tableros.',
      'Aterrizaje: baja tu cohete con el motor y combustible limitado; suave, centrado y rápido da más puntos. Viento en las rondas 2 y 3.',
      'Presentación de cada minijuego más larga (hasta 14 s) con barra de tiempo y botón «¡Entendido!» (o A): cuando todos lo pulsan, empieza antes.',
      'Presentación compacta en móviles apaisados para que se lea entera.',
      'Las pulsaciones de A/B se cuentan por evento: ya no se pierde un toque muy rápido (y una A pulsada en la presentación no se cuela en el juego).',
    ],
  },
  {
    version: '0.5.0',
    fecha: '2026-12-07',
    cambios: [
      'Cinco minijuegos nuevos (ya son 19): Pesca rápida, Estatuas, Topos, Petanca loca y Linterna.',
      'Pesca rápida: lanza, espera a que pique (ojo con los amagos del corcho) y acierta la barra de tensión. Peces dorados y botas viejas.',
      'Estatuas: el búho duerme, se gira y a veces amaga; si te ve moverte retrocedes. Cuando llega el primero quedan 15 segundos.',
      'Topos: agujeros compartidos, topos con casco, dorados y bombas que aturden.',
      'Petanca loca: todos lanzan a la vez con puntería y barra de fuerza; las bolas chocan y hay rocas en las rondas 2 y 3.',
      'Linterna: laberinto a oscuras, cada uno con su foco; las llaves destellan y el destello (A) deslumbra a los rivales.',
      'Modo noche en el escenario y sonidos nuevos (búho, martillazo, choque de bolas).',
    ],
  },
  {
    version: '0.4.1',
    fecha: '2026-12-07',
    cambios: [
      'Cuenta ovejas renovado: los animales llegan en oleadas (con rezagados), más despacio y más mezclados.',
      'Especie a contar y despistes al azar en cada ronda; en las difíciles, los que más se parecen (ovejas blancas, negras y cabras nuevas).',
      'Animales que se paran a pastar, que vienen por los dos lados y arbustos que los tapan.',
      'Pregunta sorpresa en la última ronda (a veces): no sabes qué contar hasta el final.',
      'Más margen al puntuar: exacto 5, por uno 3, por dos 2, por tres 1.',
      'El tope de tiempo de cada minijuego usa el reloj de la simulación: un móvil lento ya no corta la partida antes de tiempo.',
    ],
  },
  {
    version: '0.4.0',
    fecha: '2026-12-07',
    cambios: [
      'Ocho minijuegos nuevos: Secuencia, Lluvia de cosas, Pintura, Patata bomba, Cuenta ovejas, El intruso, Globos y Ritmo (ya son 14).',
      'Trileros más difícil: 5 rondas, hasta 5 vasos, cruces dobles a la vez, amagos y mezclas que se aceleran; menos tiempo para elegir.',
      'La ruleta ya no destripa el minijuego: un telón tapa el escenario y el HUD hasta que se revela.',
      'Si dos jugadores llevan el mismo color, el que llega después recibe uno libre.',
      'Nuevos sonidos (notas, globos, explosión, ritmo) y controles con flechas arriba/abajo.',
    ],
  },
  {
    version: '0.3.0',
    fecha: '2026-12-07',
    cambios: [
      'Fase 3: pulido para móvil (pantalla completa, aviso para girar el móvil, joystick y botones táctiles).',
      'Estadísticas locales: partidas, victorias, podios y resultados por minijuego.',
      'Reacciones con emojis en el marcador.',
      'Red más robusta: la clave de ronda incluye el minijuego y tras migrar de anfitrión el minijuego se repite desde cero.',
    ],
  },
  {
    version: '0.2.0',
    fecha: '2026-12-07',
    cambios: [
      'Fase 2: cuatro minijuegos nuevos.',
      'Parkour: carrera lateral con plataformas móviles, ascensores, martillos, pistones y trampolines.',
      'Reflejos: pulsa al ver el verde; adelantarse penaliza y hay señales trampa. También es el desempate (3 rondas).',
      'Baldosas: si te quedas quieto, la baldosa se agrieta y cae. ¡No te pares!',
      'Monedas: recoge monedas y gemas; embiste para que los demás suelten las suyas.',
      'Bots más agresivos en Equilibrio y plataforma que encoge más.',
    ],
  },
  {
    version: '0.1.0',
    fecha: '2026-12-07',
    cambios: [
      'Fase 1: salas P2P con código, vestíbulo, flujo de partida completo y marcador animado.',
      'Minijuegos: Trileros (observación) y Equilibrio (caos físico).',
      'Bots para rellenar la sala y modo práctica en solitario.',
      'Reconexión con la misma puntuación y migración de anfitrión.',
    ],
  },
];
