import { useId, useState, type FormEvent } from 'react'
import { api } from '../../lib/api'
import type { MedioPago, MetodoEntrega, PedidoAdmin } from '../../types'
import { ETIQUETAS_MEDIO_PAGO, MEDIOS_PAGO } from '../../types'
import { codigoPedido, fechaConHora } from '../../lib/pedido'
import { ultimaFechaPermitida } from '../../lib/fechaDeseada'
import { leerPesos, MONTO_MAXIMO } from '../../lib/precioAdmin'
import { isoDesdePartes, mensajeDeError, partesBogota } from '../../lib/pedidoAdmin'
import { ANTICIPO_PORCENTAJE } from '../../lib/politicas'
import { esDiaConServicio, horaEnPalabras, horasParaAcordar } from '../../lib/horario'
import { Button } from '../ui/Button'
import { Casilla } from '../ui/Casilla'
import { Dialog } from '../ui/Dialog'
import { Input } from '../ui/Input'
import { Select } from '../ui/Select'
import { useSnackbar } from '../ui/Snackbar'

/**
 * Diálogo del panel de Taller para asentar lo que se acordó por fuera con el cliente: fecha y hora, entrega
 * y anticipo. La plataforma es el registro canónico; WhatsApp es solo la conversación. Una fecha en día sin
 * servicio se avisa pero no se bloquea: la promete el taller y una entrega excepcional es real.
 * @prop pedido - Pedido a editar, o null con el diálogo cerrado.
 * @prop onCerrar - Cierra el diálogo.
 * @prop onGuardado - Recibe el pedido actualizado que devolvió el server.
 */
export function AcuerdoDialog({
  pedido,
  onCerrar,
  onGuardado,
}: {
  pedido: PedidoAdmin | null
  onCerrar: () => void
  onGuardado: (p: PedidoAdmin) => void
}) {
  return (
    <Dialog
      abierto={pedido !== null}
      titulo={pedido ? `Acuerdo de ${codigoPedido(pedido)}` : 'Acuerdo'}
      onCerrar={onCerrar}
    >
      {pedido && <FormularioAcuerdo key={pedido._id} pedido={pedido} onCerrar={onCerrar} onGuardado={onGuardado} />}
    </Dialog>
  )
}

