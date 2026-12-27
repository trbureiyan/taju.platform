import request from 'supertest'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { conectarMongoDePrueba, desconectarMongoDePrueba, limpiarColecciones } from '../../test/mongo.js'
import { crearApp } from '../../app.js'
import { signToken } from '../../lib/jwt.js'
import { subirImagen, eliminarImagen } from '../../lib/cloudinary.js'
import { Categoria } from '../../models/Categoria.js'
import { Producto } from '../../models/Producto.js'
import { Usuario } from '../../models/Usuario.js'

// politica de AGENTS.md: ninguna llamada real a Cloudinary en tests
vi.mock('../../lib/cloudinary.js', () => ({
  subirImagen: vi.fn(async () => ({ url: 'https://res.cloudinary.test/taju/catalogo/nueva.jpg', publicId: 'taju/catalogo/nueva' })),
  eliminarImagen: vi.fn(async () => undefined),
}))

const app = crearApp()
const ADMIN = '0123456789abcdef01234567'
const token = (rol: 'administrador' | 'cliente') => `Bearer ${signToken({ sub: ADMIN, email: 'taller@taju.co', rol })}`

// cabecera PNG minima de 1x1: firma + IHDR
const PNG = Buffer.from('89504e470d0a1a0a0000000d4948445200000001000000010802000000907753de', 'hex')

const subir = (id: string, rol: 'administrador' | 'cliente' = 'administrador') =>
  request(app)
    .post(`/api/productos/${id}/fotos`)
    .set('Authorization', token(rol))
    .attach('imagenes', PNG, { filename: 'foto.png', contentType: 'image/png' })

async function producto(imagenes: string[] = []) {
  const categoria = await Categoria.create({ nombre: 'Categoria', familia: 'toppers' })
  const { _id } = await Producto.create({ nombre: 'Topper', categoria: categoria._id, precio: { unitario: 1000 }, imagenes })
  return String(_id)
}

const SEIS = Array.from({ length: 6 }, (_, i) => `https://res.cloudinary.test/${i}.jpg`)

