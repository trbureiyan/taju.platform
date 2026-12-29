import { createHash } from 'node:crypto'
import mongoose, { Types } from 'mongoose'
import { Pedido, type IPedido } from '../../models/Pedido.js'
import { IdempotenciaPedido } from '../../models/IdempotenciaPedido.js'
import { AppError } from '../../lib/errors.js'
import type { EstadoPedido, MedioPago, MetodoEntrega, OrigenPedido } from '../../types/index.js'
import { inicioDelDiaEnBogota, limiteDeFecha } from './pedidos.requisitos.js'
import { faltantesParaAvanzar } from './pedidos.service.js'
import { exigirAnticipoDentroDelTotal } from './pedidos.saldo.js'

/** Lo que el taller anota de un pedido que llego por chat o al mostrador. */
export interface DatosTaller {
  origen: Exclude<OrigenPedido, 'web'>
  nombre: string
  telefono: string
  descripcion: string
  /** `YYYY-MM-DD` en Colombia, o null si todavia no hay fecha. */
  fecha: string | null
  responsable: string
  entrega: { metodo: MetodoEntrega; detalle: string }
  pago?: { monto: number; medio: MedioPago }
}

// la clave es un uuid por formulario, no un hash del contenido: puede vivir mucho sin frenar pedidos legitimos,
// y asi un reintento tardio (red caida, Render dormido) tampoco duplica
const VIGENCIA_CLAVE_MS = 24 * 3_600_000

const CORREGIBLES: readonly EstadoPedido[] = ['recibido', 'en_revision', 'confirmado']
const CERRADOS: readonly EstadoPedido[] = ['entregado', 'cancelado']

const finDelDia = (fecha: string) => new Date(`${fecha}T23:59:00-05:00`)

const diaEnBogota = (instante: Date) => new Date(instante.getTime() - 5 * 3_600_000).toISOString().slice(0, 10)

// hoy vale: en el mostrador se anotan entregas para dentro de una hora
function exigirFechaValida(fecha: string): void {
  const ahora = new Date()
  const instante = finDelDia(fecha)
  if (instante < inicioDelDiaEnBogota(ahora)) throw new AppError(400, 'La fecha acordada ya pasó.')
  if (instante >= limiteDeFecha(ahora)) throw new AppError(400, 'La fecha acordada no puede pasar de un año.')
}

// como en updateEstado: no se confirma con una entrega que ya paso
const listoParaConfirmar = (p: Pick<IPedido, 'contactadoEn' | 'fechaEntrega' | 'entrega' | 'pago'>) =>
  faltantesParaAvanzar(p, 'confirmado').length === 0 && !(p.fechaEntrega && p.fechaEntrega < new Date())

const conCliente = (id: Types.ObjectId) => Pedido.findById(id).populate('cliente', 'email')

/**
 * Crea un pedido sin cuenta de cliente. Entra como `confirmado` si ya cumple lo que ese estado exige y como
 * `en_revision` si no: el taller ya hablo con la persona, asi que nunca queda "sin contactar".
 * @param clave - Identificador del formulario; repetirla devuelve el pedido ya creado en lugar de otro.
 * @param actorId - Cuenta del panel que lo anota.
 * @throws AppError(400) si la fecha ya paso o esta a mas de un año.
 */
export async function anotarPedido(datos: DatosTaller, clave: string, actorId: string) {
  const reserva = createHash('sha256').update(JSON.stringify(['taller', actorId, clave])).digest('hex')
  const yaCreado = async () => {
    const previa = await IdempotenciaPedido.findById(reserva)
    return previa ? conCliente(previa.pedido) : null
  }
  const previo = await yaCreado()
  if (previo) return previo

  if (datos.fecha) exigirFechaValida(datos.fecha)

  const ahora = new Date()
  const base = {
    origen: datos.origen,
    contacto: { nombre: datos.nombre, telefono: datos.telefono },
    descripcion: datos.descripcion,
    entrega: datos.entrega,
    fechaEntrega: datos.fecha ? finDelDia(datos.fecha) : null,
    fechaSinHora: Boolean(datos.fecha),
    pago: datos.pago ? { ...datos.pago, registradoEn: ahora } : null,
    contactadoEn: ahora,
    responsable: datos.responsable || undefined,
    registradoPor: new Types.ObjectId(actorId),
  }
  const estado: EstadoPedido = listoParaConfirmar(base) ? 'confirmado' : 'en_revision'
  const _id = new Types.ObjectId()

  try {
    await mongoose.connection.transaction(async (session) => {
      await IdempotenciaPedido.create(
        [{ _id: reserva, pedido: _id, expiraEn: new Date(ahora.getTime() + VIGENCIA_CLAVE_MS) }],
        { session },
      )
      await Pedido.create(
        [
          {
            _id,
            ...base,
            estado,
            fechaSolicitud: ahora,
            historialEstados: [{ estadoAnterior: null, estadoNuevo: estado, fecha: ahora, actor: base.registradoPor }],
          },
        ],
        { session },
      )
    })
  } catch (err) {
    // el perdedor de dos envios simultaneos (clave duplicada), o un commit que quedo aplicado pese al error
    const creado = await yaCreado()
    if (creado) return creado
    throw err
  }
  const pedido = await conCliente(_id)
  if (!pedido) throw new Error('Pedido anotado pero no encontrado')
  return pedido
}