function FormularioAcuerdo({
  pedido,
  onCerrar,
  onGuardado,
}: {
  pedido: PedidoAdmin
  onCerrar: () => void
  onGuardado: (p: PedidoAdmin) => void
}) {
  const partes = pedido.fechaEntrega ? partesBogota(pedido.fechaEntrega) : { fecha: '', hora: '' }
  // un dia anotado sin hora viene guardado al final del dia: esa hora no se muestra ni se reenvia
  const acordada = pedido.fechaSinHora ? { fecha: partes.fecha, hora: '' } : partes
  const [fecha, setFecha] = useState(acordada.fecha)
  const [hora, setHora] = useState(acordada.hora)
  const [metodo, setMetodo] = useState<MetodoEntrega>(pedido.entrega.metodo)
  const [detalle, setDetalle] = useState(pedido.entrega.detalle)
  const [monto, setMonto] = useState(pedido.pago ? String(pedido.pago.monto) : '')
  const [medio, setMedio] = useState<MedioPago>(pedido.pago?.medio ?? 'nequi')
  const [total, setTotal] = useState(pedido.total ? String(pedido.total) : '')
  const [cuentaAbierta, setCuentaAbierta] = useState(Boolean(pedido.cuentaAbierta))
  // lo que el server tiene guardado, no lo que habia al abrir; null = no se sabe (la peticion fallo y pudo aplicarse)
  const [cuentaGuardada, setCuentaGuardada] = useState<boolean | null>(Boolean(pedido.cuentaAbierta))
  const [avisoParcial, setAvisoParcial] = useState('')
  const [errores, setErrores] = useState<{ fecha?: string; monto?: string; total?: string }>({})
  const [guardando, setGuardando] = useState(false)
  const { avisar } = useSnackbar()

  // las horas son las del dia elegido; en un dia sin servicio, las de un dia ordinario (la excepcion la promete el taller)
  const opcionesHora = horasParaAcordar(fecha).map((h) => ({
    valor: `${String(h).padStart(2, '0')}:00`,
    texto: horaEnPalabras(h),
  }))
  // una hora que ya estaba (dato anterior, o elegida antes de cambiar el dia) y no esta en la lista del dia se
  // agrega marcada: sin ella el select mostraria "Sin hora" y el guardado mandaria la hora oculta
  if (hora && !opcionesHora.some((o) => o.valor === hora)) {
    opcionesHora.push({ valor: hora, texto: `${horaEnPalabras(Number(hora.slice(0, 2)))} (fuera del horario de ese día)` })
    opcionesHora.sort((a, b) => a.valor.localeCompare(b.valor))
  }
  const sinServicio = Boolean(fecha) && !esDiaConServicio(fecha)
  const avisoId = useId()

  async function guardar(e: FormEvent) {
    e.preventDefault()
    const nuevos: typeof errores = {}
    const sigueSinHora = Boolean(pedido.fechaSinHora) && fecha === acordada.fecha && !hora
    if (Boolean(fecha) !== Boolean(hora) && !sigueSinHora) nuevos.fecha = 'Completa fecha y hora, o deja las dos vacías.'
    // solo se revisa y se envia una fecha distinta: un pedido ya vencido tiene que seguir editable
    const cambioFecha = fecha !== acordada.fecha || hora !== acordada.hora
    if (cambioFecha && fecha && hora) {
      if (new Date(isoDesdePartes(fecha, hora)) < new Date()) nuevos.fecha = 'Esa fecha y hora ya pasaron.'
      else if (fecha > ultimaFechaPermitida(new Date())) nuevos.fecha = 'La fecha acordada no puede pasar de un año.'
    }
    const montoNuevo = monto.trim() ? leerPesos(monto) : null
    if (monto.trim() && montoNuevo === null) {
      nuevos.monto = 'Escribe el anticipo en pesos, sin decimales: un monto entero mayor a 0. Por ejemplo, 45.000.'
    } else if (montoNuevo !== null && montoNuevo > MONTO_MAXIMO) {
      nuevos.monto = 'El anticipo admite hasta $100.000.000. Revisa que no sobren ceros.'
    }
    const totalNuevo = total.trim() ? leerPesos(total) : null
    if (total.trim() && totalNuevo === null) {
      nuevos.total = 'Escribe el precio en pesos, sin decimales: un monto entero mayor a 0. Por ejemplo, 90.000.'
    } else if (totalNuevo !== null && totalNuevo > MONTO_MAXIMO) {
      nuevos.total = 'El precio admite hasta $100.000.000. Revisa que no sobren ceros.'
    } else if (totalNuevo !== null && montoNuevo !== null && montoNuevo > totalNuevo) {
      nuevos.monto = 'El anticipo no puede ser mayor que el precio total.'
    }
    setErrores(nuevos)
    if (Object.keys(nuevos).length > 0) return

    // solo viaja lo que cambio: una pestaña desactualizada no devuelve lo que otra ya guardo
    const cuerpo: Record<string, unknown> = {}
    if (metodo !== pedido.entrega.metodo || detalle.trim() !== pedido.entrega.detalle.trim()) {
      cuerpo.entrega = { metodo, detalle: metodo === 'domicilio' ? detalle.trim() : '' }
    }
    if (cambioFecha && fecha && hora) cuerpo.fechaEntrega = isoDesdePartes(fecha, hora)
    else if (!fecha && !hora && pedido.fechaEntrega) cuerpo.fechaEntrega = null
    // solo se registra un anticipo nuevo o distinto: reenviar el mismo moveria su fecha de registro
    if (montoNuevo !== null && (montoNuevo !== pedido.pago?.monto || medio !== pedido.pago?.medio)) {
      cuerpo.pago = { monto: montoNuevo, medio }
    } else if (!monto.trim() && pedido.pago) {
      cuerpo.pago = null
      cuerpo.pagoAnterior = { monto: pedido.pago.monto, medio: pedido.pago.medio }
    }
    if (totalNuevo !== (pedido.total ?? null)) cuerpo.total = totalNuevo
    const cambioCuenta = cuentaAbierta !== cuentaGuardada
    if (Object.keys(cuerpo).length === 0 && !cambioCuenta) {
      onCerrar()
      return
    }

    setGuardando(true)
    setAvisoParcial('')
    let marcaGuardada: boolean | null = null
    try {
      // la marca va primero y se pinta aunque despues falle el acuerdo: ya quedo guardada
      if (cambioCuenta) {
        setCuentaGuardada(null)
        onGuardado(await api.patch<PedidoAdmin>(`/pedidos/${pedido._id}/cuenta-abierta`, { activa: cuentaAbierta }))
        setCuentaGuardada(cuentaAbierta)
        marcaGuardada = cuentaAbierta
      }
      if (Object.keys(cuerpo).length > 0) {
        onGuardado(await api.patch<PedidoAdmin>(`/pedidos/${pedido._id}/acuerdo`, cuerpo))
      }
      avisar(`Acuerdo de ${codigoPedido(pedido)} guardado.`)
      onCerrar()
    } catch (err) {
      const motivo = mensajeDeError(err, 'No pudimos guardar el acuerdo. Prueba de nuevo.')
      if (marcaGuardada === null) avisar(motivo, { tono: 'error' })
      else {
        const parcial = `La cuenta abierta quedó ${marcaGuardada ? 'activada' : 'desactivada'}, pero el acuerdo no.`
        setAvisoParcial(parcial)
        avisar(`${parcial} ${motivo}`, { tono: 'error' })
      }
    } finally {
      setGuardando(false)
    }
  }

  return (
    <form onSubmit={guardar} noValidate className="flex flex-col gap-4">
      <p className="text-sm text-texto-secundario">
        {pedido.origen && pedido.origen !== 'web'
          ? `Anotado en el taller: ${pedido.descripcion}`
          : pedido.fechaDeseada
            ? `El cliente pidió: ${fechaConHora(pedido.fechaDeseada)}.`
            : 'El cliente no indicó fecha.'}
      </p>

      <div className="grid grid-cols-2 gap-3">
        <Input
          label="Fecha acordada"
          type="date"
          value={fecha}
          onChange={(e) => setFecha(e.target.value)}
          error={errores.fecha}
          aria-describedby={sinServicio ? avisoId : undefined}
        />
        <Select label="Hora acordada" value={hora} onChange={(e) => setHora(e.target.value)}>
          <option value="">Sin hora</option>
          {opcionesHora.map((o) => (
            <option key={o.valor} value={o.valor}>
              {o.texto}
            </option>
          ))}
        </Select>
      </div>
      {sinServicio && (
        <p id={avisoId} role="status" className="text-xs text-aviso-texto">
          Ese día no hay servicio según el horario del taller. Puedes registrarlo igual si lo acordaron así.
        </p>
      )}

      <Select label="Entrega" value={metodo} onChange={(e) => setMetodo(e.target.value as MetodoEntrega)}>
        <option value="recoger">Recoge en el taller</option>
        <option value="domicilio">Domicilio</option>
      </Select>
      {metodo === 'domicilio' && (
        <Input label="Dirección de entrega" maxLength={200} value={detalle} onChange={(e) => setDetalle(e.target.value)} />
      )}

      <Input
        label="Precio total del pedido"
        inputMode="numeric"
        value={total}
        onChange={(e) => setTotal(e.target.value)}
        error={errores.total}
        className="tabular-nums"
      />

      <div className="grid grid-cols-2 gap-3">
        <Input
          label="Anticipo recibido"
          inputMode="numeric"
          hint={`Lo habitual es el ${ANTICIPO_PORCENTAJE}% del valor acordado.`}
          value={monto}
          onChange={(e) => setMonto(e.target.value)}
          error={errores.monto}
          className="tabular-nums"
        />
        <Select label="Medio del anticipo" value={medio} onChange={(e) => setMedio(e.target.value as MedioPago)}>
          {MEDIOS_PAGO.map((m) => (
            <option key={m} value={m}>
              {ETIQUETAS_MEDIO_PAGO[m]}
            </option>
          ))}
        </Select>
      </div>

      <Casilla
        etiqueta="Cliente de cuenta abierta: paga después. Sus pedidos pueden producirse sin anticipo."
        checked={cuentaAbierta}
        onChange={(e) => setCuentaAbierta(e.target.checked)}
      />

      {avisoParcial && <p className="text-sm text-aviso-texto">{avisoParcial}</p>}

      <div className="flex justify-end gap-2">
        <Button type="button" variante="fantasma" disabled={guardando} onClick={onCerrar}>
          Cancelar
        </Button>
        <Button type="submit" cargando={guardando}>
          Guardar acuerdo
        </Button>
      </div>
    </form>
  )
}
