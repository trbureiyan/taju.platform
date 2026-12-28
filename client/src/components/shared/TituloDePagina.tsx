import { useEffect } from 'react'
import { useLocation } from 'react-router-dom'

const INICIO = 'TaJú | Papelería y decoración personalizada en Neiva'

// por prefijo, en orden: gana la primera coincidencia
const TITULOS: [string, string][] = [
  ['/catalogo', 'Catálogo'],
  ['/preguntas-frecuentes', 'Preguntas frecuentes'],
  ['/datos', 'Tratamiento de datos'],
  ['/login', 'Ingresar'],
  ['/registrar', 'Crear cuenta'],
  ['/mis-pedidos', 'Mis pedidos'],
  ['/pedido/', 'Tu pedido'],
  ['/admin', 'Panel de taller'],
]

/** Pone el título de la pestaña según la ruta. No pinta nada. */
export function TituloDePagina() {
  const { pathname } = useLocation()

  useEffect(() => {
    const titulo = TITULOS.find(([ruta]) => pathname.startsWith(ruta))?.[1]
    document.title = titulo ? `${titulo} | TaJú` : INICIO
  }, [pathname])

  return null
}
