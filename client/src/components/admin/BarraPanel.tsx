import { CalendarDays, ClipboardList, LogOut, Package, Store, type LucideIcon } from 'lucide-react'
import { Link, NavLink } from 'react-router-dom'
import { useAuth } from '../../contexts/AuthContext'

const SECCIONES: { a: string; texto: string; Icono: LucideIcon }[] = [
  { a: '/admin/pedidos', texto: 'Pedidos', Icono: ClipboardList },
  { a: '/admin/calendario', texto: 'Calendario', Icono: CalendarDays },
  { a: '/admin', texto: 'Productos', Icono: Package },
]

const ENTRADA =
  'flex min-h-boton min-w-0 flex-1 flex-col items-center justify-center gap-1 rounded-boton py-1 text-center text-[0.6875rem] font-medium whitespace-nowrap outline-none focus-visible:shadow-foco md:w-full md:flex-none'
const REPOSO = 'text-contexto-texto hover:bg-contexto-texto/10'

/** Navegación única del panel: barra angosta y fija a la izquierda; en celular, abajo. */
export function BarraPanel() {
  const { logout } = useAuth()

  return (
    <nav
      aria-label="Panel del taller"
      className="fixed inset-x-0 bottom-0 z-encabezado flex items-stretch gap-1 bg-contexto px-1 pb-[max(0.25rem,env(safe-area-inset-bottom))] pt-1 md:inset-y-0 md:right-auto md:w-20 md:flex-col md:items-center md:overflow-y-auto md:py-3"
    >
      <img src="/brand/taju-isotipo.svg" alt="TaJú" className="mb-3 hidden size-12 rounded-boton bg-superficie-base p-1 md:block" />
      {SECCIONES.map(({ a, texto, Icono }) => (
        // end: /admin es el prefijo de las demas y quedaria marcada en todas
        <NavLink
          key={a}
          to={a}
          end
          className={({ isActive }) => `${ENTRADA} ${isActive ? 'bg-accion text-accion-texto' : REPOSO}`}
        >
          <Icono aria-hidden="true" size={20} />
          {texto}
        </NavLink>
      ))}
      <Link to="/" className={`${ENTRADA} ${REPOSO} md:mt-auto`}>
        <Store aria-hidden="true" size={20} />
        Ver tienda
      </Link>
      <button type="button" onClick={logout} className={`${ENTRADA} ${REPOSO}`}>
        <LogOut aria-hidden="true" size={20} />
        Salir
      </button>
    </nav>
  )
}
