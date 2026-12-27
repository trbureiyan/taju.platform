import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import express from 'express'
import request from 'supertest'
import { conectarMongoDePrueba, desconectarMongoDePrueba } from '../../test/mongo.js'
import { crearCatalogoRouter } from './catalog.routes.js'
import { crearCategoriasRouter } from './categorias.routes.js'

beforeAll(conectarMongoDePrueba)
afterAll(desconectarMongoDePrueba)

// el limiter real se salta en NODE_ENV=test: aqui cada router se arma con el limite encendido y bajo (#122)
const CASOS = [
  ['productos', 'get', '/', crearCatalogoRouter],
  ['productos', 'get', '/0123456789abcdef01234567', crearCatalogoRouter],
  ['productos', 'post', '/', crearCatalogoRouter],
  ['productos', 'patch', '/0123456789abcdef01234567', crearCatalogoRouter],
  ['productos', 'post', '/0123456789abcdef01234567/fotos', crearCatalogoRouter],
  ['productos', 'patch', '/0123456789abcdef01234567/fotos', crearCatalogoRouter],
  ['productos', 'delete', '/0123456789abcdef01234567', crearCatalogoRouter],
  ['categorias', 'get', '/', crearCategoriasRouter],
  ['categorias', 'get', '/0123456789abcdef01234567', crearCategoriasRouter],
  ['categorias', 'post', '/', crearCategoriasRouter],
  ['categorias', 'patch', '/0123456789abcdef01234567', crearCategoriasRouter],
] as const

describe('catalogo | limite de peticiones por ruta', () => {
  it.each(CASOS)('%s: %s %s responde 429 al superar el limite', async (_nombre, metodo, ruta, crear) => {
    const app = express()
    app.use(express.json())
    app.use('/c', crear({ max: 2, skip: () => false }))
    const pedir = () => request(app)[metodo](`/c${ruta === '/' ? '' : ruta}`)

    for (let i = 0; i < 2; i += 1) expect((await pedir()).status).not.toBe(429)
    expect((await pedir()).status).toBe(429)
  })
})
