// Versión del juego y registro de cambios (en español, lo más reciente primero).
export const VERSION = '0.4.1';
export const GAME_NAME = 'PartyGames';

export const CHANGELOG = [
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
