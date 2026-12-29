import { useEffect, useId, useRef, useState, type FormEvent, type KeyboardEvent, type ReactNode, type RefObject } from 'react'
import { Plus, X } from 'lucide-react'
import { api } from '../../lib/api'
import {
  ANOTACION_VACIA,
  anotacionDe,
  contactoDe,
  cuerpoDeAnotacion,
  destinoDeAnotacion,
  diasParaElegir,
  escribieronUnNumero,
  faltantesDeAnotacion,
  hoyEnBogota,
  mensajeDeConfirmacion,
  type Anotacion,
  type CampoAnotacion,
  type ContextoTaller,
} from '../../lib/anotacion'
import { esDiaConServicio } from '../../lib/horario'
import { fechaDeEntrega, normalizarPedido } from '../../lib/pedido'
import { mensajeDeError } from '../../lib/pedidoAdmin'
import { enlaceWhatsAppA } from '../../lib/whatsapp'
import { ultimaFechaPermitida } from '../../lib/fechaDeseada'
import { ETIQUETAS_ESTADO, ETIQUETAS_MEDIO_PAGO, ETIQUETAS_ORIGEN, MEDIOS_PAGO, type MedioPago, type PedidoAdmin } from '../../types'
import { Button } from '../ui/Button'
import { Dialog } from '../ui/Dialog'
import { Input } from '../ui/Input'
import { Select } from '../ui/Select'
import { Textarea } from '../ui/Textarea'

const SIN_CONTEXTO: ContextoTaller = { clientes: [], responsables: [] }
const ERROR_GUARDAR = 'No pudimos guardar. Lo que escribiste sigue aquí: prueba de nuevo.'
const SUGERENCIAS_MAXIMAS = 4

function Chip({ activo, children, ...props }: { activo: boolean; children: ReactNode; onClick: () => void; disabled?: boolean }) {
  return (
    <button
      type="button"
      aria-pressed={activo}
      {...props}
      className={[
        'inline-flex min-h-boton min-w-16 flex-col items-center justify-center rounded-boton border px-3 text-sm leading-tight',
        'outline-none focus-visible:shadow-foco disabled:cursor-not-allowed disabled:bg-superficie-hundida disabled:text-texto-secundario',
        activo ? 'border-borde-fuerte bg-superficie-calida font-medium' : 'border-borde-defecto bg-superficie-base',
      ].join(' ')}
    >
      {children}
    </button>
  )
}

/**
 * «Anotar pedido»: el taller registra en segundos lo que llego por chat o al mostrador. Pide quien, que y para
 * cuando; el estado se deduce. Lo escrito se conserva si se cierra el panel, y tras guardar ofrece confirmar al
 * cliente por WhatsApp o corregir.
 * @prop onGuardado - Recibe el pedido creado o corregido.
 * @prop onFallo - Recibe el error de un envio rechazado, para que la pagina refresque o se limpie.
 * @prop corregir - Pedido del taller a corregir; abre el panel con sus datos.
 * @prop onTerminarCorreccion - Se llama al cerrar o guardar esa correccion.
 */
