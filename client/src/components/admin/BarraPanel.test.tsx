import { describe, it, expect, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { Layout } from '../shared/Layout'
import { useAuth } from '../../contexts/AuthContext'

vi.mock('../../contexts/AuthContext', () => ({ useAuth: vi.fn() }))
vi.mock('../../hooks/useDespertarServidor', () => ({ useDespertarServidor: vi.fn() }))

function renderEn(ruta: string, rol: 'administrador' | 'cliente' = 'administrador') {
  const logout = vi.fn()
  vi.mocked(useAuth).mockReturnValue({
    usuario: { rol } as never,
    autenticado: true,
    login: vi.fn(),
    registrar: vi.fn(),
    logout,
  })
  render(
    <MemoryRouter initialEntries={[ruta]}>
      <Layout>
        <p>contenido</p>
      </Layout>
    </MemoryRouter>,
  )
  return { logout }
}

describe('navegación del panel', () => {
  it('en el panel reemplaza el encabezado de la tienda y el contenido usa todo el ancho', () => {
    renderEn('/admin/pedidos')
    const barra = screen.getByRole('navigation', { name: 'Panel del taller' })
    expect(within(barra).getAllByRole('link').map((a) => [a.textContent, a.getAttribute('href')])).toEqual([
      ['Pedidos', '/admin/pedidos'],
      ['Calendario', '/admin/calendario'],
      ['Productos', '/admin'],
      ['Ver tienda', '/'],
    ])
    expect(screen.queryByRole('banner')).not.toBeInTheDocument()
    expect(screen.queryByText(/\(admin\)/)).not.toBeInTheDocument()
    expect(screen.getByRole('main')).not.toHaveClass('max-w-contenedor')
  })

  it.each([
    ['/admin/pedidos', 'Pedidos'],
    ['/admin/calendario', 'Calendario'],
    ['/admin', 'Productos'],
  ])('en %s marca solo "%s" como página actual', (ruta, nombre) => {
    renderEn(ruta)
    const actuales = screen.getAllByRole('link').filter((a) => a.getAttribute('aria-current') === 'page')
    expect(actuales.map((a) => a.textContent)).toEqual([nombre])
  })

  it('"Salir" cierra la sesión', async () => {
    const { logout } = renderEn('/admin')
    await userEvent.click(screen.getByRole('button', { name: 'Salir' }))
    expect(logout).toHaveBeenCalled()
  })

  it('un cliente que llega a una ruta del panel no ve la barra', () => {
    renderEn('/admin/pedidos', 'cliente')
    expect(screen.queryByRole('navigation', { name: 'Panel del taller' })).not.toBeInTheDocument()
    expect(screen.getByRole('banner')).toBeInTheDocument()
  })

  it('en la tienda el administrador tiene una sola entrada al panel', () => {
    renderEn('/catalogo')
    expect(within(screen.getByRole('banner')).getByRole('link', { name: 'Panel del taller' })).toHaveAttribute('href', '/admin/pedidos')
    expect(screen.queryByText(/\(admin\)/)).not.toBeInTheDocument()
  })
})