/**
 * Corrige lo anotado. Solo pedidos del taller y antes de producir: lo que envio un cliente no se reescribe.
 * Si el dia de entrega no cambia se conserva la hora que ya se hubiera acordado. Sin `pago` no toca el anticipo.
 * @throws AppError(404) si no existe; AppError(409) si es de la web, ya esta en produccion o cerrado, o si
 *         dejaria un pedido confirmado sin lo que ese estado exige.
 */
export async function corregirAnotacion(pedidoId: string, datos: DatosTaller, actorId: string) {
  const pedido = await Pedido.findOne({ _id: { $eq: pedidoId } })
  if (!pedido) throw new AppError(404, 'Pedido no encontrado')
  if (pedido.origen === 'web') throw new AppError(409, 'Un pedido enviado desde la web no se reescribe.')
  if (!CORREGIBLES.includes(pedido.estado)) {
    throw new AppError(409, 'Este pedido ya está en producción o cerrado y no admite correcciones.')
  }

  pedido.origen = datos.origen
  pedido.contacto = { nombre: datos.nombre, telefono: datos.telefono }
  pedido.descripcion = datos.descripcion
  pedido.entrega = datos.entrega
  pedido.responsable = datos.responsable || undefined

  const diaAnterior = pedido.fechaEntrega ? diaEnBogota(pedido.fechaEntrega) : null
  if (datos.fecha !== diaAnterior) {
    if (datos.fecha) exigirFechaValida(datos.fecha)
    pedido.fechaEntrega = datos.fecha ? finDelDia(datos.fecha) : null
    pedido.fechaSinHora = Boolean(datos.fecha)
  }
  // reenviar el mismo anticipo moveria su fecha de registro
  if (datos.pago && (datos.pago.monto !== pedido.pago?.monto || datos.pago.medio !== pedido.pago?.medio)) {
    pedido.pago = { ...datos.pago, registradoEn: new Date() }
  }

  exigirAnticipoDentroDelTotal(pedido)

  if (pedido.estado === 'confirmado') {
    const faltan = faltantesParaAvanzar(pedido, 'confirmado')
    if (faltan.length > 0) {
      throw new AppError(409, `Este pedido ya está confirmado y no puede quedar sin: ${faltan.join(', ')}.`)
    }
  } else if (listoParaConfirmar(pedido)) {
    pedido.historialEstados.push({
      estadoAnterior: pedido.estado,
      estadoNuevo: 'confirmado',
      fecha: new Date(),
      actor: new Types.ObjectId(actorId),
    })
    pedido.estado = 'confirmado'
  }

  await pedido.save()
  return conCliente(pedido._id)
}

const CLIENTES_MAXIMOS = 500
const RESPONSABLES_MAXIMOS = 12

/**
 * Lo que el formulario del taller usa para no preguntar dos veces: quienes ya han pedido (por celular, con sus
 * pedidos abiertos) y los nombres de responsable usados.
 */
export async function getContextoTaller() {
  const [grupos, nombres] = await Promise.all([
    Pedido.aggregate<{
      _id: string
      nombre: string
      total: number
      pedidos: { descripcion: string; estado: EstadoPedido }[]
    }>([
      { $match: { 'contacto.telefono': { $type: 'string' } } },
      { $sort: { fechaSolicitud: -1 } },
      {
        $group: {
          _id: '$contacto.telefono',
          nombre: { $first: '$contacto.nombre' },
          ultimo: { $first: '$fechaSolicitud' },
          total: { $sum: 1 },
          pedidos: { $push: { descripcion: '$descripcion', estado: '$estado' } },
        },
      },
      { $sort: { ultimo: -1 } },
      { $limit: CLIENTES_MAXIMOS },
    ]),
    Pedido.aggregate<{ nombre: string }>([
      { $match: { responsable: { $type: 'string' } } },
      { $sort: { fechaSolicitud: 1 } },
      // sin distinguir mayusculas: "Andrea" y "andrea" son la misma persona; queda como se escribio primero
      { $group: { _id: { $toLower: '$responsable' }, nombre: { $first: '$responsable' }, veces: { $sum: 1 } } },
      { $sort: { veces: -1, nombre: 1 } },
      { $limit: RESPONSABLES_MAXIMOS },
    ]),
  ])
  return {
    clientes: grupos.map((g) => ({
      nombre: g.nombre,
      telefono: g._id,
      total: g.total,
      abiertos: g.pedidos.filter((p) => !CERRADOS.includes(p.estado)).slice(0, 3),
    })),
    responsables: nombres.map((n) => n.nombre),
  }
}
