import { MessageCircle } from 'lucide-react'
import type { PedidoAdmin } from '../../types'
import { ETIQUETAS_ESTADO, ETIQUETAS_MEDIO_PAGO, ETIQUETAS_ORIGEN } from '../../types'
import { codigoPedido, fechaConHora, fechaDeEntrega } from '../../lib/pedido'
import { enlaceWhatsAppA } from '../../lib/whatsapp'
import { mensajeAlCliente } from '../../lib/mensajePedido'
import { limiteDeContacto } from '../../lib/horario'
import { estaSinContactar, promesaVencida, sePuedeCancelar, sePuedeCorregir, textoEntrega } from '../../lib/pedidoAdmin'
import { accionDe, fechaDeTarjeta, type TonoFecha } from '../../lib/tablero'
import { Button } from '../ui/Button'

const CLASES_FECHA: Record<TonoFecha, string> = {
  atrasado: 'bg-error-texto text-white',
  hoy: 'bg-aviso-fondo text-aviso-texto',
  normal: 'bg-superficie-hundida text-texto-secundario',
}

const pesos = (n: number) => `$${n.toLocaleString('es-CO')}`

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
  const accion = accionDe(pedido)
  const sinContactar = estaSinContactar(pedido)
  const atrasado = fecha.tono === 'atrasado'
  const whatsapp = (
    <a
      href={enlaceWhatsAppA(pedido.contacto.telefono, mensajeAlCliente(pedido))}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={`Escribir por WhatsApp a ${pedido.contacto.nombre}`}
      className="inline-flex min-h-boton items-center gap-1 rounded-boton text-sm text-texto-secundario underline underline-offset-4 tabular-nums outline-none focus-visible:shadow-foco"
    >
      <MessageCircle aria-hidden="true" size={14} />
      {pedido.contacto.telefono}
    </a>
  )

  return (
    <article
      aria-label={`Pedido ${codigoPedido(pedido)} de ${pedido.contacto.nombre}`}
      className={`flex flex-col gap-2 rounded-tarjeta border-2 p-3 shadow-tarjeta [overflow-wrap:anywhere] ${
        atrasado ? 'border-error-borde bg-error-fondo' : 'border-transparent bg-superficie-base'
      }`}
    >
      <div>
        <p className="font-semibold text-texto-principal">{pedido.contacto.nombre}</p>
        <p className="line-clamp-2 text-sm text-texto-secundario">{queEs(pedido)}</p>
      </div>
      <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
        <span className={`rounded-full px-2 py-0.5 font-medium ${CLASES_FECHA[fecha.tono]}`}>{fecha.texto}</span>
        <span className="ml-auto text-texto-secundario">
          {pedido.cuentaAbierta ? 'Cuenta abierta' : pedido.responsable}
        </span>
      </p>
      {promesaVencida(pedido, ahora) && <p className="text-sm text-error-texto">Sin escribirle a tiempo</p>}
      {sinContactar && whatsapp}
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
          <p>
            {ETIQUETAS_ESTADO[pedido.estado]}
            {pedido.origen && pedido.origen !== 'web' && ` · ${ETIQUETAS_ORIGEN[pedido.origen]}`}
          </p>
          {!sinContactar && whatsapp}
          {sinContactar && (
            <p>Contactar antes de {fechaConHora(limiteDeContacto(new Date(pedido.fechaSolicitud)).toISOString())}</p>
          )}
          {pedido.producto && <p>Producto: {pedido.producto.nombre}</p>}
          {pedido.categoria && <p>Categoría: {pedido.categoria.nombre}</p>}
          <p>Descripción: {pedido.descripcion}</p>
          {pedido.dimensiones && (
            <p>
              Dimensión: {pedido.dimensiones.valor.toLocaleString('es-CO')} cm
              {pedido.dimensiones.esDimensionPersonalizada && ' (personalizada)'}
            </p>
          )}
          {pedido.cantidad && <p>Cantidad: {pedido.cantidad}</p>}
          {pedido.responsable && <p>Lo hace {pedido.responsable}</p>}
          <p>Deseada: {pedido.fechaDeseada ? fechaConHora(pedido.fechaDeseada) : 'sin fecha'}</p>
          <p>Acordada: {pedido.fechaEntrega ? fechaDeEntrega(pedido) : 'pendiente'}</p>
          <p>Entrega: {textoEntrega(pedido)}</p>
          <p>
            Anticipo:{' '}
            {pedido.pago ? `${pesos(pedido.pago.monto)} (${ETIQUETAS_MEDIO_PAGO[pedido.pago.medio]})` : 'pendiente'}
          </p>
          {pedido.total ? (
            <p>
              Total: {pesos(pedido.total)} · Saldo: {pesos(pedido.total - (pedido.pago?.monto ?? 0))}
            </p>
          ) : null}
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
