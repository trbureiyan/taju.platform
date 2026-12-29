import { describe, it, expect, vi, beforeEach } from 'vitest'
import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { AdminPedidosPage } from './AdminPedidosPage'
import { SnackbarProvider } from '../../components/ui/Snackbar'
import { api, ErrorApi } from '../../lib/api'
import { pedidoAdmin } from '../../test/pedidos'
import { simularMedios } from '../../test/setup'
import type { PedidoAdmin } from '../../types'

vi.mock('../../lib/api', async (original) => {
  const real = await original<typeof import('../../lib/api')>()
  return { ...real, api: { get: vi.fn(), patch: vi.fn(), post: vi.fn() } }
})

beforeEach(() => {
  vi.resetAllMocks()
  // ancho de escritorio: con el panel al lado, las demás tarjetas siguen al alcance
  simularMedios(['(min-width: 1280px)'])
  vi.mocked(api.get).mockResolvedValue([])
})

function cargar(activos: PedidoAdmin[]) {
  vi.mocked(api.get).mockResolvedValueOnce(activos)
  return render(
    <SnackbarProvider>
      <AdminPedidosPage />
    </SnackbarProvider>,
  )
}

const de = (_id: string, nombre: string, extra: Partial<PedidoAdmin> = {}): PedidoAdmin => ({
  ...pedidoAdmin({ _id, contacto: { nombre, telefono: '3000000000' } }),
  ...extra,
})
const abrir = async (nombre: string) =>
  userEvent.click(await screen.findByRole('button', { name: new RegExp(`^Abrir pedido .* de ${nombre}`) }))
const panel = () => screen.getByRole('complementary', { name: 'Pedidos abiertos' })
const pestanas = () => within(within(panel()).getByRole('group', { name: 'Pestañas' }))

