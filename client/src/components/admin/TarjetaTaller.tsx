import type { PedidoAdmin } from '../../types'
import { codigoPedido } from '../../lib/pedido'
import { estaSinContactar, promesaVencida } from '../../lib/pedidoAdmin'
import { accionDe, fechaDeTarjeta, queEs, type TonoFecha } from '../../lib/tablero'
import { Button } from '../ui/Button'
import { EnlaceWhatsApp } from './DetallePedido'

const CLASES_FECHA: Record<TonoFecha, string> = {
  atrasado: 'bg-error-texto text-white',
  hoy: 'bg-aviso-fondo text-aviso-texto',
  normal: 'bg-superficie-hundida text-texto-secundario',
}

/**
 * Tarjeta de un pedido en el tablero: solo quién, qué, para cuándo y una acción; lo demás vive en el panel.
 * @prop abierto - Es el pedido que se ve en el panel.
 * @prop onAbrir - Lo abre en el panel.
 * @prop ocupado - Hay un cambio de este pedido en vuelo.
 * @prop onAcuerdo - Abre el acuerdo, donde se registra lo que falta para avanzar.
 */
export function TarjetaTaller({
  pedido,
  ahora,
  ocupado,
  abierto,
  onAbrir,
  onContactar,
  onAvanzar,
  onAcuerdo,
}: {
  pedido: PedidoAdmin
  ahora: Date
  ocupado: boolean
  abierto: boolean
  onAbrir: () => void
  onContactar: () => void
  onAvanzar: () => void
  onAcuerdo: () => void
}) {
  const fecha = fechaDeTarjeta(pedido, ahora)
  const accion = accionDe(pedido, ahora)
  const sinContactar = estaSinContactar(pedido)
  const atrasado = fecha.tono === 'atrasado'
  return (
    <article
      aria-label={`Pedido ${codigoPedido(pedido)} de ${pedido.contacto.nombre}`}
      className={`flex flex-col gap-2 rounded-tarjeta border-2 p-3 shadow-tarjeta [overflow-wrap:anywhere] ${
        atrasado ? 'border-error-borde bg-error-fondo' : 'border-transparent bg-superficie-base'
      } ${abierto ? 'ring-2 ring-contexto' : ''}`}
    >
      <button
        type="button"
        aria-label={`Abrir pedido ${codigoPedido(pedido)} de ${pedido.contacto.nombre}`}
        aria-pressed={abierto}
        onClick={onAbrir}
        className="flex min-h-boton w-full cursor-pointer flex-col rounded-boton text-left outline-none focus-visible:shadow-foco"
      >
        <span className="font-semibold text-texto-principal">{pedido.contacto.nombre}</span>
        <span className="line-clamp-2 text-sm text-texto-secundario">{queEs(pedido)}</span>
      </button>
      <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
        <span className={`rounded-full px-2 py-0.5 font-medium ${CLASES_FECHA[fecha.tono]}`}>
          {fecha.texto}
        </span>
        <span className="ml-auto text-texto-secundario">
          {pedido.cuentaAbierta ? 'Cuenta abierta' : pedido.responsable}
        </span>
      </p>
      {promesaVencida(pedido, ahora) && (
        <p className="text-sm text-error-texto">Sin escribirle a tiempo</p>
      )}
      {sinContactar && <EnlaceWhatsApp pedido={pedido} />}
      {accion && (
        <Button
          variante="secundario"
          tamano="sm"
          disabled={ocupado}
          className={
            accion.tipo === 'completar'
              ? '!border-aviso-borde !bg-aviso-fondo !text-aviso-texto'
              : ''
          }
          onClick={
            accion.tipo === 'contactar'
              ? onContactar
              : accion.tipo === 'avanzar'
                ? onAvanzar
                : onAcuerdo
          }
        >
          {ocupado ? 'Actualizando…' : accion.texto}
        </Button>
      )}
    </article>
  )
}
