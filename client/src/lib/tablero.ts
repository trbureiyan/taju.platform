import type { EstadoPedido, PedidoAdmin } from '../types'
import { SIGUIENTE_ESTADO, estaSinContactar, faltantesParaAvanzar, partesBogota } from './pedidoAdmin'
import { soloHora } from './pedido'
import { soloVisible } from './texto'

export type Etapa = 'responder' | 'empezar' | 'produccion' | 'entregar'

export const ETAPAS: { id: Etapa; titulo: string }[] = [
  { id: 'responder', titulo: 'Por responder' },
  { id: 'empezar', titulo: 'Por empezar' },
  { id: 'produccion', titulo: 'En producción' },
  { id: 'entregar', titulo: 'Por entregar' },
]

const ETAPA_DE: Record<EstadoPedido, Etapa | null> = {
  recibido: 'responder',
  en_revision: 'responder',
  confirmado: 'empezar',
  en_produccion: 'produccion',
  listo_para_entrega: 'entregar',
  entregado: null,
  cancelado: null,
}

/** Columna del tablero; null para los cerrados, que van aparte. */
export const etapaDe = (estado: EstadoPedido): Etapa | null => ETAPA_DE[estado]

/**
 * Si un pedido abierto ya pasó su hora de entrega acordada.
 * @param p - Pedido del panel.
 * @param ahora - Instante contra el que se compara.
 * @returns false si está cerrado o no tiene fecha acordada.
 */
export function esAtrasado(p: PedidoAdmin, ahora: Date): boolean {
  return etapaDe(p.estado) !== null && Boolean(p.fechaEntrega) && new Date(p.fechaEntrega!) < ahora
}

const diaDe = (fecha: Date) => partesBogota(fecha.toISOString()).fecha
const DIA_MS = 86_400_000

/**
 * Si un pedido abierto se entrega hoy (día de Colombia) y todavía está a tiempo.
 * @param p - Pedido del panel.
 * @param ahora - Instante que define el día.
 * @returns false también para lo de hoy que ya se atrasó: eso cuenta como atrasado.
 */
export function esParaHoy(p: PedidoAdmin, ahora: Date): boolean {
  if (etapaDe(p.estado) === null || !p.fechaEntrega || esAtrasado(p, ahora)) return false
  return diaDe(new Date(p.fechaEntrega)) === diaDe(ahora)
}

const enBogota = (iso: string, opciones: Intl.DateTimeFormatOptions) =>
  new Date(iso).toLocaleDateString('es-CO', { ...opciones, timeZone: 'America/Bogota' })

const diaCorto = (iso: string) => enBogota(iso, { day: 'numeric', month: 'short' })
const diaConSemana = (iso: string) => enBogota(iso, { weekday: 'short', day: 'numeric', month: 'short' })

export type TonoFecha = 'atrasado' | 'hoy' | 'normal'

/**
 * La fecha como la muestra la tarjeta: lo acordado, o lo que pidió el cliente si aún no hay acuerdo.
 * @param p - Pedido del panel.
 * @param ahora - Instante desde el que se dice "hoy", "mañana" o "ayer".
 * @returns El texto y el tono del distintivo.
 */
export function fechaDeTarjeta(p: PedidoAdmin, ahora: Date): { texto: string; tono: TonoFecha } {
  const entrega = p.fechaEntrega
  if (!entrega) {
    return { texto: p.fechaDeseada ? `Pide: ${diaConSemana(p.fechaDeseada)}` : 'Sin fecha', tono: 'normal' }
  }
  const dia = diaDe(new Date(entrega))
  if (esAtrasado(p, ahora)) {
    const cuando = dia === diaDe(ahora) ? 'hoy' : dia === diaDe(new Date(ahora.getTime() - DIA_MS)) ? 'ayer' : diaCorto(entrega)
    return { texto: `Atrasado: ${cuando}`, tono: 'atrasado' }
  }
  if (dia === diaDe(ahora)) {
    // las horas en punto van cortas; las otras conservan los minutos
    const hora = soloHora(entrega).replace(':00', '')
    return { texto: p.fechaSinHora ? 'Hoy' : `Hoy ${hora}`, tono: 'hoy' }
  }
  if (dia === diaDe(new Date(ahora.getTime() + DIA_MS))) return { texto: 'Mañana', tono: 'normal' }
  return { texto: diaConSemana(entrega), tono: 'normal' }
}

// compromiso acordado, solicitud con fecha y solicitud sin fecha no se mezclan: una promesa pesa mas que un deseo
const grupoDe = (p: PedidoAdmin) => (p.fechaEntrega ? 0 : p.fechaDeseada ? 1 : 2)

/** Primero lo acordado (lo atrasado queda arriba), luego lo pedido y al final lo sin fecha; a igual fecha, quien pidio antes. */
export function porUrgencia(a: PedidoAdmin, b: PedidoAdmin): number {
  const fecha = (p: PedidoAdmin) => p.fechaEntrega ?? p.fechaDeseada ?? ''
  return (
    grupoDe(a) - grupoDe(b) ||
    fecha(a).localeCompare(fecha(b)) ||
    a.fechaSolicitud.localeCompare(b.fechaSolicitud) ||
    a._id.localeCompare(b._id)
  )
}

export type Accion = { tipo: 'contactar' | 'avanzar' | 'completar'; texto: string }

const TEXTO_AVANZAR: Partial<Record<EstadoPedido, string>> = {
  recibido: 'Pasar a revisión',
  en_revision: 'Confirmar pedido',
  confirmado: 'Empezar',
  en_produccion: 'Marcar listo',
  listo_para_entrega: 'Marcar entregado',
}

/** La única acción principal de la tarjeta; null en un pedido cerrado. */
export function accionDe(p: PedidoAdmin, ahora = new Date()): Accion | null {
  if (estaSinContactar(p)) return { tipo: 'contactar', texto: 'Ya le escribí' }
  const siguiente = SIGUIENTE_ESTADO[p.estado]
  if (!siguiente) return null
  if (faltantesParaAvanzar(p, siguiente, ahora).length === 0) return { tipo: 'avanzar', texto: TEXTO_AVANZAR[p.estado]! }
  if (siguiente === 'en_produccion') return { tipo: 'completar', texto: 'Registrar anticipo' }
  if (!p.fechaEntrega) return { tipo: 'completar', texto: 'Poner fecha' }
  if (p.entrega.metodo === 'domicilio' && !soloVisible(p.entrega.detalle)) return { tipo: 'completar', texto: 'Poner dirección' }
  return { tipo: 'completar', texto: 'Cambiar fecha' }
}

/** Qué pide, en una línea: el producto del catálogo o lo que anotó el taller. */
export function queEs(p: PedidoAdmin): string {
  if (!p.producto) return p.descripcion
  return p.cantidad && p.cantidad > 1 ? `${p.cantidad} × ${p.producto.nombre}` : p.producto.nombre
}
