import request from 'supertest'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import { conectarMongoDePrueba, desconectarMongoDePrueba, limpiarColecciones } from '../../test/mongo.js'
import { crearApp } from '../../app.js'
import { signToken } from '../../lib/jwt.js'
import { Categoria } from '../../models/Categoria.js'
import { Producto } from '../../models/Producto.js'

const app = crearApp()
const admin = () => `Bearer ${signToken({ sub: '0123456789abcdef01234567', email: 'taller@taju.co', rol: 'administrador' })}`

const enviar = (metodo: 'post' | 'patch', ruta: string, cuerpo: object) =>
  request(app)[metodo](`/api${ruta}`).set('Authorization', admin()).send(cuerpo)

const categoria = (familia: 'toppers' | 'superficies' = 'toppers') => Categoria.create({ nombre: 'Categoria', familia })

describe('formularios de catalogo y registro', () => {
  beforeAll(conectarMongoDePrueba)
  afterEach(limpiarColecciones)
  afterAll(desconectarMongoDePrueba)

  it('un nombre en blanco responde 400 con un mensaje claro, no 500', async () => {
    const { _id } = await categoria()
    const respuestas = await Promise.all([
      enviar('post', '/categorias', { nombre: '    ', familia: 'toppers' }),
      enviar('post', '/productos', { nombre: '    ', categoria: String(_id), precio: { unitario: 1000 } }),
      enviar('patch', `/categorias/${String(_id)}`, { nombre: '   ' }),
      request(app).post('/api/auth/registrar').send({ nombre: '   ', email: 'a@taju.co', password: 'clave-segura', aceptaDatos: true }),
    ])

    expect(respuestas.map((r) => r.status)).toEqual([400, 400, 400, 400])
    for (const r of respuestas) expect(r.body.error).toBe('El nombre necesita al menos 2 caracteres.')
  })

  it('una especificacion con punto o que empieza por $ responde 400 con un mensaje claro', async () => {
    const { _id } = await categoria()
    for (const clave of ['alto.cm', '$alto']) {
      const r = await enviar('post', '/productos', {
        nombre: 'Topper',
        categoria: String(_id),
        precio: { unitario: 1000 },
        especificacionesTecnicas: { [clave]: '10' },
      })

      expect(r.status).toBe(400)
      expect(r.body.error).toBe('El nombre de una especificación no puede llevar punto ni empezar por $.')
    }
  })

  it('un precio de cero o con decimales no se acepta', async () => {
    const toppers = await categoria()
    const superficies = await categoria('superficies')
    const casos = [
      { categoria: String(toppers._id), precio: { unitario: 0 } },
      { categoria: String(toppers._id), precio: { unitario: 45.5 } },
      { categoria: String(superficies._id), precio: { escalas: [{ cantidadMinima: 12, precioUnitario: 0 }] } },
    ]
    for (const caso of casos) {
      const r = await enviar('post', '/productos', { nombre: 'Producto', ...caso })
      expect(r.status).toBe(400)
      expect(r.body.error).toBe('El precio debe ser un número entero de pesos mayor que 0.')
    }
  })

  it('dos escalas desde la misma cantidad no se aceptan', async () => {
    const { _id } = await categoria('superficies')
    const r = await enviar('post', '/productos', {
      nombre: 'Sticker',
      categoria: String(_id),
      precio: { escalas: [{ cantidadMinima: 12, precioUnitario: 900 }, { cantidadMinima: 12, precioUnitario: 800 }] },
    })

    expect(r.status).toBe(400)
    expect(r.body.error).toBe('Cada escala debe empezar en una cantidad distinta.')
  })

  it('se puede ocultar un documento antiguo con el nombre vacio', async () => {
    // insertado por fuera de mongoose: asi quedaron documentos que hoy no pasan la validacion
    const { insertedId: cat } = await Categoria.collection.insertOne({ nombre: '', familia: 'toppers', activo: true })
    const { insertedId: prod } = await Producto.collection.insertOne({ nombre: '', categoria: cat, activo: true })

    expect((await enviar('patch', `/categorias/${String(cat)}`, { activo: false })).status).toBe(200)
    expect((await enviar('patch', `/productos/${String(prod)}`, { activo: false })).status).toBe(200)
    expect((await Categoria.findById(cat))?.activo).toBe(false)
    expect((await Producto.findById(prod))?.activo).toBe(false)
  })
})
