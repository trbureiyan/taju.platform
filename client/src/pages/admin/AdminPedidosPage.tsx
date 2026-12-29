import { useEffect, useRef, useState, type FocusEvent } from 'react'
import { MessageCircle } from 'lucide-react'
import { api, ErrorApi } from '../../lib/api'
import { POR_PAGINA_CERRADOS, cargarActivos, cargarCerrados, sinRepetidos } from '../../lib/listadoPedidos'
import type { PedidoAdmin } from '../../types'
import { CLASES_ESTADO, ETIQUETAS_ESTADO, ETIQUETAS_MEDIO_PAGO, ETIQUETAS_ORIGEN } from '../../types'
import { Button } from '../../components/ui/Button'
import { Dialog } from '../../components/ui/Dialog'
import { useSnackbar } from '../../components/ui/Snackbar'
import { AcuerdoDialog } from '../../components/admin/AcuerdoDialog'
import { AnotarPedido } from '../../components/admin/AnotarPedido'
import { codigoPedido, fechaConHora, fechaDeEntrega, normalizarPedido } from '../../lib/pedido'
import { enlaceWhatsAppA } from '../../lib/whatsapp'
import { mensajeAlCliente } from '../../lib/mensajePedido'
import { limiteDeContacto } from '../../lib/horario'
import {
  SIGUIENTE_ESTADO,
  SIN_PERMISO,
  estaSinContactar,
  estaVencida,
  faltantesParaAvanzar,
  mensajeDeError,
  promesaVencida,
  requiereConfirmacionDimension,
  sePuedeCancelar,
  sePuedeCorregir,
  textoEntrega,
} from '../../lib/pedidoAdmin'

type Filtro = 'todos' | 'sin-contactar' | 'vencidas'
type Confirmacion = { tipo: 'avanzar' | 'cancelar'; pedido: PedidoAdmin }

const ERROR_CARGA = 'No pudimos cargar los pedidos. Recarga la página para intentar de nuevo.'
const ERROR_ACCION = 'No pudimos actualizar el pedido. Prueba de nuevo.'

const AVISO_EN_CURSO = 'Estamos guardando otro cambio. Espera un momento y vuelve a intentarlo.'

const estaCerrado = (p: PedidoAdmin) => p.estado === 'entregado' || p.estado === 'cancelado'