describe('fotos del catalogo', () => {
  beforeAll(conectarMongoDePrueba)
  beforeEach(async () => {
    vi.clearAllMocks()
    await Usuario.create({ _id: ADMIN, nombre: 'Taller', email: 'taller@taju.co', password: 'hash', rol: 'administrador' })
  })
  afterEach(limpiarColecciones)
  afterAll(desconectarMongoDePrueba)

  it('sube la foto a la carpeta del catalogo y la agrega al final', async () => {
    const id = await producto(['https://res.cloudinary.test/vieja.jpg'])
    const respuesta = await subir(id)

    expect(respuesta.status).toBe(201)
    expect(respuesta.body.imagenes).toEqual(['https://res.cloudinary.test/vieja.jpg', 'https://res.cloudinary.test/taju/catalogo/nueva.jpg'])
    expect(subirImagen).toHaveBeenCalledWith(expect.any(Buffer), 'taju/catalogo')
  })

  it('un cliente no puede subir fotos', async () => {
    await Usuario.updateOne({ _id: ADMIN }, { rol: 'cliente' })
    const respuesta = await subir(await producto(), 'cliente')

    expect(respuesta.status).toBe(403)
    expect(subirImagen).not.toHaveBeenCalled()
  })

  it('un producto que no existe responde 404 sin subir nada', async () => {
    const respuesta = await subir('aaaaaaaaaaaaaaaaaaaaaaaa')

    expect(respuesta.status).toBe(404)
    expect(subirImagen).not.toHaveBeenCalled()
  })

  it('con seis fotos no admite otra', async () => {
    const respuesta = await subir(await producto(SEIS))

    expect(respuesta.status).toBe(409)
    expect(subirImagen).not.toHaveBeenCalled()
  })

  it('si el cupo se llena mientras sube, borra la foto sobrante', async () => {
    const id = await producto(SEIS.slice(0, 5))
    vi.mocked(subirImagen).mockImplementationOnce(async () => {
      await Producto.updateOne({ _id: id }, { $push: { imagenes: SEIS[5] } })
      return { url: 'https://res.cloudinary.test/tarde.jpg', publicId: 'taju/catalogo/tarde' }
    })
    const respuesta = await subir(id)

    expect(respuesta.status).toBe(409)
    expect(eliminarImagen).toHaveBeenCalledWith('taju/catalogo/tarde')
    expect((await Producto.findById(id))?.imagenes).toEqual(SEIS)
  })

  it('un archivo que no es imagen responde 400 sin subir nada', async () => {
    const respuesta = await request(app)
      .post(`/api/productos/${await producto()}/fotos`)
      .set('Authorization', token('administrador'))
      .attach('imagenes', Buffer.from('no soy una foto'), { filename: 'foto.png', contentType: 'image/png' })

    expect(respuesta.status).toBe(400)
    expect(subirImagen).not.toHaveBeenCalled()
  })

  it('sin archivo responde 400', async () => {
    const respuesta = await request(app)
      .post(`/api/productos/${await producto()}/fotos`)
      .set('Authorization', token('administrador'))

    expect(respuesta.status).toBe(400)
  })

  const URL = (n: number) => `https://res.cloudinary.test/${n}.jpg`
  const cambiar = (id: string, accion: string, url: string) =>
    request(app).patch(`/api/productos/${id}/fotos`).set('Authorization', token('administrador')).send({ accion, url })
  const guardadas = async (id: string) => [...((await Producto.findById(id))?.imagenes ?? [])]

  it('elegir principal con la galeria desactualizada conserva la foto que subio otra persona', async () => {
    const id = await producto([URL(0), URL(1)])
    await subir(id)
    const respuesta = await cambiar(id, 'principal', URL(1))

    expect(respuesta.status).toBe(200)
    expect(await guardadas(id)).toEqual([URL(1), URL(0), 'https://res.cloudinary.test/taju/catalogo/nueva.jpg'])
  })

  it('quitar con la galeria desactualizada no revive ni borra otras', async () => {
    const id = await producto([URL(0), URL(1), URL(2)])
    await cambiar(id, 'quitar', URL(0))
    const respuesta = await cambiar(id, 'quitar', URL(2))

    expect(respuesta.status).toBe(200)
    expect(await guardadas(id)).toEqual([URL(1)])
    expect(eliminarImagen).not.toHaveBeenCalled()
  })

  it.each(['quitar', 'principal'])('%s sobre una foto que ya no esta responde 409 y no cambia nada', async (accion) => {
    const id = await producto([URL(0), URL(1)])
    await cambiar(id, 'quitar', URL(1))
    const respuesta = await cambiar(id, accion, URL(1))

    expect(respuesta.status).toBe(409)
    expect(await guardadas(id)).toEqual([URL(0)])
  })

  it('subidas y cambios a la vez no pierden fotos ni pasan de seis', async () => {
    const id = await producto(SEIS.slice(0, 4))
    const respuestas = await Promise.all([subir(id), subir(id), subir(id), cambiar(id, 'principal', SEIS[3])])

    expect(respuestas.map((r) => r.status).sort()).toEqual([200, 201, 201, 409])
    const final = await guardadas(id)
    expect(final).toHaveLength(6)
    expect(final[0]).toBe(SEIS[3])
  })

  it('editar el producto no admite imagenes, y lo demas se sigue editando', async () => {
    const id = await producto([URL(0)])
    const editar = (cuerpo: object) => request(app).patch(`/api/productos/${id}`).set('Authorization', token('administrador')).send(cuerpo)

    expect((await editar({ imagenes: [...SEIS, URL(9)] })).status).toBe(400)
    expect((await editar({ nombre: 'Otro nombre' })).status).toBe(200)
    expect(await guardadas(id)).toEqual([URL(0)])
  })

  it('crear con mas de seis fotos responde 400', async () => {
    const categoria = await Categoria.create({ nombre: 'Categoria', familia: 'toppers' })
    const crear = (imagenes: string[]) =>
      request(app)
        .post('/api/productos')
        .set('Authorization', token('administrador'))
        .send({ nombre: 'Topper', categoria: String(categoria._id), precio: { unitario: 1000 }, imagenes })

    expect((await crear([...SEIS, URL(9)])).status).toBe(400)
    expect((await crear(SEIS)).status).toBe(201)
  })

  it('un producto antiguo con mas de seis puede ordenar y quitar', async () => {
    const id = await producto([...SEIS, URL(9)])

    expect((await cambiar(id, 'principal', URL(9))).status).toBe(200)
    expect((await cambiar(id, 'quitar', URL(9))).status).toBe(200)
    expect(await guardadas(id)).toEqual(SEIS)
  })
})
