import { useState, useEffect } from 'react'
import { cargarActivos } from '../../lib/listadoPedidos'
import { codigoPedido, soloHora } from '../../lib/pedido'
import { AnotarPedido } from '../../components/admin/AnotarPedido'
import { partesBogota, SIN_PERMISO } from '../../lib/pedidoAdmin'
import { ErrorApi } from '../../lib/api'
import { fechaEnPalabras } from '../../lib/horario'
import type { PedidoAdmin } from '../../types'
import { ETIQUETAS_ESTADO, ETIQUETAS_ORIGEN, CLASES_ESTADO } from '../../types'

// ─── Agrupacion por semana y dia ──────────────────────────────────────────────

// lunes (YYYY-MM-DD) de la semana de esa fecha. La cuenta va en UTC sobre la fecha ya pasada a Colombia: asi el dia
// no depende de la zona del equipo
function lunesDe(fecha: string): string {
  const d = new Date(`${fecha}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7))
  return d.toISOString().slice(0, 10)
}

// semana de lunes a domingo: el taller atiende de lunes a viernes y los sabados hasta las 4, los domingos no hay
// servicio, tampoco los festivos (ver HORARIO_SEMANAL y horarioDelDia)
function etiquetaSemana(lunes: string): string {
  const domingo = new Date(`${lunes}T00:00:00Z`)
  domingo.setUTCDate(domingo.getUTCDate() + 6)
  const opts: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short', timeZone: 'UTC' }
  return `${new Date(`${lunes}T00:00:00Z`).toLocaleDateString('es-CO', opts)} – ${domingo.toLocaleDateString('es-CO', opts)}`
}

type Semana = Map<string, PedidoAdmin[]> // dia YYYY-MM-DD -> pedidos de ese dia, por hora

// se ordena antes de agrupar: los Map conservan el orden de insercion, asi salen ordenadas semanas, dias y horas
function agruparPorSemanaYDia(pedidos: PedidoAdmin[]): Map<string, Semana> {
  const semanas = new Map<string, Semana>()
  const conFecha = pedidos.flatMap((p) => (p.fechaEntrega ? [{ p, instante: new Date(p.fechaEntrega).getTime() }] : []))
  for (const { p } of conFecha.sort((a, b) => a.instante - b.instante)) {
    const { fecha } = partesBogota(p.fechaEntrega!)
    const lunes = lunesDe(fecha)
    const semana: Semana = semanas.get(lunes) ?? new Map()
    semana.set(fecha, [...(semana.get(fecha) ?? []), p])
    semanas.set(lunes, semana)
  }
  return semanas
}

// ─── Pagina ───────────────────────────────────────────────────────────────────

export function AdminCalendarioPage() {
  const [pedidos, setPedidos] = useState<PedidoAdmin[]>([])
  const [cargando, setCargando] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    cargarActivos()
      .then(setPedidos)
      // texto propio y no el del server o la red: un TypeError de fetch no le dice nada al taller
      .catch(() => setError('No pudimos cargar los pedidos. Recarga la página para intentar de nuevo.'))
      .finally(() => setCargando(false))
  }, [])

  async function alFallarAnotacion(err: unknown) {
    if (!(err instanceof ErrorApi)) return
    if (err.estado === 403) {
      setPedidos([])
      setError(SIN_PERMISO)
    }
    // la correccion chocó con lo guardado: se traen las filas al dia
    if (err.estado === 409) await cargarActivos().then(setPedidos).catch(() => {})
  }

  // entregados y cancelados ya no compiten por espacio en el calendario, el taller mira para adelante.
  // el filtro se repite aqui por si el server todavia no conoce ?grupo (cliente y server se publican aparte)
  const activos = pedidos.filter((p) => p.estado !== 'entregado' && p.estado !== 'cancelado')

  const semanas = agruparPorSemanaYDia(activos)
  const sinFecha = activos.filter((p) => !p.fechaEntrega)

  return (
    <section>
      <div className="mb-4 flex flex-wrap items-center gap-x-4 gap-y-3">
        <h1 className="mr-auto text-h2 font-semibold text-texto-principal">Calendario de entregas</h1>

        {error !== SIN_PERMISO && (
          <AnotarPedido
            onGuardado={(p) => setPedidos((prev) => [...prev.filter((x) => x._id !== p._id), p])}
            onFallo={alFallarAnotacion}
          />
        )}
      </div>

      {cargando && <p className="text-texto-secundario">Cargando pedidos…</p>}

      {error && (
        <div role="alert" className="rounded-tarjeta border border-error-borde bg-error-fondo p-4 mb-4">
          <p className="text-sm text-error-texto">{error}</p>
        </div>
      )}

      {!cargando && !error && activos.length === 0 && (
        <p className="text-texto-secundario">No hay pedidos activos.</p>
      )}

      {!cargando && !error && activos.length > 0 && (
        <div className="flex flex-col gap-8">
          {[...semanas].map(([lunes, dias]) => (
            <div key={lunes}>
              <h2 className="text-sm font-semibold text-texto-secundario mb-3 uppercase tracking-wide">
                Semana del {etiquetaSemana(lunes)}
              </h2>
              <div className="flex flex-col gap-4">
                {[...dias].map(([fecha, delDia]) => (
                  <div key={fecha}>
                    <h3 className="text-base font-semibold text-texto-principal mb-2 first-letter:uppercase">
                      {fechaEnPalabras(fecha)}
                    </h3>
                    <ul className="flex flex-col gap-3">
                      {delDia.map((p) => (
                        <PedidoCard key={p._id} pedido={p} />
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            </div>
          ))}

          {sinFecha.length > 0 && (
            <div>
              <h2 className="text-sm font-semibold text-texto-secundario mb-3 uppercase tracking-wide">
                Sin fecha asignada
              </h2>
              <ul className="flex flex-col gap-3">
                {sinFecha.map((p) => (
                  <PedidoCard key={p._id} pedido={p} />
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </section>
  )
}

// ─── Tarjeta de pedido ─────────────────────────────────────────────────────────
// mismo recorte de descripcion a 60 caracteres que MisPedidosPage hace a 80 - la vista de calendario
// tiene menos espacio horizontal disponible por tarjeta, de ahi el numero mas chico
function PedidoCard({ pedido }: { pedido: PedidoAdmin }) {
  return (
    <li className="rounded-tarjeta border border-borde-sutil bg-superficie-base shadow-tarjeta p-4 flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex min-w-0 flex-col gap-0.5">
        {pedido.fechaEntrega && !pedido.fechaSinHora && (
          <p className="text-sm font-semibold text-texto-principal tabular-nums">{soloHora(pedido.fechaEntrega)}</p>
        )}
        <p className="font-medium text-texto-principal text-sm">{pedido.contacto.nombre || codigoPedido(pedido)}</p>
        <p className="text-xs text-texto-secundario">
          {[
            pedido.categoria?.nombre ?? (pedido.origen && ETIQUETAS_ORIGEN[pedido.origen]),
            pedido.cantidad && `${pedido.cantidad} u`,
            pedido.dimensiones && `${pedido.dimensiones.valor.toLocaleString('es-CO')} cm`,
            pedido.responsable && `lo hace ${pedido.responsable}`,
          ]
            .filter(Boolean)
            .join(' · ')}
        </p>
        <p className="text-xs text-texto-tenue truncate max-w-xs">
          {pedido.descripcion.length > 60
            ? pedido.descripcion.slice(0, 60) + '…'
            : pedido.descripcion}
        </p>
      </div>
      <span
        className={`inline-block shrink-0 px-2 py-0.5 rounded-full text-xs font-medium ${CLASES_ESTADO[pedido.estado]}`}
      >
        {ETIQUETAS_ESTADO[pedido.estado]}
      </span>
    </li>
  )
}
