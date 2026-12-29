import type { Precio } from '../types'
import { formatearPesos, partesPrecio } from './precio'

// La lámina de presentación de un producto: la foto y un marco de color con el nombre y el precio.

/** Pixeles RGBA de la foto, como los entrega un canvas. */
export interface Pixeles {
  ancho: number
  alto: number
  datos: Uint8ClampedArray
}

type Rgb = [number, number, number]

// espejo de --morado-500, --tinta-900 y los colores de la marca (styles/tokens.css): aqui se calcula con ellos
export const COLOR_MARCA = '#853DA2'
export const MUESTRAS_MARCA = [COLOR_MARCA, '#F6C21B', '#70CECC', '#F9F3E9', '#2B2B2A']
const TINTA = '#2B2B2A'

const aHex = (c: Rgb) => `#${c.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`.toUpperCase()
const distancia = (a: Rgb, b: Rgb) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])
const media = (l: Rgb[]): Rgb => [0, 1, 2].map((k) => l.reduce((s, p) => s + p[k], 0) / l.length) as Rgb

// el predominante es el grupo con mas pixeles, no el promedio de la foto: cada grupo se afina con los
// pixeles cercanos a su centro, para no partir un mismo color entre dos casillas vecinas
function grupos(px: Rgb[]): Rgb[] {
  const casillas = new Map<number, Rgb[]>()
  for (const p of px) {
    const clave = (p[0] >> 5) * 64 + (p[1] >> 5) * 8 + (p[2] >> 5)
    const casilla = casillas.get(clave)
    if (casilla) casilla.push(p)
    else casillas.set(clave, [p])
  }
  return [...casillas.values()]
    .sort((a, b) => b.length - a.length)
    .slice(0, 24) // de ahi en adelante son restos: no llegan a ser muestra
    .map((g) => {
      const centro = media(g)
      return media(px.filter((p) => distancia(p, centro) < 40))
    })
}

/**
 * Colores de una foto: el predominante (el que la lámina usa por defecto) y hasta cinco muestras distintas.
 * El predominante no cuenta blancos, grises ni negros (el fondo y las sombras casi siempre ganan), salvo que
 * la foto casi no tenga color. El que más ocupa queda igual entre las muestras.
 * @returns null si la imagen no tiene píxeles visibles.
 */
export function coloresDeFoto({ datos }: Pixeles): { predominante: string; muestras: string[] } | null {
  const px: Rgb[] = []
  for (let i = 0; i < datos.length; i += 4) if (datos[i + 3] > 200) px.push([datos[i], datos[i + 1], datos[i + 2]])
  if (px.length === 0) return null

  const distintos: Rgb[] = []
  for (const c of grupos(px)) {
    if (distintos.every((o) => distancia(c, o) >= 70)) distintos.push(c)
    if (distintos.length === 5) break
  }
  const conColor = px.filter((p) => Math.max(...p) - Math.min(...p) >= 60)
  const predominante = aHex(conColor.length > px.length * 0.08 ? grupos(conColor)[0] : distintos[0])
  const muestras = [...new Set([predominante, ...distintos.map(aHex)])].slice(0, 5)
  return { predominante, muestras }
}

/**
 * Color en un punto de la foto (el gotero): promedio de los 3×3 píxeles alrededor.
 * @param x - Posición horizontal de 0 (izquierda) a 1 (derecha).
 * @param y - Posición vertical de 0 (arriba) a 1 (abajo).
 */
export function colorEnPunto({ ancho, alto, datos }: Pixeles, x: number, y: number): string {
  const limitar = (v: number, max: number) => Math.min(max - 1, Math.max(0, v))
  const cx = limitar(Math.floor(x * ancho), ancho)
  const cy = limitar(Math.floor(y * alto), alto)
  const vecinos: Rgb[] = []
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      const px = cx + dx
      const py = cy + dy
      if (px < 0 || py < 0 || px >= ancho || py >= alto) continue
      const o = (py * ancho + px) * 4
      // en el borde entre dos colores se queda con el del punto, no con la mezcla
      const centro = (cy * ancho + cx) * 4
      const p: Rgb = [datos[o], datos[o + 1], datos[o + 2]]
      if (distancia(p, [datos[centro], datos[centro + 1], datos[centro + 2]]) < 40) vecinos.push(p)
    }
  }
  return aHex(media(vecinos))
}

function luminancia(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const v = parseInt(hex.slice(i, i + 2), 16) / 255
    return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

/**
 * Color del texto sobre el marco: blanco o tinta, el que más contraste dé. En los tonos medios donde ninguno
 * llega a 4,5 a 1 se usa negro, que siempre alcanza.
 */
export function textoSobre(fondo: string): { nombre: 'blanco' | 'oscuro' | 'negro'; css: string; contraste: number } {
  const L = luminancia(fondo)
  const blanco = { nombre: 'blanco' as const, css: 'var(--tinta-000)', contraste: 1.05 / (L + 0.05) }
  const tinta = { nombre: 'oscuro' as const, css: 'var(--tinta-900)', contraste: (L + 0.05) / (luminancia(TINTA) + 0.05) }
  const mejor = blanco.contraste >= tinta.contraste ? blanco : tinta
  if (mejor.contraste >= 4.5) return mejor
  const negro = { nombre: 'negro' as const, css: 'black', contraste: (L + 0.05) / 0.05 }
  return negro.contraste >= blanco.contraste ? negro : blanco
}

/** Ancho de diseño de la lámina y del texto dentro de ella; los tamaños se expresan sobre este ancho. */
export const ANCHO_LAMINA = 600
const ANCHO_TITULO = 536

function lineas(texto: string, tam: number, medir: (t: string, tam: number) => number): number {
  let n = 1
  let linea = ''
  for (const palabra of texto.trim().split(/\s+/)) {
    const prueba = linea ? `${linea} ${palabra}` : palabra
    if (medir(prueba, tam) <= ANCHO_TITULO) {
      linea = prueba
      continue
    }
    // una palabra sola que no cabe: a este tamano no sirve
    if (medir(palabra, tam) > ANCHO_TITULO) return Infinity
    n += 1
    linea = palabra
  }
  return n
}

/**
 * Tamaño del título según su largo: el más grande que quepa en una línea, si no en dos, si no en tres.
 * Nunca baja de 28 ni corta el texto; con nombres larguísimos el título ocupa más líneas.
 * @param medir - Ancho en píxeles del texto a ese tamaño.
 */
export function tamanoTitulo(nombre: string, medir: (texto: string, tam: number) => number): number {
  const escalones: [number, number[]][] = [
    [1, [60, 56, 52, 48]],
    [2, [52, 48, 44, 40, 36]],
    [3, [36, 32, 30]],
  ]
  for (const [maximo, tamanos] of escalones) {
    const tam = tamanos.find((t) => lineas(nombre, t, medir) <= maximo)
    if (tam) return tam
  }
  return 28
}

/** El precio como lo dice la lámina: una línea pequeña encima y la cifra grande. */
export function precioLamina(precio?: Partial<Precio> | null): { antes: string; cifra: string; conCifra: boolean } {
  const partes = partesPrecio(precio)
  if (partes.tipo === 'consultar') return { antes: '', cifra: 'A cotizar', conCifra: false }
  const antes = partes.tipo === 'escala' ? `desde · mínimo ${partes.minimo} unidades` : 'por unidad'
  return { antes, cifra: formatearPesos(partes.valor), conCifra: true }
}
