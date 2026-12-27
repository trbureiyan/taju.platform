import type { Familia } from '../../types/index.js'
import { esDiaSinServicio } from './diasSinServicio.js'

// [DECISION] que se exige para aceptar una solicitud vive aqui, por familia y en un solo lugar (espejo en
// client/src/lib/requisitos.ts: si cambia una regla, cambia en los dos). Toppers exige referencia: sin ver el diseno no se puede cotizar. La fecha se
// pide a todas porque es una celebracion, y no puede ser anterior a hoy en Bogota. Tambien vive aqui el minimo de
// unidades, que sale de la menor escala del producto. fechaDeseada no puede caer en domingo ni festivo
// (diasSinServicio.ts); fechaEntrega, que acuerda el taller, si puede. Cambiar la regla es tocar esta lista, no el flujo.
const FAMILIAS_CON_REFERENCIA_OBLIGATORIA: readonly Familia[] = ['toppers']

export const MENSAJE_FALTA_FECHA =
  'Nos falta la fecha en que la necesitas. Sin ese dato no podemos saber si llegamos a producirla.'
export const MENSAJE_FALTA_REFERENCIA = 'Adjunta una imagen de referencia. Sin verla no podemos cotizar tu pedido.'
export const MENSAJE_FECHA_SIN_SERVICIO = 'No hacemos entregas los domingos, los festivos ni el 31 de diciembre. Elige otro día.'
// horas de entrega (apertura y ultima hora) de lunes a viernes y del sabado; espejo de HORARIO_SEMANAL y
// MARGEN_ULTIMA_ENTREGA_HORAS en client/src/lib/politicas.ts
const HORAS_SEMANA = { desde: 8, hasta: 17 }
const HORAS_SABADO = { desde: 8, hasta: 15 }
export const MENSAJE_HORA_SIN_SERVICIO = 'A esa hora no entregamos. Elige una hora de la lista.'
export const MENSAJE_FECHA_PASADA =
  'Esa fecha ya pasó. Elige una a partir de mañana, que es lo mínimo que necesitamos para producir.'

// topes provisionales contra disparates (QA DEV-003), hasta que el taller diga la medida de cada maquina
export const MEDIDA_MAXIMA_CM = 1000
export const CANTIDAD_MAXIMA = 10_000
export const MENSAJE_MEDIDA_MAXIMA =
  'La medida admite hasta 1.000 cm. Si necesitas algo más grande, escríbenos por WhatsApp.'
export const MENSAJE_CANTIDAD_MAXIMA =
  'Desde aquí se piden hasta 10.000 unidades. Para más, escríbenos por WhatsApp.'
// pedidos sin confirmar que una cuenta NUEVA puede tener a la vez: cualquiera crea una cuenta, y sin tope una sola
// llenaba el panel del taller y el cupo de fotos de Cloudinary. Con un pedido ya confirmado deja de aplicar: casi
// toda la clientela son revendedores que piden muchos disenos seguidos y el taller no siempre confirma el mismo dia
export const PEDIDOS_PENDIENTES_MAXIMOS = 10
// un cancelado sigue contando este tiempo: sin esto crear y cancelar en bucle se saltaba el tope
export const HORAS_QUE_CUENTA_UN_CANCELADO = 24
export const MENSAJE_PEDIDOS_PENDIENTES = `Llegaste al límite de ${PEDIDOS_PENDIENTES_MAXIMOS} pedidos sin confirmar. Escríbenos por WhatsApp: apenas confirmemos uno podrás seguir pidiendo desde aquí.`
export const MENSAJE_FECHA_LEJANA =
  'Recibimos pedidos con fecha de hasta un año. Si es para más adelante, escríbenos por WhatsApp.'

/**
 * Primer instante que ya queda a mas de un año: el dia siguiente al aniversario de hoy, en Bogota. El 29 de
 * febrero cumple año el 28. Espejo de ultimaFechaPermitida en client/src/lib/fechaDeseada.ts.
 */
