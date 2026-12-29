import { useEffect, useState, type MouseEvent } from 'react'
import { Pipette } from 'lucide-react'
import { api, ErrorApi } from '../../lib/api'
import { leerPixeles } from '../../lib/canvasLamina'
import { COLOR_MARCA, colorEnPunto, coloresDeFoto, MUESTRAS_MARCA, textoSobre, type Pixeles } from '../../lib/lamina'
import type { Producto } from '../../types'
import { Button } from '../ui/Button'
import { Lamina } from './Lamina'

type Via = 'muestra' | 'gotero' | 'libre'

const ORIGEN: Record<Via, string> = {
  muestra: 'Elegido de las muestras',
  gotero: 'Tomado con el gotero',
  libre: 'Elegido libremente',
}

// null = no se pudo leer
type Lectura = { pixeles: Pixeles; colores: ReturnType<typeof coloresDeFoto> } | null

interface PresentacionProductoProps {
  producto: Producto
  /** Recibe el color guardado (null = automático) y la foto principal sobre la que se eligió. */
  onColor: (color: string | null, foto: string | undefined) => void
  /** El servidor no guardó porque la foto principal ya es otra: hay que volver a traerla. */
  onFotoCambiada: (mensaje: string) => void
  /** Aviso que debe seguir a la vista aunque cambie la foto. */
  aviso?: string | null
  onCerrar: () => void
}

/**
 * Vista Presentación de un producto en el panel: su lámina y el color del marco. El título y el precio salen
 * del producto (se cambian en Editar). El color se prueba sin guardar y se confirma con "Guardar color".
 * Quien la monta debe darle como `key` la foto principal: al cambiar la foto, el color probado ya no vale.
 */
