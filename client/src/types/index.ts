// ─── Enums de dominio ───────────────────────────────────────────────────────
// espejo exacto de server/src/types - mismo string en modelo, ruta y UI, sin traduccion en el medio
export const ROLES = ['cliente', 'administrador'] as const
export type Rol = (typeof ROLES)[number]

// destino post-login/registro y a donde manda ProtectedRoute cuando el rol autenticado no es el que pide la
// ruta - un solo mapa para que ambos casos siempre esten de acuerdo en donde vive cada rol
export const RUTA_INICIO_POR_ROL: Record<Rol, string> = {
  cliente: '/mis-pedidos',
  administrador: '/admin/pedidos',
}

export const FAMILIAS = ['toppers', 'superficies', 'senaletica', 'papeleria'] as const
export type Familia = (typeof FAMILIAS)[number]

// el flujo feliz, en orden; ESTADOS_PEDIDO le suma las salidas que no son un paso del flujo
export const FLUJO_PEDIDO = [
  'recibido',
  'en_revision',
  'confirmado',
  'en_produccion',
  'listo_para_entrega',
  'entregado',
] as const

export const ESTADOS_PEDIDO = [...FLUJO_PEDIDO, 'cancelado'] as const
export type EstadoPedido = (typeof ESTADOS_PEDIDO)[number]

export const METODOS_ENTREGA = ['recoger', 'domicilio'] as const
export type MetodoEntrega = (typeof METODOS_ENTREGA)[number]

export const MEDIOS_PAGO = ['efectivo', 'nequi', 'daviplata', 'bancolombia', 'otro'] as const
export type MedioPago = (typeof MEDIOS_PAGO)[number]

// ─── Entidades ────────────────────────────────────────────────────────────────

export interface Usuario {
  _id: string
  nombre: string
  email: string
  rol: Rol
}

export interface DimensionBase {
  etiqueta: string
  valor: number
  unidad: 'cm'
}

export interface Categoria {
  _id: string
  nombre: string
  descripcion: string
  familia: Familia
  dimensionesBase: DimensionBase[]
  activo: boolean
}

// lo que realmente devuelve el populate('categoria', 'nombre familia dimensionesBase') del server -
// no es una Categoria completa (sin descripcion ni activo), no prometer campos que la API no manda
export interface CategoriaPoblada {
  _id: string
  nombre: string
  familia: Familia
  dimensionesBase: DimensionBase[]
}

export interface EscalaPrecio {
  cantidadMinima: number
  precioUnitario: number
}

// unitario para las tres familias normales, escalas solo para `superficies` (minimo 12 unidades) - ver AGENTS.md
export interface Precio {
  unitario: number | null
  escalas: EscalaPrecio[]
}

export interface Producto {
  _id: string
  nombre: string
  descripcionTecnica: string
  categoria: CategoriaPoblada
  especificacionesTecnicas: Record<string, string>
  imagenes: string[]
  precio: Precio
  /** Color del marco de la lámina; sin definir o null = el predominante de la foto principal. */
  colorLamina?: string | null
  activo: boolean
}

export interface ImagenReferencia {
  nombreOriginal: string
  url: string
}

// sin actor: el server lo quita en la proyeccion (ver pedidos.service.ts), el cliente no necesita saber
// quien del taller movio el estado, solo cuando
export interface HistorialEstadoPedido {
  estadoAnterior: EstadoPedido | null
  estadoNuevo: EstadoPedido
  fecha: string
}

