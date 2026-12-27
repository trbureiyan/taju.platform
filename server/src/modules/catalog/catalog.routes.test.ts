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
const admin = () => `Bearer ${signToken({ sub: ADMIN, email: 'taller@taju.co', rol: 'administrador' })}`

const enviar = (metodo: 'post' | 'patch', ruta: string, cuerpo: object) =>
  request(app)[metodo](`/api${ruta}`).set('Authorization', admin()).send(cuerpo)

const categoria = (familia: 'toppers' | 'superficies' = 'toppers') => Categoria.create({ nombre: 'Categoria', familia })

describe('formularios de catalogo y registro', () => {
  beforeAll(conectarMongoDePrueba)
  // las rutas del taller confirman que la cuenta del token siga existiendo
  beforeEach(async () => {
    await Usuario.create({ _id: ADMIN, nombre: 'Taller', email: 'taller@taju.co', password: 'hash', rol: 'administrador' })
  })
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

  // Mongoose las reserva en un Map y el guardado respondia 500; Zod ademas descarta __proto__ en silencio
  it.each(['constructor', 'prototype', '__proto__', 'alto.cm', '$alto'])(
    'la especificacion reservada "%s" responde 400 al crear y al editar',
    async (clave) => {
      const { _id } = await categoria()
      const antes = await Producto.create({ nombre: 'Topper', categoria: _id, precio: { unitario: 1000 } })
      // clave calculada: asi __proto__ queda como propiedad propia y viaja en el JSON
      const especificacionesTecnicas = { material: 'acrilico', [clave]: '10' }
      const respuestas = [
        await enviar('post', '/productos', { nombre: 'Otro', categoria: String(_id), precio: { unitario: 1000 }, especificacionesTecnicas }),
        await enviar('patch', `/productos/${String(antes._id)}`, { especificacionesTecnicas }),
      ]

      expect(respuestas.map((r) => r.status)).toEqual([400, 400])
      for (const r of respuestas) {
        expect(r.body.error).toBe('El nombre de una especificación no puede llevar punto, empezar por $ ni ser constructor, prototype o __proto__.')
      }
      expect(await Producto.countDocuments()).toBe(1)
    },
  )

  it('las especificaciones con nombres corrientes se guardan al crear y al editar', async () => {
    const { _id } = await categoria()
    const especificacionesTecnicas = { material: 'acrilico', 'Alto (cm)': '10', toString: 'mate', Constructor: 'Tajú', costo$: '1' }
    const creado = await enviar('post', '/productos', { nombre: 'Topper', categoria: String(_id), precio: { unitario: 1000 }, especificacionesTecnicas })
    expect(creado.status).toBe(201)
    expect(creado.body.especificacionesTecnicas).toEqual(especificacionesTecnicas)

    const editado = await enviar('patch', `/productos/${creado.body._id}`, { especificacionesTecnicas: { acabado: 'brillante' } })
    expect(editado.status).toBe(200)
    expect(editado.body.especificacionesTecnicas).toEqual({ acabado: 'brillante' })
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

  // la web da por hecho estos campos: sin ellos el catalogo, el detalle y el pedido se caian
  it('un producto antiguo sin precio, imagenes ni especificaciones se entrega completo', async () => {
    const { _id } = await categoria()
    const { insertedIds } = await Producto.collection.insertMany([
      { nombre: 'Antiguo', categoria: _id, activo: true },
      { nombre: 'Sin escalas', categoria: _id, activo: true, precio: { unitario: 45000 } },
    ])
    const completo = { descripcionTecnica: '', imagenes: [], especificacionesTecnicas: {} }

    const publico = await request(app).get('/api/productos')
    const deAdmin = await request(app).get('/api/productos').set('Authorization', admin())
    const detalle = await request(app).get(`/api/productos/${String(insertedIds[0])}`)
    const detalleAdmin = await request(app).get(`/api/productos/${String(insertedIds[0])}`).set('Authorization', admin())

    for (const lista of [publico.body, deAdmin.body]) {
      expect(lista[0]).toMatchObject({ ...completo, precio: { unitario: null, escalas: [] } })
      expect(lista[1]).toMatchObject({ ...completo, precio: { unitario: 45000, escalas: [] } })
    }
    for (const p of [detalle.body, detalleAdmin.body]) {
      expect(p).toMatchObject({ ...completo, precio: { unitario: null, escalas: [] }, categoria: { nombre: 'Categoria', familia: 'toppers' } })
    }
    expect(detalle.body.categoria).not.toHaveProperty('activo')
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

  it('un id de categoria mal formado responde 400, no 500', async () => {
    const lista = await request(app).get('/api/productos?categoria=zz').set('Authorization', admin())
    const alta = await enviar('post', '/productos', { nombre: 'Topper', categoria: 'zz', precio: { unitario: 1000 } })

    expect([lista.status, alta.status]).toEqual([400, 400])
  })

  it('el registro rechaza una contraseña de mas de 72 bytes, que bcrypt recortaria', async () => {
    const registrar = (password: string, email: string) =>
      request(app).post('/api/auth/registrar').send({ nombre: 'Ana', email, password, aceptaDatos: true })

    expect((await registrar('a'.repeat(72), 'a@taju.co')).status).toBe(201)
    expect((await registrar('a'.repeat(73), 'b@taju.co')).status).toBe(400)
    expect((await registrar('ñ'.repeat(37), 'c@taju.co')).status).toBe(400)
  })
})

describe('sesion de administrador', () => {
  beforeAll(conectarMongoDePrueba)
  afterEach(limpiarColecciones)
  afterAll(desconectarMongoDePrueba)

  it('deja de servir si la cuenta se borra o pierde el rol, aunque el token siga vigente', async () => {
    await Usuario.create({ _id: ADMIN, nombre: 'Taller', email: 'taller@taju.co', password: 'hash', rol: 'administrador' })
    const crear = () => enviar('post', '/categorias', { nombre: 'Nueva', familia: 'toppers' })

    expect((await crear()).status).toBe(201)
    await Usuario.updateOne({ _id: ADMIN }, { rol: 'cliente' })
    expect((await crear()).status).toBe(403)
    await Usuario.deleteOne({ _id: ADMIN })
    expect((await crear()).status).toBe(403)
  })
})
