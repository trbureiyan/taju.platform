import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import { conectarMongoDePrueba, desconectarMongoDePrueba, limpiarColecciones } from '../../test/mongo.js'
import { Producto } from '../../models/Producto.js'
import { actualizarCategoria, actualizarProducto, crearCategoria, crearProducto } from './catalog.service.js'

const ID_INEXISTENTE = '0123456789abcdef01234567'

async function productoDePrueba() {
  const categoria = await crearCategoria({ nombre: 'Toppers', familia: 'toppers' })
  return crearProducto({ nombre: 'Topper', categoria: String(categoria._id), precio: { unitario: 1000 } })
}

describe('actualizaciones de catalogo', () => {
  beforeAll(conectarMongoDePrueba)
  afterEach(limpiarColecciones)
  afterAll(desconectarMongoDePrueba)

  it('guarda el cambio y devuelve el producto actualizado', async () => {
    const { _id } = await productoDePrueba()
    const actualizado = await actualizarProducto(String(_id), { nombre: 'Topper nuevo' })

    expect(actualizado.nombre).toBe('Topper nuevo')
    expect((await Producto.findById(_id))?.nombre).toBe('Topper nuevo')
  })

  it('aplica los validadores del modelo al actualizar', async () => {
    const { _id } = await productoDePrueba()

    await expect(actualizarProducto(String(_id), { precio: { unitario: -1 } })).rejects.toThrow(/unitario/)
    expect((await Producto.findById(_id))?.precio.unitario).toBe(1000)
  })

  it('responde 404 si el producto o la categoria no existen', async () => {
    await expect(actualizarProducto(ID_INEXISTENTE, { activo: false })).rejects.toMatchObject({ status: 404 })
    await expect(actualizarCategoria(ID_INEXISTENTE, { activo: false })).rejects.toMatchObject({ status: 404 })
  })
})