export function limiteDeFecha(ahora: Date): Date {
  const hoy = inicioDelDiaEnBogota(ahora)
  const aniversario = new Date(hoy)
  aniversario.setUTCFullYear(hoy.getUTCFullYear() + 1)
  // el 29 de febrero se desborda al 1 de marzo: el dia 0 es el ultimo del mes anterior
  if (aniversario.getUTCMonth() !== hoy.getUTCMonth()) aniversario.setUTCDate(0)
  return new Date(aniversario.getTime() + DIA_MS)
}

/** Mensaje cuando la cantidad no llega al minimo del producto: que paso, por que y que hacer. */
export function mensajeCantidadMinima(minimo: number): string {
  return `Este producto se pide desde ${minimo} unidades: el precio por escala solo aplica a partir de ahí. Sube la cantidad o escríbenos por WhatsApp si necesitas menos.`
}

/** Minimo de unidades de un producto: la menor cantidadMinima de sus escalas, o 1 si no tiene escalas. */
export function cantidadMinimaDe(escalas: ReadonlyArray<{ cantidadMinima: number }>): number {
  return escalas.length > 0 ? Math.min(...escalas.map((e) => e.cantidadMinima)) : 1
}

const DESFASE_BOGOTA_MS = 5 * 3_600_000
const DIA_MS = 86_400_000

/** Medianoche de Bogota del dia de `ahora`. Colombia no tiene horario de verano: el desfase es fijo (UTC-5). */
export function inicioDelDiaEnBogota(ahora: Date): Date {
  return new Date(Math.floor((ahora.getTime() - DESFASE_BOGOTA_MS) / DIA_MS) * DIA_MS + DESFASE_BOGOTA_MS)
}

function esHoraDeEntrega(instante: Date): boolean {
  const local = new Date(instante.getTime() - DESFASE_BOGOTA_MS)
  const horas = local.getUTCDay() === 6 ? HORAS_SABADO : HORAS_SEMANA
  const minutos = local.getUTCHours() * 60 + local.getUTCMinutes()
  return minutos >= horas.desde * 60 && minutos <= horas.hasta * 60
}

interface DatosDeSolicitud {
  familia: Familia
  fechaDeseada: Date | null
  cantidadReferencias: number
  cantidad: number
  cantidadMinima: number
  ahora?: Date
}

/**
 * Lo que aun le falta a una solicitud para poder aceptarla.
 * @returns Mensajes en voz de marca, uno por cada requisito sin cumplir; vacio si esta completa.
 */
export function faltantesDeSolicitud(datos: DatosDeSolicitud): string[] {
  const faltan: string[] = []
  if (!datos.fechaDeseada) faltan.push(MENSAJE_FALTA_FECHA)
  if (FAMILIAS_CON_REFERENCIA_OBLIGATORIA.includes(datos.familia) && datos.cantidadReferencias < 1) {
    faltan.push(MENSAJE_FALTA_REFERENCIA)
  }
  if (datos.fechaDeseada) {
    const ahora = datos.ahora ?? new Date()
    // desde mañana: el taller no produce para el mismo dia
    if (datos.fechaDeseada < new Date(inicioDelDiaEnBogota(ahora).getTime() + DIA_MS)) faltan.push(MENSAJE_FECHA_PASADA)
    else if (datos.fechaDeseada >= limiteDeFecha(ahora)) faltan.push(MENSAJE_FECHA_LEJANA)
    else if (esDiaSinServicio(datos.fechaDeseada)) faltan.push(MENSAJE_FECHA_SIN_SERVICIO)
    else if (!esHoraDeEntrega(datos.fechaDeseada)) faltan.push(MENSAJE_HORA_SIN_SERVICIO)
  }
  if (datos.cantidad < datos.cantidadMinima) faltan.push(mensajeCantidadMinima(datos.cantidadMinima))
  return faltan
}
