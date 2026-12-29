import request from 'supertest'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { conectarMongoDePrueba, desconectarMongoDePrueba, limpiarColecciones } from '../../test/mongo.js'
import { crearApp } from '../../app.js'
import { signToken } from '../../lib/jwt.js'
import { Categoria } from '../../models/Categoria.js'
import { Producto } from '../../models/Producto.js'
import { Usuario } from '../../models/Usuario.js'

// politica de AGENTS.md: ninguna llamada real a Cloudinary en tests
vi.mock('../../lib/cloudinary.js', () => ({
  subirImagen: vi.fn(async () => ({ url: 'https://res.cloudinary.test/nueva.jpg', publicId: 'taju/catalogo/nueva' })),
  eliminarImagen: vi.fn(async () => undefined),
}))

const app = crearApp()
const ADMIN = '0123456789abcdef01234567'
const auth = `Bearer ${signToken({ sub: ADMIN, email: 'taller@taju.co', rol: 'administrador' })}`
const PNG = Buffer.from('89504e470d0a1a0a0000000d4948445200000001000000010802000000907753de', 'hex')
const A = 'https://res.cloudinary.test/a.jpg'
const B = 'https://res.cloudinary.test/b.jpg'

async function producto(imagenes: string[] = [], colorLamina: string | null = null) {
  const categoria = await Categoria.create({ nombre: 'Categoria', familia: 'toppers' })
  const { _id } = await Producto.create({ nombre: 'Topper', categoria: categoria._id, precio: { unitario: 1000 }, imagenes, colorLamina })
  return String(_id)
}

const editar = (id: string, cuerpo: object) => request(app).patch(`/api/productos/${id}`).set('Authorization', auth).send(cuerpo)
const fotos = (id: string, accion: 'quitar' | 'principal', url: string) =>
  request(app).patch(`/api/productos/${id}/fotos`).set('Authorization', auth).send({ accion, url })
const subir = (id: string) =>
  request(app)
    .post(`/api/productos/${id}/fotos`)
    .set('Authorization', auth)
    .attach('imagenes', PNG, { filename: 'foto.png', contentType: 'image/png' })
const colorGuardado = async (id: string) => (await Producto.findById(id).lean())?.colorLamina

describe('color de la lamina', () => {
  beforeAll(conectarMongoDePrueba)
  beforeEach(async () => {
    await Usuario.create({ _id: ADMIN, nombre: 'Taller', email: 'taller@taju.co', password: 'hash', rol: 'administrador' })
  })
  afterEach(limpiarColecciones)
  afterAll(desconectarMongoDePrueba)

  it('guarda el color elegido, en mayusculas', async () => {
    const id = await producto([A])
    const respuesta = await editar(id, { colorLamina: '#152b90' })

    expect(respuesta.status).toBe(200)
    expect(respuesta.body.colorLamina).toBe('#152B90')
    expect(await colorGuardado(id)).toBe('#152B90')
  })

  it('null devuelve el producto al color automatico', async () => {
    const id = await producto([A], '#152B90')

    expect((await editar(id, { colorLamina: null })).status).toBe(200)
    expect(await colorGuardado(id)).toBeNull()
  })

  it.each(['rojo', '#FFF', '152B90', '#GGGGGG', ''])('rechaza "%s"', async (colorLamina) => {
    const id = await producto([A])

    expect((await editar(id, { colorLamina })).status).toBe(400)
    expect(await colorGuardado(id)).toBeNull()
  })

  it('al cambiar la foto principal vuelve al automatico: el color era de la foto anterior', async () => {
    const id = await producto([A, B], '#152B90')
    const respuesta = await fotos(id, 'principal', B)

    expect(respuesta.body.imagenes).toEqual([B, A])
    expect(respuesta.body.colorLamina).toBeNull()
  })

  it('al quitar la foto principal vuelve al automatico', async () => {
    const id = await producto([A, B], '#152B90')
    const respuesta = await fotos(id, 'quitar', A)

    expect(respuesta.body.imagenes).toEqual([B])
    expect(respuesta.body.colorLamina).toBeNull()
  })

  it('quitar o volver a elegir sin cambiar la principal conserva el color', async () => {
    const id = await producto([A, B], '#152B90')

    expect((await fotos(id, 'principal', A)).body.colorLamina).toBe('#152B90')
    expect((await fotos(id, 'quitar', B)).body.colorLamina).toBe('#152B90')
  })

  it('la primera foto deja el color en automatico', async () => {
    const id = await producto([], '#152B90')

    expect((await subir(id)).body.colorLamina).toBeNull()
  })

  it('una foto adicional conserva el color', async () => {
    const id = await producto([A], '#152B90')

    expect((await subir(id)).body.colorLamina).toBe('#152B90')
  })
})
