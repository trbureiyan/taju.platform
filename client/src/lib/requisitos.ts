import type { Familia, Precio } from '../types'

// espejo de server/src/modules/pedidos/pedidos.requisitos.ts: si cambia una regla, cambia en los dos lados.
// El formulario la usa para avisar antes del envio; el server es quien la hace cumplir.
const FAMILIAS_CON_REFERENCIA_OBLIGATORIA: readonly Familia[] = ['toppers']

export const MENSAJE_FALTA_FECHA =
  'Nos falta la fecha en que la necesitas. Sin ese dato no podemos saber si llegamos a producirla.'
export const MENSAJE_FALTA_REFERENCIA = 'Adjunta una imagen de referencia. Sin verla no podemos cotizar tu pedido.'
export const MENSAJE_FECHA_SIN_SERVICIO = 'No hacemos entregas los domingos, los festivos ni el 31 de diciembre. Elige otro día.'
export const MENSAJE_HORA_SIN_SERVICIO = 'A esa hora no entregamos. Elige una hora de la lista.'
export const MENSAJE_FECHA_PASADA =
  'Esa fecha ya pasó. Elige una a partir de mañana, que es lo mínimo que necesitamos para producir.'

// espejo de los topes del servidor (provisionales, QA DEV-003)
export const MEDIDA_MAXIMA_CM = 1000
export const CANTIDAD_MAXIMA = 10_000
export const MENSAJE_MEDIDA_MAXIMA =
  'La medida admite hasta 1.000 cm. Si necesitas algo más grande, escríbenos por WhatsApp.'
export const MENSAJE_CANTIDAD_MAXIMA =
  'Desde aquí se piden hasta 10.000 unidades. Para más, escríbenos por WhatsApp.'
export const MENSAJE_FECHA_LEJANA =
  'Recibimos pedidos con fecha de hasta un año. Si es para más adelante, escríbenos por WhatsApp.'

/** Espejo de mensajeCantidadMinima del servidor: que paso, por que y que hacer. */
export function mensajeCantidadMinima(minimo: number): string {
  return `Este producto se pide desde ${minimo} unidades: el precio por escala solo aplica a partir de ahí. Sube la cantidad o escríbenos por WhatsApp si necesitas menos.`
}

/** Minimo de unidades de un producto: la menor escala, o 1 si no tiene escalas. */
export function cantidadMinimaDe(precio?: Partial<Precio> | null): number {
  const escalas = precio?.escalas ?? []
  return escalas.length > 0 ? Math.min(...escalas.map((e) => e.cantidadMinima)) : 1
}

export const REGEX_CELULAR = /^3\d{9}$/
export const MENSAJE_CELULAR =
  'Escribe tu celular de 10 dígitos, empieza en 3. Es el número por el que te escribimos.'

/** @returns true si la familia no se puede cotizar sin ver una imagen de referencia. */
export function exigeReferencia(familia: Familia): boolean {
  return FAMILIAS_CON_REFERENCIA_OBLIGATORIA.includes(familia)
}

/**
 * Deja solo los digitos del celular y quita el indicativo de Colombia si viene pegado.
 * Un numero incompleto se devuelve tal cual, para que la validacion diga que falta.
 */
export function normalizarCelular(texto: string): string {
  const digitos = texto.replace(/\D/g, '')
  return digitos.length === 12 && digitos.startsWith('57') ? digitos.slice(2) : digitos
}

/**
 * Filtro para mientras se escribe el celular: deja digitos, espacios y un + solo al inicio (el indicativo).
 * Letras y simbolos nunca llegan al campo; lo que se pega con guiones se limpia igual al enviar (normalizarCelular).
 */
export function soloCaracteresDeCelular(texto: string): string {
  return texto.replace(/[^\d\s+]/g, '').replace(/(?!^)\+/g, '')
}
