import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { AdminPedidosPage } from './AdminPedidosPage'
import { SnackbarProvider } from '../../components/ui/Snackbar'
import { api } from '../../lib/api'
import { pedidoAdmin, antiguo } from '../../test/pedidos'
import type { PedidoAdmin } from '../../types'

vi.mock('../../lib/api', async (original) => {
  const real = await original<typeof import('../../lib/api')>()
  return { ...real, api: { get: vi.fn(), patch: vi.fn(), post: vi.fn() } }
})

beforeEach(() => {
  vi.mocked(api.get).mockResolvedValue([])
})
afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.resetAllMocks()
})

function cargar(activos: PedidoAdmin[], cerrados: PedidoAdmin[] = []) {
  vi.mocked(api.get).mockResolvedValueOnce(activos).mockResolvedValueOnce(cerrados)
  return render(
    <SnackbarProvider>
      <AdminPedidosPage />
    </SnackbarProvider>,
  )
}

const cerradosEl = () => screen.findByRole('region', { name: 'Cerrados' })

describe('detalle de los pedidos cerrados', () => {
  it('un entregado con cuenta abierta muestra saldo, cuenta y WhatsApp, sin acciones', async () => {
    cargar([], [{ ...pedidoAdmin({ _id: 'aaa111', estado: 'entregado' }), cuentaAbierta: true, total: 90000 }])
    const zona = await cerradosEl()
    await userEvent.click(within(zona).getByText('Laura'))

    expect(zona).toHaveTextContent('Saldo: $90.000')
    expect(zona).toHaveTextContent('Total: $90.000')
    expect(zona).toHaveTextContent('Cuenta abierta')
    expect(zona).toHaveTextContent('Anticipo: pendiente')
    expect(within(zona).getByRole('link', { name: 'Escribir por WhatsApp a Laura' })).toBeInTheDocument()
    expect(within(zona).queryByRole('button', { name: /acuerdo|corregir|cancelar pedido|entregado/i })).not.toBeInTheDocument()
    expect(api.get).toHaveBeenCalledTimes(2)
  })

  it('un cancelado conserva producto, medidas, fechas, anticipo, origen y responsable', async () => {
    cargar(
      [],
      [
        {
          ...pedidoAdmin({ _id: 'bbb222', estado: 'cancelado', pago: { monto: 20000, medio: 'efectivo' } as PedidoAdmin['pago'] }),
          origen: 'local',
          responsable: 'Sara',
        },
      ],
    )
    const zona = await cerradosEl()
    for (const texto of ['Cancelado', 'En el local', 'Producto: Topper luna', 'Categoría: Toppers de acrílico',
      'Descripción: Descripcion del pedido', 'Dimensión: 22 cm', 'Cantidad: 1', 'Lo hace Sara',
      'Pedido el: domingo, 20 de septiembre', 'Deseada:', 'Acordada: pendiente', 'Entrega: Recoge en el taller',
      'Anticipo: $20.000']) {
      expect(zona).toHaveTextContent(texto)
    }
  })

  it('un cerrado antiguo, sin contacto ni entrega, se pinta sin enlace vacío', async () => {
    cargar([], [antiguo(pedidoAdmin({ _id: 'ccc333', estado: 'entregado' }))])
    const zona = await cerradosEl()
    expect(zona).toHaveTextContent('Entrega: Recoge en el taller')
    expect(within(zona).queryByRole('link')).not.toBeInTheDocument()
  })

  it('lo que se entrega sin recargar pasa a cerrados con su detalle', async () => {
    const listo = { ...pedidoAdmin({ _id: 'ddd444', estado: 'listo_para_entrega' }), total: 50000 }
    vi.mocked(api.patch).mockResolvedValueOnce({ ...listo, estado: 'entregado' })
    cargar([listo])
    await userEvent.click(await screen.findByRole('button', { name: 'Marcar entregado' }))
    await userEvent.click(screen.getByRole('button', { name: 'Pasar a "Entregado"' }))
    expect(await cerradosEl()).toHaveTextContent('Saldo: $50.000')
  })
})

