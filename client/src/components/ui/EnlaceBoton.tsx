import { Link } from 'react-router-dom'
import type { ReactNode } from 'react'

type Variante = 'primario' | 'secundario' | 'sobre-contexto'

/**
 * Enlace con apariencia de botón. Link envolviendo un <button> anidaría dos controles interactivos.
 * @prop to - Ruta destino (admite query y hash).
 * @prop variante - 'primario' (amarillo, una sola por pantalla), 'secundario' (borde en tinta) o 'sobre-contexto'
 *   (secundario sobre fondo morado).
 * @prop children - Texto de la acción concreta ("Ver el catálogo", no "Ver").
 */
export function EnlaceBoton({
  to,
  variante = 'primario',
  children,
}: {
  to: string
  variante?: Variante
  children: ReactNode
}) {
  const estilos = {
    primario: 'bg-accion text-accion-texto hover:bg-accion-hover',
    secundario: 'bg-accion-sec-fondo text-accion-sec-texto border border-accion-sec-borde hover:bg-superficie-elevada',
    'sobre-contexto': 'text-contexto-texto border border-contexto-texto hover:bg-contexto-texto hover:text-contexto',
  }[variante]

  return (
    <Link
      to={to}
      data-variante={variante}
      className={[
        'inline-flex items-center justify-center gap-2 rounded-boton font-medium min-h-boton px-boton-x',
        'transition-[background-color,transform] duration-normal ease-estandar active:scale-97',
        estilos,
      ].join(' ')}
    >
      {children}
    </Link>
  )
}
