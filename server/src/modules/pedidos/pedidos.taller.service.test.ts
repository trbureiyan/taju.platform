import { describe, it, expect, beforeAll, afterAll, afterEach } from 'vitest'
import { Types } from 'mongoose'
import { Pedido } from '../../models/Pedido.js'
import { conectarMongoDePrueba, desconectarMongoDePrueba, limpiarColecciones } from '../../test/mongo.js'
import { anotarPedido, corregirAnotacion, getContextoTaller, type DatosTaller } from './pedidos.taller.service.js'
import { cancelarMiPedido, getMisPedidos, registrarAcuerdo, updateEstado } from './pedidos.service.js'
import { inicioDelDiaEnBogota } from './pedidos.requisitos.js'

const TALLER = new Types.ObjectId().toString()
const DIA_MS = 86_400_000
// YYYY-MM-DD de Bogota a `dias` de hoy
const dia = (dias: number) =>
  new Date(inicioDelDiaEnBogota(new Date()).getTime() + dias * DIA_MS).toISOString().slice(0, 10)

const datos = (cambios: Partial<DatosTaller> = {}): DatosTaller => ({
  origen: 'whatsapp',
  nombre: 'Marta Rojas',
  telefono: '3105550142',
  descripcion: '12 toppers de unicornio',
  fecha: dia(3),
  responsable: 'Andrea',
  entrega: { metodo: 'recoger', detalle: '' },
  ...cambios,
})

beforeAll(async () => {
  await conectarMongoDePrueba()
})
afterEach(limpiarColecciones)
afterAll(desconectarMongoDePrueba)

describe('anotarPedido', () => {
  it('guarda un pedido sin cuenta ni especificacion, ya contactado y confirmado', async () => {
    const p = await anotarPedido(datos(), crypto.randomUUID(), TALLER)
    expect(p).toMatchObject({
      origen: 'whatsapp',
      estado: 'confirmado',
      responsable: 'Andrea',
      fechaSinHora: true,
      contacto: { nombre: 'Marta Rojas', telefono: '3105550142' },
    })
    expect(p.cliente).toBeFalsy()
    expect(p.producto).toBeUndefined()
    expect(p.contactadoEn).toBeTruthy()
    expect(p.fechaEntrega!.toISOString()).toBe(new Date(`${dia(3)}T23:59:00-05:00`).toISOString())
    expect(p.historialEstados).toHaveLength(1)
  })

  it('acepta una entrega para hoy', async () => {
    const p = await anotarPedido(datos({ fecha: dia(0) }), crypto.randomUUID(), TALLER)
    expect(p.estado).toBe('confirmado')
  })

  it.each([
    ['sin fecha', { fecha: null }],
    ['a domicilio sin direccion', { entrega: { metodo: 'domicilio' as const, detalle: '' } }],
  ])('queda en revision %s', async (_nombre, cambios) => {
    const p = await anotarPedido(datos(cambios), crypto.randomUUID(), TALLER)
    expect(p.estado).toBe('en_revision')
  })

  it.each([dia(-1), dia(400)])('rechaza la fecha %s', async (fecha) => {
    await expect(anotarPedido(datos({ fecha }), crypto.randomUUID(), TALLER)).rejects.toMatchObject({ status: 400 })
    expect(await Pedido.countDocuments()).toBe(0)
  })

  it('con la misma clave devuelve el mismo pedido, tambien en simultaneo', async () => {
    const clave = crypto.randomUUID()
    const [a, b] = await Promise.all([anotarPedido(datos(), clave, TALLER), anotarPedido(datos(), clave, TALLER)])
    const c = await anotarPedido(datos(), clave, TALLER)
    expect(new Set([a, b, c].map((p) => String(p._id))).size).toBe(1)
    expect(await Pedido.countDocuments()).toBe(1)
  })

  it('no aparece en Mis pedidos de nadie ni lo puede cancelar un cliente', async () => {
    const p = await anotarPedido(datos(), crypto.randomUUID(), TALLER)
    const otro = new Types.ObjectId().toString()
    expect(await getMisPedidos(otro)).toEqual([])
    await expect(cancelarMiPedido(String(p._id), otro)).rejects.toMatchObject({ status: 404 })
  })

  it('sigue las mismas compuertas: sin anticipo no pasa a produccion, con el si', async () => {
    const p = await anotarPedido(datos(), crypto.randomUUID(), TALLER)
    await expect(updateEstado(String(p._id), 'en_produccion', TALLER)).rejects.toMatchObject({ status: 409 })
    await registrarAcuerdo(String(p._id), { pago: { monto: 5000, medio: 'nequi' } })
    const avanzado = await updateEstado(String(p._id), 'en_produccion', TALLER)
    expect(avanzado!.estado).toBe('en_produccion')
    expect(avanzado!.fechaSinHora).toBe(true)
  })

  it('una hora acordada despues quita la marca de dia sin hora', async () => {
    const p = await anotarPedido(datos(), crypto.randomUUID(), TALLER)
    const r = await registrarAcuerdo(String(p._id), { fechaEntrega: new Date(`${dia(3)}T15:00:00-05:00`) })
    expect(r!.fechaSinHora).toBe(false)
  })
})

