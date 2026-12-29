import { useEffect, useRef } from 'react'
import { X } from 'lucide-react'
import type { PedidoAdmin } from '../../types'
import { ETIQUETAS_MEDIO_PAGO, ETIQUETAS_ORIGEN } from '../../types'
import { codigoPedido } from '../../lib/pedido'
import { sePuedeCancelar, sePuedeCorregir } from '../../lib/pedidoAdmin'
import { accionDe, fechaDeTarjeta, queEs } from '../../lib/tablero'
import { Button } from '../ui/Button'
import { DetallePedido } from './DetallePedido'
import { pesos } from '../../lib/precioAdmin'

/** Total, abonado y saldo: lo que se consulta al contestar o entregar, grande y junto. */
function Dinero({ pedido }: { pedido: PedidoAdmin }) {
  const abonado = pedido.pago?.monto ?? 0
  return (
    <div className="rounded-tarjeta bg-superficie-calida p-4 tabular-nums">
      {pedido.total ? (
        <>
          <p className="text-sm text-texto-secundario">Saldo</p>
          <p className="text-h2 font-semibold text-texto-principal">
            {pesos(pedido.total - abonado)}
          </p>
          <p className="text-sm text-texto-secundario">Total {pesos(pedido.total)}</p>
        </>
      ) : (
        <p className="font-semibold text-texto-principal">Sin precio total</p>
      )}
      <p className="text-sm text-texto-secundario">
        {pedido.pago
          ? `Abonado ${pesos(abonado)} (${ETIQUETAS_MEDIO_PAGO[pedido.pago.medio]})`
          : 'Sin anticipo'}
      </p>
      {pedido.cuentaAbierta && (
        <p className="text-sm font-medium text-texto-principal">Cuenta abierta</p>
      )}
    </div>
  )
}

/**
 * Los pedidos abiertos al lado del tablero, uno a la vista y los demás en pestañas, sin tapar las columnas.
 * En pantallas angostas cubre el tablero hasta que se cierre.
 * @prop abiertos - Pedidos con pestaña, en el orden en que se abrieron; en dos filas, sin desplazamiento, para que
 * la activa nunca quede fuera de la vista.
 * @prop activo - El que se ve.
 */
export function PanelPedidos({
  abiertos,
  activo,
  ahora,
  ocupado,
  onElegir,
  onCerrar,
  onContactar,
  onAvanzar,
  onAcuerdo,
  onCorregir,
  onCancelar,
}: {
  abiertos: PedidoAdmin[]
  activo: PedidoAdmin
  ahora: Date
  ocupado: boolean
  onElegir: (id: string) => void
  onCerrar: (id: string) => void
  onContactar: () => void
  onAvanzar: () => void
  onAcuerdo: () => void
  onCorregir: () => void
  onCancelar: () => void
}) {
  const titulo = useRef<HTMLHeadingElement>(null)
  // al abrir o cambiar de pedido el foco va a su nombre: en celular el panel tapa lo que se estaba mirando
  useEffect(() => titulo.current?.focus(), [activo._id])

  const accion = accionDe(activo, ahora)
  const fecha = fechaDeTarjeta(activo, ahora)
  const origen = activo.origen ? ETIQUETAS_ORIGEN[activo.origen] : ETIQUETAS_ORIGEN.web
  return (
    <aside
      aria-label="Pedidos abiertos"
      className="fixed inset-0 z-elevado flex flex-col bg-superficie-base pb-[calc(4rem+env(safe-area-inset-bottom))] md:left-20 md:pb-0 xl:sticky xl:inset-auto xl:top-4 xl:z-auto xl:max-h-[calc(100vh-2rem)] xl:w-80 xl:shrink-0 xl:rounded-tarjeta xl:border xl:border-borde-sutil"
    >
      <div
        role="group"
        aria-label="Pestañas"
        className="grid grid-cols-2 gap-1 border-b border-borde-sutil p-2"
      >
        {abiertos.map((p) => {
          const deQuien = `${codigoPedido(p)} de ${p.contacto.nombre}`
          const elegido = p._id === activo._id
          return (
            <div
              key={p._id}
              className={`flex min-w-0 items-center justify-between rounded-boton ${elegido ? 'bg-superficie-hundida' : ''}`}
            >
              <button
                type="button"
                aria-label={`Ver ${deQuien}`}
                aria-pressed={elegido}
                onClick={() => onElegir(p._id)}
                className="flex min-h-boton min-w-0 flex-1 cursor-pointer flex-col items-start justify-center rounded-boton py-1 pl-3 text-sm outline-none focus-visible:shadow-foco"
              >
                {/* nombre y numero: dos clientes que se llaman igual, o dos pedidos de uno, no se confunden */}
                <span className={`w-full truncate text-left ${elegido ? 'font-semibold' : ''}`}>{p.contacto.nombre}</span>
                <span className="font-mono text-xs text-texto-secundario">{codigoPedido(p).replace('TJ-', '')}</span>
              </button>
              <button
                type="button"
                aria-label={`Cerrar ${deQuien}`}
                onClick={() => onCerrar(p._id)}
                className="flex min-h-boton w-boton shrink-0 cursor-pointer items-center justify-center rounded-boton text-texto-secundario outline-none focus-visible:shadow-foco"
              >
                <X aria-hidden="true" size={16} />
              </button>
            </div>
          )
        })}
      </div>

      <div className="flex flex-col gap-4 overflow-y-auto p-4 [overflow-wrap:anywhere]">
        <div>
          <p className="flex flex-wrap gap-x-2 text-sm text-texto-secundario">
            <span className="font-mono">{codigoPedido(activo)}</span>
            <span>{origen}</span>
            {accion && <span className="ml-auto font-medium">{fecha.texto}</span>}
          </p>
          <h2
            ref={titulo}
            tabIndex={-1}
            data-titulo-panel={activo._id}
            className="mt-2 text-h2 font-semibold text-texto-principal outline-none"
          >
            {activo.contacto.nombre}
          </h2>
          <p className="text-texto-secundario">{queEs(activo)}</p>
        </div>

        {accion && (
          <Button
            disabled={ocupado}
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

        <Dinero pedido={activo} />

        <div className="flex flex-col items-start gap-2 text-sm text-texto-secundario">
          <DetallePedido pedido={activo} cuentaArriba dineroArriba />
        </div>

        {accion && (
          <div className="flex flex-col items-start gap-1 border-t border-borde-sutil pt-3">
            <Button variante="fantasma" tamano="sm" onClick={onAcuerdo}>
              Registrar acuerdo
            </Button>
            {sePuedeCorregir(activo) && (
              <Button variante="fantasma" tamano="sm" onClick={onCorregir}>
                Corregir anotación
              </Button>
            )}
            {sePuedeCancelar(activo.estado) && (
              <Button variante="fantasma" tamano="sm" disabled={ocupado} onClick={onCancelar}>
                Cancelar pedido
              </Button>
            )}
          </div>
        )}
      </div>
    </aside>
  )
}
