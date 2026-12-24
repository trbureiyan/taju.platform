import { esDiaConServicio, explicarDiaSinServicio, fechaEnPalabras, primerDiaDisponible } from './horario'
import { MENSAJE_FALTA_FECHA, MENSAJE_FECHA_LEJANA } from './requisitos'

/**
 * Ultimo dia que se puede pedir o acordar: hoy en Bogota mas un año, como `YYYY-MM-DD`. El 29 de febrero cumple
 * año el 28. Espejo de limiteDeFecha en server/src/modules/pedidos/pedidos.requisitos.ts.
 */
export function ultimaFechaPermitida(ahora: Date): string {
  const hoy = new Date(ahora.getTime() - 5 * 3_600_000).toISOString().slice(0, 10)
  const mesYDia = hoy.slice(4) === '-02-29' ? '-02-28' : hoy.slice(4)
  return `${Number(hoy.slice(0, 4)) + 1}${mesYDia}`
}

/**
 * La unica regla de la fecha deseada del cliente: la usan la tira de dias y el hook del formulario, para que
 * no puedan discrepar. El servidor solo repite los limites: no en el pasado y hasta un año.
 * @param fecha - `YYYY-MM-DD` o vacio.
 * @param ahora - Momento actual; el minimo se cuenta en dias con servicio y en hora de Bogota.
 * @returns El mensaje (que paso, por que y cual es el siguiente dia disponible), o null si la fecha sirve.
 */
export function validarFechaDeseada(fecha: string, ahora: Date): string | null {
  if (!fecha) return MENSAJE_FALTA_FECHA
  const minimo = primerDiaDisponible(ahora)
  if (fecha < minimo) {
    return `Esa fecha es muy pronto para producirla. El primer día disponible es el ${fechaEnPalabras(minimo)}.`
  }
  if (fecha > ultimaFechaPermitida(ahora)) return MENSAJE_FECHA_LEJANA
  if (!esDiaConServicio(fecha)) return explicarDiaSinServicio(fecha)
  return null
}