describe('corregirAnotacion', () => {
  it('al completar la fecha pasa de en revision a confirmado y lo deja en el historial', async () => {
    const p = await anotarPedido(datos({ fecha: null }), crypto.randomUUID(), TALLER)
    const r = await corregirAnotacion(String(p._id), datos({ descripcion: '24 toppers' }), TALLER)
    expect(r).toMatchObject({ estado: 'confirmado', descripcion: '24 toppers' })
    expect(r!.historialEstados.map((h) => h.estadoNuevo)).toEqual(['en_revision', 'confirmado'])
  })

  it('no confirma al corregir un pedido en revision cuyo dia ya paso', async () => {
    const creado = await anotarPedido(datos({ entrega: { metodo: 'domicilio', detalle: '' } }), 'vencido', TALLER)
    await Pedido.updateOne({ _id: creado!._id }, { fechaEntrega: new Date('2020-03-02T23:59:00-05:00') })
    const corregido = await corregirAnotacion(creado!._id.toString(), datos({ fecha: '2020-03-02' }), TALLER)
    expect(corregido!.estado).toBe('en_revision')
  })

  it('no deja un confirmado sin fecha', async () => {
    const p = await anotarPedido(datos(), crypto.randomUUID(), TALLER)
    await expect(corregirAnotacion(String(p._id), datos({ fecha: null }), TALLER)).rejects.toMatchObject({ status: 409 })
  })

  it('conserva la hora acordada si el dia no cambia', async () => {
    const p = await anotarPedido(datos(), crypto.randomUUID(), TALLER)
    const hora = new Date(`${dia(3)}T15:00:00-05:00`)
    await registrarAcuerdo(String(p._id), { fechaEntrega: hora })
    const r = await corregirAnotacion(String(p._id), datos(), TALLER)
    expect(r!.fechaEntrega).toEqual(hora)
    expect(r!.fechaSinHora).toBe(false)
  })

  it('rechaza corregir un pedido de la web', async () => {
    const id = new Types.ObjectId()
    await Pedido.collection.insertOne({ _id: id, estado: 'recibido' })
    await expect(corregirAnotacion(String(id), datos(), TALLER)).rejects.toMatchObject({ status: 409 })
  })
})

describe('getContextoTaller', () => {
  it('agrupa por celular con sus pedidos abiertos y junta los responsables sin repetir', async () => {
    const uno = await anotarPedido(datos(), crypto.randomUUID(), TALLER)
    await anotarPedido(datos({ descripcion: 'Cartel', responsable: 'andrea' }), crypto.randomUUID(), TALLER)
    await anotarPedido(datos({ nombre: 'Luis', telefono: '3001234567', responsable: '' }), crypto.randomUUID(), TALLER)
    await updateEstado(String(uno._id), 'cancelado', TALLER)

    const { clientes, responsables } = await getContextoTaller()
    const marta = clientes.find((c) => c.telefono === '3105550142')!
    expect(marta.total).toBe(2)
    expect(marta.abiertos).toEqual([{ descripcion: 'Cartel', estado: 'confirmado' }])
    expect(clientes).toHaveLength(2)
    expect(responsables).toHaveLength(1)
  })
})
