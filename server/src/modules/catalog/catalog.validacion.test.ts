import request from 'supertest'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { conectarMongoDePrueba, desconectarMongoDePrueba, limpiarColecciones } from '../../test/mongo.js'
import { crearApp } from '../../app.js'
import { signToken } from '../../lib/jwt.js'
import { Categoria } from '../../models/Categoria.js'
import { Producto } from '../../models/Producto.js'
import { Usuario } from '../../models/Usuario.js'

const app = crearApp()
const ADMIN = '0123456789abcdef01234567'
const token = `Bearer ${signToken({ sub: ADMIN, email: 'taller@taju.co', rol: 'administrador' })}`
const post = (ruta: string, cuerpo: object) => request(app).post(ruta).set('Authorization', token).send(cuerpo)
const patch = (id: string, cuerpo: object) => request(app).patch(`/api/productos/${id}`).set('Authorization', token).send(cuerpo)

beforeAll(conectarMongoDePrueba)
beforeEach(async () => {
  await Usuario.create({ _id: ADMIN, nombre: 'Taller', email: 'taller@taju.co', password: 'hash', rol: 'administrador' })
})
afterEach(limpiarColecciones)
afterAll(desconectarMongoDePrueba)

async function categoria(familia: 'toppers' | 'superficies' = 'toppers') {
  return String((await Categoria.create({ nombre: 'Categoria', familia }))._id)
}

describe('validaciones del catalogo', () => {
  it.each([
    ['nombre invisible', { nombre: '\u200B\u200B\u200B' }],
    ['precio enorme', { precio: { unitario: Number.MAX_SAFE_INTEGER } }],
    ['imagen que no es https', { imagenes: ['javascript:alert(1)'] }],
    ['especificacion enorme', { especificacionesTecnicas: { material: 'x'.repeat(50_000) } }],
    ['escalas fuera de superficies', { precio: { unitario: 1000, escalas: [{ cantidadMinima: 12, precioUnitario: 900 }] } }],
  ])('rechaza un producto con %s', async (_caso, cambios) => {
    const res = await post('/api/productos', { nombre: 'Topper', categoria: await categoria(), precio: { unitario: 1000 }, ...cambios })
    expect(res.status).toBe(400)
    expect(await Producto.countDocuments()).toBe(0)
  })

  it('rechaza una escala que empieza por encima de lo que se puede pedir', async () => {
    const res = await post('/api/productos', {
      nombre: 'Blonda',
      categoria: await categoria('superficies'),
      precio: { escalas: [{ cantidadMinima: 1_000_000, precioUnitario: 100 }] },
    })
    expect(res.status).toBe(400)
  })

  it('rechaza una medida sugerida de 999999 cm', async () => {
    const res = await post('/api/categorias', { nombre: 'Letreros', familia: 'toppers', dimensionesBase: [{ etiqueta: 'gigante', valor: 999_999 }] })
    expect(res.status).toBe(400)
  })

  it('de dos cambios de precio a la vez solo entra uno', async () => {
    const { _id } = await Producto.create({ nombre: 'Topper', categoria: await categoria(), precio: { unitario: 60_000 } })
    const precioAnterior = { unitario: 60_000, escalas: [] }

    const resultados = await Promise.all(
      [70_000, 80_000, 90_000].map((unitario) => patch(String(_id), { precio: { unitario }, precioAnterior })),
    )

    expect(resultados.map((r) => r.status).sort()).toEqual([200, 409, 409])
  })

  it('avisa si el precio cambio desde que se abrio el formulario', async () => {
    const { _id } = await Producto.create({ nombre: 'Topper', categoria: await categoria(), precio: { unitario: 60_000 } })
    const alAbrir = { unitario: 60_000, escalas: [] }

    const primero = await patch(String(_id), { precio: { unitario: 70_000 }, precioAnterior: alAbrir })
    const segundo = await patch(String(_id), { precio: { unitario: 80_000 }, precioAnterior: alAbrir })

    expect(primero.status).toBe(200)
    expect(segundo.status).toBe(409)
    expect((await Producto.findById(_id))?.precio?.unitario).toBe(70_000)
  })
})
