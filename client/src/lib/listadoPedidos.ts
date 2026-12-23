import { api } from './api'
import { normalizarPedido } from './pedido'
import type { PedidoAdmin } from '../types'

export const POR_PAGINA_CERRADOS = 50

async function pedir(consulta: string) {
  const crudos = await api.get<PedidoAdmin[]>(`/pedidos?${consulta}`)
  return crudos.map(normalizarPedido)
}

/** Todos los pedidos activos, en una sola lectura para que ninguno se quede entre dos paginas. */
export function cargarActivos(): Promise<PedidoAdmin[]> {
  return pedir('grupo=activos')
}

/** Una pagina de entregados y cancelados, del mas reciente al mas antiguo. */
export function cargarCerrados(pagina: number): Promise<PedidoAdmin[]> {
  return pedir(`grupo=cerrados&limite=${POR_PAGINA_CERRADOS}&pagina=${pagina}`)
}

/** Deja la primera aparicion de cada pedido: las paginas se corren si algo cambia entre una peticion y otra. */
export function sinRepetidos(pedidos: PedidoAdmin[]): PedidoAdmin[] {
  const vistos = new Set<string>()
  return pedidos.filter((p) => !vistos.has(p._id) && vistos.add(p._id))
}
