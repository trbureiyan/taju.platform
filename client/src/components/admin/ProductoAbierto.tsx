import { useState, type ReactNode } from 'react'
import { Megaphone, Pencil } from 'lucide-react'
import type { Producto } from '../../types'
import { PresentacionProducto } from './PresentacionProducto'

const VISTAS = [
  { id: 'editar', nombre: 'Editar', Icono: Pencil },
  { id: 'presentacion', nombre: 'Presentación', Icono: Megaphone },
] as const

interface ProductoAbiertoProps {
  producto: Producto
  onColor: (color: string | null, foto: string | undefined) => void
  /** Vuelve a traer las fotos del producto; falla si no pudo. */
  onRecargarFotos: () => Promise<void>
  onCerrar: () => void
  /** El formulario de edición. */
  children: ReactNode
}

/**
 * Producto abierto en el panel, con sus dos vistas: Editar y Presentación. El formulario sigue montado al
 * pasar a Presentación, así lo escrito sin guardar no se pierde.
 */
export function ProductoAbierto({ producto, onColor, onRecargarFotos, onCerrar, children }: ProductoAbiertoProps) {
  const [vista, setVista] = useState<(typeof VISTAS)[number]['id']>('editar')
  // la presentacion lee la foto: no se monta hasta que alguien la pide
  const [vistaPedida, setVistaPedida] = useState(false)
  // vive aqui y no en la presentacion, que se vuelve a montar cuando llega la foto nueva
  const [aviso, setAviso] = useState<string | null>(null)

  async function fotoCambiada(mensaje: string) {
    setAviso(mensaje)
    try {
      await onRecargarFotos()
    } catch {
      setAviso(`${mensaje} No pudimos traer las fotos actuales. Cierra y vuelve a abrir el producto.`)
    }
  }

  return (
    <div className="flex flex-col gap-2">
      <div role="group" aria-label="Vista del producto" className="flex gap-1 self-end rounded-full bg-superficie-hundida p-1">
        {VISTAS.map(({ id, nombre, Icono }) => (
          <button
            key={id}
            type="button"
            aria-pressed={vista === id}
            onClick={() => {
              setVista(id)
              if (id === 'presentacion') setVistaPedida(true)
            }}
            className={`flex min-h-boton items-center gap-2 rounded-full px-4 text-sm font-medium ${
              vista === id ? 'bg-superficie-base text-texto-principal shadow-sm' : 'text-texto-secundario'
            }`}
          >
            <Icono aria-hidden="true" className="h-4 w-4" />
            {nombre}
          </button>
        ))}
      </div>
      <div hidden={vista !== 'editar'}>{children}</div>
      {vistaPedida && (
        <div hidden={vista !== 'presentacion'}>
          {/* key por foto principal: al cambiarla, el color que se estaba probando ya no vale */}
          <PresentacionProducto
            key={producto.imagenes?.[0] ?? ''}
            producto={producto}
            aviso={aviso}
            onColor={(color, foto) => {
              setAviso(null)
              onColor(color, foto)
            }}
            onFotoCambiada={fotoCambiada}
            onCerrar={onCerrar}
          />
        </div>
      )}
    </div>
  )
}
