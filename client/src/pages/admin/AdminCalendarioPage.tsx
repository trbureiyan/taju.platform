import { useState, useEffect } from 'react'
import { cargarActivos } from '../../lib/listadoPedidos'
import { codigoPedido } from '../../lib/pedido'
import type { PedidoAdmin } from '../../types'
import { ETIQUETAS_ESTADO, CLASES_ESTADO } from '../../types'

// ─── Agrupacion por semana ────────────────────────────────────────────────────

// lunes de la semana ISO de esa fecha - getDay() da domingo=0, por eso el caso especial
function inicioSemana(fecha: Date): Date {
  const d = new Date(fecha)
  const dia = d.getDay()
  const diff = dia === 0 ? -6 : 1 - dia
  d.setDate(d.getDate() + diff)
  d.setHours(0, 0, 0, 0)
  return d
}

// semana de lunes a domingo: el taller atiende de lunes a viernes y los sabados hasta las 4, los domingos no hay
// servicio y solo cierra el festivo que cae en lunes (ver HORARIO_SEMANAL y horarioDelDia)
function etiquetaSemana(lunes: Date): string {
  const domingo = new Date(lunes)
  domingo.setDate(lunes.getDate() + 6)
  const opts: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short' }
  return `${lunes.toLocaleDateString('es-CO', opts)} – ${domingo.toLocaleDateString('es-CO', opts)}`
}

type Grupos = {
  [semanaISO: string]: { etiqueta: string; pedidos: PedidoAdmin[] }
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

  // entregados y cancelados ya no compiten por espacio en el calendario, el taller mira para adelante.
  // el filtro se repite aqui por si el server todavia no conoce ?grupo (cliente y server se publican aparte)
  const activos = pedidos.filter((p) => p.estado !== 'entregado' && p.estado !== 'cancelado')

  // agrupa por semana de lunes (ISO string como key ordena cronologico gratis) y separa los sin fecha aparte
  const { grupos, sinFecha } = activos.reduce<{
    grupos: Grupos
    sinFecha: PedidoAdmin[]
  }>(
    (acc, p) => {
      if (!p.fechaEntrega) {
        acc.sinFecha.push(p)
        return acc
      }
      const lunes = inicioSemana(new Date(p.fechaEntrega))
      const key = lunes.toISOString().slice(0, 10)
      if (!acc.grupos[key]) {
        acc.grupos[key] = { etiqueta: etiquetaSemana(lunes), pedidos: [] }
      }
      acc.grupos[key].pedidos.push(p)
      return acc
    },
    { grupos: {}, sinFecha: [] },
  )

  const semanasOrdenadas = Object.keys(grupos).sort() // ordena por string ISO, que ya es orden cronologico

  return (
    <section>
      <h1 className="text-h2 font-semibold text-texto-principal mb-6">Calendario de entregas</h1>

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
          {semanasOrdenadas.map((key) => {
            const { etiqueta, pedidos: semPedidos } = grupos[key]
            return (
              <div key={key}>
                <h2 className="text-sm font-semibold text-texto-secundario mb-3 uppercase tracking-wide">
                  Semana del {etiqueta}
                </h2>
                <ul className="flex flex-col gap-3">
                  {semPedidos.map((p) => (
                    <PedidoCard key={p._id} pedido={p} />
                  ))}
                </ul>
              </div>
            )
          })}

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
      <div className="flex flex-col gap-0.5">
        <p className="font-medium text-texto-principal text-sm">{pedido.contacto.nombre || codigoPedido(pedido._id)}</p>
        <p className="text-xs text-texto-secundario">
          {pedido.categoria.nombre} · {pedido.cantidad} u · {pedido.dimensiones.valor} cm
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
