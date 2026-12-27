import request from 'supertest'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { conectarMongoDePrueba, desconectarMongoDePrueba, limpiarColecciones } from '../../test/mongo.js'
import { crearApp } from '../../app.js'
import { signToken } from '../../lib/jwt.js'
import { Categoria } from '../../models/Categoria.js'
import { Producto } from '../../models/Producto.js'
import { Usuario } from '../../models/Usuario.js'

const app = crearApp()
const CUENTA = '0123456789abcdef01234567'
const token = (rol: 'administrador' | 'cliente') => `Bearer ${signToken({ sub: CUENTA, email: 'taller@taju.co', rol })}`

async function catalogoOculto() {
  const categoria = await Categoria.create({ nombre: 'Oculta', familia: 'toppers', activo: false })
  const producto = await Producto.create({ nombre: 'Oculto', categoria: categoria._id, precio: { unitario: 1000 }, activo: false })
  return { categoria: String(categoria._id), producto: String(producto._id) }
}

// lo que ve quien lee con ese token: los dos listados y los dos detalles
async function leer(autorizacion?: string) {
  const ids = await catalogoOculto()
  const rutas = ['/productos', '/categorias', `/productos/${ids.producto}`, `/categorias/${ids.categoria}`]
  const [productos, categorias, producto, categoria] = await Promise.all(
    rutas.map((ruta) => {
      const peticion = request(app).get(`/api${ruta}`)
      return autorizacion ? peticion.set('Authorization', autorizacion) : peticion
    }),
  )
  return [productos!.body.length, categorias!.body.length, producto!.status, categoria!.status]
}

const crearCuenta = (rol: 'administrador' | 'cliente') =>
  Usuario.create({ _id: CUENTA, nombre: 'Taller', email: 'taller@taju.co', password: 'hash', rol })

describe('quien ve lo que esta oculto en el catalogo', () => {
  beforeAll(conectarMongoDePrueba)
  beforeEach(() => {
    vi.restoreAllMocks()
  })
  afterEach(limpiarColecciones)
  afterAll(desconectarMongoDePrueba)

  it('una cuenta que sigue siendo de administrador lo ve', async () => {
    await crearCuenta('administrador')
    expect(await leer(token('administrador'))).toEqual([1, 1, 200, 200])
  })

  it('una cuenta que ya no es de administrador no lo ve, aunque su token lo diga', async () => {
    await crearCuenta('cliente')
    expect(await leer(token('administrador'))).toEqual([0, 0, 404, 404])
  })

  it('una cuenta borrada no lo ve', async () => {
    expect(await leer(token('administrador'))).toEqual([0, 0, 404, 404])
  })

  it.each([
    ['sin sesion', undefined],
    ['un cliente', token('cliente')],
  ])('%s no lo ve y no cuesta consultar la cuenta', async (_quien, autorizacion) => {
    const consulta = vi.spyOn(Usuario, 'exists')
    expect(await leer(autorizacion)).toEqual([0, 0, 404, 404])
    expect(consulta).not.toHaveBeenCalled()
  })
})
