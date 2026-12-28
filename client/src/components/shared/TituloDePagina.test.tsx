import { render } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import { TituloDePagina } from './TituloDePagina'

function tituloEn(ruta: string) {
  const { unmount } = render(
    <MemoryRouter initialEntries={[ruta]}>
      <TituloDePagina />
    </MemoryRouter>
  )
  const titulo = document.title
  unmount()
  return titulo
}

describe('TituloDePagina', () => {
  it('nombra cada sección y vuelve al título del negocio en la portada', () => {
    expect(tituloEn('/catalogo')).toBe('Catálogo | TaJú')
    expect(tituloEn('/admin/pedidos')).toBe('Panel de taller | TaJú')
    expect(tituloEn('/')).toBe('TaJú | Papelería y decoración personalizada en Neiva')
  })
})
