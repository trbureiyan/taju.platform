import { useState, type FormEvent } from 'react'
import { api, ErrorApi } from '../../lib/api'
import type { Categoria, Precio, Producto } from '../../types'
import { ETIQUETAS_FAMILIA } from '../../types'
import { construirPrecio, escalasQueSuben, MINIMO_SUPERFICIES, type EscalaEscrita } from '../../lib/precioAdmin'
import { Button } from '../ui/Button'
import { Input } from '../ui/Input'
import { Select } from '../ui/Select'
import { CamposPrecio } from './CamposPrecio'
import { FotosProducto } from './FotosProducto'

const ESCALA_INICIAL: EscalaEscrita[] = [{ desde: String(MINIMO_SUPERFICIES), precio: '' }]

// el precio guardado, escrito como lo escribiria el taller (leerPesos lee "45.000")
const escrito = (valor: number) => valor.toLocaleString('es-CO')

// hay documentos antiguos con el precio nulo, vacio o a medias: se completa lo que falta, sin inventar valores
const completo = (precio?: Partial<Precio> | null): Precio => ({
  unitario: precio?.unitario ?? null,
  escalas: precio?.escalas ?? [],
})

function escalasEscritas({ escalas }: Precio): EscalaEscrita[] {
  if (!escalas.length) return ESCALA_INICIAL
  return escalas.map((e) => ({
    desde: e.cantidadMinima != null ? String(e.cantidadMinima) : '',
    precio: e.precioUnitario != null ? escrito(e.precioUnitario) : '',
  }))
}

// sin los campos que agregue el servidor, para saber si el precio cambio de verdad
const precioComparable = (precio: Precio) =>
  JSON.stringify([precio.unitario, precio.escalas.map((e) => [e.cantidadMinima, e.precioUnitario])])

interface Campos {
  nombre: string
  descripcionTecnica: string
  especificacionesTecnicas: Record<string, string>
  /** Sin definir cuando los campos de precio no se tocaron. */
  precio?: Precio
}

// al editar solo viaja lo que cambio: si dos personas del taller tocan el mismo producto, guardar el nombre
// no devuelve el precio al valor viejo
// se compara con lo que el formulario mostro al abrir, armado igual que lo que se envia: un campo nulo o con
// espacios que nadie toco no cuenta como cambio
function cambios(original: Producto, inicial: Omit<Campos, 'precio'>, campos: Campos): Partial<Campos> {
  const resultado: Partial<Campos> = {}
  if (campos.nombre !== inicial.nombre) resultado.nombre = campos.nombre
  if (campos.descripcionTecnica !== inicial.descripcionTecnica) resultado.descripcionTecnica = campos.descripcionTecnica
  if (JSON.stringify(campos.especificacionesTecnicas) !== JSON.stringify(inicial.especificacionesTecnicas)) {
    resultado.especificacionesTecnicas = campos.especificacionesTecnicas
  }
  if (campos.precio && precioComparable(campos.precio) !== precioComparable(completo(original.precio))) {
    resultado.precio = campos.precio
  }
  return resultado
}

// claves vacias se descartan - un renglon a medio llenar no debe mandar basura al Map del backend
const especificaciones = (specs: { clave: string; valor: string }[]) =>
  Object.fromEntries(specs.filter((s) => s.clave.trim()).map((s) => [s.clave.trim(), s.valor.trim()]))

interface FormProductoProps {
  categorias: Categoria[]
  /** Producto a editar. Sin él, el formulario crea uno nuevo. */
  producto?: Producto
  /** Recibe el producto creado o editado, con su categoría completa. */
  onGuardado: (p: Producto) => void
  onCancelar?: () => void
  /** Solo al editar: las fotos se guardan al momento, sin pasar por "Guardar cambios". */
  onFotos?: (imagenes: string[]) => void
  /** Solo al editar: otra persona cambio el precio; la lista debe volver a leerse. */
  onConflicto?: () => void
}

/**
 * Alta y edición de un producto del catálogo en el panel. La categoría se elige al crear y ya no cambia:
 * de su familia depende la forma del precio.
 */
