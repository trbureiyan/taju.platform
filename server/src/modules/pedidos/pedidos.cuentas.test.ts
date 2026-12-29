import { describe, it, expect, beforeAll, afterAll, afterEach, vi } from 'vitest'
import type { Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { crearApp } from '../../app.js'
import { signToken } from '../../lib/jwt.js'
import { Usuario } from '../../models/Usuario.js'
import { conectarMongoDePrueba, desconectarMongoDePrueba, limpiarColecciones } from '../../test/mongo.js'
import { fechaFutura } from '../../test/fixtures.js'

// politica de AGENTS.md: ninguna llamada real a Cloudinary en tests
vi.mock('../../lib/cloudinary.js', () => ({ subirImagen: vi.fn(), eliminarImagen: vi.fn() }))

let server: Server
let baseUrl: string

beforeAll(async () => {
  await conectarMongoDePrueba()
  server = crearApp().listen(0)
  await new Promise<void>((resolve) => server.once('listening', resolve))
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
})

afterAll(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()))
  await desconectarMongoDePrueba()
})

afterEach(limpiarColecciones)

type Respuesta = { _id: string; estado: string; cuentaAbierta: boolean; total: number | null; error?: string }

async function panel() {
  const admin = await Usuario.create({ nombre: 'Taller', email: 'taller@taju.co', password: 'x', rol: 'administrador' })
  const token = signToken({ sub: admin.id, email: admin.email, rol: 'administrador' })
  return async <T = Respuesta>(metodo: string, ruta: string, cuerpo?: unknown) => {
    const res = await fetch(`${baseUrl}/api/pedidos${ruta}`, {
      method: metodo,
      headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
      ...(cuerpo !== undefined && { body: JSON.stringify(cuerpo) }),
    })
    return { status: res.status, body: (await res.json()) as T }
  }
}

const fecha = () => fechaFutura().toISOString().slice(0, 10)

function anotacion(telefono = '3001112233') {
  return {
    origen: 'whatsapp',
    nombre: 'La Espiga',
    telefono,
    descripcion: '80 blondas de 22 cm',
    fecha: fecha(),
    entrega: { metodo: 'recoger', detalle: '' },
    clave: crypto.randomUUID(),
  }
}

describe('cuenta abierta: producir sin anticipo', () => {
  it('sin la marca exige el anticipo; con ella avanza', async () => {
    const pedir = await panel()
    const { body: pedido } = await pedir('POST', '/taller', anotacion())
    expect(pedido).toMatchObject({ estado: 'confirmado', cuentaAbierta: false })

    const sin = await pedir('PATCH', `/${pedido._id}/estado`, { estado: 'en_produccion' })
    expect(sin.status).toBe(409)
    expect(sin.body.error).toContain('el anticipo')

    const marca = await pedir('PATCH', `/${pedido._id}/cuenta-abierta`, { activa: true })
    expect(marca.body.cuentaAbierta).toBe(true)

    const con = await pedir('PATCH', `/${pedido._id}/estado`, { estado: 'en_produccion' })
    expect(con.status).toBe(200)
    expect(con.body).toMatchObject({ estado: 'en_produccion', cuentaAbierta: true })
  })

  it('la marca es del celular: vale para sus otros pedidos, no para otros, y se puede quitar', async () => {
    const pedir = await panel()
    const primero = (await pedir('POST', '/taller', anotacion())).body
    await pedir('PATCH', `/${primero._id}/cuenta-abierta`, { activa: true })
    // marcar dos veces no falla
    expect((await pedir('PATCH', `/${primero._id}/cuenta-abierta`, { activa: true })).status).toBe(200)

    expect((await pedir('POST', '/taller', anotacion())).body.cuentaAbierta).toBe(true)
    expect((await pedir('POST', '/taller', anotacion('3009998877'))).body.cuentaAbierta).toBe(false)

    await pedir('PATCH', `/${primero._id}/cuenta-abierta`, { activa: false })
    const lista = await pedir<Respuesta[]>('GET', '?grupo=activos')
    expect(lista.body.map((p) => p.cuentaAbierta)).toEqual([false, false, false])
  })

  it('un cliente no puede marcarse', async () => {
    const pedir = await panel()
    const { body: pedido } = await pedir('POST', '/taller', anotacion())
    const cliente = await Usuario.create({ nombre: 'Ana', email: 'ana@taju.co', password: 'x' })
    const res = await fetch(`${baseUrl}/api/pedidos/${pedido._id}/cuenta-abierta`, {
      method: 'PATCH',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${signToken({ sub: cliente.id, email: cliente.email, rol: 'cliente' })}`,
      },
      body: JSON.stringify({ activa: true }),
    })
    expect(res.status).toBe(403)
  })
})

describe('precio total', () => {
  it('se guarda, se quita y no admite un anticipo mayor', async () => {
    const pedir = await panel()
    const { body: pedido } = await pedir('POST', '/taller', anotacion())

    const guardado = await pedir('PATCH', `/${pedido._id}/acuerdo`, { total: 90000 })
    expect(guardado.body.total).toBe(90000)

    const demas = await pedir('PATCH', `/${pedido._id}/acuerdo`, { pago: { monto: 90001, medio: 'nequi' } })
    expect(demas.status).toBe(400)

    await pedir('PATCH', `/${pedido._id}/acuerdo`, { pago: { monto: 45000, medio: 'nequi' } })
    expect((await pedir('PATCH', `/${pedido._id}/acuerdo`, { total: 40000 })).status).toBe(400)

    expect((await pedir('PATCH', `/${pedido._id}/acuerdo`, { total: null })).body.total).toBeNull()
  })

  it.each([0, -1, 1.5, 100_000_001])('rechaza %s', async (total) => {
    const pedir = await panel()
    const { body: pedido } = await pedir('POST', '/taller', anotacion())
    expect((await pedir('PATCH', `/${pedido._id}/acuerdo`, { total })).status).toBe(400)
  })
})
