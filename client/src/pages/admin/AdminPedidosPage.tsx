import { useEffect, useRef, useState } from 'react'
import { api, ErrorApi } from '../../lib/api'
import { POR_PAGINA_CERRADOS, cargarActivos, cargarCerrados, sinRepetidos } from '../../lib/listadoPedidos'
import type { EstadoPedido, PedidoAdmin } from '../../types'
import { ETIQUETAS_ESTADO } from '../../types'
import { Button } from '../../components/ui/Button'
import { Dialog } from '../../components/ui/Dialog'
import { useSnackbar } from '../../components/ui/Snackbar'
import { AcuerdoDialog } from '../../components/admin/AcuerdoDialog'
import { AnotarPedido } from '../../components/admin/AnotarPedido'
import { TarjetaTaller } from '../../components/admin/TarjetaTaller'
import { DetallePedido } from '../../components/admin/DetallePedido'
import { PanelPedidos } from '../../components/admin/PanelPedidos'
import { useAhora } from '../../hooks/useAhora'
import { useMedia } from '../../hooks/useMedia'
import { codigoPedido, normalizarPedido } from '../../lib/pedido'
import {
  SIGUIENTE_ESTADO,
  SIN_PERMISO,
  estaSinContactar,
  estaVencida,
  mensajeDeError,
  requiereConfirmacionDimension,
} from '../../lib/pedidoAdmin'
import { ETAPAS, esAtrasado, esParaHoy, etapaDe, porUrgencia } from '../../lib/tablero'

type Filtro = 'todos' | 'atrasados' | 'hoy' | 'sin-contactar' | 'sin-novedad'
type Confirmacion = { tipo: 'avanzar' | 'cancelar'; pedido: PedidoAdmin }

const ERROR_CARGA = 'No pudimos cargar los pedidos. Recarga la página para intentar de nuevo.'
const ERROR_ACCION = 'No pudimos actualizar el pedido. Prueba de nuevo.'

const AVISO_EN_CURSO = 'Estamos guardando otro cambio. Espera un momento y vuelve a intentarlo.'

