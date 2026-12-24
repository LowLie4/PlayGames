// Registro de minijuegos. ¡SOLO SE AÑADE AL FINAL! El índice es estable (las partidas guardadas
// y la red pueden referirse a él), así que nunca se reordena ni se borra un elemento.
import trileros from './trileros.js';
import equilibrio from './equilibrio.js';
import parkour from './parkour.js';
import reflejos from './reflejos.js';
import baldosas from './baldosas.js';
import monedas from './monedas.js';
import secuencia from './secuencia.js';
import lluvia from './lluvia.js';
import pintura from './pintura.js';
import patata from './patata.js';
import ovejas from './ovejas.js';
import intruso from './intruso.js';
import globos from './globos.js';
import ritmo from './ritmo.js';
import pesca from './pesca.js';
import estatuas from './estatuas.js';
import topos from './topos.js';
import petanca from './petanca.js';
import linterna from './linterna.js';
import caracoles from './caracoles.js';
import parejas from './parejas.js';
import aterrizaje from './aterrizaje.js';
import comba from './comba.js';
import carretillas from './carretillas.js';
import pendulos from './pendulos.js';
import quienfalta from './quienfalta.js';
import sombras from './sombras.js';
import reloj from './reloj.js';
import tarta from './tarta.js';
import subasta from './subasta.js';
import torre from './torre.js';
import puertas from './puertas.js';
import tobogan from './tobogan.js';
import avalancha from './avalancha.js';
import pingpong from './pingpong.js';
import hockey from './hockey.js';
import tenis from './tenis.js';
import reycolina from './reycolina.js';
import barco from './barco.js';
import tiroplato from './tiroplato.js';
import dibuja from './dibuja.js';
import tiraafloja from './tiraafloja.js';
import mapaciegas from './mapaciegas.js';
import suelocolor from './suelocolor.js';
import imanes from './imanes.js';
import farol from './farol.js';
import puzle from './puzle.js';
import calculo from './calculo.js';
import relevos from './relevos.js';

export const MINIGAMES = [
  trileros, // 0
  equilibrio, // 1
  parkour, // 2
  reflejos, // 3
  baldosas, // 4
  monedas, // 5
  secuencia, // 6
  lluvia, // 7
  pintura, // 8
  patata, // 9
  ovejas, // 10
  intruso, // 11
  globos, // 12
  ritmo, // 13
  pesca, // 14
  estatuas, // 15
  topos, // 16
  petanca, // 17
  linterna, // 18
  caracoles, // 19
  parejas, // 20
  aterrizaje, // 21
  comba, // 22
  carretillas, // 23
  pendulos, // 24
  quienfalta, // 25
  sombras, // 26
  reloj, // 27
  tarta, // 28
  subasta, // 29
  torre, // 30
  puertas, // 31
  tobogan, // 32
  avalancha, // 33
  pingpong, // 34
  hockey, // 35
  tenis, // 36
  reycolina, // 37
  barco, // 38
  tiroplato, // 39
  dibuja, // 40
  tiraafloja, // 41
  mapaciegas, // 42
  suelocolor, // 43
  imanes, // 44
  farol, // 45
  puzle, // 46
  calculo, // 47
  relevos, // 48
];

export const TIEBREAK_GAME = 'reflejos';
export const byId = (id) => MINIGAMES.find((m) => m.id === id);
export const poolIds = () => MINIGAMES.filter((m) => !m.hidden).map((m) => m.id);
