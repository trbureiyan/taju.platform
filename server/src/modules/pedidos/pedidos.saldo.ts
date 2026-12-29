import { AppError } from '../../lib/errors.js'

/** El saldo nunca es negativo: un anticipo mayor que el precio es un error de digitacion. */
export function exigirAnticipoDentroDelTotal(pedido: { total?: number | null; pago?: { monto: number } | null }): void {
  if (pedido.total && pedido.pago && pedido.pago.monto > pedido.total) {
    throw new AppError(400, 'El anticipo no puede ser mayor que el precio total.')
  }
}