describe('panel del pedido', () => {
  it('sin nada abierto no hay panel, y la tarjeta solo ofrece abrir y su acción', async () => {
    cargar([de('aaa111', 'Laura')])
    const tarjeta = await screen.findByRole('article')
    expect(screen.queryByRole('complementary')).not.toBeInTheDocument()
    expect(within(tarjeta).getAllByRole('button')).toHaveLength(2)
    expect(tarjeta.querySelector('details')).toBeNull()
  })

  it('al abrir muestra saldo, total, abonado, colores y materiales, y le da el foco', async () => {
    cargar([de('aaa111', 'Laura', { total: 90000, pago: { monto: 30000, medio: 'nequi' } as PedidoAdmin['pago'] })])
    await abrir('Laura')
    expect(within(panel()).getByRole('heading', { name: 'Laura' })).toHaveFocus()
    expect(panel()).toHaveTextContent('Saldo$60.000')
    expect(panel()).toHaveTextContent('Total $90.000')
    expect(panel()).toHaveTextContent('Abonado $30.000 (Nequi)')
    expect(panel()).toHaveTextContent('Colores: dorado')
    expect(panel()).toHaveTextContent('Materiales: acrílico')
  })

  it('sin precio total lo dice, sin inventar un saldo', async () => {
    cargar([de('aaa111', 'Laura')])
    await abrir('Laura')
    expect(panel()).toHaveTextContent('Sin precio total')
    expect(panel()).not.toHaveTextContent('Saldo')
  })

  it('mantiene varios abiertos, cambia entre ellos y al cerrar pasa a otro', async () => {
    cargar([de('aaa111', 'Laura'), de('bbb222', 'Pedro')])
    await abrir('Laura')
    await abrir('Pedro')
    await abrir('Pedro')
    expect(pestanas().getAllByRole('button', { name: /^Ver / })).toHaveLength(2)
    expect(within(panel()).getByRole('heading', { name: 'Pedro' })).toBeInTheDocument()

    await userEvent.click(pestanas().getByRole('button', { name: /^Ver .* de Laura/ }))
    expect(within(panel()).getByRole('heading', { name: 'Laura' })).toBeInTheDocument()

    await userEvent.click(pestanas().getByRole('button', { name: /^Cerrar .* de Laura/ }))
    expect(within(panel()).getByRole('heading', { name: 'Pedro' })).toBeInTheDocument()
    await userEvent.click(pestanas().getByRole('button', { name: /^Cerrar .* de Pedro/ }))
    expect(screen.queryByRole('complementary')).not.toBeInTheDocument()
  })

  it('guarda cuatro pestañas: la quinta saca la más antigua', async () => {
    const nombres = ['Ana', 'Beto', 'Caro', 'Dani', 'Eli']
    cargar(nombres.map((n, i) => de(`aaa11${i}`, n)))
    for (const n of nombres) await abrir(n)
    const vistas = pestanas().getAllByRole('button', { name: /^Ver / })
    expect(vistas.map((b) => b.textContent)).toEqual(['BetoAAA111', 'CaroAAA112', 'DaniAAA113', 'EliAAA114'])
  })

  it('desde el panel se registra el acuerdo y se cancela', async () => {
    cargar([de('aaa111', 'Laura')])
    vi.mocked(api.patch).mockResolvedValueOnce(de('aaa111', 'Laura', { estado: 'cancelado' }))
    await abrir('Laura')
    await userEvent.click(within(panel()).getByRole('button', { name: 'Registrar acuerdo' }))
    expect(screen.getByRole('dialog', { name: /Acuerdo de/ })).toBeInTheDocument()
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Cancelar' }))

    await userEvent.click(within(panel()).getByRole('button', { name: 'Cancelar pedido' }))
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Cancelar pedido' }))

    // la pestaña se queda con el pedido ya cerrado y sin acciones
    await waitFor(() => expect(panel()).toHaveTextContent('Cancelado'))
    expect(within(panel()).queryByRole('button', { name: /acuerdo|cancelar pedido|ya le escribí/i })).not.toBeInTheDocument()
  })

  it('la acción siguiente también está en el panel', async () => {
    cargar([de('aaa111', 'Laura')])
    vi.mocked(api.post).mockResolvedValueOnce(de('aaa111', 'Laura', { contactadoEn: '2026-09-28T15:00:00.000Z' }))
    await abrir('Laura')
    await userEvent.click(within(panel()).getByRole('button', { name: 'Ya le escribí' }))
    expect(api.post).toHaveBeenCalledWith('/pedidos/aaa111/contacto', {})
  })

  it('sin permiso el panel desaparece con sus datos', async () => {
    cargar([de('aaa111', 'Laura')])
    vi.mocked(api.post).mockRejectedValueOnce(new ErrorApi('Acceso denegado', 403))
    await abrir('Laura')
    await userEvent.click(within(panel()).getByRole('button', { name: 'Ya le escribí' }))
    await waitFor(() => expect(screen.queryByRole('complementary')).not.toBeInTheDocument())
  })

  it('si el botón usado en el panel desaparece, el foco se queda en el panel y no detrás', async () => {
    cargar([de('aaa111', 'Laura')])
    vi.mocked(api.patch).mockResolvedValueOnce(de('aaa111', 'Laura', { estado: 'cancelado' }))
    await abrir('Laura')
    await userEvent.click(within(panel()).getByRole('button', { name: 'Cancelar pedido' }))
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Cancelar pedido' }))
    await waitFor(() => expect(within(panel()).getByRole('heading', { name: 'Laura' })).toHaveFocus())
  })

  it('al cerrar la última pestaña el foco vuelve a su tarjeta', async () => {
    cargar([de('aaa111', 'Laura')])
    await abrir('Laura')
    await userEvent.click(pestanas().getByRole('button', { name: /^Cerrar / }))
    expect(screen.getByRole('article')).toHaveFocus()
  })

  it('dos pedidos de un mismo nombre se distinguen en las pestañas: nombre completo y número', async () => {
    cargar([{ ...de('aaa111', 'Ana María Ruiz'), numero: 56 }, { ...de('bbb222', 'Ana María Ruiz'), numero: 57 }])
    const [primera, segunda] = await screen.findAllByRole('button', { name: /^Abrir pedido / })
    await userEvent.click(primera)
    await userEvent.click(segunda)
    const vistas = pestanas().getAllByRole('button', { name: /^Ver / })
    expect(vistas.map((b) => b.textContent)).toEqual(['Ana María Ruiz0056', 'Ana María Ruiz0057'])
  })

  it('muestra las fotos de referencia del cliente, cada una para abrir aparte', async () => {
    const imagenesReferencia = [
      { nombreOriginal: 'torta.jpg', url: 'https://res.cloudinary.com/demo/torta.jpg' },
      { nombreOriginal: 'color.png', url: 'https://res.cloudinary.com/demo/color.png' },
    ]
    cargar([de('aaa111', 'Laura', { imagenesReferencia })])
    await abrir('Laura')
    const enlaces = within(panel()).getAllByRole('link', { name: /^Foto de referencia/ })
    expect(enlaces.map((a) => a.getAttribute('href'))).toEqual(imagenesReferencia.map((f) => f.url))
    expect(enlaces[0]).toHaveAttribute('target', '_blank')
    expect(enlaces[0]).toHaveAttribute('rel', 'noopener noreferrer')
    expect(within(enlaces[1]).getByRole('img', { name: 'color.png' })).toHaveAttribute('src', imagenesReferencia[1].url)
  })

  it('sin fotos, o en un pedido antiguo sin ese campo, no pone el apartado', async () => {
    const sinCampo: Partial<PedidoAdmin> = de('aaa111', 'Laura')
    delete sinCampo.imagenesReferencia
    cargar([sinCampo as PedidoAdmin])
    await abrir('Laura')
    expect(panel()).not.toHaveTextContent('Fotos de referencia')
  })

  it('al cerrar una pestaña que no está a la vista, el foco va al pedido que sí', async () => {
    cargar([de('aaa111', 'Laura'), de('bbb222', 'Pedro')])
    await abrir('Laura')
    await abrir('Pedro')
    await userEvent.click(pestanas().getByRole('button', { name: /^Cerrar .* de Laura/ }))
    await waitFor(() => expect(within(panel()).getByRole('heading', { name: 'Pedro' })).toHaveFocus())
  })

  it('al cerrar la pestaña de un pedido sin tarjeta, el foco va a "Cerrados"', async () => {
    cargar([de('aaa111', 'Laura')])
    vi.mocked(api.patch).mockResolvedValueOnce(de('aaa111', 'Laura', { estado: 'cancelado' }))
    await abrir('Laura')
    await userEvent.click(within(panel()).getByRole('button', { name: 'Cancelar pedido' }))
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Cancelar pedido' }))
    await waitFor(() => expect(panel()).toHaveTextContent('Cancelado'))
    await userEvent.click(pestanas().getByRole('button', { name: /^Cerrar / }))
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Cerrados' })).toHaveFocus())
  })

  it.each([
    ['angosta', [], true],
    ['ancha', ['(min-width: 1280px)'], false],
  ])('en pantalla %s, ¿el tablero queda fuera de alcance con el panel abierto?', async (_, medios, fuera) => {
    simularMedios(medios)
    cargar([de('aaa111', 'Laura')])
    const tarjeta = await screen.findByRole('article')
    expect(tarjeta.closest('[inert]')).toBeNull()
    await abrir('Laura')
    expect(tarjeta.closest('[inert]') !== null).toBe(fuera)
  })

  it('al corregir desde el panel, el formulario no queda dentro de la zona inerte', async () => {
    simularMedios()
    cargar([de('aaa111', 'Laura', { origen: 'whatsapp' })])
    await abrir('Laura')
    await userEvent.click(within(panel()).getByRole('button', { name: 'Corregir anotación' }))
    expect(screen.getByRole('dialog').closest('[inert]')).toBeNull()
  })

  it('si la ventana se angosta con el foco en el tablero, el foco pasa al panel', async () => {
    let ancha = true
    const oyentes = new Set<() => void>()
    window.matchMedia = ((query: string) => ({
      get matches() {
        return ancha && query === '(min-width: 1280px)'
      },
      media: query,
      addEventListener: (_: string, f: () => void) => oyentes.add(f),
      removeEventListener: (_: string, f: () => void) => oyentes.delete(f),
    })) as unknown as typeof window.matchMedia
    cargar([de('aaa111', 'Laura')])
    await abrir('Laura')
    screen.getByRole('button', { name: 'Todos' }).focus()

    act(() => {
      ancha = false
      oyentes.forEach((f) => f())
    })
    expect(within(panel()).getByRole('heading', { name: 'Laura' })).toHaveFocus()
  })

  it('si un refresco retiró el pedido de otra pestaña, cerrar la que queda devuelve el foco', async () => {
    cargar([de('aaa111', 'Laura'), de('bbb222', 'Pedro')])
    await abrir('Laura')
    await abrir('Pedro')
    vi.mocked(api.post).mockRejectedValueOnce(new ErrorApi('Cambió', 409))
    // el refresco ya no trae a Laura
    vi.mocked(api.get).mockResolvedValueOnce([de('bbb222', 'Pedro')])
    await userEvent.click(within(panel()).getByRole('button', { name: 'Ya le escribí' }))
    await waitFor(() => expect(pestanas().getAllByRole('button', { name: /^Ver / })).toHaveLength(1))
    await userEvent.click(pestanas().getByRole('button', { name: /^Cerrar / }))
    await waitFor(() => expect(screen.getByRole('article')).toHaveFocus())
  })
})