// cliente union type: string cuando viene sin populate, objeto cuando el admin lo pide populado -
// PedidoAdmin abajo fija el segundo caso para no repetir el chequeo en cada componente de admin
export interface Pedido {
  _id: string
  numero?: number
  cliente: string | { _id: string; email: string }
  producto: {
    _id: string
    nombre: string
  }
  categoria: {
    _id: string
    nombre: string
    familia: Familia
  }
  descripcion: string
  dimensiones: {
    valor: number
    unidad: 'cm'
    esDimensionPersonalizada: boolean
  }
  cantidad: number
  colores: string
  materiales: string
  imagenesReferencia: ImagenReferencia[]
  estado: EstadoPedido
  fechaSolicitud: string
  contacto: { nombre: string; telefono: string }
  entrega: { metodo: MetodoEntrega; detalle: string }
  // lo que pidio el cliente; fechaEntrega es la acordada con el taller
  fechaDeseada: string | null
  fechaEntrega: string | null
  // precio acordado; ausente en pedidos anteriores
  total?: number | null
  pago: { monto: number; medio: MedioPago; registradoEn: string } | null
  contactadoEn: string | null
  confirmacionDimensionPersonalizada: boolean
  historialEstados: HistorialEstadoPedido[]
}

// en el panel de admin el pedido siempre viene con el cliente populado, nunca solo el id
// los que anota el taller no tienen cuenta ni especificacion: solo contacto, descripcion y lo acordado
type SoloWeb = 'producto' | 'categoria' | 'dimensiones' | 'cantidad' | 'colores' | 'materiales'

export type OrigenPedido = 'web' | 'whatsapp' | 'local'

export type PedidoAdmin = Omit<Pedido, 'cliente' | SoloWeb> &
  Partial<Pick<Pedido, SoloWeb>> & {
    // null en los pedidos del taller, o cuando la cuenta se borro (supresion de datos): el nombre y el celular
    // viven en el pedido
    cliente: { _id: string; email: string } | null
    // ausente en los pedidos anteriores: son de la web
    origen?: OrigenPedido
    responsable?: string
    // dia de entrega sin hora acordada
    fechaSinHora?: boolean
    // cliente que paga despues: produce sin anticipo. Solo lo manda el server al panel
    cuentaAbierta?: boolean
  }

export const ETIQUETAS_ORIGEN: Record<OrigenPedido, string> = {
  web: 'Web',
  whatsapp: 'WhatsApp',
  local: 'En el local',
}

// ─── Presentacion ─────────────────────────────────────────────────────────────
// estos tres mapas son la unica fuente de texto/color por estado o familia - ningun componente
// escribe "En producción" o una clase de color suelta, siempre se busca aqui

// la etiqueta se deriva de este mapa, nunca se escribe suelta en un componente
export const ETIQUETAS_ESTADO: Record<EstadoPedido, string> = {
  recibido: 'Recibido',
  en_revision: 'En revisión',
  confirmado: 'Confirmado',
  en_produccion: 'En producción',
  listo_para_entrega: 'Listo para entrega',
  entregado: 'Entregado',
  cancelado: 'Cancelado',
}

export const ETIQUETAS_MEDIO_PAGO: Record<MedioPago, string> = {
  efectivo: 'Efectivo',
  nequi: 'Nequi',
  daviplata: 'Daviplata',
  bancolombia: 'Bancolombia',
  otro: 'Otro medio',
}

export const ETIQUETAS_FAMILIA: Record<Familia, string> = {
  toppers: 'Toppers',
  superficies: 'Superficies',
  senaletica: 'Señalética',
  papeleria: 'Papelería',
}

// nombres de clase que apuntan a tailwind.config.js -> tokens.css, nunca colores crudos
export const CLASES_ESTADO: Record<EstadoPedido, string> = {
  recibido: 'bg-pedido-recibido-fondo text-pedido-recibido-texto',
  en_revision: 'bg-pedido-revision-fondo text-pedido-revision-texto',
  confirmado: 'bg-pedido-confirmado-fondo text-pedido-confirmado-texto',
  en_produccion: 'bg-pedido-produccion-fondo text-pedido-produccion-texto',
  listo_para_entrega: 'bg-pedido-listo-fondo text-pedido-listo-texto',
  entregado: 'bg-pedido-entregado-fondo text-pedido-entregado-texto',
  cancelado: 'bg-superficie-hundida text-texto-secundario',
}
