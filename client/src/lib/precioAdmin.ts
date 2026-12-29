import type { Familia, Precio } from '../types'
import { CANTIDAD_MAXIMA } from './requisitos'

// espejo de MONTO_MAXIMO en server/src/lib/validacion.ts
export const MONTO_MAXIMO = 100_000_000
export const ERROR_PRECIO_MAXIMO = 'El precio admite hasta $100.000.000. Revisa que no sobren ceros.'
export const ERROR_ESCALA_IMPOSIBLE = 'Ninguna escala puede empezar en más de 10.000 unidades: es lo máximo que se puede pedir.'

export interface EscalaEscrita {
  desde: string
  precio: string
}

// espejo del minimo de superficies en server/src/modules/catalog/catalog.service.ts
export const MINIMO_SUPERFICIES = 12

export const ERROR_PRECIO = 'Escribe el precio en pesos, sin decimales y mayor que 0. Por ejemplo, 45.000.'
export const ERROR_ESCALA = `Cada escala empieza en ${MINIMO_SUPERFICIES} unidades o más, en números enteros.`

/**
 * Lee un precio como se escribe en Colombia: "45000", "45.000" o "$45.000".
 * @returns El valor en pesos, o null si no es un entero mayor que 0 (con coma o con un punto que no separa miles).
 */
export function leerPesos(texto: string): number | null {
  const limpio = texto.trim().replace(/^\$\s*/, '')
  if (!/^(\d+|\d{1,3}(\.\d{3})+)$/.test(limpio)) return null
  const valor = Number(limpio.replace(/\./g, ''))
  return valor > 0 ? valor : null
}

/**
 * Arma el precio que espera la API según la familia: escalas en superficies, unitario en las demás.
 * @returns El precio, o el texto del error para mostrar en el formulario.
 */
export function construirPrecio(
  familia: Familia,
  unitario: string,
  escalas: EscalaEscrita[],
): { precio: Precio } | { error: string } {
  if (familia !== 'superficies') {
    const valor = leerPesos(unitario)
    if (valor === null) return { error: ERROR_PRECIO }
    if (valor > MONTO_MAXIMO) return { error: ERROR_PRECIO_MAXIMO }
    return { precio: { unitario: valor, escalas: [] } }
  }
  const leidas = []
  for (const escala of escalas) {
    const cantidadMinima = Number(escala.desde)
    if (!Number.isInteger(cantidadMinima) || cantidadMinima < MINIMO_SUPERFICIES) return { error: ERROR_ESCALA }
    if (cantidadMinima > CANTIDAD_MAXIMA) return { error: ERROR_ESCALA_IMPOSIBLE }
    const precioUnitario = leerPesos(escala.precio)
    if (precioUnitario === null) return { error: ERROR_PRECIO }
    if (precioUnitario > MONTO_MAXIMO) return { error: ERROR_PRECIO_MAXIMO }
    leidas.push({ cantidadMinima, precioUnitario })
  }
  return { precio: { unitario: null, escalas: leidas } }
}

/** Si alguna escala de mas unidades cuesta mas por unidad que una de menos: casi siempre es un error de digitacion. */
export function escalasQueSuben({ escalas }: Precio): boolean {
  const orden = [...escalas].sort((a, b) => a.cantidadMinima - b.cantidadMinima)
  return orden.some((e, i) => i > 0 && e.precioUnitario > orden[i - 1]!.precioUnitario)
}

/** Un monto en pesos para mostrar: $45.000. */
export const pesos = (n: number) => `$${n.toLocaleString('es-CO')}`
