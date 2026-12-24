import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { conectarMongoDePrueba, desconectarMongoDePrueba, limpiarColecciones } from '../test/mongo.js'
import { crearCatalogoYCliente, inputPedido } from '../test/fixtures.js'
import { Categoria } from '../models/Categoria.js'
import { Producto } from '../models/Producto.js'
import { Pedido } from '../models/Pedido.js'
import { iniciarSesion, registrar } from './auth/auth.service.js'
import * as catalogo from './catalog/catalog.service.js'
import * as pedidos from './pedidos/pedidos.service.js'

vi.mock('../lib/cloudinary.js', () => ({ subirImagen: vi.fn(), eliminarImagen: vi.fn() }))

beforeAll(conectarMongoDePrueba)
afterAll(desconectarMongoDePrueba)
afterEach(limpiarColecciones)

// un operador de Mongo donde se esperaba un texto. Los controladores ya lo frenan; las consultas no deben
// depender de eso: con { $eq } el valor se compara tal cual y nunca se interpreta
const OPERADOR = { $ne: null } as unknown as string

async function sembrar() {
  const { categoria, producto, cliente } = await crearCatalogoYCliente('papeleria')
  const pedido = await pedidos.crearPedido(
    inputPedido({ clienteId: cliente.id, productoId: producto.id, categoriaId: categoria.id }),
  )
  return { categoria, producto, cliente, pedido }
}

describe('las consultas tratan como valor lo que llega de la peticion', () => {
  it('ingreso: un operador como correo no encuentra ninguna cuenta', async () => {
    await registrar('Ana', 'ana@taju.co', 'clave-segura-123', true)

    await expect(iniciarSesion(OPERADOR, 'clave-segura-123')).rejects.toThrow()
  })

  it('catalogo: un operador como id no lee, cambia ni borra nada', async () => {
    const { categoria, producto } = await sembrar()

    await expect(catalogo.obtenerProducto(OPERADOR)).rejects.toThrow()
    await expect(catalogo.actualizarProducto(OPERADOR, { nombre: 'Otro' })).rejects.toThrow()
    await expect(catalogo.actualizarProducto(OPERADOR, { precio: { unitario: 1 } })).rejects.toThrow()
    await expect(catalogo.actualizarCategoria(OPERADOR, { activo: false })).rejects.toThrow()
    await expect(catalogo.crearProducto({ nombre: 'Colado', categoria: OPERADOR })).rejects.toThrow()
    await expect(catalogo.eliminarProducto(OPERADOR)).rejects.toThrow()

    expect((await Producto.find().lean()).map((p) => p.nombre)).toEqual([producto.nombre])
    expect((await Categoria.findById(categoria._id))?.activo).toBe(true)
  })

  it('pedidos: un operador como id no lee ni mueve ningun pedido', async () => {
    const { categoria, producto, cliente, pedido } = await sembrar()
    const actor = cliente.id

    await expect(pedidos.getPedidoById(OPERADOR, cliente.id)).rejects.toThrow()
    await expect(pedidos.marcarContactado(OPERADOR, actor)).rejects.toThrow()
    await expect(pedidos.registrarAcuerdo(OPERADOR, { fechaEntrega: null })).rejects.toThrow()
    await expect(pedidos.updateEstado(OPERADOR, 'en_revision', actor)).rejects.toThrow()
    await expect(pedidos.cancelarMiPedido(OPERADOR, cliente.id)).rejects.toThrow()
    const base = inputPedido({ clienteId: cliente.id, productoId: producto.id, categoriaId: categoria.id })
    await expect(pedidos.crearPedido({ ...base, cantidad: 2, productoId: OPERADOR })).rejects.toThrow()
    await expect(pedidos.crearPedido({ ...base, cantidad: 2, categoriaId: OPERADOR })).rejects.toThrow()

    const guardados = await Pedido.find().lean()
    expect(guardados).toHaveLength(1)
    expect(guardados[0].estado).toBe(pedido.estado)
  })
})