export function AdminPedidosPage() {
  const [pedidos, setPedidos] = useState<PedidoAdmin[]>([])
  const [cargando, setCargando] = useState(true)
  const [error, setError] = useState<string | null>(null)
  // id de la fila en vuelo - deshabilita sus botones sin tocar el resto de la tabla y evita el doble clic
  const [actualizando, setActualizando] = useState<string | null>(null)
  const [acuerdoDe, setAcuerdoDe] = useState<PedidoAdmin | null>(null)
  const [corrigiendo, setCorrigiendo] = useState<PedidoAdmin | null>(null)
  const [confirmacion, setConfirmacion] = useState<Confirmacion | null>(null)
  const [filtro, setFiltro] = useState<Filtro>('todos')
  // pagina de cerrados que toca pedir; null cuando ya no quedan
  const [paginaCerrados, setPaginaCerrados] = useState<number | null>(null)
  const [cargandoCerrados, setCargandoCerrados] = useState(false)
  const { avisar } = useSnackbar()
  // tras un 403, lo que llegue de una carga anterior no vuelve a pintar datos
  const sinPermiso = useRef(false)

  useEffect(() => {
    // si fallan los cerrados, los activos se muestran igual y los cerrados quedan para pedirlos con el boton
    Promise.all([cargarActivos(), cargarCerrados(1).catch(() => null)])
      .then(([activos, cerrados]) => {
        setPedidos(sinRepetidos([...activos, ...(cerrados ?? [])]))
        if (cerrados === null) setPaginaCerrados(1)
        else setPaginaCerrados(cerrados.length === POR_PAGINA_CERRADOS ? 2 : null)
      })
      .catch(() => setError(ERROR_CARGA))
      .finally(() => setCargando(false))
  }, [])

  async function cargarMas() {
    if (paginaCerrados === null) return
    setCargandoCerrados(true)
    try {
      const lote = await cargarCerrados(paginaCerrados)
      if (sinPermiso.current) return
      setPedidos((prev) => sinRepetidos([...prev, ...lote]))
      setPaginaCerrados(lote.length === POR_PAGINA_CERRADOS ? paginaCerrados + 1 : null)
    } catch {
      avisar(ERROR_CARGA, { tono: 'error' })
    } finally {
      setCargandoCerrados(false)
    }
  }

  async function refrescar() {
    try {
      const [activos, cerrados] = await Promise.all([cargarActivos(), cargarCerrados(1)])
      const frescos = [...activos, ...cerrados]
      const vistos = new Set(frescos.map((p) => p._id))
      // se conservan los cerrados de paginas posteriores; un activo que ya no llega es que se cerro
      if (sinPermiso.current) return
      setPedidos((prev) => sinRepetidos([...frescos, ...prev.filter((p) => !vistos.has(p._id) && estaCerrado(p))]))
      // con la primera pagina llena puede haber mas; las repetidas se descartan al cargarlas
      setPaginaCerrados(cerrados.length === POR_PAGINA_CERRADOS ? 2 : null)
    } catch {
      avisar(ERROR_CARGA, { tono: 'error' })
    }
  }

  // 403 y 409 cambian lo que se puede seguir viendo, venga de una accion de la fila o del formulario de anotar
  async function reaccionar(err: unknown) {
    if (err instanceof ErrorApi && err.estado === 403) {
      // sin permiso no se deja en pantalla lo ya cargado, dialogos incluidos
      sinPermiso.current = true
      setAcuerdoDe(null)
      setConfirmacion(null)
      setCorrigiendo(null)
      setPedidos([])
      setPaginaCerrados(null)
      setError(SIN_PERMISO)
    }
    // el 409 dice que la fila que se ve ya no es la guardada
    if (err instanceof ErrorApi && err.estado === 409) await refrescar()
  }

  function reemplazarFila(actualizado: PedidoAdmin) {
    setPedidos((prev) =>
      prev.map((p) => {
        if (p._id === actualizado._id) return normalizarPedido(actualizado)
        // la cuenta abierta es del cliente, no del pedido: sus otras filas cambian con ella
        return p.contacto.telefono === actualizado.contacto?.telefono
          ? { ...p, cuentaAbierta: actualizado.cuentaAbierta }
          : p
      }),
    )
  }

  // lo anotado entra arriba (es el mas reciente); una correccion reemplaza su fila
  function guardarAnotado(guardado: PedidoAdmin) {
    const nuevo = normalizarPedido(guardado)
    setPedidos((prev) =>
      prev.some((p) => p._id === nuevo._id) ? prev.map((p) => (p._id === nuevo._id ? nuevo : p)) : [nuevo, ...prev],
    )
  }

  // las tres acciones de una fila comparten el mismo ciclo: en vuelo, reemplazar la fila con la respuesta del
  // server (no un refetch completo), avisar en un snackbar y explicar el motivo si el server rechaza
  async function ejecutar(id: string, accion: () => Promise<PedidoAdmin>, exito: string) {
    if (actualizando) {
      avisar(AVISO_EN_CURSO, { tono: 'error' })
      return
    }
    setActualizando(id)
    try {
      reemplazarFila(await accion())
      avisar(exito)
    } catch (err) {
      avisar(mensajeDeError(err, ERROR_ACCION), { tono: 'error' })
      await reaccionar(err)
    } finally {
      setActualizando(null)
    }
  }

  function marcarContacto(p: PedidoAdmin) {
    return ejecutar(
      p._id,
      () => api.post<PedidoAdmin>(`/pedidos/${p._id}/contacto`, {}),
      `${codigoPedido(p._id)} marcado como contactado.`,
    )
  }

  function confirmar() {
    if (!confirmacion) return
    const { tipo, pedido } = confirmacion
    setConfirmacion(null)
    if (tipo === 'cancelar') {
      return ejecutar(
        pedido._id,
        () => api.patch<PedidoAdmin>(`/pedidos/${pedido._id}/estado`, { estado: 'cancelado' }),
        `${codigoPedido(pedido._id)} cancelado.`,
      )
    }
    const siguiente = SIGUIENTE_ESTADO[pedido.estado]
    if (!siguiente) return
    return ejecutar(
      pedido._id,
      () =>
        api.patch<PedidoAdmin>(`/pedidos/${pedido._id}/estado`, {
          estado: siguiente,
          confirmarDimensionPersonalizada: requiereConfirmacionDimension(pedido, siguiente),
        }),
      `${codigoPedido(pedido._id)} pasó a "${ETIQUETAS_ESTADO[siguiente].toLowerCase()}".`,
    )
  }

  // el navegador no desplaza la tabla si el control enfocado ya asoma en parte; con teclado se trae entero.
  // Solo teclado: mover la tabla al hacer clic dejaria el puntero fuera del boton
  function traerALaVista(e: FocusEvent<HTMLDivElement>) {
    if (e.target.matches(':focus-visible')) e.target.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }

  const ahora = new Date()
  const nSinContactar = pedidos.filter(estaSinContactar).length
  const nVencidas = pedidos.filter((p) => estaVencida(p, ahora)).length
  // los cerrados van al final, tambien los que se cierran sin recargar (sort es estable: cada grupo conserva su orden)
  const visibles = [...pedidos].sort((a, b) => Number(estaCerrado(a)) - Number(estaCerrado(b))).filter(
    (p) => filtro === 'todos' || (filtro === 'sin-contactar' ? estaSinContactar(p) : estaVencida(p, ahora)),
  )
  const filtros: { valor: Filtro; texto: string }[] = [
    { valor: 'todos', texto: 'Todos' },
    { valor: 'sin-contactar', texto: `Sin contactar (${nSinContactar})` },
    { valor: 'vencidas', texto: `Vencidas (${nVencidas})` },
  ]

  const siguienteDeConfirmacion = confirmacion ? SIGUIENTE_ESTADO[confirmacion.pedido.estado] : undefined
  const pideDimension =
    confirmacion?.tipo === 'avanzar' && siguienteDeConfirmacion
      ? requiereConfirmacionDimension(confirmacion.pedido, siguienteDeConfirmacion)
      : false

  return (
    <section>
      <h1 className="text-h2 font-semibold text-texto-principal mb-4">Gestión de pedidos</h1>

      {/* sin permiso se desmonta: borrador, aviso y sugerencias tienen nombres y celulares */}
      {error !== SIN_PERMISO && (
        <AnotarPedido
          corregir={corrigiendo}
          onTerminarCorreccion={() => setCorrigiendo(null)}
          onGuardado={guardarAnotado}
          onFallo={(err) => void reaccionar(err)}
        />
      )}

      {cargando && <p className="text-texto-secundario">Cargando pedidos…</p>}

      {error && (
        <div role="alert" className="rounded-tarjeta border border-error-borde bg-error-fondo p-4 mb-4">
          <p className="text-sm text-error-texto">{error}</p>
        </div>
      )}

      {!cargando && !error && pedidos.length === 0 && paginaCerrados === null && (
        <p className="text-texto-secundario">No hay pedidos registrados aún.</p>
      )}

      {!cargando && (pedidos.length > 0 || paginaCerrados !== null) && (
        <>
          <div role="group" aria-label="Filtrar pedidos" className="mb-4 flex flex-wrap gap-2">
            {filtros.map((f) => (
              <Button
                key={f.valor}
                variante={filtro === f.valor ? 'secundario' : 'fantasma'}
                tamano="sm"
                aria-pressed={filtro === f.valor}
                onClick={() => setFiltro(f.valor)}
              >
                {f.texto}
              </Button>
            ))}
          </div>

          {visibles.length === 0 && (
            <p className="text-texto-secundario">Ningún pedido en este filtro.</p>
          )}

          <div className="overflow-x-auto" onFocus={traerALaVista}>
            <table className="w-full text-sm" aria-label="Pedidos">
              <thead>
                <tr className="border-b border-borde-medio">
                  <th className="text-left py-3 pr-4 font-medium text-texto-secundario">Código</th>
                  <th className="text-left py-3 pr-4 font-medium text-texto-secundario">Cliente</th>
                  <th className="text-left py-3 pr-4 font-medium text-texto-secundario">Producto</th>
                  <th className="text-left py-3 pr-4 font-medium text-texto-secundario">Categoría</th>
                  <th className="text-left py-3 pr-4 font-medium text-texto-secundario">Descripción</th>
                  <th className="text-left py-3 pr-4 font-medium text-texto-secundario">Dimensión</th>
                  <th className="text-left py-3 pr-4 font-medium text-texto-secundario">Cant.</th>
                  <th className="text-left py-3 pr-4 font-medium text-texto-secundario">Fecha</th>
                  <th className="text-left py-3 pr-4 font-medium text-texto-secundario">Acuerdo</th>
                  <th className="text-left py-3 font-medium text-texto-secundario bg-superficie-base lg:sticky lg:right-0 lg:w-44 lg:min-w-44 lg:pl-3">Estado y acción</th>
                </tr>
              </thead>
              <tbody>
                {visibles.map((pedido) => {
                  const siguiente = SIGUIENTE_ESTADO[pedido.estado]
                  const faltan = siguiente ? faltantesParaAvanzar(pedido, siguiente) : []
                  const ocupado = actualizando === pedido._id
                  const cerrado = estaCerrado(pedido)
                  const sinContactar = estaSinContactar(pedido)
                  const idFaltan = `faltan-${pedido._id}`
                  return (
                    <tr
                      key={pedido._id}
                      className="group border-b border-borde-sutil hover:bg-superficie-hundida transition-colors align-top"
                    >
                      <td className="py-3 pr-4 font-mono text-xs text-texto-secundario">
                        {codigoPedido(pedido._id)}
                      </td>
                      <td className="py-3 pr-4 text-texto-principal">
                        <p className="max-w-[200px] [overflow-wrap:anywhere]">{pedido.contacto.nombre}</p>
                        <a
                          href={enlaceWhatsAppA(pedido.contacto.telefono, mensajeAlCliente(pedido))}
                          target="_blank"
                          rel="noopener noreferrer"
                          aria-label={`Escribir por WhatsApp a ${pedido.contacto.nombre}`}
                          className="inline-flex min-h-boton items-center gap-1 rounded-boton text-xs text-texto-secundario underline underline-offset-4 tabular-nums outline-none focus-visible:shadow-foco"
                        >
                          <MessageCircle aria-hidden="true" size={14} />
                          {pedido.contacto.telefono}
                        </a>
                        {pedido.origen && pedido.origen !== 'web' && (
                          <p className="text-xs text-texto-tenue">{ETIQUETAS_ORIGEN[pedido.origen]}</p>
                        )}
                        {pedido.responsable && (
                          <p className="text-xs text-texto-secundario">Lo hace {pedido.responsable}</p>
                        )}
                        {sinContactar && (
                          <p
                            className={[
                              'text-xs mt-1',
                              promesaVencida(pedido, ahora) ? 'text-error-texto' : 'text-texto-tenue',
                            ].join(' ')}
                          >
                            Contactar antes de {fechaConHora(limiteDeContacto(new Date(pedido.fechaSolicitud)).toISOString())}
                          </p>
                        )}
                      </td>
                      <td className="py-3 pr-4 text-texto-principal">{pedido.producto?.nombre ?? '—'}</td>
                      <td className="py-3 pr-4 text-texto-principal">{pedido.categoria?.nombre ?? '—'}</td>
                      <td className="py-3 pr-4 text-texto-secundario max-w-[140px] truncate">{pedido.descripcion}</td>
                      <td className="py-3 pr-4 text-texto-secundario whitespace-nowrap tabular-nums">
                        {pedido.dimensiones ? `${pedido.dimensiones.valor.toLocaleString('es-CO')} cm` : '—'}
                        {pedido.dimensiones?.esDimensionPersonalizada && (
                          <span className="block text-xs text-texto-tenue">(personalizada)</span>
                        )}
                      </td>
                      <td className="py-3 pr-4 text-texto-principal tabular-nums">{pedido.cantidad ?? '—'}</td>
                      <td className="py-3 pr-4 text-texto-tenue whitespace-nowrap">
                        {new Date(pedido.fechaSolicitud).toLocaleDateString('es-CO', {
                          day: 'numeric',
                          month: 'short',
                          timeZone: 'America/Bogota',
                        })}
                      </td>
                      <td className="py-3 pr-4 text-xs text-texto-secundario [&>p]:max-w-[220px] [&>p]:min-w-[140px] [&>p]:[overflow-wrap:anywhere]">
                        <p>Deseada: {pedido.fechaDeseada ? fechaConHora(pedido.fechaDeseada) : 'sin fecha'}</p>
                        <p>Acordada: {pedido.fechaEntrega ? fechaDeEntrega(pedido) : 'pendiente'}</p>
                        <p>Entrega: {textoEntrega(pedido)}</p>
                        <p className="tabular-nums">
                          Anticipo:{' '}
                          {pedido.pago
                            ? `$${pedido.pago.monto.toLocaleString('es-CO')} (${ETIQUETAS_MEDIO_PAGO[pedido.pago.medio]})`
                            : 'pendiente'}
                        </p>
                        {pedido.total ? (
                          <p className="tabular-nums">
                            Total: ${pedido.total.toLocaleString('es-CO')} · Saldo: $
                            {(pedido.total - (pedido.pago?.monto ?? 0)).toLocaleString('es-CO')}
                          </p>
                        ) : null}
                        {pedido.cuentaAbierta && <p className="font-medium">Cuenta abierta</p>}
                      </td>
                      {/* una sola columna fija: la tabla puede ser mas ancha que la pantalla (#116) y todo lo que se pulsa en
                          la fila, salvo el WhatsApp de la izquierda, va aqui para que la columna fija no lo tape */}
                      <td className="py-3 bg-superficie-base group-hover:bg-superficie-hundida lg:sticky lg:right-0 lg:w-44 lg:min-w-44 lg:pl-3">
                        <div className="flex max-w-44 flex-col items-start gap-2">
                          <span
                            className={`inline-block whitespace-nowrap px-2 py-0.5 rounded-full text-xs font-medium ${CLASES_ESTADO[pedido.estado]}`}
                          >
                            {ETIQUETAS_ESTADO[pedido.estado]}
                          </span>
                          {sinContactar && (
                            <Button
                              variante="secundario"
                              tamano="sm"
                              disabled={ocupado}
                              onClick={() => marcarContacto(pedido)}
                            >
                              Ya le escribí
                            </Button>
                          )}
                          {siguiente ? (
                            <>
                              <Button
                                variante="secundario"
                                tamano="sm"
                                disabled={ocupado || faltan.length > 0}
                                aria-describedby={faltan.length > 0 ? idFaltan : undefined}
                                onClick={() => setConfirmacion({ tipo: 'avanzar', pedido })}
                              >
                                {ocupado ? 'Actualizando…' : `→ ${ETIQUETAS_ESTADO[siguiente]}`}
                              </Button>
                              {faltan.length > 0 && (
                                <span id={idFaltan} className="text-xs text-texto-tenue">
                                  Falta: {faltan.join(', ')}
                                </span>
                              )}
                            </>
                          ) : (
                            <span className="text-xs text-texto-tenue">
                              {pedido.estado === 'cancelado' ? 'Cancelado' : 'Completado'}
                            </span>
                          )}
                          {!cerrado && (
                            <Button variante="fantasma" tamano="sm" onClick={() => setAcuerdoDe(pedido)}>
                              Registrar acuerdo
                            </Button>
                          )}
                          {sePuedeCorregir(pedido) && (
                            <Button variante="fantasma" tamano="sm" onClick={() => setCorrigiendo(pedido)}>
                              Corregir anotación
                            </Button>
                          )}
                          {sePuedeCancelar(pedido.estado) && (
                            <Button
                              variante="fantasma"
                              tamano="sm"
                              disabled={ocupado}
                              onClick={() => setConfirmacion({ tipo: 'cancelar', pedido })}
                            >
                              Cancelar pedido
                            </Button>
                          )}
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>

          {filtro === 'todos' && paginaCerrados !== null && (
            <div className="mt-4 flex justify-center">
              <Button variante="secundario" disabled={cargandoCerrados} onClick={cargarMas}>
                {cargandoCerrados ? 'Cargando…' : paginaCerrados === 1 ? 'Cargar pedidos cerrados' : 'Cargar más pedidos cerrados'}
              </Button>
            </div>
          )}
        </>
      )}

      <AcuerdoDialog pedido={acuerdoDe} onCerrar={() => setAcuerdoDe(null)} onGuardado={reemplazarFila} />

      <Dialog
        abierto={confirmacion !== null}
        titulo={
          confirmacion?.tipo === 'cancelar'
            ? `Cancelar ${codigoPedido(confirmacion.pedido._id)}`
            : confirmacion && siguienteDeConfirmacion
              ? `Pasar ${codigoPedido(confirmacion.pedido._id)} a "${ETIQUETAS_ESTADO[siguienteDeConfirmacion]}"`
              : ''
        }
        onCerrar={() => setConfirmacion(null)}
      >
        <p className="text-sm text-texto-secundario">
          {confirmacion?.tipo === 'cancelar'
            ? `${confirmacion.pedido.pago ? `Tiene un anticipo de $${confirmacion.pedido.pago.monto.toLocaleString('es-CO')}: acuerda la devolución antes. ` : ''}${confirmacion.pedido.cliente ? 'El cliente lo verá como cancelado.' : 'Sale de la agenda.'} No se puede deshacer.`
            : pideDimension
              ? 'Este pedido tiene una medida personalizada. Confirma que ya la revisaste. No se puede deshacer.'
              : 'No se puede deshacer.'}
        </p>
        <div className="flex justify-end gap-2">
          <Button type="button" variante="fantasma" onClick={() => setConfirmacion(null)}>
            Volver
          </Button>
          <Button type="button" onClick={confirmar}>
            {confirmacion?.tipo === 'cancelar'
              ? 'Cancelar pedido'
              : siguienteDeConfirmacion
                ? `Pasar a "${ETIQUETAS_ESTADO[siguienteDeConfirmacion]}"`
                : 'Confirmar'}
          </Button>
        </div>
      </Dialog>
    </section>
  )
}
