import { MessageCircle } from 'lucide-react'
import type { PedidoAdmin } from '../../types'
import { ETIQUETAS_ESTADO, ETIQUETAS_MEDIO_PAGO, ETIQUETAS_ORIGEN } from '../../types'
import { fechaConHora, fechaDeEntrega } from '../../lib/pedido'
import { enlaceWhatsAppA } from '../../lib/whatsapp'
import { mensajeAlCliente } from '../../lib/mensajePedido'
import { limiteDeContacto } from '../../lib/horario'
import { estaSinContactar, textoEntrega } from '../../lib/pedidoAdmin'
import { pesos } from '../../lib/precioAdmin'

/** El celular como enlace a WhatsApp; nada si el pedido no lo tiene. */
export function EnlaceWhatsApp({ pedido }: { pedido: PedidoAdmin }) {
  if (!pedido.contacto.telefono) return null
  return (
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
}

/**
 * Los datos de un pedido, de solo lectura; los usan el panel de pedidos abiertos y la lista de cerrados.
 * @prop whatsappArriba - El enlace ya está a la vista fuera del detalle.
 * @prop cuentaArriba - La marca de cuenta abierta ya está a la vista fuera del detalle.
 * @prop dineroArriba - Total, abonado y saldo ya están a la vista fuera del detalle.
 */
export function DetallePedido({
  pedido,
  whatsappArriba = false,
  cuentaArriba = false,
  dineroArriba = false,
}: {
  pedido: PedidoAdmin
  whatsappArriba?: boolean
  cuentaArriba?: boolean
  dineroArriba?: boolean
}) {
  return (
    <>
      <p>
        {ETIQUETAS_ESTADO[pedido.estado]}
        {pedido.origen && pedido.origen !== 'web' && ` · ${ETIQUETAS_ORIGEN[pedido.origen]}`}
      </p>
      {!whatsappArriba && <EnlaceWhatsApp pedido={pedido} />}
      {estaSinContactar(pedido) && (
        <p>
          Contactar antes de{' '}
          {fechaConHora(limiteDeContacto(new Date(pedido.fechaSolicitud)).toISOString())}
        </p>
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
      {pedido.colores && <p>Colores: {pedido.colores}</p>}
      {pedido.materiales && <p>Materiales: {pedido.materiales}</p>}
      {pedido.imagenesReferencia?.length > 0 && (
        <div>
          <p>Fotos de referencia:</p>
          <ul className="mt-1 flex flex-wrap gap-2">
            {pedido.imagenesReferencia.map((foto, i) => (
              <li key={foto.url}>
                <a
                  href={foto.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={`Foto de referencia ${i + 1}: ${foto.nombreOriginal}`}
                  className="block rounded-boton outline-none focus-visible:shadow-foco"
                >
                  <img src={foto.url} alt={foto.nombreOriginal} loading="lazy" className="h-24 w-24 rounded-boton object-cover" />
                </a>
              </li>
            ))}
          </ul>
        </div>
      )}
      {pedido.responsable && <p>Lo hace {pedido.responsable}</p>}
      <p>
        Pedido el: {fechaDeEntrega({ fechaEntrega: pedido.fechaSolicitud, fechaSinHora: true })}
      </p>
      <p>Deseada: {pedido.fechaDeseada ? fechaConHora(pedido.fechaDeseada) : 'sin fecha'}</p>
      <p>Acordada: {pedido.fechaEntrega ? fechaDeEntrega(pedido) : 'pendiente'}</p>
      <p>Entrega: {textoEntrega(pedido)}</p>
      {!dineroArriba && (
        <>
          <p>
            Anticipo:{' '}
            {pedido.pago
              ? `${pesos(pedido.pago.monto)} (${ETIQUETAS_MEDIO_PAGO[pedido.pago.medio]})`
              : 'pendiente'}
          </p>
          {pedido.total ? (
            <p>
              Total: {pesos(pedido.total)} · Saldo:{' '}
              {pesos(pedido.total - (pedido.pago?.monto ?? 0))}
            </p>
          ) : null}
        </>
      )}
      {pedido.cuentaAbierta && !cuentaArriba && <p className="font-medium">Cuenta abierta</p>}
    </>
  )
}