export function AnotarPedido({
  onGuardado,
  onFallo,
  corregir = null,
  onTerminarCorreccion,
}: {
  onGuardado: (p: PedidoAdmin) => void
  onFallo?: (err: unknown) => void
  corregir?: PedidoAdmin | null
  onTerminarCorreccion?: () => void
}) {
  const [abierto, setAbierto] = useState(false)
  const [borrador, setBorrador] = useState<Anotacion>(ANOTACION_VACIA)
  // identifica este pedido ante el servidor: un doble Enter o un reintento no crean otro
  const [clave, setClave] = useState(() => crypto.randomUUID())
  const [guardado, setGuardado] = useState<PedidoAdmin | null>(null)
  // correccion pedida desde el aviso de "Anotado", sin pasar por la pagina
  const [propia, setPropia] = useState<PedidoAdmin | null>(null)
  const editando = corregir ?? propia

  function cerrarCorreccion() {
    setPropia(null)
    onTerminarCorreccion?.()
  }

  function alGuardar(p: PedidoAdmin) {
    const pedido = normalizarPedido(p)
    onGuardado(pedido)
    setGuardado(pedido)
    if (editando) return cerrarCorreccion()
    setAbierto(false)
    setBorrador(ANOTACION_VACIA)
    setClave(crypto.randomUUID())
  }

  // sin caja propia: el boton queda en la fila del titulo de la pagina y el aviso baja a la suya
  return (
    <div className="contents">
      <Button onClick={() => setAbierto(true)}>
        <Plus aria-hidden="true" size={18} />
        Anotar pedido
      </Button>

      {guardado && (
        <div className="w-full">
        <div
          role="status"
          className="flex w-full max-w-2xl flex-wrap items-center gap-x-4 gap-y-1 rounded-tarjeta border border-borde-sutil bg-superficie-calida px-4 py-2"
        >
          <p className="min-w-0 basis-full text-sm [overflow-wrap:anywhere] sm:flex-1 sm:basis-0">
            Anotado: {guardado.contacto.nombre},{' '}
            {guardado.fechaEntrega ? `para el ${fechaDeEntrega(guardado)}` : 'sin fecha todavía'}. Quedó «
            {ETIQUETAS_ESTADO[guardado.estado]}».
          </p>
          <a
            href={enlaceWhatsAppA(guardado.contacto.telefono, mensajeDeConfirmacion(guardado))}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-boton items-center rounded-boton text-sm font-medium underline underline-offset-4 outline-none focus-visible:shadow-foco"
          >
            Confirmar por WhatsApp
          </a>
          <Button variante="fantasma" tamano="sm" onClick={() => setPropia(guardado)}>
            Corregir
          </Button>
          <Button variante="fantasma" tamano="sm" aria-label="Cerrar aviso" onClick={() => setGuardado(null)}>
            <X aria-hidden="true" size={16} />
          </Button>
        </div>
        </div>
      )}

      {editando ? (
        <Correccion key={editando._id} pedido={editando} onCerrar={cerrarCorreccion} onGuardado={alGuardar} onFallo={onFallo} />
      ) : (
        <Panel
          abierto={abierto}
          titulo="Anotar pedido"
          textoGuardar="Anotar pedido"
          valores={borrador}
          onCambiar={setBorrador}
          onCerrar={() => setAbierto(false)}
          enviar={(a) => api.post<PedidoAdmin>('/pedidos/taller', { ...cuerpoDeAnotacion(a), clave })}
          onGuardado={alGuardar}
          onFallo={onFallo}
        />
      )}
    </div>
  )
}

function Correccion({
  pedido,
  onCerrar,
  onGuardado,
  onFallo,
}: {
  pedido: PedidoAdmin
  onCerrar: () => void
  onGuardado: (p: PedidoAdmin) => void
  onFallo?: (err: unknown) => void
}) {
  const [valores, setValores] = useState(() => anotacionDe(pedido, hoyEnBogota()))
  return (
    <Panel
      abierto
      titulo="Corregir pedido"
      textoGuardar="Guardar corrección"
      // una entrega ya vencida se puede seguir corrigiendo mientras no se cambie el dia
      fechaPrevia={anotacionDe(pedido, hoyEnBogota()).fecha}
      valores={valores}
      onCambiar={setValores}
      onCerrar={onCerrar}
      enviar={(a) => api.patch<PedidoAdmin>(`/pedidos/${pedido._id}/taller`, cuerpoDeAnotacion(a))}
      onGuardado={onGuardado}
      onFallo={onFallo}
      conAnticipo={Boolean(pedido.pago)}
    />
  )
}

interface PanelProps {
  abierto: boolean
  titulo: string
  textoGuardar: string
  fechaPrevia?: string
  valores: Anotacion
  onCambiar: (a: Anotacion) => void
  onCerrar: () => void
  enviar: (a: Anotacion) => Promise<PedidoAdmin>
  onGuardado: (p: PedidoAdmin) => void
  onFallo?: (err: unknown) => void
  /** El pedido ya tiene anticipo: aqui se corrige, se quita desde el acuerdo. */
  conAnticipo?: boolean
}

function Panel({ abierto, titulo, onCerrar, ...resto }: PanelProps) {
  const primerCampo = useRef<HTMLInputElement>(null)
  return (
    <Dialog abierto={abierto} titulo={titulo} onCerrar={onCerrar} lateral focoInicial={primerCampo}>
      <Formulario {...resto} onCerrar={onCerrar} primerCampo={primerCampo} />
    </Dialog>
  )
}

