import { useRef, useState, type ChangeEvent } from 'react'
import { api, ErrorApi } from '../../lib/api'
import { comprimirImagen, TIPOS_IMAGEN_ACEPTADOS } from '../../lib/comprimirImagen'
import type { Producto } from '../../types'
import { Button } from '../ui/Button'

// espejo de MAX_FOTOS_PRODUCTO en server/src/modules/catalog/catalog.service.ts
export const MAX_FOTOS = 6

/**
 * Fotos de un producto en el panel: subir, quitar y elegir la principal. Cada cambio se guarda al momento,
 * aparte del botón "Guardar cambios" del formulario que la contiene.
 * @prop producto - Producto ya creado.
 * @prop onFotos - Recibe la lista de fotos tal como quedó guardada.
 */
export function FotosProducto({ producto, onFotos }: { producto: Producto; onFotos: (imagenes: string[]) => void }) {
  const selector = useRef<HTMLInputElement>(null)
  const [ocupado, setOcupado] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [elegida, setElegida] = useState<string | null>(null)
  const fotos = producto.imagenes ?? []
  // se elige por url y no por posicion: al reordenar sigue siendo la misma foto
  const vista = elegida && fotos.includes(elegida) ? elegida : fotos[0]
  const libres = MAX_FOTOS - fotos.length

  async function subir(e: ChangeEvent<HTMLInputElement>) {
    const archivos = Array.from(e.target.files ?? [])
    e.target.value = '' // permite volver a elegir el mismo archivo tras un fallo
    if (archivos.length === 0) return
    setError(null)
    const fallos: string[] = []
    if (archivos.length > libres) fallos.push(`Solo caben ${libres} fotos más; las demás no se subieron.`)

    const porSubir = archivos.slice(0, libres)
    for (const [i, archivo] of porSubir.entries()) {
      setOcupado(`Subiendo foto ${i + 1} de ${porSubir.length}…`)
      try {
        const cuerpo = new FormData()
        cuerpo.append('imagenes', await comprimirImagen(archivo))
        const guardado = await api.postForm<Producto>(`/productos/${producto._id}/fotos`, cuerpo)
        onFotos(guardado.imagenes)
      } catch (err) {
        if (err instanceof ErrorApi && err.estado === 409) await recargar()
        fallos.push(`${archivo.name}: ${err instanceof Error ? err.message : 'no se pudo subir'}`)
      }
    }
    setOcupado(null)
    if (fallos.length) setError(fallos.join(' '))
  }

  // tras un conflicto: la galeria de pantalla ya no es la guardada
  async function recargar() {
    try {
      onFotos((await api.get<Producto>(`/productos/${producto._id}`)).imagenes)
    } catch {
      // queda la que habia; el aviso del conflicto se muestra igual
    }
  }

  async function cambiar(accion: 'quitar' | 'principal', url: string) {
    setError(null)
    setOcupado('Guardando…')
    try {
      const guardado = await api.patch<Producto>(`/productos/${producto._id}/fotos`, { accion, url })
      onFotos(guardado.imagenes)
    } catch (err) {
      if (err instanceof ErrorApi && err.estado === 409) await recargar()
      setError(err instanceof Error ? err.message : 'No pudimos guardar las fotos')
    } finally {
      setOcupado(null)
    }
  }

  function quitar(url: string) {
    if (!window.confirm('¿Quitar esta foto del producto?')) return
    void cambiar('quitar', url)
  }

  const esPrincipal = vista === fotos[0]
  const abrirSelector = () => selector.current?.click()

  return (
    <section aria-label="Fotos" className="flex min-w-0 flex-col gap-2">
      <div className="flex items-baseline justify-between gap-2">
        <h4 className="text-sm font-medium text-texto-principal">Fotos</h4>
        <span className="text-xs text-texto-secundario">{fotos.length}/{MAX_FOTOS} · se guardan al instante</span>
      </div>

      {vista ? (
        <>
          <div className="relative aspect-square w-full max-w-sm overflow-hidden rounded-md border border-borde-defecto">
            <img
              src={vista}
              alt={`Foto ${fotos.indexOf(vista) + 1} de ${producto.nombre}`}
              className="h-full w-full object-cover"
            />
            {esPrincipal && (
              <span className="absolute left-2 top-2 rounded-full bg-superficie-base px-2 py-0.5 text-xs font-medium text-texto-principal">
                Principal
              </span>
            )}
          </div>
          <ul className="flex flex-wrap gap-2" aria-label="Elegir foto">
            {fotos.map((url, i) => (
              <li key={url}>
                <button
                  type="button"
                  onClick={() => setElegida(url)}
                  aria-label={`Ver foto ${i + 1}`}
                  aria-current={url === vista}
                  className={`block h-12 w-12 overflow-hidden rounded-md border-2 ${url === vista ? 'border-borde-fuerte' : 'border-transparent'}`}
                >
                  <img src={url} alt="" className="h-full w-full object-cover" />
                </button>
              </li>
            ))}
            {libres > 0 && (
              <li>
                <button
                  type="button"
                  onClick={abrirSelector}
                  disabled={Boolean(ocupado)}
                  aria-label="Subir fotos"
                  className="h-12 w-12 rounded-md border-2 border-dashed border-borde-defecto text-xl text-texto-secundario hover:border-borde-activo disabled:opacity-50"
                >
                  +
                </button>
              </li>
            )}
          </ul>
          <div className="flex flex-wrap gap-2">
            {!esPrincipal && (
              <Button type="button" variante="secundario" tamano="sm" disabled={Boolean(ocupado)} onClick={() => cambiar('principal', vista)}>
                Hacer principal
              </Button>
            )}
            <Button type="button" variante="fantasma" tamano="sm" disabled={Boolean(ocupado)} onClick={() => quitar(vista)}>
              Quitar foto
            </Button>
          </div>
        </>
      ) : (
        // sin fotos, subir la primera es lo que hay que hacer aqui: ocupa todo el hueco
        <button
          type="button"
          onClick={abrirSelector}
          disabled={Boolean(ocupado)}
          className="flex aspect-[4/3] w-full max-w-sm flex-col items-center justify-center gap-1 rounded-md border-2 border-dashed border-borde-defecto text-texto-secundario hover:border-borde-activo disabled:opacity-50"
        >
          <span aria-hidden="true" className="text-3xl">+</span>
          <span className="text-sm font-medium">Subir fotos</span>
        </button>
      )}

      <input
        ref={selector}
        type="file"
        multiple
        accept={TIPOS_IMAGEN_ACEPTADOS.join(',')}
        onChange={subir}
        data-testid="selector-fotos"
        className="hidden"
      />
      <p role="status" className="text-sm text-texto-secundario">{ocupado}</p>
      {error && <p role="alert" className="text-sm text-error-texto">{error}</p>}
    </section>
  )
}
