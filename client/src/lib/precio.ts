import type { Precio } from '../types'

/**
 * Formatea el precio para mostrar en tarjeta o detalle de producto.
 * Para la familia superficies (escalas) muestra "Desde $X c/u (mín. N unidades)" apuntando
 * a la escala de menor cantidad mínima — que es el precio de entrada real, no el más bajo posible.
 * Para precio unitario fijo muestra "$X". Si no hay precio definido devuelve "Precio a consultar".
 * @param precio - Objeto Precio con unitario y/o escalas. Puede faltar o venir incompleto en documentos
 * antiguos, que la API entrega tal como están guardados.
 * @returns Cadena lista para mostrar en la UI.
 */
export function formatearPrecio(precio?: Partial<Precio> | null): string {
  const escalas = precio?.escalas ?? []
  if (escalas.length > 0) {
    // la escala de menor cantidad minima es el punto de entrada real - "desde" apunta ahi, no al precio mas bajo posible
    const entrada = [...escalas].sort((a, b) => a.cantidadMinima - b.cantidadMinima)[0]
    return `Desde $${entrada.precioUnitario.toLocaleString('es-CO')} c/u (mín. ${entrada.cantidadMinima} unidades)`
  }
  if (precio?.unitario != null) {
    return `$${precio.unitario.toLocaleString('es-CO')}`
  }
  return 'Precio a consultar'
}

/**
 * Calcula el total para una cantidad puntual, usado en PedidoFormPage.
 * Para superficies (escalas) aplica la escala de mayor cantidadMinima que la cantidad pedida cubra.
 * Si la cantidad no alcanza el mínimo de ninguna escala, devuelve null (no se muestra precio engañoso).
 * Para precio unitario fijo, siempre hay resultado mientras haya precio definido.
 * @param precio - Objeto Precio con unitario y/o escalas.
 * @param cantidad - Cantidad solicitada (entero positivo).
 * @returns Objeto { total, unitario } o null si no hay información suficiente para cotizar.
 */
export function calcularPrecioTotal(
  precio: Partial<Precio> | null | undefined,
  cantidad: number
): { total: number; unitario: number } | null {
  const escalas = precio?.escalas ?? []
  if (escalas.length > 0) {
    // la escala aplicable es la de mayor cantidadMinima que la cantidad pedida todavia cubre
    const aplicable = [...escalas]
      .sort((a, b) => a.cantidadMinima - b.cantidadMinima)
      .filter((e) => cantidad >= e.cantidadMinima)
      .pop()
    if (!aplicable) return null
    return { total: aplicable.precioUnitario * cantidad, unitario: aplicable.precioUnitario }
  }
  if (precio?.unitario != null) {
    return { total: precio.unitario * cantidad, unitario: precio.unitario }
  }
  return null
}

export type PartesPrecio =
  | { tipo: 'unidad'; valor: number }
  | { tipo: 'escala'; valor: number; minimo: number }
  | { tipo: 'consultar' }

/**
 * Descompone el precio para que la tarjeta y el detalle le den pesos visuales distintos a cada parte.
 * @param precio - Objeto Precio con unitario y/o escalas.
 * @returns Unidad, escala (con el punto de entrada: la escala de menor mínimo) o "consultar".
 */
export function partesPrecio(precio?: Partial<Precio> | null): PartesPrecio {
  const escalas = precio?.escalas ?? []
  if (escalas.length > 0) {
    const entrada = [...escalas].sort((a, b) => a.cantidadMinima - b.cantidadMinima)[0]
    return { tipo: 'escala', valor: entrada.precioUnitario, minimo: entrada.cantidadMinima }
  }
  if (precio?.unitario != null) return { tipo: 'unidad', valor: precio.unitario }
  return { tipo: 'consultar' }
}

/**
 * Precio comparable para ordenar el catálogo.
 * @param precio - Objeto Precio.
 * @returns El precio unitario o el de entrada de la escala; null si no tiene precio.
 */
export function precioParaOrden(precio?: Partial<Precio> | null): number | null {
  const partes = partesPrecio(precio)
  return partes.tipo === 'consultar' ? null : partes.valor
}

/**
 * Formatea pesos colombianos: separador de miles con punto, sin decimales.
 * @param valor - Monto entero en pesos.
 * @returns Ej. "$45.000".
 */
export function formatearPesos(valor: number): string {
  return `$${valor.toLocaleString('es-CO', { maximumFractionDigits: 0 })}`
}