function Formulario({
  textoGuardar,
  fechaPrevia,
  valores: a,
  onCambiar,
  onCerrar,
  enviar,
  onGuardado,
  onFallo,
  conAnticipo = false,
  primerCampo,
}: Omit<PanelProps, 'abierto' | 'titulo'> & { primerCampo: RefObject<HTMLInputElement | null> }) {
  const [contexto, setContexto] = useState(SIN_CONTEXTO)
  const [intento, setIntento] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [guardando, setGuardando] = useState(false)
  const [otroNombre, setOtroNombre] = useState(false)
  const formulario = useRef<HTMLFormElement>(null)
  const idQue = useId()

  // sin contexto se anota igual: solo se pierden las sugerencias
  useEffect(() => {
    api
      .get<ContextoTaller>('/pedidos/taller/contexto')
      .then((c) => setContexto({ clientes: c.clientes ?? [], responsables: c.responsables ?? [] }))
      .catch(() => {})
  }, [])

  const hoy = hoyEnBogota()
  const poner = (cambios: Partial<Anotacion>) => onCambiar({ ...a, ...cambios })
  const { telefono } = contactoDe(a)
  const conocido = contexto.clientes.find((c) => c.telefono === telefono)
  const porNumero = escribieronUnNumero(a.quien)
  const buscado = a.quien.trim().toLowerCase()
  const sugerencias =
    !conocido && buscado.length >= 2
      ? contexto.clientes
          .filter((c) => (porNumero ? c.telefono.includes(buscado.replace(/\D/g, '')) : c.nombre.toLowerCase().includes(buscado)))
          .slice(0, SUGERENCIAS_MAXIMAS)
      : []

  const faltan = faltantesDeAnotacion(a, fechaPrevia && a.fecha === fechaPrevia ? a.fecha : hoy)
  if (conAnticipo && !a.abono.trim()) faltan.push({ campo: 'abono', texto: 'el valor del abono ya registrado' })
  const falta = (campo: CampoAnotacion) => (intento ? faltan.some((f) => f.campo === campo) : false)
  const nombres =
    a.responsable && !otroNombre && !contexto.responsables.includes(a.responsable)
      ? [...contexto.responsables, a.responsable]
      : contexto.responsables

  async function guardar(e?: FormEvent) {
    e?.preventDefault()
    if (guardando) return
    setIntento(true)
    setError(null)
    if (faltan.length > 0) {
      formulario.current?.querySelector<HTMLElement>(`[data-campo="${faltan[0].campo}"]`)?.focus()
      return
    }
    setGuardando(true)
    try {
      onGuardado(await enviar(a))
    } catch (err) {
      setError(mensajeDeError(err, ERROR_GUARDAR))
      onFallo?.(err)
    } finally {
      setGuardando(false)
    }
  }

  // Enter guarda desde la descripcion; Shift+Enter deja saltar de linea
  function alTeclearDescripcion(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key !== 'Enter' || e.shiftKey || e.nativeEvent.isComposing) return
    e.preventDefault()
    void guardar()
  }

  return (
    <form ref={formulario} onSubmit={guardar} noValidate className="flex flex-1 flex-col gap-4">
      <div role="group" aria-label="Por dónde llegó" className="flex gap-2">
        {(['whatsapp', 'local'] as const).map((o) => (
          <Chip key={o} activo={a.origen === o} onClick={() => poner({ origen: o })}>
            {ETIQUETAS_ORIGEN[o]}
          </Chip>
        ))}
      </div>

      <Input
        ref={primerCampo}
        data-campo="quien"
        label="¿Quién pide?"
        placeholder="Nombre o celular"
        autoComplete="off"
        maxLength={120}
        value={a.quien}
        onChange={(e) => poner({ quien: e.target.value })}
        aria-invalid={falta('quien') || undefined}
      />
      {sugerencias.length > 0 && (
        <ul aria-label="Clientes anteriores" className="-mt-2 flex flex-col rounded-campo border border-borde-defecto">
          {sugerencias.map((c) => (
            <li key={c.telefono}>
              <button
                type="button"
                onClick={() => poner({ quien: c.nombre, otro: c.telefono })}
                className="flex min-h-boton w-full items-center justify-between gap-2 px-4 text-left text-sm outline-none hover:bg-superficie-hundida focus-visible:shadow-foco"
              >
                <span className="min-w-0 truncate">{c.nombre}</span>
                <span className="shrink-0 tabular-nums text-texto-secundario">{c.telefono}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {a.quien.trim() !== '' && (
        <Input
          data-campo="otro"
          label={porNumero ? 'Nombre' : 'Celular'}
          inputMode={porNumero ? 'text' : 'tel'}
          autoComplete="off"
          value={a.otro}
          onChange={(e) => poner({ otro: e.target.value })}
          aria-invalid={falta('otro') || undefined}
        />
      )}
      {conocido && (
        <div className="rounded-tarjeta bg-superficie-fria px-4 py-2 text-xs">
          <p className="font-medium">
            Ya es cliente: {conocido.total} {conocido.total === 1 ? 'pedido anterior' : 'pedidos anteriores'}
          </p>
          {conocido.abiertos.map((p, i) => (
            <p key={i} className="truncate">
              {ETIQUETAS_ESTADO[p.estado]}: {p.descripcion}
            </p>
          ))}
        </div>
      )}

      <Textarea
        id={idQue}
        data-campo="descripcion"
        label="¿Qué quiere?"
        placeholder="12 toppers de unicornio, rosado y dorado"
        rows={2}
        maxLength={500}
        value={a.descripcion}
        onChange={(e) => poner({ descripcion: e.target.value })}
        onKeyDown={alTeclearDescripcion}
        aria-invalid={falta('descripcion') || undefined}
      />

      <fieldset className="flex flex-col gap-1">
        <legend className="mb-1 text-sm font-medium">¿Para cuándo?</legend>
        <div className="flex flex-wrap gap-2">
          {diasParaElegir(hoy).map((d, i) => (
            <Chip
              key={d.fecha}
              disabled={d.cerrado}
              activo={a.cuando === 'dia' && a.fecha === d.fecha}
              onClick={() => poner({ cuando: 'dia', fecha: d.fecha })}
            >
              {/* el primer chip libre recibe el foco cuando falta la fecha */}
              <span data-campo={i === 0 ? 'fecha' : undefined}>{d.arriba}</span>
              <span className="text-xs">{d.abajo}</span>
            </Chip>
          ))}
          <Chip activo={a.cuando === 'otra'} onClick={() => poner({ cuando: 'otra', fecha: '' })}>
            Otra fecha
          </Chip>
          <Chip activo={a.cuando === 'sin'} onClick={() => poner({ cuando: 'sin', fecha: '' })}>
            Sin fecha aún
          </Chip>
        </div>
        {a.cuando === 'otra' && (
          <Input
            label="Fecha de entrega"
            type="date"
            min={hoy}
            max={ultimaFechaPermitida(new Date())}
            value={a.fecha}
            onChange={(e) => poner({ fecha: e.target.value })}
            hint={a.fecha && !esDiaConServicio(a.fecha) ? 'Ese día no hay servicio. Anótalo solo si lo acordaron así.' : undefined}
          />
        )}
      </fieldset>

      <fieldset>
        <legend className="mb-1 text-sm font-medium">
          ¿Quién lo hace? <span className="font-normal text-texto-secundario">(si ya se sabe)</span>
        </legend>
        <div className="flex flex-wrap gap-2">
          {nombres.map((n) => (
            <Chip
              key={n}
              activo={!otroNombre && a.responsable === n}
              onClick={() => {
                setOtroNombre(false)
                poner({ responsable: a.responsable === n && !otroNombre ? '' : n })
              }}
            >
              {n}
            </Chip>
          ))}
          <Chip
            activo={otroNombre}
            onClick={() => {
              setOtroNombre(!otroNombre)
              poner({ responsable: '' })
            }}
          >
            Otro
          </Chip>
        </div>
        {otroNombre && (
          <div className="mt-2">
            <Input label="Nombre de quien lo hace" maxLength={60} value={a.responsable} onChange={(e) => poner({ responsable: e.target.value })} />
          </div>
        )}
      </fieldset>

      <div className="flex flex-col gap-3 border-t border-borde-sutil pt-2">
        <div className="flex flex-wrap gap-2">
          <Chip activo={a.conAbono} disabled={conAnticipo} onClick={() => poner({ conAbono: !a.conAbono })}>
            + Abono
          </Chip>
          <Chip activo={a.domicilio} onClick={() => poner({ domicilio: !a.domicilio })}>
            + A domicilio
          </Chip>
        </div>
        {a.conAbono && (
          <div className="grid grid-cols-2 gap-3">
            <Input
              data-campo="abono"
              label="Valor del abono"
              inputMode="numeric"
              value={a.abono}
              onChange={(e) => poner({ abono: e.target.value })}
              aria-invalid={falta('abono') || undefined}
            />
            <Select label="Medio" value={a.medio} onChange={(e) => poner({ medio: e.target.value as MedioPago })}>
              {MEDIOS_PAGO.map((m) => (
                <option key={m} value={m}>
                  {ETIQUETAS_MEDIO_PAGO[m]}
                </option>
              ))}
            </Select>
          </div>
        )}
        {conAnticipo && <p className="text-xs text-texto-secundario">Para quitar el abono usa «Registrar acuerdo».</p>}
        {a.domicilio && (
          <Input label="Dirección o barrio" maxLength={200} value={a.direccion} onChange={(e) => poner({ direccion: e.target.value })} />
        )}
      </div>

      {/* siempre a la vista: es lo que dice como va a quedar */}
      <div className="sticky bottom-0 mt-auto flex flex-col gap-2 border-t border-borde-sutil bg-superficie-base py-3">
        {error && (
          <p role="alert" className="text-sm text-error-texto">
            {error}
          </p>
        )}
        <p aria-live="polite" className={`text-xs ${intento && faltan.length ? 'text-error-texto' : 'text-texto-secundario'}`}>
          {faltan.length > 0 ? `Falta ${faltan.map((f) => f.texto).join(', ')}.` : destinoDeAnotacion(a)}
        </p>
        <div className="flex gap-2">
          <Button type="button" variante="fantasma" onClick={onCerrar}>
            Cerrar
          </Button>
          <Button type="submit" cargando={guardando} className="flex-1">
            {textoGuardar}
          </Button>
        </div>
      </div>
    </form>
  )
}
