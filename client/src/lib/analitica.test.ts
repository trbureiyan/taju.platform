import { describe, it, expect } from 'vitest'
import { sinIdentificadores } from './analitica'

describe('sinIdentificadores', () => {
  const id = '6b2b597daf2d8238ff8fb218'
  const sitio = 'https://taju.test'

  it.each([
    [`${sitio}/mis-pedidos/${id}`, `${sitio}/mis-pedidos/:id`],
    [`${sitio}/login?redirect=/mis-pedidos/${id}`, `${sitio}/login?redirect=/mis-pedidos/:id`],
    [`${sitio}/pedido/abc?desde=${id}&paso=2`, `${sitio}/pedido/abc?desde=:id&paso=2`],
  ])('oculta el identificador del pedido en %s', (url, esperado) => {
    expect(sinIdentificadores({ url }).url).toBe(esperado)
  })

  it('deja el producto visitado, que es lo que interesa medir', () => {
    expect(sinIdentificadores({ url: `${sitio}/catalogo/${id}` }).url).toBe(`${sitio}/catalogo/${id}`)
  })
})
