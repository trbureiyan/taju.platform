import type { PedidoAdmin } from '../../types'
import { codigoPedido } from '../../lib/pedido'
import { estaSinContactar, promesaVencida, sePuedeCancelar, sePuedeCorregir } from '../../lib/pedidoAdmin'
import { accionDe, fechaDeTarjeta, type TonoFecha } from '../../lib/tablero'
import { Button } from '../ui/Button'
import { DetallePedido, EnlaceWhatsApp } from './DetallePedido'

const CLASES_FECHA: Record<TonoFecha, string> = {
  atrasado: 'bg-error-texto text-texto-invertido',
  hoy: 'bg-aviso-fondo text-aviso-texto',
  normal: 'bg-superficie-hundida text-texto-secundario',
}

/** Qué pide, en una línea: el producto del catálogo o lo que anotó el taller. */
function queEs(p: PedidoAdmin): string {
  if (!p.producto) return p.descripcion
  return p.cantidad && p.cantidad > 1 ? `${p.cantidad} × ${p.producto.nombre}` : p.producto.nombre
}

/**
 * Tarjeta de un pedido en el tablero: a la vista solo quién, qué, para cuándo y una acción; lo demás, plegado.
 * @prop ocupado - Hay un cambio de este pedido en vuelo.
 * @prop onAcuerdo - Abre el acuerdo, donde se registra lo que falta para avanzar.
 */
export function TarjetaTaller({
  pedido,
  ahora,
  ocupado,
  onContactar,
  onAvanzar,
  onAcuerdo,
  onCorregir,
  onCancelar,
}: {
  pedido: PedidoAdmin
  ahora: Date
  ocupado: boolean
  onContactar: () => void
  onAvanzar: () => void
  onAcuerdo: () => void
  onCorregir: () => void
  onCancelar: () => void
}) {
  const fecha = fechaDeTarjeta(pedido, ahora)
  const accion = accionDe(pedido, ahora)
  const sinContactar = estaSinContactar(pedido)
  const atrasado = fecha.tono === 'atrasado'
  return (
    <article
      tabIndex={-1}
      data-pedido={pedido._id}
      aria-label={`Pedido ${codigoPedido(pedido)} de ${pedido.contacto.nombre}`}
      className={`flex flex-col gap-2 rounded-tarjeta border-2 p-3 shadow-tarjeta outline-none [overflow-wrap:anywhere] focus-visible:shadow-foco ${
        atrasado ? 'border-error-borde bg-error-fondo' : 'border-transparent bg-superficie-base'
      }`}
    >
      <div>
        <p className="font-semibold text-texto-principal">{pedido.contacto.nombre}</p>
        <p className="line-clamp-2 text-sm text-texto-secundario">{queEs(pedido)}</p>
      </div>
      <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
        <span className={`rounded-full px-2 py-1 font-medium ${CLASES_FECHA[fecha.tono]}`}>{fecha.texto}</span>
        <span className="ml-auto text-texto-secundario">
          {pedido.cuentaAbierta ? 'Cuenta abierta' : pedido.responsable}
        </span>
      </p>
      {promesaVencida(pedido, ahora) && <p className="text-sm text-error-texto">Sin escribirle a tiempo</p>}
      {sinContactar && <EnlaceWhatsApp pedido={pedido} />}
      {accion && (
        <Button
          variante="secundario"
          tamano="sm"
          disabled={ocupado}
          className={accion.tipo === 'completar' ? '!border-aviso-borde !bg-aviso-fondo !text-aviso-texto' : ''}
          onClick={accion.tipo === 'contactar' ? onContactar : accion.tipo === 'avanzar' ? onAvanzar : onAcuerdo}
        >
          {ocupado ? 'Actualizando…' : accion.texto}
        </Button>
      )}

      <details className="text-sm text-texto-secundario">
        <summary className="min-h-boton cursor-pointer content-center rounded-boton outline-none focus-visible:shadow-foco">
          Detalle · <span className="font-mono">{codigoPedido(pedido)}</span>
        </summary>
        <div className="flex flex-col items-start gap-1">
          <DetallePedido pedido={pedido} whatsappArriba={sinContactar} cuentaArriba />
          <Button variante="fantasma" tamano="sm" onClick={onAcuerdo}>
            Registrar acuerdo
          </Button>
          {sePuedeCorregir(pedido) && (
            <Button variante="fantasma" tamano="sm" onClick={onCorregir}>
              Corregir anotación
            </Button>
          )}
          {sePuedeCancelar(pedido.estado) && (
            <Button variante="fantasma" tamano="sm" disabled={ocupado} onClick={onCancelar}>
              Cancelar pedido
            </Button>
          )}
        </div>
      </details>
    </article>
  )
}
