import { Link } from 'react-router-dom'
import { MENSAJE_PRODUCTO_NO_DISPONIBLE } from '../../lib/errorEnvio'
import { HojaResumen } from './HojaResumen'
import { BotonWhatsApp } from '../shared/BotonWhatsApp'
import { calcularPrecioTotal, formatearPesos } from '../../lib/precio'
import { exigeReferencia } from '../../lib/requisitos'
import { resumenDesdeCampos } from '../../lib/resumenPedido'
import { CLASE_TITULO, type PropsMomento } from './tipos'

export function MomentoRepaso({
  producto,
  campos,
  tituloRef,
  archivos,
  errorEnvio,
}: PropsMomento & { archivos: File[]; errorEnvio: string | null }) {
  const cantidad = parseInt(campos.cantidad, 10)
  const precio = !isNaN(cantidad) && cantidad > 0 ? calcularPrecioTotal(producto.precio, cantidad) : null
  const lineas = resumenDesdeCampos(campos, producto, {
    cantidad: archivos.length,
    obligatoria: exigeReferencia(producto.categoria.familia),
  })

  return (
    <div className="flex flex-col gap-6">
      <h2 ref={tituloRef} tabIndex={-1} className={CLASE_TITULO}>
        Repaso
      </h2>
      <p className="text-sm text-texto-secundario">Revisa que todo esté bien. Después de enviar te escribimos por WhatsApp.</p>

      <HojaResumen lineas={lineas} />

      {precio && (
        <div className="rounded-tarjeta border border-borde-sutil bg-superficie-hundida p-4">
          <p className="text-sm text-texto-secundario">Precio estimado</p>
          <p className="text-lg font-semibold text-texto-principal tabular-nums">
            {formatearPesos(precio.total)}
          </p>
          <p className="text-xs text-texto-tenue">
            {formatearPesos(precio.unitario)} c/u × {campos.cantidad}. Es una referencia: el precio final lo
            confirmamos contigo.
          </p>
        </div>
      )}

      {errorEnvio && (
        <div role="alert" className="rounded-tarjeta border border-error-borde bg-error-fondo p-3">
          <p className="text-sm text-error-texto">{errorEnvio}</p>
          {errorEnvio === MENSAJE_PRODUCTO_NO_DISPONIBLE && (
            <Link to="/catalogo" className="mt-1 inline-flex min-h-boton items-center text-sm text-error-texto underline underline-offset-4">
              Ver el catálogo
            </Link>
          )}
        </div>
      )}

      <p className="text-xs text-texto-secundario">
        Enviar no te compromete a nada: primero confirmamos contigo el precio, la fecha y el anticipo.
      </p>

      {/* el flotante no se monta en el formulario: esta es la salida a WhatsApp que promete el error de envio */}
      <BotonWhatsApp variante="linea" mensaje={`Hola, estoy revisando mi solicitud de: ${producto.nombre}. Tengo una duda.`}>
        ¿Dudas? Escríbenos
      </BotonWhatsApp>
    </div>
  )
}
