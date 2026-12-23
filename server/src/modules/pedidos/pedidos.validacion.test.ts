import request from 'supertest'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import { conectarMongoDePrueba, desconectarMongoDePrueba, limpiarColecciones } from '../../test/mongo.js'
import { crearCatalogoYCliente, fechaFutura, inputPedido } from '../../test/fixtures.js'
import { crearApp } from '../../app.js'
import { signToken } from '../../lib/jwt.js'
import { Pedido } from '../../models/Pedido.js'
import { cancelarMiPedido, crearPedido, registrarAcuerdo, updateEstado } from './pedidos.service.js'

const app = crearApp()
const ADMIN = '0123456789abcdef01234567'
const token = (sub: string, rol: 'cliente' | 'administrador') => `Bearer ${signToken({ sub, email: 'a@taju.co', rol })}`

beforeAll(conectarMongoDePrueba)
afterEach(limpiarColecciones)
afterAll(desconectarMongoDePrueba)

async function base() {
  const { categoria, producto, cliente } = await crearCatalogoYCliente('papeleria')
  return inputPedido({ clienteId: cliente.id, productoId: producto.id, categoriaId: categoria.id })
}

async function enviar(cambios: Record<string, unknown>) {
  const { clienteId, ...input } = await base()
  return request(app)
    .post('/api/pedidos')
    .set('Authorization', token(clienteId, 'cliente'))
    .send({ ...input, esDimensionPersonalizada: 'false', fechaDeseada: fechaFutura().toISOString(), archivos: undefined, ...cambios })
}

describe('datos de un pedido nuevo', () => {
  it('una solicitud normal se acepta', async () => {
    expect((await enviar({})).status).toBe(201)
  })

  it.each([
    ['descripcion', '    '],
    ['colores', '  '],
    ['materiales', '  '],
    ['dimensionValor', 1e31],
    ['dimensionValor', 1001],
    ['cantidad', 10001],
    ['fechaDeseada', '9999-01-01T12:00:00.000Z'],
  ])('rechaza %s = %j', async (campo, valor) => {
    expect((await enviar({ [campo]: valor })).status).toBe(400)
    expect(await Pedido.countDocuments()).toBe(0)
  })

  it('cancelar permite enviar el mismo pedido de inmediato', async () => {
    const input = await base()
    const primero = await crearPedido(input)
    await cancelarMiPedido(String(primero._id), input.clienteId)
    const segundo = await crearPedido(input)
    await updateEstado(String(segundo._id), 'cancelado', ADMIN)

    await expect(crearPedido(input)).resolves.toBeDefined()
  })
})

describe('fecha acordada', () => {
  const ayer = () => new Date(Date.now() - 86_400_000)

  it('no admite una fecha pasada nueva ni una a mas de un año', async () => {
    const { _id } = await crearPedido(await base())

    await expect(registrarAcuerdo(String(_id), { fechaEntrega: ayer() })).rejects.toMatchObject({ status: 400 })
    await expect(registrarAcuerdo(String(_id), { fechaEntrega: fechaFutura(400) })).rejects.toMatchObject({ status: 400 })
    expect((await Pedido.findById(_id))?.fechaEntrega).toBeNull()
  })

  it('un pedido ya vencido sigue editable reenviando su misma fecha', async () => {
    const { _id } = await crearPedido(await base())
    const vencida = ayer()
    vencida.setUTCSeconds(30, 500)
    await Pedido.updateOne({ _id }, { fechaEntrega: vencida })
    // el formulario reenvia la fecha sin segundos
    const sinSegundos = new Date(vencida)
    sinSegundos.setUTCSeconds(0, 0)

    await expect(
      registrarAcuerdo(String(_id), { fechaEntrega: sinSegundos, pago: { monto: 1000, medio: 'efectivo' } }),
    ).resolves.toBeDefined()
  })
})

describe('registro', () => {
  const registrar = (nombre: string, password: string) =>
    request(app).post('/api/auth/registrar').send({ nombre, email: 'b@taju.co', password, aceptaDatos: true })

  it('el nombre necesita al menos una letra', async () => {
    const r = await registrar('123 $%', 'clave-segura')
    expect(r.status).toBe(400)
    expect(r.body.error).toBe('El nombre necesita al menos una letra.')
  })

  it('la contraseña no puede ser solo espacios, pero puede llevarlos', async () => {
    const r = await registrar('Ana', '          ')
    expect(r.status).toBe(400)
    expect(r.body.error).toBe('La contraseña no puede ser solo espacios.')
    expect((await registrar('Ana', 'una frase larga')).status).toBe(201)
  })
})
