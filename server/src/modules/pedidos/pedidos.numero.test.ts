import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest'
import { Types } from 'mongoose'
import { conectarMongoDePrueba, desconectarMongoDePrueba, limpiarColecciones } from '../../test/mongo.js'
import { crearCatalogoYCliente, inputPedido } from '../../test/fixtures.js'
import { Pedido } from '../../models/Pedido.js'
import { Usuario } from '../../models/Usuario.js'
import { crearPedido } from './pedidos.service.js'

beforeAll(conectarMongoDePrueba)
afterAll(desconectarMongoDePrueba)
beforeEach(limpiarColecciones)

async function ids() {
  const { categoria, producto, cliente } = await crearCatalogoYCliente('papeleria')
  return { clienteId: String(cliente._id), productoId: String(producto._id), categoriaId: String(categoria._id) }
}

const delTaller = () => ({
  origen: 'whatsapp' as const,
  descripcion: 'Topper',
  contacto: { nombre: 'Ana', telefono: '3192452842' },
  entrega: { metodo: 'recoger' as const, detalle: '' },
})

describe('numero corto de pedido', () => {
  it('numera en orden los pedidos, vengan de la web o del taller', async () => {
    const web = await crearPedido(inputPedido(await ids()))
    const taller = await Pedido.create(delTaller())
    expect(web.numero).toBe(1)
    expect(taller.numero).toBe(2)
  })

  // cuentas distintas: los envios de una misma cuenta se serializan antes de llegar al contador
  it('no repite numero con envios simultaneos de varias cuentas, con la serie sin estrenar', async () => {
    const datos = await ids()
    const cuentas = await Usuario.create(
      [1, 2, 3, 4, 5].map((n) => ({ nombre: 'Ana', email: `ana-${n}@taju.co`, password: 'hash-no-relevante' })),
    )
    const creados = await Promise.all(
      cuentas.map((c) => crearPedido({ ...inputPedido(datos), clienteId: String(c._id) })),
    )
    expect(new Set(creados.map((p) => p.numero)).size).toBe(5)
  })

  it('conserva el numero al volver a guardar', async () => {
    const pedido = await Pedido.create(delTaller())
    pedido.descripcion = 'Otra'
    await pedido.save()
    expect((await Pedido.findById(pedido._id).lean())?.numero).toBe(1)
  })

  it('no numera un pedido anterior al guardarlo', async () => {
    const _id = new Types.ObjectId()
    await Pedido.collection.insertOne({ _id, ...delTaller(), estado: 'recibido', __v: 0 })
    const viejo = (await Pedido.findById(_id))!
    viejo.descripcion = 'Cambiada'
    await viejo.save()
    expect((await Pedido.findById(_id).lean())?.numero).toBeUndefined()
  })
})
