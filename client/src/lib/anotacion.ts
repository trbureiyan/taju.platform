import type { MedioPago, MetodoEntrega, OrigenPedido, PedidoAdmin } from '../types'
import { esDiaConServicio, relojBogota } from './horario'
import { fechaDeEntrega, codigoPedido } from './pedido'
import { leerPesos, MONTO_MAXIMO } from './precioAdmin'
import { soloVisible } from './texto'
import { ultimaFechaPermitida } from './fechaDeseada'
import { normalizarCelular, REGEX_CELULAR } from './requisitos'
import { partesBogota } from './pedidoAdmin'

/** Cliente que ya pidio antes, como lo devuelve `GET /pedidos/taller/contexto`. */
export interface ClienteConocido {
  nombre: string
  telefono: string
  total: number
  abiertos: { descripcion: string; estado: PedidoAdmin['estado'] }[]
}

export interface ContextoTaller {
  clientes: ClienteConocido[]
  responsables: string[]
}

/** Lo que se va escribiendo en «Anotar pedido». */
export interface Anotacion {
  origen: Exclude<OrigenPedido, 'web'>
  /** Nombre o celular: lo primero que se tenga a mano. */
  quien: string
  /** El dato que complementa a `quien`: el celular si escribieron un nombre, el nombre si escribieron un numero. */
  otro: string
  descripcion: string
  /** 'sin' es una respuesta valida: todavia no hay fecha. */
  cuando: '' | 'dia' | 'otra' | 'sin'
  fecha: string
  responsable: string
  domicilio: boolean
  direccion: string
  conAbono: boolean
  abono: string
  medio: MedioPago
}

export const ANOTACION_VACIA: Anotacion = {
  origen: 'whatsapp',
  quien: '',
  otro: '',
  descripcion: '',
  cuando: '',
  fecha: '',
  responsable: '',
  domicilio: false,
  direccion: '',
  conAbono: false,
  abono: '',
  medio: 'nequi',
}

export const escribieronUnNumero = (quien: string) => /^[\d\s+]+$/.test(quien.trim())

export function contactoDe(a: Anotacion): { nombre: string; telefono: string } {
  const [nombre, telefono] = escribieronUnNumero(a.quien) ? [a.otro, a.quien] : [a.quien, a.otro]
  return { nombre: nombre.trim(), telefono: normalizarCelular(telefono) }
}

export type CampoAnotacion = 'quien' | 'otro' | 'descripcion' | 'fecha' | 'abono'

/** Lo que falta para guardar, en el orden del formulario. */
export function faltantesDeAnotacion(a: Anotacion, hoy: string): { campo: CampoAnotacion; texto: string }[] {
  const faltan: { campo: CampoAnotacion; texto: string }[] = []
  const { nombre, telefono } = contactoDe(a)
  const porNumero = escribieronUnNumero(a.quien)
  if (!a.quien.trim()) faltan.push({ campo: 'quien', texto: 'quién pide' })
  else {
    if (soloVisible(nombre).length < 2) faltan.push({ campo: porNumero ? 'otro' : 'quien', texto: 'el nombre' })
    if (!REGEX_CELULAR.test(telefono)) {
      faltan.push({ campo: porNumero ? 'quien' : 'otro', texto: 'el celular (10 dígitos)' })
    }
  }
  if (!soloVisible(a.descripcion)) faltan.push({ campo: 'descripcion', texto: 'qué quiere' })
  if (a.cuando !== 'sin') {
    if (!a.fecha) faltan.push({ campo: 'fecha', texto: 'para cuándo (o «Sin fecha aún»)' })
    else if (a.fecha < hoy) faltan.push({ campo: 'fecha', texto: 'una fecha que no haya pasado' })
    else if (a.fecha > ultimaFechaPermitida(new Date())) faltan.push({ campo: 'fecha', texto: 'una fecha de hasta un año' })
  }
  if (a.conAbono && a.abono.trim() && leerPesos(a.abono) === null) {
    faltan.push({ campo: 'abono', texto: 'el abono en pesos, sin decimales' })
  } else if (a.conAbono && (leerPesos(a.abono) ?? 0) > MONTO_MAXIMO) {
    faltan.push({ campo: 'abono', texto: 'un abono de hasta $100.000.000' })
  }
  return faltan
}

