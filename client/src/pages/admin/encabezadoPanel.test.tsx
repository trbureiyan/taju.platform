import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { AdminPedidosPage } from './AdminPedidosPage'
import { AdminCalendarioPage } from './AdminCalendarioPage'
import { SnackbarProvider } from '../../components/ui/Snackbar'

vi.mock('../../lib/api', async (original) => {
  const real = await original<typeof import('../../lib/api')>()
  return { ...real, api: { get: vi.fn().mockResolvedValue([]), patch: vi.fn(), post: vi.fn() } }
})

describe('encabezado de las pantallas del panel', () => {
  it.each([
    ['pedidos', AdminPedidosPage],
    ['calendario', AdminCalendarioPage],
  ])('en %s "Anotar pedido" va en la misma línea del título', async (_, Pagina) => {
    render(
      <SnackbarProvider>
        <Pagina />
      </SnackbarProvider>,
    )
    const fila = (await screen.findByRole('heading', { level: 1 })).parentElement!
    expect(fila).toHaveClass('flex')
    expect(fila.className).not.toMatch(/\bflex-col(-reverse)?\b/)
    // el componente no agrega una caja propia: su boton es hijo de la fila
    expect(screen.getByRole('button', { name: 'Anotar pedido' }).parentElement).toHaveClass('contents')
    expect(fila).toContainElement(screen.getByRole('button', { name: 'Anotar pedido' }))
  })
})
