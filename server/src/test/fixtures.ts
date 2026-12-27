import { Types } from 'mongoose'
import { esDiaSinServicio } from '../modules/pedidos/diasSinServicio.js'
import { Categoria } from '../models/Categoria.js'
import { Producto } from '../models/Producto.js'
import { Usuario } from '../models/Usuario.js'
import type { Familia, MetodoEntrega } from '../types/index.js'

/**
 * Una fecha futura para los tests: dentro de 30 dias (o el siguiente dia con servicio), a mediodia de Bogota.
 * Nunca queda en el pasado ni en domingo o festivo.
 */
export function fechaFutura(dias = 30): Date {
  const d = new Date(Date.now() + dias * 86_400_000)
  d.setUTCHours(17, 0, 0, 0)
  while (esDiaSinServicio(d)) d.setUTCDate(d.getUTCDate() + 1)
  return d
}

/** Crea categoria + producto activos y un cliente, lo minimo que crearPedido necesita para no rechazar. */
export async function crearCatalogoYCliente(
  familia: Familia = 'toppers',
  precio: { unitario: number | null; escalas: { cantidadMinima: number; precioUnitario: number }[] } = {
    unitario: 35000,
    escalas: [],
  },
) {
  const categoria = await Categoria.create({
    nombre: 'Toppers de acrílico',
    familia,
    // la medida de inputPedido: sin ella cada pedido de prueba contaria como personalizado
    dimensionesBase: [{ etiqueta: 'media libra', valor: 22 }],
  })
  const producto = await Producto.create({
    nombre: 'Topper nombre en espejo dorado',
    categoria: categoria._id,
    precio,
  })
  const cliente = await Usuario.create({
    nombre: 'Laura',
    email: `laura-${new Types.ObjectId().toString()}@taju.co`,
    password: 'hash-no-relevante',
  })
  return { categoria, producto, cliente }
}

/** Payload base de creacion; cada test pisa solo lo que le importa. */
export function inputPedido(ids: { clienteId: string; productoId: string; categoriaId: string }) {
  return {
    ...ids,
    descripcion: 'Topper "Feliz 15 Valentina" para torta de media libra',
    dimensionValor: 22,
    esDimensionPersonalizada: false,
    cantidad: 1,
    colores: 'dorado',
    materiales: 'acrílico espejo 3 mm',
    fechaDeseada: fechaFutura() as Date | null,
    telefono: '3192452842',
    entregaMetodo: 'recoger' as MetodoEntrega,
    entregaDetalle: '',
    archivos: [] as Express.Multer.File[],
  }
}
