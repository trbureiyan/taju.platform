import type { Familia, Precio } from '../types'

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
    return valor === null ? { error: ERROR_PRECIO } : { precio: { unitario: valor, escalas: [] } }
  }
  const leidas = []
  for (const escala of escalas) {
    const cantidadMinima = Number(escala.desde)
    if (!Number.isInteger(cantidadMinima) || cantidadMinima < MINIMO_SUPERFICIES) return { error: ERROR_ESCALA }
    const precioUnitario = leerPesos(escala.precio)
    if (precioUnitario === null) return { error: ERROR_PRECIO }
    leidas.push({ cantidadMinima, precioUnitario })
  }
  return { precio: { unitario: null, escalas: leidas } }
}