describe('el tablero sigue la hora sin que nadie lo toque', () => {
  // lunes 28 dic 2026, 9:59 a. m. en Bogotá
  const empezarA = (iso = '2026-12-28T14:59:00.000Z') => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    vi.setSystemTime(new Date(iso))
  }
  const pasar = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms))
  const contactadoEn = '2026-12-27T15:00:00.000Z'
  const a10 = () => pedidoAdmin({ _id: 'aaa111', estado: 'en_produccion', contactadoEn, fechaEntrega: '2026-12-28T15:00:00.000Z' })

  it('al vencer la entrega cambian contadores, etiqueta y filtro activo', async () => {
    empezarA()
    cargar([a10()])
    const usuario = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    await usuario.click(await screen.findByRole('button', { name: 'Para hoy (1)' }))
    expect(screen.getByRole('button', { name: 'Atrasados (0)' })).toBeInTheDocument()

    await pasar(120_000)

    expect(screen.getByRole('button', { name: 'Para hoy (0)' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Atrasados (1)' })).toBeInTheDocument()
    expect(screen.queryByRole('article')).not.toBeInTheDocument()
    await usuario.click(screen.getByRole('button', { name: 'Atrasados (1)' }))
    expect(screen.getByRole('article', { name: /TJ-AAA111/ })).toHaveTextContent('Atrasado: hoy')
    expect(api.get).toHaveBeenCalledTimes(2)
  })

  it('entra al filtro "Atrasados" sin interacción y el detalle abierto sigue abierto', async () => {
    empezarA()
    cargar([a10()])
    const detalle = (await screen.findByRole('article', { name: /TJ-AAA111/ })).querySelector('details')!
    detalle.open = true
    await pasar(120_000)
    expect(screen.getByRole('article', { name: /TJ-AAA111/ }).querySelector('details')!.open).toBe(true)
    expect(screen.getByRole('article', { name: /TJ-AAA111/ })).toHaveTextContent('Atrasado: hoy')
  })

  it('al pasar la medianoche de Bogotá lo de mañana pasa a ser de hoy', async () => {
    empezarA('2026-12-29T04:59:00.000Z')
    cargar([pedidoAdmin({ _id: 'aaa111', estado: 'en_produccion', contactadoEn, fechaEntrega: '2026-12-29T21:00:00.000Z' })])
    expect(await screen.findByText('Mañana')).toBeInTheDocument()
    await pasar(120_000)
    expect(screen.getByText('Hoy 4 p. m.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Para hoy (1)' })).toBeInTheDocument()
  })

  it('el plazo de contacto y los días sin novedad vencen solos', async () => {
    empezarA()
    // tres dias sin novedad se cumplen a las 10:00
    cargar([pedidoAdmin({ _id: 'aaa111', estado: 'en_revision', contactadoEn: '2026-12-25T15:00:00.000Z' }),
      pedidoAdmin({ _id: 'bbb222', estado: 'recibido', fechaSolicitud: '2026-12-28T14:59:00.000Z' })])
    await screen.findByRole('button', { name: 'Sin novedad (0)' })
    expect(screen.queryByText('Sin escribirle a tiempo')).not.toBeInTheDocument()
    await pasar(3 * 24 * 3600_000)
    expect(screen.getByRole('button', { name: 'Sin novedad (2)' })).toBeInTheDocument()
    expect(screen.getByText('Sin escribirle a tiempo')).toBeInTheDocument()
  })

  it('una entrega que vence deja "Cambiar fecha" como acción', async () => {
    empezarA()
    cargar([pedidoAdmin({ _id: 'aaa111', estado: 'en_revision', contactadoEn, fechaEntrega: '2026-12-28T15:00:00.000Z' })])
    await screen.findByRole('button', { name: 'Confirmar pedido' })
    await pasar(120_000)
    expect(screen.getByRole('button', { name: 'Cambiar fecha' })).toBeInTheDocument()
  })

  it('al volver a una pestaña oculta se pone al día de inmediato', async () => {
    empezarA()
    const visibilidad = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden')
    cargar([a10()])
    await screen.findByRole('button', { name: 'Atrasados (0)' })
    vi.setSystemTime(new Date('2026-12-28T16:00:00.000Z'))
    visibilidad.mockReturnValue('visible')
    act(() => void document.dispatchEvent(new Event('visibilitychange')))
    expect(screen.getByRole('button', { name: 'Atrasados (1)' })).toBeInTheDocument()
  })

  it('lo escrito en un diálogo abierto y su foco sobreviven al cambio de minuto', async () => {
    empezarA()
    cargar([a10()])
    const usuario = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    const tarjeta = await screen.findByRole('article', { name: /TJ-AAA111/ })
    await usuario.click(within(tarjeta).getByText(/Detalle/))
    await usuario.click(within(tarjeta).getByRole('button', { name: 'Registrar acuerdo' }))
    const total = screen.getByLabelText(/total/i)
    await usuario.type(total, '45000')
    await pasar(120_000)
    expect(screen.getByLabelText(/total/i)).toHaveValue('45000')
    expect(screen.getByLabelText(/total/i)).toHaveFocus()
  })

  it('al desmontar no quedan temporizadores ni escuchas', async () => {
    empezarA()
    const quitar = vi.spyOn(document, 'removeEventListener')
    const limpiar = vi.spyOn(window, 'clearInterval')
    const vista = cargar([a10()])
    await screen.findByRole('article', { name: /TJ-AAA111/ })
    vista.unmount()
    expect(limpiar).toHaveBeenCalled()
    expect(quitar).toHaveBeenCalledWith('visibilitychange', expect.any(Function))
  })
})

describe('el foco no se pierde cuando la tarjeta cambia de sitio', () => {
  const contactadoEn = '2026-12-27T15:00:00.000Z'
  const avanzar = async (boton: string) => {
    await userEvent.click(await screen.findByRole('button', { name: boton }))
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: /^Pasar a/ }))
  }

  it('va a la tarjeta en su etapa nueva', async () => {
    const p = pedidoAdmin({ _id: 'aaa111', estado: 'en_produccion', contactadoEn, fechaEntrega: '2099-10-05T15:00:00.000Z' })
    vi.mocked(api.patch).mockResolvedValueOnce({ ...p, estado: 'listo_para_entrega' })
    cargar([p])
    await avanzar('Marcar listo')
    await waitFor(() => expect(screen.getByRole('article', { name: /TJ-AAA111/ })).toHaveFocus())
  })

  it('si el pedido se cierra, va al encabezado de cerrados', async () => {
    const p = pedidoAdmin({ _id: 'aaa111', estado: 'listo_para_entrega', contactadoEn })
    vi.mocked(api.patch).mockResolvedValueOnce({ ...p, estado: 'entregado' })
    cargar([p])
    await avanzar('Marcar entregado')
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Cerrados' })).toHaveFocus())
  })

  it('si sale del filtro activo, va al encabezado de su etapa nueva', async () => {
    const p = pedidoAdmin({ _id: 'aaa111', estado: 'recibido' })
    vi.mocked(api.post).mockResolvedValueOnce({ ...p, estado: 'en_revision', contactadoEn })
    cargar([p])
    await userEvent.click(await screen.findByRole('button', { name: 'Sin contactar (1)' }))
    await userEvent.click(screen.getByRole('button', { name: 'Ya le escribí' }))
    await waitFor(() => expect(screen.getByRole('heading', { name: /Por responder/ })).toHaveFocus())
  })
})
