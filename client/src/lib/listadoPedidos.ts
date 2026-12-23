import { api } from './api'
import { normalizarPedido } from './pedido'
import type { PedidoAdmin } from '../types'

const POR_PAGINA_ACTIVOS = 100
export const POR_PAGINA_CERRADOS = 50

async function pedirPagina(grupo: 'activos' | 'cerrados', limite: number, pagina: number) {
  const crudos = await api.get<PedidoAdmin[]>(`/pedidos?grupo=${grupo}&limite=${limite}&pagina=${pagina}`)
  return crudos.map(normalizarPedido)
}

/** Todos los pedidos activos: pide paginas hasta que una llega incompleta, para que ninguno quede por fuera. */
export async function cargarActivos(): Promise<PedidoAdmin[]> {
  const todos: PedidoAdmin[] = []
  for (let pagina = 1; ; pagina++) {
    const lote = await pedirPagina('activos', POR_PAGINA_ACTIVOS, pagina)
    todos.push(...lote)
    if (lote.length < POR_PAGINA_ACTIVOS) return sinRepetidos(todos)
  }
}

/** Una pagina de entregados y cancelados, del mas reciente al mas antiguo. */
export function cargarCerrados(pagina: number): Promise<PedidoAdmin[]> {
  return pedirPagina('cerrados', POR_PAGINA_CERRADOS, pagina)
}

/** Deja la primera aparicion de cada pedido: las paginas se corren si algo cambia entre una peticion y otra. */
export function sinRepetidos(pedidos: PedidoAdmin[]): PedidoAdmin[] {
  const vistos = new Set<string>()
  return pedidos.filter((p) => !vistos.has(p._id) && vistos.add(p._id))
}