export function FormProducto({ categorias, producto, onGuardado, onCancelar, onFotos, onConflicto }: FormProductoProps) {
  const [nombre, setNombre] = useState(producto?.nombre ?? '')
  const [descripcionTecnica, setDescripcionTecnica] = useState(producto?.descripcionTecnica ?? '')
  const [categoriaId, setCategoriaId] = useState('')
  // pares libres (material, acabado, ocasion, etc) - el modelo ya los soporta como Map
  const [specs, setSpecs] = useState<{ clave: string; valor: string }[]>(() =>
    Object.entries(producto?.especificacionesTecnicas ?? {}).map(([clave, valor]) => ({ clave, valor })),
  )
  const [inicial] = useState(() => ({ nombre, descripcionTecnica, especificacionesTecnicas: especificaciones(specs) }))
  const [precioInicial] = useState(() => {
    const { unitario, escalas } = completo(producto?.precio)
    return { unitario: unitario != null ? escrito(unitario) : '', escalas: escalasEscritas({ unitario, escalas }) }
  })
  const [unitario, setUnitario] = useState(precioInicial.unitario)
  const [escalas, setEscalas] = useState(precioInicial.escalas)
  // el precio con el que se abrio: el servidor rechaza el cambio si ya no es el guardado
  const [precioAlAbrir] = useState(() => completo(producto?.precio))
  // escalas que suben: se avisa una vez y el segundo envio con lo mismo las guarda
  const [escalasAvisadas, setEscalasAvisadas] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [cargando, setCargando] = useState(false)
  const categoria = producto ? producto.categoria : categorias.find((c) => c._id === categoriaId)

  function agregarSpec() {
    setSpecs((prev) => [...prev, { clave: '', valor: '' }])
  }

  function actualizarSpec(i: number, campo: 'clave' | 'valor', valor: string) {
    setSpecs((prev) => prev.map((s, idx) => (idx === i ? { ...s, [campo]: valor } : s)))
  }

  function quitarSpec(i: number) {
    setSpecs((prev) => prev.filter((_, idx) => idx !== i))
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    if (!categoria) { setError('Selecciona una categoría'); return }
    // sin tocar el precio no se valida ni se envia: un producto antiguo sin precio deja corregir lo demas
    const precioTocado =
      !producto || unitario !== precioInicial.unitario || JSON.stringify(escalas) !== JSON.stringify(precioInicial.escalas)
    const resultado = precioTocado ? construirPrecio(categoria.familia, unitario, escalas) : null
    if (resultado && 'error' in resultado) { setError(resultado.error); return }
    const claves = specs.map((s) => s.clave.trim()).filter(Boolean)
    const repetida = claves.find((clave, i) => claves.indexOf(clave) !== i)
    if (repetida) { setError(`La especificación "${repetida}" está repetida. Deja una sola o cámbiale el nombre.`); return }
    const escritas = JSON.stringify(escalas)
    if (resultado && escalasQueSuben(resultado.precio) && escalasAvisadas !== escritas) {
      setEscalasAvisadas(escritas)
      setError('Hay una escala donde comprar más sale más caro por unidad. Si es a propósito, guarda otra vez.')
      return
    }
    setError(null)
    const especificacionesTecnicas = especificaciones(specs)
    const campos = { nombre, descripcionTecnica, especificacionesTecnicas, precio: resultado?.precio }

    if (producto) {
      const cambiados = cambios(producto, inicial, campos)
      if (Object.keys(cambiados).length === 0) { onCancelar?.(); return }
      setCargando(true)
      try {
        const guardado = await api.patch<Producto>(
          `/productos/${producto._id}`,
          cambiados.precio ? { ...cambiados, precioAnterior: precioAlAbrir } : cambiados,
        )
        // el servidor devuelve solo el id de la categoria; la lista necesita su nombre y familia
        onGuardado({ ...guardado, categoria: producto.categoria })
      } catch (err) {
        setError(err instanceof Error ? err.message : 'No pudimos guardar los cambios')
        if (err instanceof ErrorApi && err.estado === 409) onConflicto?.()
        setCargando(false)
      }
      return
    }

    setCargando(true)
    try {
      // las fotos se suben despues, sobre el producto ya creado
      const creado = await api.post<Producto>('/productos', { ...campos, categoria: categoriaId })
      setNombre('')
      setDescripcionTecnica('')
      setSpecs([])
      setUnitario('')
      setEscalas(ESCALA_INICIAL)
      onGuardado({ ...creado, categoria: categoria as Categoria })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al crear producto')
    } finally {
      setCargando(false)
    }
  }

  const nombreCampo = (
    <Input
      id={producto ? undefined : 'producto-nombre'}
      label="Nombre"
      value={nombre}
      onChange={(e) => setNombre(e.target.value)}
      required
    />
  )

  const precio = categoria && (
    <CamposPrecio
      familia={categoria.familia}
      unitario={unitario}
      onUnitario={setUnitario}
      escalas={escalas}
      onEscalas={setEscalas}
      enfocar={Boolean(producto)}
    />
  )

  const resumenDetalles = [
    descripcionTecnica.trim(),
    specs.length ? `${specs.length} ${specs.length === 1 ? 'especificación' : 'especificaciones'}` : '',
  ]
    .filter(Boolean)
    .join(' · ')

  // lo que se toca poco queda plegado, con un resumen de lo que hay
  const detalles = (
    <details className="rounded-tarjeta border border-borde-sutil bg-superficie-base">
      <summary className="min-h-boton cursor-pointer px-3 py-2 text-sm font-medium text-texto-principal">
        Descripción y especificaciones
        {resumenDetalles && <span className="block truncate font-normal text-texto-secundario">{resumenDetalles}</span>}
      </summary>
      <div className="flex flex-col gap-3 px-3 pb-3">
        <Input
          label="Descripción técnica"
          value={descripcionTecnica}
          onChange={(e) => setDescripcionTecnica(e.target.value)}
        />
        {specs.map((s, i) => (
          <div key={i} className="flex gap-2 items-center">
            <input
              aria-label="Clave de la especificación"
              placeholder="Clave (ej. material)"
              value={s.clave}
              onChange={(e) => actualizarSpec(i, 'clave', e.target.value)}
              className="flex-1 min-w-0 min-h-boton border border-borde-defecto rounded px-3 py-2 text-sm bg-superficie-base text-texto-principal"
            />
            <input
              aria-label="Valor de la especificación"
              placeholder="Valor (ej. acrílico)"
              value={s.valor}
              onChange={(e) => actualizarSpec(i, 'valor', e.target.value)}
              className="flex-1 min-w-0 min-h-boton border border-borde-defecto rounded px-3 py-2 text-sm bg-superficie-base text-texto-principal"
            />
            <Button type="button" variante="fantasma" tamano="sm" aria-label="Quitar especificación" onClick={() => quitarSpec(i)}>
              ×
            </Button>
          </div>
        ))}
        <Button type="button" variante="fantasma" tamano="sm" onClick={agregarSpec} className="self-start">
          Agregar especificación
        </Button>
      </div>
    </details>
  )

  const aviso = error && <p role="alert" className="text-sm text-error-texto">{error}</p>
  const titulo = producto ? `Editar ${producto.nombre}` : 'Nuevo producto'

  if (!producto) {
    return (
      <form
        onSubmit={handleSubmit}
        aria-label={titulo}
        className="flex flex-col gap-4 p-4 border border-borde-defecto rounded-tarjeta bg-superficie-elevada"
      >
        <h3 className="font-medium text-texto-principal">{titulo}</h3>
        <Select label="Categoría" value={categoriaId} onChange={(e) => setCategoriaId(e.target.value)} required>
          <option value="">— Selecciona —</option>
          {categorias.map((c) => (
            <option key={c._id} value={c._id}>
              {ETIQUETAS_FAMILIA[c.familia]} / {c.nombre}
              {c.activo ? '' : ' (oculta)'}
            </option>
          ))}
        </Select>
        {nombreCampo}
        {precio}
        {detalles}
        {aviso}
        <Button type="submit" cargando={cargando}>Crear producto</Button>
      </form>
    )
  }

  return (
    <form
      onSubmit={handleSubmit}
      aria-label={titulo}
      className="flex flex-col border-2 border-borde-fuerte rounded-tarjeta bg-superficie-elevada"
    >
      <header className="border-b border-borde-sutil px-4 py-3">
        <p className="text-xs text-texto-secundario">
          {ETIQUETAS_FAMILIA[producto.categoria.familia]} · {producto.categoria.nombre}
        </p>
        <h3 className="text-h3 font-semibold text-texto-principal">
          <span className="sr-only">Editar </span>
          {producto.nombre}
        </h3>
      </header>
      <div className="grid gap-6 p-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <div className="flex min-w-0 flex-col gap-4">
          {precio}
          {nombreCampo}
          {detalles}
        </div>
        {onFotos && <FotosProducto producto={producto} onFotos={onFotos} />}
      </div>
      {/* pegada abajo: en un formulario largo guardar queda siempre a la vista */}
      <footer className="sticky bottom-0 flex flex-col gap-2 rounded-b-tarjeta border-t border-borde-sutil bg-superficie-elevada px-4 py-3">
        {aviso}
        <div className="flex flex-wrap justify-end gap-2">
          <Button type="button" variante="fantasma" disabled={cargando} onClick={onCancelar}>Cancelar</Button>
          <Button type="submit" cargando={cargando}>Guardar cambios</Button>
        </div>
      </footer>
    </form>
  )
}
