import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { AcuerdoDialog } from './AcuerdoDialog'
import { SnackbarProvider } from '../ui/Snackbar'
import { api, ErrorApi } from '../../lib/api'
import { pedidoAdmin } from '../../test/pedidos'
import type { PedidoAdmin } from '../../types'

// ErrorApi real: el dialogo distingue el 409 (texto pensado para leerse) de cualquier otro fallo
vi.mock('../../lib/api', async (original) => {
  const real = await original<typeof import('../../lib/api')>()
  return { ...real, api: { patch: vi.fn() } }
})
const patchMock = vi.mocked(api.patch)

// reloj fijo (solo la fecha) para que las fechas acordadas de estas pruebas sigan siendo futuras
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-09-28T12:00:00-05:00'))
})
afterEach(() => {
  vi.useRealTimers()
  vi.clearAllMocks()
})

function renderizar(p: PedidoAdmin) {
  const onGuardado = vi.fn()
  const onCerrar = vi.fn()
  render(
    <SnackbarProvider>
      <AcuerdoDialog pedido={p} onCerrar={onCerrar} onGuardado={onGuardado} />
    </SnackbarProvider>,
  )
  return { onGuardado, onCerrar }
}

const guardar = () => userEvent.click(screen.getByRole('button', { name: 'Guardar acuerdo' }))