export function PresentacionProducto({ producto, onColor, onFotoCambiada, aviso, onCerrar }: PresentacionProductoProps) {
  const foto = producto.imagenes?.[0]
  const guardado = producto.colorLamina ?? null
  const [lectura, setLectura] = useState<Lectura | undefined>(undefined)
  const [elegido, setElegido] = useState<{ color: string | null; via: Via } | null>(null)
  const [escrito, setEscrito] = useState<string | null>(null)
  const [gotero, setGotero] = useState(false)
  const [mira, setMira] = useState<string | null>(null)
  const [guardando, setGuardando] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!foto) return
    let vigente = true
    leerPixeles(foto)
      .then((pixeles) => vigente && setLectura({ pixeles, colores: coloresDeFoto(pixeles) }))
      .catch(() => vigente && setLectura(null))
    return () => {
      vigente = false
    }
  }, [foto])

  const automatico = lectura?.colores?.predominante ?? COLOR_MARCA
  const actual = elegido ? elegido.color : guardado
  const color = actual ?? automatico
  const muestras = foto ? (lectura?.colores?.muestras ?? []) : MUESTRAS_MARCA
  const texto = textoSobre(color)

  function elegir(nuevo: string, via: Via) {
    setEscrito(null)
    setGotero(false)
    setError(null)
    setElegido({ color: nuevo === automatico ? null : nuevo, via })
  }

  function escribir(valor: string) {
    const completo = valor.trim().match(/^#?([0-9a-f]{6})$/i)
    if (completo) elegir(`#${completo[1].toUpperCase()}`, 'libre')
    else setEscrito(valor)
  }

  function punto(e: MouseEvent<HTMLButtonElement>): string | null {
    const caja = e.currentTarget.getBoundingClientRect()
    if (!lectura || !caja.width || !caja.height) return null
    return colorEnPunto(lectura.pixeles, (e.clientX - caja.left) / caja.width, (e.clientY - caja.top) / caja.height)
  }

  async function guardar() {
    setGuardando(true)
    setError(null)
    try {
      // el servidor solo guarda si la principal sigue siendo esta
      await api.patch<Producto>(`/productos/${producto._id}`, { colorLamina: actual, fotoPrincipal: foto ?? null })
      onColor(actual, foto)
      setElegido(null)
    } catch (err) {
      if (err instanceof ErrorApi && err.estado === 409) {
        // lo probado era para la foto anterior: se descarta, nunca se reaplica solo
        setElegido(null)
        setEscrito(null)
        setGotero(false)
        onFotoCambiada(err.message)
      } else {
        setError(err instanceof Error ? err.message : 'No pudimos guardar el color')
      }
    } finally {
      setGuardando(false)
    }
  }

  function origen() {
    if (actual !== null) return elegido ? ORIGEN[elegido.via] : 'Elegido a mano'
    if (!foto) return 'Automático: el morado de la marca'
    if (lectura === undefined) return 'Leyendo el color de la foto…'
    if (!lectura?.colores) return 'No pudimos leer el color de la foto; queda el morado de la marca'
    return 'Automático: el predominante de la foto'
  }

  return (
    <section
      aria-label={`Presentación de ${producto.nombre}`}
      className="grid gap-6 rounded-tarjeta border-2 border-borde-fuerte bg-superficie-hundida p-4 lg:grid-cols-[minmax(0,1fr)_20rem]"
    >
      <div className="flex min-w-0 justify-center">
        {gotero && foto ? (
          <div className="flex w-full max-w-md flex-col gap-2">
            <p className="flex items-center gap-2 text-sm text-texto-principal">
              <span aria-hidden="true" className="h-8 w-8 rounded-full border border-borde-medio" style={{ backgroundColor: mira ?? color }} />
              Toca la foto para tomar el color
            </p>
            <button
              type="button"
              aria-label="Tomar el color de este punto de la foto"
              className="block w-full cursor-crosshair"
              onMouseMove={(e) => setMira(punto(e))}
              onClick={(e) => {
                // con el teclado no hay punto tocado (quedan las muestras y el codigo)
                const tocado = e.detail > 0 ? punto(e) : null
                if (tocado) elegir(tocado, 'gotero')
              }}
            >
              <img src={foto} alt="" className="block h-auto w-full" />
            </button>
          </div>
        ) : (
          <Lamina nombre={producto.nombre} precio={producto.precio} foto={foto} color={color} />
        )}
      </div>

      <div className="flex min-w-0 flex-col gap-4 self-start rounded-tarjeta bg-superficie-base p-4">
        <div className="flex items-center gap-3">
          <span aria-hidden="true" className="h-12 w-12 flex-none rounded-md border border-borde-medio" style={{ backgroundColor: color }} />
          <div>
            <h4 className="font-semibold text-texto-principal">Color de la lámina</h4>
            <p role="status" className="text-sm text-texto-secundario">{origen()}</p>
          </div>
        </div>

        {muestras.length > 0 && (
          <ul aria-label="Muestras" className="flex flex-wrap gap-1">
            {muestras.map((m) => (
              <li key={m}>
                <button
                  type="button"
                  aria-label={`Color ${m}`}
                  aria-pressed={m === color}
                  onClick={() => elegir(m, 'muestra')}
                  className={`block h-11 w-11 rounded-full border-2 p-1 ${m === color ? 'border-borde-fuerte' : 'border-transparent'}`}
                >
                  <span className="block h-full w-full rounded-full border border-borde-medio" style={{ backgroundColor: m }} />
                </button>
              </li>
            ))}
          </ul>
        )}

        <div className="flex flex-wrap items-center gap-2">
          {foto && (
            <Button
              type="button"
              variante="secundario"
              tamano="sm"
              aria-pressed={gotero}
              disabled={!lectura}
              onClick={() => {
                setMira(null)
                setGotero((g) => !g)
              }}
            >
              <Pipette aria-hidden="true" className="h-4 w-4" />
              Gotero
            </Button>
          )}
          <label className="flex min-h-boton items-center gap-2 text-sm font-medium text-texto-principal">
            Libre
            <input
              type="color"
              value={color.toLowerCase()}
              onChange={(e) => elegir(e.target.value.toUpperCase(), 'libre')}
              className="h-11 w-11 cursor-pointer rounded-md border border-borde-medio bg-superficie-base p-1"
            />
          </label>
          <input
            aria-label="Código del color"
            value={escrito ?? color}
            onChange={(e) => escribir(e.target.value)}
            onBlur={() => setEscrito(null)}
            maxLength={7}
            className="min-h-boton w-28 rounded-md border border-borde-defecto bg-superficie-base px-3 text-sm text-texto-principal"
          />
        </div>

        {actual !== null && (
          <Button type="button" variante="fantasma" tamano="sm" onClick={() => elegir(automatico, 'muestra')}>
            Volver al color automático
          </Button>
        )}

        <p className="text-xs text-texto-secundario">
          Texto {texto.nombre}, contraste {texto.contraste.toFixed(1).replace('.', ',')} a 1. Se ajusta solo para que siempre se lea.
        </p>
        {producto.nombre.length > 70 && (
          <p className="text-xs text-aviso-texto">Con un nombre tan largo el título se encoge. Acórtalo si puedes.</p>
        )}
        {(error ?? aviso) && <p role="alert" className="text-sm text-error-texto">{error ?? aviso}</p>}

        <div className="flex flex-wrap justify-end gap-2">
          <Button type="button" variante="fantasma" disabled={guardando} onClick={onCerrar}>Cerrar</Button>
          <Button type="button" cargando={guardando} disabled={actual === guardado} onClick={guardar}>Guardar color</Button>
        </div>
      </div>
    </section>
  )
}
