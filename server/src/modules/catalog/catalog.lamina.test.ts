import mongoose from 'mongoose'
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
// como lo envia el panel: el color junto con la foto principal sobre la que se eligio
const elegir = (id: string, colorLamina: string | null, fotoPrincipal: string | null) => editar(id, { colorLamina, fotoPrincipal })
const colorGuardado = async (id: string) => (await Producto.findById(id).lean())?.colorLamina

describe('color de la lamina', () => {
  beforeAll(conectarMongoDePrueba)
  beforeEach(async () => {
    await Usuario.create({ _id: ADMIN, nombre: 'Taller', email: 'taller@taju.co', password: 'hash', rol: 'administrador' })
  })
  afterEach(async () => {
    vi.restoreAllMocks()
    await limpiarColecciones()
  })
  afterAll(desconectarMongoDePrueba)

  it('guarda el color elegido, en mayusculas', async () => {
    const id = await producto([A])
    const respuesta = await elegir(id, '#152b90', A)

    expect(respuesta.status).toBe(200)
    expect(respuesta.body.colorLamina).toBe('#152B90')
    expect(await colorGuardado(id)).toBe('#152B90')
  })

  it('null devuelve el producto al color automatico', async () => {
    const id = await producto([A], '#152B90')

    expect((await elegir(id, null, A)).status).toBe(200)
    expect(await colorGuardado(id)).toBeNull()
  })

  it.each(['rojo', '#FFF', '152B90', '#GGGGGG', ''])('rechaza "%s"', async (colorLamina) => {
    const id = await producto([A])

    expect((await elegir(id, colorLamina, A)).status).toBe(400)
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

  describe('guardar un color elegido sobre una foto que ya no es la principal', () => {
    async function esperarRechazo(id: string, respuesta: request.Response, color: string | null = null) {
      expect([respuesta.status, await colorGuardado(id)]).toEqual([409, color])
      expect(respuesta.body.error).toMatch(/foto principal cambió/)
    }

    it('otra persona puso otra foto de principal', async () => {
      const id = await producto([A, B])
      await fotos(id, 'principal', B)

      await esperarRechazo(id, await elegir(id, '#001122', A))
    })

    it('otra persona quito la principal', async () => {
      const id = await producto([A, B])
      await fotos(id, 'quitar', A)

      await esperarRechazo(id, await elegir(id, '#001122', A))
    })

    it('al producto sin fotos le subieron la primera', async () => {
      const id = await producto()
      await subir(id)

      await esperarRechazo(id, await elegir(id, '#001122', null))
    })

    it('volver al automatico desde una vista vieja no borra el color de la foto nueva', async () => {
      const id = await producto([A, B])
      await fotos(id, 'principal', B)
      await elegir(id, '#334455', B)

      await esperarRechazo(id, await elegir(id, null, A), '#334455')
    })

    it('si la foto cambia entre la comprobacion y la escritura, no se guarda', async () => {
      const id = await producto([A, B])
      const guardar = mongoose.Model.prototype.save
      vi.spyOn(Producto.prototype, 'save').mockImplementationOnce(async function (this: mongoose.Document, opciones) {
        await Producto.collection.updateOne({ _id: new mongoose.Types.ObjectId(id) }, { $set: { imagenes: [B, A] } })
        return guardar.call(this, opciones)
      })

      await esperarRechazo(id, await elegir(id, '#001122', A))
    })

    it('rechazado el color, tampoco se guarda lo demas de esa peticion', async () => {
      const id = await producto([B])
      await editar(id, { nombre: 'Otro nombre', colorLamina: '#001122', fotoPrincipal: A })

      expect((await Producto.findById(id).lean())?.nombre).toBe('Topper')
    })

    it('sin decir sobre que foto se eligio no se guarda ningun color', async () => {
      const id = await producto([A])

      expect((await editar(id, { colorLamina: '#001122' })).status).toBe(400)
      expect((await editar(id, { colorLamina: null })).status).toBe(400)
      expect(await colorGuardado(id)).toBeNull()
    })
  })

  it('un producto sin fotos guarda su color diciendo que no tiene foto', async () => {
    const id = await producto()

    expect((await elegir(id, '#152B90', null)).status).toBe(200)
    expect(await colorGuardado(id)).toBe('#152B90')
  })

  it('cambiar solo las fotos secundarias no impide guardar el color', async () => {
    const id = await producto([A, B])
    await fotos(id, 'quitar', B)

    expect((await elegir(id, '#152B90', A)).status).toBe(200)
  })

  it('editar el nombre o el estado no pide la foto', async () => {
    const id = await producto([A], '#152B90')

    expect((await editar(id, { nombre: 'Topper nuevo', activo: false })).status).toBe(200)
    expect(await colorGuardado(id)).toBe('#152B90')
  })
})