// mas pestañas no caben en el panel: al abrir otra sale la mas antigua
const MAXIMO_ABIERTOS = 4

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
  const [abiertos, setAbiertos] = useState<string[]>([])
  const [activoId, setActivoId] = useState<string | null>(null)
  // pagina de cerrados que toca pedir; null cuando ya no quedan
  const [paginaCerrados, setPaginaCerrados] = useState<number | null>(null)
  const [cargandoCerrados, setCargandoCerrados] = useState(false)
  const { avisar } = useSnackbar()
  const ahora = useAhora()
  // desde xl el panel va al lado del tablero; por debajo lo tapa
  const alLado = useMedia('(min-width: 1280px)')
  // tras un 403, lo que llegue de una carga anterior no vuelve a pintar datos
  const sinPermiso = useRef(false)
  // el pedido que acaba de cambiar: su tarjeta se vuelve a montar en otra columna y el foco se perderia
  const reubicado = useRef<{ id: string; estado: EstadoPedido; enPanel: boolean } | null>(null)
  // la accion en curso salio del panel: el foco vuelve a el, no a la tarjeta que en celular queda tapada
  const desdePanel = useRef(false)
  const tablero = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const movido = reubicado.current
    if (!movido) return
    reubicado.current = null
    // solo si el foco quedo suelto: quien ya se fue a otra cosa no se mueve
    if (document.activeElement !== document.body) return
    const etapa = etapaDe(movido.estado)
    const destino =
      (movido.enPanel ? document.querySelector<HTMLElement>(`[data-titulo-panel="${movido.id}"]`) : null) ??
      document.querySelector<HTMLElement>(`[data-pedido="${movido.id}"]`) ??
      document.getElementById(etapa ? `etapa-${etapa}` : 'cerrados')
    destino?.focus()
  }, [pedidos])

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
      setAbiertos([])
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
    const enPanel = desdePanel.current
    try {
      const actualizado = await accion()
      reubicado.current = { id: actualizado._id, estado: actualizado.estado, enPanel }
      reemplazarFila(actualizado)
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
      `${codigoPedido(p)} marcado como contactado.`,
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
        `${codigoPedido(pedido)} cancelado.`,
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
      `${codigoPedido(pedido)} pasó a "${ETIQUETAS_ESTADO[siguiente].toLowerCase()}".`,
    )
  }

  function abrir(id: string) {
    setAbiertos((ids) => (ids.includes(id) ? ids : [...ids, id].slice(-MAXIMO_ABIERTOS)))
    setActivoId(id)
  }

  function cerrar(id: string) {
    // un refresco puede haber retirado pedidos que aun tienen id aqui: esos no cuentan como pestaña
    const quedan = abiertos.filter((a) => a !== id && pedidos.some((p) => p._id === a))
    setAbiertos(quedan)
    // el boton que se acaba de usar desaparece: el foco no puede quedar suelto
    if (quedan.length === 0) {
      // sin pestañas no hay panel: vuelve a la tarjeta, o a su columna si el pedido ya no esta a la vista
      const estado = pedidos.find((p) => p._id === id)?.estado
      const etapa = estado && etapaDe(estado)
      setTimeout(() =>
        (
          document.querySelector<HTMLElement>(`[data-pedido="${id}"]`) ??
          document.getElementById(etapa ? `etapa-${etapa}` : 'cerrados') ??
          document.getElementById(`etapa-${ETAPAS[0].id}`)
        )?.focus(),
      )
    } else if (id !== activo?._id) {
      // al cerrar la activa, el panel enfoca solo al pasar a otra
      setTimeout(() => document.querySelector<HTMLElement>('[data-titulo-panel]')?.focus())
    }
    if (id === activoId) setActivoId(quedan[quedan.length - 1] ?? null)
  }

  // las pestañas guardan ids: el panel siempre pinta la fila vigente, tambien despues de avanzar o refrescar
  const enPanel = abiertos.flatMap((id) => pedidos.find((p) => p._id === id) ?? [])
  const activo = enPanel.find((p) => p._id === activoId) ?? enPanel[enPanel.length - 1]

  const tapado = Boolean(activo) && !alLado
  // al angostar la ventana el tablero queda inerte con el foco quiza dentro: pasa al panel
  useEffect(() => {
    if (!tapado) return
    const foco = document.activeElement
    if (foco !== document.body && !tablero.current?.contains(foco)) return
    document.querySelector<HTMLElement>('[data-titulo-panel]')?.focus()
  }, [tapado])

  const cumple: Record<Filtro, (p: PedidoAdmin) => boolean> = {
    todos: () => true,
    atrasados: (p) => esAtrasado(p, ahora),
    hoy: (p) => esParaHoy(p, ahora),
    'sin-contactar': estaSinContactar,
    'sin-novedad': (p) => estaVencida(p, ahora),
  }
  const visibles = pedidos.filter(cumple[filtro])
  const cerrados = pedidos.filter(estaCerrado)
  const cuantos = (f: Filtro) => pedidos.filter(cumple[f]).length
  const filtros: { valor: Filtro; texto: string }[] = [
    { valor: 'todos', texto: 'Todos' },
    { valor: 'atrasados', texto: `Atrasados (${cuantos('atrasados')})` },
    { valor: 'hoy', texto: `Para hoy (${cuantos('hoy')})` },
    { valor: 'sin-contactar', texto: `Sin contactar (${cuantos('sin-contactar')})` },
    { valor: 'sin-novedad', texto: `Sin novedad (${cuantos('sin-novedad')})` },
  ]

  const siguienteDeConfirmacion = confirmacion ? SIGUIENTE_ESTADO[confirmacion.pedido.estado] : undefined
  const pideDimension =
    confirmacion?.tipo === 'avanzar' && siguienteDeConfirmacion
      ? requiereConfirmacionDimension(confirmacion.pedido, siguienteDeConfirmacion)
      : false

  return (
    <section className="xl:flex xl:items-start xl:gap-3">
      {/* tapado por el panel no debe recibir foco */}
      <div ref={tablero} className="min-w-0 flex-1" inert={tapado}>
      <div className="mb-4 flex flex-wrap items-center gap-x-4 gap-y-3">
        <h1 className="mr-auto text-h2 font-semibold text-texto-principal">Gestión de pedidos</h1>

        {/* sin permiso se desmonta: borrador, aviso y sugerencias tienen nombres y celulares */}
        {error !== SIN_PERMISO && (
          <AnotarPedido
            corregir={corrigiendo}
            onTerminarCorreccion={() => setCorrigiendo(null)}
            onGuardado={guardarAnotado}
            onFallo={(err) => void reaccionar(err)}
          />
        )}
      </div>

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

          {filtro !== 'todos' && visibles.length === 0 && (
            <p className="mb-4 text-texto-secundario">Ningún pedido en este filtro.</p>
          )}

          <div className="grid items-start gap-3 md:grid-cols-2 xl:grid-cols-4">
            {ETAPAS.map((etapa) => {
              const deLaEtapa = visibles.filter((p) => etapaDe(p.estado) === etapa.id).sort(porUrgencia)
              return (
                <section key={etapa.id} aria-labelledby={`etapa-${etapa.id}`} className="rounded-tarjeta bg-superficie-calida p-2">
                  <h2 id={`etapa-${etapa.id}`} tabIndex={-1} className="rounded-boton outline-none focus-visible:shadow-foco flex justify-between px-1 pb-2 font-semibold text-texto-principal">
                    {etapa.titulo} <span className="font-medium text-texto-secundario tabular-nums">{deLaEtapa.length}</span>
                  </h2>
                  <div className="flex flex-col gap-2">
                    {deLaEtapa.map((pedido) => (
                      <TarjetaTaller
                        key={pedido._id}
                        pedido={pedido}
                        ahora={ahora}
                        ocupado={actualizando === pedido._id}
                        abierto={activo?._id === pedido._id}
                        onAbrir={() => abrir(pedido._id)}
                        onContactar={() => {
            desdePanel.current = false
            void marcarContacto(pedido)
          }}
                        onAvanzar={() => {
            desdePanel.current = false
            setConfirmacion({ tipo: 'avanzar', pedido })
          }}
                        onAcuerdo={() => setAcuerdoDe(pedido)}
                      />
                    ))}
                    {deLaEtapa.length === 0 && <p className="px-1 pb-1 text-sm text-texto-secundario">Nada aquí.</p>}
                  </div>
                </section>
              )
            })}
          </div>

          {filtro === 'todos' && (cerrados.length > 0 || paginaCerrados !== null) && (
            <section aria-labelledby="cerrados" className="mt-6">
              <h2 id="cerrados" tabIndex={-1} className="rounded-boton outline-none focus-visible:shadow-foco mb-2 font-semibold text-texto-principal">
                Cerrados
              </h2>
              <ul className="divide-y divide-borde-sutil text-sm">
                {cerrados.map((p) => (
                  <li key={p._id} className="text-texto-secundario [overflow-wrap:anywhere]">
                    <details>
                      <summary className="flex min-h-boton cursor-pointer flex-wrap items-center gap-x-4 rounded-boton py-2 outline-none focus-visible:shadow-foco">
                        <span className="font-mono">{codigoPedido(p)}</span>
                        <span className="min-w-0 text-texto-principal">{p.contacto.nombre}</span>
                        <span className="ml-auto">{ETIQUETAS_ESTADO[p.estado]}</span>
                      </summary>
                      <div className="flex flex-col items-start gap-1 pb-3">
                        <DetallePedido pedido={p} />
                      </div>
                    </details>
                  </li>
                ))}
              </ul>
              {paginaCerrados !== null && (
                <div className="mt-3 flex justify-center">
                  <Button variante="secundario" disabled={cargandoCerrados} onClick={cargarMas}>
                    {cargandoCerrados ? 'Cargando…' : paginaCerrados === 1 ? 'Cargar pedidos cerrados' : 'Cargar más pedidos cerrados'}
                  </Button>
                </div>
              )}
            </section>
          )}
        </>
      )}
      </div>

      {activo && (
        <PanelPedidos
          abiertos={enPanel}
          activo={activo}
          ahora={ahora}
          ocupado={actualizando === activo._id}
          onElegir={setActivoId}
          onCerrar={cerrar}
          onContactar={() => {
            desdePanel.current = true
            void marcarContacto(activo)
          }}
          onAvanzar={() => {
            desdePanel.current = true
            setConfirmacion({ tipo: 'avanzar', pedido: activo })
          }}
          onAcuerdo={() => setAcuerdoDe(activo)}
          onCorregir={() => setCorrigiendo(activo)}
          onCancelar={() => {
            desdePanel.current = true
            setConfirmacion({ tipo: 'cancelar', pedido: activo })
          }}
        />
      )}

      <AcuerdoDialog pedido={acuerdoDe} onCerrar={() => setAcuerdoDe(null)} onGuardado={reemplazarFila} />

      <Dialog
        abierto={confirmacion !== null}
        titulo={
          confirmacion?.tipo === 'cancelar'
            ? `Cancelar ${codigoPedido(confirmacion.pedido)}`
            : confirmacion && siguienteDeConfirmacion
              ? `Pasar ${codigoPedido(confirmacion.pedido)} a "${ETIQUETAS_ESTADO[siguienteDeConfirmacion]}"`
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