describe('AcuerdoDialog', () => {
  it('muestra lo que pidio el cliente como referencia y no lo da por acordado', () => {
    renderizar(pedidoAdmin({ _id: 'abc123', fechaDeseada: '2026-12-12T22:00:00.000Z' }))

    expect(screen.getByRole('dialog', { name: 'Acuerdo de TJ-ABC123' })).toBeInTheDocument()
    expect(screen.getByText(/el cliente pidió: .*12 de diciembre/i)).toBeInTheDocument()
    expect(screen.getByLabelText('Fecha acordada')).toHaveValue('')
  })

  it('guarda fecha con hora, entrega y anticipo, y avisa', async () => {
    const actualizado = pedidoAdmin({ _id: 'abc123', estado: 'en_revision' })
    patchMock.mockResolvedValueOnce(actualizado)
    const { onGuardado, onCerrar } = renderizar(pedidoAdmin({ _id: 'abc123' }))

    fireEvent.change(screen.getByLabelText('Fecha acordada'), { target: { value: '2026-12-14' } })
    await userEvent.selectOptions(screen.getByLabelText('Hora acordada'), '10:00')
    await userEvent.type(screen.getByLabelText('Anticipo recibido'), '50000')
    await userEvent.selectOptions(screen.getByLabelText('Medio del anticipo'), 'bancolombia')
    await guardar()

    await waitFor(() => expect(onGuardado).toHaveBeenCalledWith(actualizado))
    expect(patchMock).toHaveBeenCalledWith('/pedidos/abc123/acuerdo', {
      fechaEntrega: '2026-12-14T15:00:00.000Z',
      pago: { monto: 50000, medio: 'bancolombia' },
    })
    expect(onCerrar).toHaveBeenCalled()
    expect(await screen.findByText(/acuerdo de tj-abc123 guardado/i)).toBeInTheDocument()
  })

  it('fecha sin hora explica que falta y no envia', async () => {
    renderizar(pedidoAdmin({}))

    fireEvent.change(screen.getByLabelText('Fecha acordada'), { target: { value: '2026-12-14' } })
    await guardar()

    expect(screen.getByLabelText('Fecha acordada')).toHaveAccessibleDescription(/completa fecha y hora/i)
    expect(patchMock).not.toHaveBeenCalled()
  })

  it('un anticipo que no es un monto entero positivo no se envia', async () => {
    renderizar(pedidoAdmin({}))

    await userEvent.type(screen.getByLabelText('Anticipo recibido'), '-5')
    await guardar()

    expect(screen.getByLabelText('Anticipo recibido')).toHaveAccessibleDescription(/monto entero mayor a 0/i)
    expect(patchMock).not.toHaveBeenCalled()
  })

  it.each(['@', '45,5', '0'])('un anticipo "%s" se avisa en vez de descartarse', async (texto) => {
    renderizar(pedidoAdmin({}))

    await userEvent.type(screen.getByLabelText('Anticipo recibido'), texto)
    await guardar()

    expect(screen.getByLabelText('Anticipo recibido')).toHaveAccessibleDescription(/monto entero mayor a 0/i)
    expect(patchMock).not.toHaveBeenCalled()
  })

  it('lee el punto del anticipo como separador de miles', async () => {
    patchMock.mockResolvedValueOnce(pedidoAdmin({}))
    renderizar(pedidoAdmin({}))

    await userEvent.type(screen.getByLabelText('Anticipo recibido'), '45.000')
    await guardar()

    await waitFor(() => expect(patchMock).toHaveBeenCalled())
    expect(patchMock.mock.calls[0][1]).toMatchObject({ pago: { monto: 45000 } })
  })

  it.each([
    ['2026-09-27', /ya pasaron/],
    ['2027-10-05', /de un año/],
  ])('no envia una fecha acordada nueva fuera de rango: %s', async (fecha, mensaje) => {
    renderizar(pedidoAdmin({}))

    fireEvent.change(screen.getByLabelText('Fecha acordada'), { target: { value: fecha } })
    await userEvent.selectOptions(screen.getByLabelText('Hora acordada'), '10:00')
    await guardar()

    expect(screen.getByLabelText('Fecha acordada')).toHaveAccessibleDescription(mensaje)
    expect(patchMock).not.toHaveBeenCalled()
  })

  it('un pedido vencido se puede editar: la fecha que no cambia no se reenvia', async () => {
    patchMock.mockResolvedValueOnce(pedidoAdmin({}))
    renderizar(pedidoAdmin({ fechaEntrega: '2026-09-21T15:00:00.000Z' }))

    await userEvent.type(screen.getByLabelText('Anticipo recibido'), '50000')
    await guardar()

    await waitFor(() => expect(patchMock).toHaveBeenCalled())
    expect(patchMock.mock.calls[0][1]).not.toHaveProperty('fechaEntrega')
  })

  it('limita la direccion a 200 caracteres, lo que acepta el servidor', async () => {
    renderizar(pedidoAdmin({ entrega: { metodo: 'domicilio', detalle: 'Cra 5' } }))
    expect(screen.getByLabelText('Dirección de entrega')).toHaveAttribute('maxlength', '200')
  })

  it('no vuelve a registrar el anticipo si no cambio, para no mover su fecha', async () => {
    patchMock.mockResolvedValueOnce(pedidoAdmin({}))
    renderizar(
      pedidoAdmin({
        entrega: { metodo: 'domicilio', detalle: 'Cra 5' },
        pago: { monto: 50000, medio: 'nequi', registradoEn: '2026-09-29T15:00:00.000Z' },
      }),
    )

    await userEvent.type(screen.getByLabelText('Dirección de entrega'), ' # 2')
    await guardar()

    await waitFor(() => expect(patchMock).toHaveBeenCalled())
    expect(patchMock.mock.calls[0][1]).toEqual({ entrega: { metodo: 'domicilio', detalle: 'Cra 5 # 2' } })
  })

  it('sin cambios cierra sin llamar al server: una pestaña vieja no pisa nada', async () => {
    const { onCerrar } = renderizar(pedidoAdmin({ entrega: { metodo: 'domicilio', detalle: 'Cra 5' } }))

    await guardar()

    expect(patchMock).not.toHaveBeenCalled()
    expect(onCerrar).toHaveBeenCalled()
  })

  it('vaciar el anticipo lo quita', async () => {
    patchMock.mockResolvedValueOnce(pedidoAdmin({}))
    renderizar(pedidoAdmin({ pago: { monto: 50000, medio: 'nequi', registradoEn: '2026-09-29T15:00:00.000Z' } }))

    await userEvent.clear(screen.getByLabelText('Anticipo recibido'))
    await guardar()

    await waitFor(() => expect(patchMock).toHaveBeenCalled())
    expect(patchMock.mock.calls[0][1]).toEqual({ pago: null, pagoAnterior: { monto: 50000, medio: 'nequi' } })
  })

  it('si el server rechaza, avisa con el motivo y deja el dialogo abierto', async () => {
    patchMock.mockRejectedValueOnce(new ErrorApi('Este pedido ya está cerrado y no admite cambios', 409))
    const { onCerrar } = renderizar(pedidoAdmin({}))

    await userEvent.type(screen.getByLabelText('Anticipo recibido'), '1000')
    await guardar()

    expect(await screen.findByText(/ya está cerrado y no admite cambios/i)).toBeInTheDocument()
    expect(onCerrar).not.toHaveBeenCalled()
  })

  it('un fallo que no es un rechazo del taller no muestra el texto crudo', async () => {
    patchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'))
    const { onCerrar } = renderizar(pedidoAdmin({}))

    await userEvent.type(screen.getByLabelText('Anticipo recibido'), '1000')
    await guardar()

    expect(await screen.findByText('No pudimos guardar el acuerdo. Prueba de nuevo.')).toBeInTheDocument()
    expect(screen.queryByText(/failed to fetch/i)).not.toBeInTheDocument()
    expect(onCerrar).not.toHaveBeenCalled()
  })

  // el select tiene que mostrar exactamente la hora que se va a guardar, aunque no este en la lista del dia
  describe('precio total y cuenta abierta', () => {
    it('guarda el precio y marca al cliente, cada cosa por su ruta', async () => {
      patchMock.mockResolvedValue(pedidoAdmin({}))
      const pedido = pedidoAdmin({})
      renderizar(pedido)

      await userEvent.type(screen.getByLabelText('Precio total del pedido'), '90.000')
      await userEvent.click(screen.getByRole('checkbox', { name: /cuenta abierta/i }))
      await guardar()

      await waitFor(() => expect(patchMock).toHaveBeenCalledTimes(2))
      expect(patchMock.mock.calls[0]).toEqual([`/pedidos/${pedido._id}/cuenta-abierta`, { activa: true }])
      expect(patchMock.mock.calls[1]).toEqual([`/pedidos/${pedido._id}/acuerdo`, { total: 90000 }])
    })

    it('no deja un anticipo mayor que el precio', async () => {
      renderizar(pedidoAdmin({}))

      await userEvent.type(screen.getByLabelText('Precio total del pedido'), '40.000')
      await userEvent.type(screen.getByLabelText('Anticipo recibido'), '45.000')
      await guardar()

      expect(screen.getByText('El anticipo no puede ser mayor que el precio total.')).toBeInTheDocument()
      expect(patchMock).not.toHaveBeenCalled()
    })
  })

  describe('guardado parcial de la cuenta abierta', () => {
    const casilla = () => screen.getByRole('checkbox', { name: /cuenta abierta/i })
    const caida = () => new TypeError('Failed to fetch')
    const rutas = () => patchMock.mock.calls.map(([ruta, cuerpo]) => [ruta.split('/').pop(), cuerpo])

    // marca (o desmarca) la casilla, escribe un precio y hace fallar el acuerdo despues de guardar la marca
    async function fallarElAcuerdo(cuentaAbierta = false) {
      const base = { ...pedidoAdmin({}), cuentaAbierta }
      patchMock.mockResolvedValueOnce({ ...base, cuentaAbierta: !cuentaAbierta }).mockRejectedValueOnce(caida())
      const fns = renderizar(base)
      await userEvent.click(casilla())
      await userEvent.type(screen.getByLabelText('Precio total del pedido'), '90000')
      await guardar()
      await waitFor(() => expect(patchMock).toHaveBeenCalledTimes(2))
      return { base, ...fns }
    }

    it.each([
      [false, 'activada'],
      [true, 'desactivada'],
    ])('si falla el acuerdo (antes %s) dice que la cuenta quedo %s y conserva lo escrito', async (antes, palabra) => {
      const { onCerrar } = await fallarElAcuerdo(antes)

      const avisos = await screen.findAllByText(new RegExp(`cuenta abierta quedó ${palabra}, pero el acuerdo no`, 'i'))
      expect(avisos.length).toBeGreaterThan(0)
      expect(screen.getByLabelText('Precio total del pedido')).toHaveValue('90000')
      expect(onCerrar).not.toHaveBeenCalled()
    })

    it('reintentar sin tocar la casilla no repite la marca y cierra', async () => {
      const { base, onCerrar } = await fallarElAcuerdo()
      patchMock.mockResolvedValueOnce({ ...base, cuentaAbierta: true, total: 90000 })
      await guardar()

      await waitFor(() => expect(onCerrar).toHaveBeenCalled())
      expect(rutas().slice(2)).toEqual([['acuerdo', { total: 90000 }]])
    })

    it('si se revierte la casilla antes de reintentar, la corrige en el servidor', async () => {
      const { base, onCerrar, onGuardado } = await fallarElAcuerdo()
      patchMock.mockResolvedValueOnce(base).mockResolvedValueOnce({ ...base, total: 90000 })
      await userEvent.click(casilla())
      await guardar()

      await waitFor(() => expect(onCerrar).toHaveBeenCalled())
      expect(rutas().slice(2)).toEqual([
        ['cuenta-abierta', { activa: false }],
        ['acuerdo', { total: 90000 }],
      ])
      expect(onGuardado).toHaveBeenLastCalledWith(expect.objectContaining({ cuentaAbierta: false }))
    })

    it('si la marca falla no sigue con el acuerdo, y como no se sabe si quedo, la vuelve a enviar', async () => {
      const base = pedidoAdmin({})
      patchMock.mockRejectedValueOnce(caida())
      const { onCerrar } = renderizar(base)
      await userEvent.click(casilla())
      await userEvent.type(screen.getByLabelText('Precio total del pedido'), '90000')
      await guardar()
      await waitFor(() => expect(patchMock).toHaveBeenCalledTimes(1))
      expect(onCerrar).not.toHaveBeenCalled()

      // la respuesta pudo perderse con el cambio ya aplicado: al desmarcar hay que decirlo
      patchMock.mockResolvedValueOnce(base).mockResolvedValueOnce(base)
      await userEvent.click(casilla())
      await guardar()

      await waitFor(() => expect(onCerrar).toHaveBeenCalled())
      expect(rutas().slice(1)).toEqual([
        ['cuenta-abierta', { activa: false }],
        ['acuerdo', { total: 90000 }],
      ])
    })
  })

  describe('hora fuera de la lista del dia', () => {
    const horaElegida = () =>
      (screen.getByLabelText('Hora acordada') as HTMLSelectElement).selectedOptions[0]?.textContent ?? ''

    it('una entrega guardada a las 6 p. m. (lista anterior) se muestra tal cual, no como "Sin hora"', () => {
      // lunes 14 de diciembre de 2026, 18:00 en Bogota
      renderizar(pedidoAdmin({ fechaEntrega: '2026-12-14T23:00:00.000Z' }))

      expect(screen.getByLabelText('Hora acordada')).toHaveValue('18:00')
      expect(horaElegida()).toMatch(/^6:00 p\. m\./)
    })

    it('al pasar de un dia entre semana a un sabado conserva las 5 p. m. y guarda esa misma hora', async () => {
      patchMock.mockResolvedValueOnce(pedidoAdmin({}))
      renderizar(pedidoAdmin({ _id: 'abc123' }))

      fireEvent.change(screen.getByLabelText('Fecha acordada'), { target: { value: '2026-10-02' } })
      await userEvent.selectOptions(screen.getByLabelText('Hora acordada'), '17:00')
      fireEvent.change(screen.getByLabelText('Fecha acordada'), { target: { value: '2026-10-03' } })

      expect(screen.getByLabelText('Hora acordada')).toHaveValue('17:00')
      expect(horaElegida()).toMatch(/^5:00 p\. m\./)
      expect(horaElegida()).toMatch(/fuera del horario/)

      await guardar()
      await waitFor(() => expect(patchMock).toHaveBeenCalled())
      expect(patchMock.mock.calls[0][1]).toMatchObject({
        fechaEntrega: new Date('2026-10-03T17:00:00-05:00').toISOString(),
      })
    })
  })

  describe('dia sin servicio', () => {
    it('avisa que ese dia no hay servicio y no bloquea el guardado', async () => {
      patchMock.mockResolvedValueOnce(pedidoAdmin({}))
      // domingo 4 de octubre de 2026
      renderizar(pedidoAdmin({ estado: 'en_revision', contactadoEn: '2026-09-28T10:00:00-05:00' }))
      fireEvent.change(screen.getByLabelText('Fecha acordada'), { target: { value: '2026-10-04' } })

      expect(screen.getByText(/ese día no hay servicio según el horario del taller/i)).toBeInTheDocument()

      await userEvent.selectOptions(screen.getByLabelText('Hora acordada'), '10:00')
      await guardar()

      expect(patchMock).toHaveBeenCalledWith(
        expect.stringContaining('/acuerdo'),
        expect.objectContaining({ fechaEntrega: new Date('2026-10-04T10:00:00-05:00').toISOString() }),
      )
    })

    it('en un dia sin servicio ofrece las horas de un dia ordinario', () => {
      renderizar(pedidoAdmin({ estado: 'en_revision' }))
      fireEvent.change(screen.getByLabelText('Fecha acordada'), { target: { value: '2026-10-04' } })

      const horas = Array.from(screen.getByLabelText('Hora acordada').querySelectorAll('option')).map((o) => o.textContent)
      expect(horas).toContain('8:00 a. m.')
      expect(horas).toContain('5:00 p. m.')
    })

    it('el aviso describe el campo de fecha solo mientras se muestra', () => {
      renderizar(pedidoAdmin({ estado: 'en_revision' }))
      const campoFecha = screen.getByLabelText('Fecha acordada')
      expect(campoFecha).not.toHaveAccessibleDescription(/no hay servicio/i)

      fireEvent.change(campoFecha, { target: { value: '2026-10-04' } })
      expect(campoFecha).toHaveAccessibleDescription(/ese día no hay servicio según el horario del taller/i)

      fireEvent.change(campoFecha, { target: { value: '2026-10-05' } })
      expect(campoFecha).not.toHaveAccessibleDescription(/no hay servicio/i)
    })

    it('no muestra el aviso en un dia con servicio y el sabado termina a las 3 p. m.', () => {
      renderizar(pedidoAdmin({ estado: 'en_revision' }))
      fireEvent.change(screen.getByLabelText('Fecha acordada'), { target: { value: '2026-10-03' } })

      expect(screen.queryByText(/no hay servicio/i)).not.toBeInTheDocument()
      const horas = Array.from(screen.getByLabelText('Hora acordada').querySelectorAll('option')).map((o) => o.textContent)
      expect(horas[horas.length - 1]).toBe('3:00 p. m.')
    })
  })
})
