import request from 'supertest'
import mongoose from 'mongoose'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { conectarMongoDePrueba, desconectarMongoDePrueba, limpiarColecciones } from '../../test/mongo.js'
import { crearCatalogoYCliente, fechaFutura, inputPedido } from '../../test/fixtures.js'
import { crearApp } from '../../app.js'
import { signToken } from '../../lib/jwt.js'
import { Pedido } from '../../models/Pedido.js'
import { Categoria } from '../../models/Categoria.js'
import { IdempotenciaPedido } from '../../models/IdempotenciaPedido.js'
import { Usuario } from '../../models/Usuario.js'
import { cancelarMiPedido, crearPedido, registrarAcuerdo, updateEstado } from './pedidos.service.js'

const app = crearApp()
const ADMIN = '0123456789abcdef01234567'
const token = (sub: string, rol: 'cliente' | 'administrador') => `Bearer ${signToken({ sub, email: 'a@taju.co', rol })}`

beforeAll(conectarMongoDePrueba)
afterEach(async () => {
  vi.restoreAllMocks()
  await limpiarColecciones()
})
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

  it('rechaza un producto enviado con la categoria de otro', async () => {
    const otra = await Categoria.create({ nombre: 'Papeles', familia: 'papeleria' })
    const res = await enviar({ categoriaId: otra.id })
    expect(res.status).toBe(400)
    expect(await Pedido.countDocuments()).toBe(0)
  })

  it('marca como personalizada una medida que la categoria no tiene, aunque el envio diga que no', async () => {
    const res = await enviar({ dimensionValor: 999 })
    expect(res.status).toBe(201)
    expect(res.body.dimensiones.esDimensionPersonalizada).toBe(true)
  })

  it('una medida fuera de catalogo enviada dos veces es el mismo pedido, marque lo que marque el envio', async () => {
    const input = { ...(await base()), dimensionValor: 999 }
    await crearPedido(input)

    await expect(crearPedido({ ...input, esDimensionPersonalizada: true })).rejects.toMatchObject({ status: 409 })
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

describe('cancelar y liberar la reserva van juntos', () => {
  const caminos = [
    ['el cliente', (id: string, clienteId: string) => cancelarMiPedido(id, clienteId)],
    ['el taller', (id: string) => updateEstado(id, 'cancelado', ADMIN)],
  ] as const

  async function pedidoRecibido() {
    const input = await base()
    const pedido = await crearPedido(input)
    return { input, id: String(pedido._id) }
  }

  it.each(caminos)('cancela %s: si no se puede liberar la reserva, la cancelacion se deshace', async (_quien, cancelar) => {
    const { input, id } = await pedidoRecibido()
    vi.spyOn(IdempotenciaPedido, 'deleteMany').mockRejectedValueOnce(new Error('sin conexion'))

    await expect(cancelar(id, input.clienteId)).rejects.toThrow('sin conexion')

    const guardado = await Pedido.findById(id)
    expect(guardado!.estado).toBe('recibido')
    expect(guardado!.historialEstados).toHaveLength(1)
    expect(await IdempotenciaPedido.countDocuments()).toBe(1)

    // al reintentar sale bien y el mismo pedido se puede volver a enviar
    await cancelar(id, input.clienteId)
    await expect(crearPedido(input)).resolves.toBeTruthy()
  })

  // la transaccion se reintenta sola: el documento tiene que volver a escribirse, no darse por guardado
  it.each(caminos)('cancela %s: un fallo pasajero se reintenta y deja todo guardado', async (_quien, cancelar) => {
    const { input, id } = await pedidoRecibido()
    const pasajero = new mongoose.mongo.MongoServerError({ message: 'conflicto de escritura' })
    pasajero.addErrorLabel('TransientTransactionError')
    vi.spyOn(IdempotenciaPedido, 'deleteMany').mockRejectedValueOnce(pasajero)

    await cancelar(id, input.clienteId)

    const guardado = await Pedido.findById(id)
    expect(guardado!.estado).toBe('cancelado')
    expect(guardado!.historialEstados).toHaveLength(2)
    expect(await IdempotenciaPedido.countDocuments()).toBe(0)
  })

  it.each(caminos)('cancela %s: si el pedido cambio entretanto, no se cancela ni se libera', async (_quien, cancelar) => {
    const { input, id } = await pedidoRecibido()
    const save = Pedido.prototype.save
    vi.spyOn(Pedido.prototype, 'save').mockImplementationOnce(async function (this: InstanceType<typeof Pedido>, ...args) {
      await Pedido.collection.updateOne({ _id: this._id }, { $inc: { __v: 1 } })
      return save.apply(this, args)
    })

    await expect(cancelar(id, input.clienteId)).rejects.toBeInstanceOf(mongoose.Error.VersionError)

    expect((await Pedido.findById(id))!.estado).toBe('recibido')
    expect(await IdempotenciaPedido.countDocuments()).toBe(1)
  })
})

describe('tope de pedidos sin confirmar', () => {
  async function llenarElTope() {
    const input = await base()
    for (let i = 0; i < 10; i++) await crearPedido({ ...input, descripcion: `Pedido ${i}` })
    return input
  }

  it('una cuenta nueva no acumula mas de 10 pedidos sin confirmar, ni cancelando uno gana cupo extra', async () => {
    const input = await llenarElTope()
    await expect(crearPedido({ ...input, descripcion: 'Uno mas' })).rejects.toMatchObject({ status: 409 })

    const primero = await Pedido.findOne()
    await cancelarMiPedido(String(primero?._id), input.clienteId)
    await expect(crearPedido({ ...input, descripcion: 'El mismo dia' })).rejects.toMatchObject({ status: 409 })
    await Pedido.collection.updateOne({ _id: primero!._id }, { $set: { fechaSolicitud: new Date(Date.now() - 2 * 86_400_000) } })
    await crearPedido({ ...input, descripcion: 'En el cupo del cancelado' })
    await expect(crearPedido({ ...input, descripcion: 'Uno mas' })).rejects.toMatchObject({ status: 409 })
  })

  it('con un pedido ya confirmado por el taller la cuenta deja de tener tope', async () => {
    const input = await llenarElTope()
    await Pedido.updateOne({}, { estado: 'confirmado' })

    for (let i = 0; i < 3; i++) await crearPedido({ ...input, descripcion: `Revendedor ${i}` })

    expect(await Pedido.countDocuments({ estado: 'recibido' })).toBe(12)
  })
})

describe('hallazgos del QA en pedidos', () => {
  async function pedido(cambios: Record<string, unknown> = {}) {
    const input = { ...(await base()), ...cambios }
    const creado = await crearPedido(input)
    return { id: String(creado._id), clienteId: input.clienteId }
  }

  it('con anticipo registrado el cliente no cancela solo', async () => {
    const { id, clienteId } = await pedido()
    await registrarAcuerdo(id, { pago: { monto: 50_000, medio: 'nequi' } })

    await expect(cancelarMiPedido(id, clienteId)).rejects.toMatchObject({ status: 409 })
    expect((await Pedido.findById(id))?.estado).toBe('recibido')
  })

  it('un anticipo mal registrado se puede quitar, salvo desde produccion', async () => {
    const { id } = await pedido()
    await registrarAcuerdo(id, { pago: { monto: 50_000, medio: 'nequi' } })
    await expect(registrarAcuerdo(id, { pago: null, pagoAnterior: { monto: 20_000, medio: 'nequi' } })).rejects.toMatchObject({ status: 409 })
    await registrarAcuerdo(id, { pago: null, pagoAnterior: { monto: 50_000, medio: 'nequi' } })
    expect((await Pedido.findById(id))?.pago).toBeNull()

    await Pedido.updateOne({ _id: id }, { estado: 'en_produccion' })
    await expect(registrarAcuerdo(id, { pago: null })).rejects.toMatchObject({ status: 409 })
  })

  it('no se confirma con la fecha acordada vencida', async () => {
    const { id } = await pedido()
    await Pedido.updateOne({ _id: id }, { estado: 'en_revision', contactadoEn: new Date(), fechaEntrega: new Date(Date.now() - 60_000) })

    await expect(updateEstado(id, 'confirmado', ADMIN)).rejects.toThrow(/no haya pasado/)
  })

  it('el rechazo de un panel desactualizado habla en lenguaje humano', async () => {
    const { id, clienteId } = await pedido()
    await cancelarMiPedido(id, clienteId)

    await expect(updateEstado(id, 'en_revision', ADMIN)).rejects.toThrow('ahora está "Cancelado"')
  })

  it.each([
    ['descripcion', '\u200B'],
    ['colores', '\u2800\u2800'],
    ['materiales', '\u3164'],
    ['cantidad', '0x10'],
    ['cantidad', '1e3'],
    ['dimensionValor', '22.37'],
    ['dimensionValor', '1e-300'],
  ])('rechaza %s = %j', async (campo, valor) => {
    expect((await enviar({ [campo]: valor })).status).toBe(400)
  })

  it('una direccion invisible queda vacia', async () => {
    const res = await enviar({ entregaMetodo: 'domicilio', entregaDetalle: '\u200B' })
    expect(res.body.entrega.detalle).toBe('')
  })
})

describe('datos de un pedido anotado por el taller', () => {
  const anotar = (cambios: Record<string, unknown>) =>
    request(app)
      .post('/api/pedidos/taller')
      .set('Authorization', token(ADMIN, 'administrador'))
      .send({
        clave: '3f8a1c52-6a1e-4c1f-9d1b-2b7f9a0e4c11',
        origen: 'local',
        nombre: 'Marta Rojas',
        telefono: '3105550142',
        descripcion: '12 toppers',
        fecha: null,
        ...cambios,
      })

  it.each([
    ['nombre', '\u200b\u200b\u3164'],
    ['descripcion', '\u200b\u2800'],
    ['pago', { monto: 100_000_001, medio: 'nequi' }],
  ])('rechaza %s = %j', async (campo, valor) => {
    vi.spyOn(Usuario, 'exists').mockResolvedValue({ _id: new mongoose.Types.ObjectId() } as never)
    expect((await anotar({ [campo]: valor })).status).toBe(400)
    expect(await Pedido.countDocuments()).toBe(0)
  })
})
