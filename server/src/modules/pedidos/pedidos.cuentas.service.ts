import { Types } from 'mongoose'
import { CuentaAbierta } from '../../models/CuentaAbierta.js'
import { Pedido } from '../../models/Pedido.js'
import { AppError } from '../../lib/errors.js'

export async function tieneCuentaAbierta(telefono: string | undefined): Promise<boolean> {
  if (!telefono) return false
  return Boolean(await CuentaAbierta.exists({ telefono: { $eq: telefono } }))
}

type ConContacto = { contacto?: { telefono?: string } }

/**
 * Agrega `cuentaAbierta` a los pedidos que ve el panel, con una sola consulta. Las respuestas al cliente no pasan
 * por aqui: la marca es interna del taller.
 */
export async function marcarCuentas<T extends ConContacto>(pedidos: T[]) {
  const telefonos = [...new Set(pedidos.map((p) => p.contacto?.telefono).filter((t): t is string => Boolean(t)))]
  const marcadas = telefonos.length
    ? await CuentaAbierta.find({ telefono: { $in: telefonos } }, { telefono: 1 }).lean()
    : []
  const abiertas = new Set(marcadas.map((c) => c.telefono))
  return pedidos.map((p) => ({ ...p, cuentaAbierta: abiertas.has(p.contacto?.telefono ?? '') }))
}

/**
 * Marca o desmarca como cuenta abierta al celular de un pedido. Vale para todos sus pedidos.
 * @throws AppError(404) si el pedido no existe; AppError(409) si no tiene celular.
 */
export async function fijarCuentaAbierta(pedidoId: string, activa: boolean, actorId: string) {
  const pedido = await Pedido.findOne({ _id: { $eq: pedidoId } }).populate('cliente', 'email').lean()
  if (!pedido) throw new AppError(404, 'Pedido no encontrado')
  const telefono = pedido.contacto?.telefono
  if (!telefono) throw new AppError(409, 'Este pedido no tiene celular y no se puede marcar.')

  if (activa) {
    // upsert: marcar dos veces no duplica ni cambia quien lo marco primero
    await CuentaAbierta.updateOne(
      { telefono: { $eq: telefono } },
      { $setOnInsert: { telefono, nombre: pedido.contacto.nombre, marcadoPor: new Types.ObjectId(actorId) } },
      { upsert: true },
    )
  } else {
    await CuentaAbierta.deleteOne({ telefono: { $eq: telefono } })
  }
  return { ...pedido, cuentaAbierta: activa }
}