export function cuerpoDeAnotacion(a: Anotacion) {
  const monto = a.conAbono ? leerPesos(a.abono) : null
  return {
    origen: a.origen,
    ...contactoDe(a),
    descripcion: a.descripcion.trim(),
    fecha: a.cuando === 'sin' ? null : a.fecha,
    responsable: soloVisible(a.responsable) ? a.responsable.trim() : '',
    entrega: {
      metodo: (a.domicilio ? 'domicilio' : 'recoger') as MetodoEntrega,
      detalle: a.domicilio && soloVisible(a.direccion) ? a.direccion.trim() : '',
    },
    ...(monto !== null && { pago: { monto, medio: a.medio } }),
  }
}

/** Con que estado va a quedar, dicho antes de guardar: nadie lo elige. Espejo de pedidos.taller.service.ts. */
export function destinoDeAnotacion(a: Anotacion): string {
  if (a.cuando === 'sin') return 'Entra como «En revisión», en «Sin fecha asignada».'
  if (a.domicilio && !soloVisible(a.direccion)) return 'Sin dirección entra como «En revisión».'
  return 'Entra al calendario como «Confirmado».'
}

/** Valores del formulario para corregir un pedido ya anotado. */
export function anotacionDe(p: PedidoAdmin, hoy: string): Anotacion {
  const fecha = p.fechaEntrega ? partesBogota(p.fechaEntrega).fecha : ''
  const esChip = diasParaElegir(hoy).some((d) => d.fecha === fecha && !d.cerrado)
  return {
    ...ANOTACION_VACIA,
    origen: p.origen === 'local' ? 'local' : 'whatsapp',
    quien: p.contacto.nombre,
    otro: p.contacto.telefono,
    descripcion: p.descripcion,
    cuando: !fecha ? 'sin' : esChip ? 'dia' : 'otra',
    fecha,
    responsable: p.responsable ?? '',
    domicilio: p.entrega.metodo === 'domicilio',
    direccion: p.entrega.detalle,
    conAbono: Boolean(p.pago),
    abono: p.pago ? String(p.pago.monto) : '',
    medio: p.pago?.medio ?? 'nequi',
  }
}

export const hoyEnBogota = () => relojBogota(new Date()).fecha

const DIAS_A_LA_VISTA = 5

/** Los proximos dias de calendario como botones; los cerrados se muestran bloqueados para que no se prometan. */
export function diasParaElegir(hoy: string): { fecha: string; arriba: string; abajo: string; cerrado: boolean }[] {
  return Array.from({ length: DIAS_A_LA_VISTA }, (_, i) => {
    const dia = new Date(`${hoy}T12:00:00-05:00`)
    dia.setUTCDate(dia.getUTCDate() + i)
    const fecha = dia.toISOString().slice(0, 10)
    const semana = dia.toLocaleDateString('es-CO', { weekday: 'short', timeZone: 'America/Bogota' }).replace('.', '')
    const numero = dia.toLocaleDateString('es-CO', { day: 'numeric', month: 'short', timeZone: 'America/Bogota' }).replace('.', '')
    const cerrado = !esDiaConServicio(fecha)
    return {
      fecha,
      arriba: i === 0 ? 'Hoy' : i === 1 ? 'Mañana' : semana.charAt(0).toUpperCase() + semana.slice(1),
      abajo: cerrado ? 'cerrado' : numero,
      cerrado,
    }
  })
}

/** El mensaje que el taller le manda al cliente despues de anotar. */
export function mensajeDeConfirmacion(p: PedidoAdmin): string {
  const base = `Hola ${p.contacto.nombre}, anotamos tu pedido ${codigoPedido(p._id)}: ${p.descripcion}.`
  if (p.estado === 'confirmado' && p.fechaEntrega) return `${base} Queda para el ${fechaDeEntrega(p)}. TaJú`
  return `${base} Te confirmamos la entrega pronto. TaJú`
}
