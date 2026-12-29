# Architecture

## Status

Active. Este documento refleja la arquitectura implementada en el repositorio actual para `taju.platform`. El comportamiento de producción se valida contra las variables de entorno configuradas y los servicios desplegados (MongoDB Atlas, Cloudinary).

---

## Institutional Context & Purpose

**taju.platform** es la plataforma web MERN para **TaJú**, taller de corte y grabado láser ubicado en Neiva (Huila) especializado en papelería creativa y objetos personalizados para celebraciones y eventos.

Cumple con 2 necesidades operativas principales:

1. **Catálogo y Recepción de Pedidos Personalizados (Cliente Final y Profesional)**: Permite a los clientes explorar productos organizados en 4 familias canónicas (`toppers`, `superficies`, `senaletica`, `papeleria`), configurar dimensiones base o personalizadas, especificar materiales/colores, adjuntar referencias visuales (JPG, PNG o WebP) y enviar solicitudes de pedido con cálculo de precios unitarios o por escalas de volumen.
2. **Gestión de Taller y Control de Producción (Administrador)**: Panel operativo con tono neutro que gestiona el ciclo de vida de los pedidos mediante una máquina de estados lineal finita, confirmación obligatoria de dimensiones no estándar, asignación de fechas de entrega, gestión del catálogo/categorías y visualización de carga de trabajo.

El proyecto implementa integridad histórica estricta (requisito DA05) mediante snapshots de datos embebidos al momento de registrar pedidos.

---

## Tech Stack Overview

| Layer | Technology | Version | Purpose / Notes |
|---|---|---|---|
| Frontend Framework | React | 19.3.1 | SPA basada en componentes funcionales y hooks |
| Bundler & Dev Server | Vite | 8.4.5 | Bundler rápido para el cliente SPA |
| Client Routing | React Router DOM | 7.18.8 | Enrutamiento del cliente con protección de rutas (`ProtectedRoute`) |
| Backend Framework | Express.js | 5.3.0 | API REST modular bajo Node.js |
| Language | TypeScript | 6.0.3 | Tipado estricto unificado en `client` y `server` |
| Styling System | Tailwind CSS + CSS Tokens | 4.3.5 | Tokens semánticos (`tokens.css`) consumidos vía variables CSS en `tailwind.config.js` |
| ODM | Mongoose | 9.13.6 | Modelado y validación de esquemas en MongoDB |
| Database | MongoDB Atlas | Cloud | Base de datos NoSQL de documentos |
| Password Hashing | bcryptjs | 3.0.3 | Hasheo de contraseñas en registro y verificación en login |
| Auth JWT | jsonwebtoken | 9.0.3 | Emisión y verificación de tokens firmados (expiración 8h) |
| Client Auth Storage | Memoria JavaScript | Nativo | Token en memoria del módulo (`api.ts`), sin `localStorage` ni cookies |
| File Upload Middleware | Multer | 2.5.0 | Procesamiento en memoria (`memoryStorage`) de imágenes JPG, PNG y WebP (máx. 3 archivos, 5 MB) |
| Cloud Asset Storage | Cloudinary | 2.12.0 | Almacenamiento seguro de imágenes de referencia (`taju/pedidos`) |
| Schema Validation | Zod + Type Guards | 4.6.7 | Validación de tipos y contratos en runtime |
| Monorepo Manager | pnpm workspaces | 12.15.0 | Gestión de workspaces (`client`, `server`) con dependencias fijas |
| Linter & Formatter | ESLint + Prettier | 10.17.0 / 3.10.3 | Flat config con `typescript-eslint` |

---

## High-Level Architecture

```mermaid
graph TD
    Browser["Navegador / Cliente React 19"] -->|"HTTPS / REST API"| Server["Servidor Express (Node.js 24)"]

    subgraph Client ["client/ (SPA Vite)"]
        UI["Componentes UI & Páginas\n(Catálogo, Pedidos, Admin)"]
        AuthCtx["AuthContext\n(Estado de Usuario en React)"]
        ApiClient["Cliente API (lib/api.ts)\n(Token JWT en memoria de módulo)"]
        UI --> AuthCtx
        UI --> ApiClient
        AuthCtx --> ApiClient
    end

    subgraph ServerApp ["server/src/ (Express REST API)"]
        GlobalMW["Middleware Global\n(CORS, express.json)"]
        RoutesRoot["Router Raíz (/api)\n(routes/index.ts)"]
        
        AuthMW["Middleware Auth & RBAC\n(requireAuth, requireRol, attachUsuarioOpcional)"]
        UploadMW["Middleware Upload\n(uploadImagen - Multer + Magic Bytes JPG/PNG/WebP)"]
        
        ModAuth["Módulo Auth\n(auth.controller / auth.service)"]
        ModCatalog["Módulo Catálogo & Categorías\n(catalog.controller / catalog.service)"]
        ModPedidos["Módulo Pedidos\n(pedidos.controller / pedidos.service)"]
        
        ErrorMW["Manejador de Errores Centralizado\n(lib/errors.ts: AppError & errorHandler)"]
    end

    subgraph Persistence ["Persistencia & Terceros"]
        Models["Modelos Mongoose\n(Usuario, Categoria, Producto, Pedido)"]
        MongoAtlas[("MongoDB Atlas")]
        CloudinaryAPI["Cloudinary SDK\n(lib/cloudinary.ts)"]
    end

    ApiClient -->|"Request con Bearer Token"| GlobalMW
    GlobalMW --> RoutesRoot
    
    RoutesRoot -->|"/api/auth"| ModAuth
    RoutesRoot -->|"/api/categorias, /api/productos"| AuthMW --> ModCatalog
    RoutesRoot -->|"/api/pedidos"| AuthMW --> UploadMW --> ModPedidos
    
    ModAuth --> Models
    ModCatalog --> Models
    ModPedidos --> Models
    ModPedidos -->|"Buffer de imágenes"| CloudinaryAPI
    
    Models --> MongoAtlas
    ServerApp -.-> ErrorMW
```

---

## Layer Details

### 1. Middleware (`server/src/middleware/`)

Ejecuta validaciones transversales antes de invocar la lógica de negocio en los controladores:

1. **`auth.ts`**:
   - `requireAuth`: Exige la presencia del header `Authorization: Bearer <token>`. Decodifica y valida el payload mediante `verifyToken()`. Inyecta el usuario decodificado en `req.usuario`. Responde `401 Unauthorized` si el token es nulo, inválido o expirado.
   - `attachUsuarioOpcional`: Inspecciona el header `Authorization` de forma no bloqueante. Si el token es válido, puebla `req.usuario` (usado para que administradores vean productos/categorías inactivas en consultas públicas sin forzar autenticación a clientes anónimos).
2. **`rbac.ts`**:
   - `requireRol(...roles: Rol[])`: Middleware factory de autorización por rol (`cliente` | `administrador`). Verifica que `req.usuario.rol` pertenezca al conjunto admitido; responde `403 Forbidden` en caso contrario.
3. **`upload.ts`**:
   - `uploadImagen`: Maneja carga multipart mediante Multer en memoria (`memoryStorage`). Limita hasta 3 archivos de máximo 5 MB cada uno (el navegador acepta 25 MB y reduce antes de subir). Lee las dimensiones declaradas en la cabecera (`inspeccionarImagen`) y rechaza más de 16 MP o 4096 px de lado, sin decodificar. Ejecuta doble validación: inspección de MIME-type declarado (`image/jpeg`, `image/png` o `image/webp`) e inspección estricta de la firma binaria que corresponde a ese tipo (JPEG `FF D8 FF`, PNG `89 50 4E 47 0D 0A 1A 0A`, WebP `RIFF` + `WEBP`), bloqueando payloads falsificados.
4. **`lib/errors.ts`**:
   - `asyncHandler`: Envoltorio para handlers asíncronos de Express que redirige excepciones no capturadas al middleware final.
   - `errorHandler`: Captura instancias de `AppError` retornando el código HTTP explícito y mensaje amigable; cualquier otra excepción no controlada se registra en log y responde `500 Internal Server Error`.

### 2. Route Handlers / Controllers (`server/src/modules/` y `server/src/routes/`)

La API organiza sus rutas bajo el prefijo `/api`:

- **Módulo Auth** (`/api/auth`):
  - `POST /registrar`: Registro de nuevos clientes con hash bcrypt y emisión de JWT.
  - `POST /login`: Autenticación por email/password y retorno de JWT + datos de usuario.
- **Módulo Catálogo y Categorías** (`/api/categorias` y `/api/productos`):
  - `GET /api/categorias`: Listado de categorías activas (o todas si es administrador).
  - `GET /api/categorias/:id`: Detalle de categoría.
  - `POST /api/categorias`, `PATCH /api/categorias/:id`: Creación y modificación de categorías (`requireRol('administrador')`).
  - `GET /api/productos`: Catálogo público filtrable por query param `?familia=...` (los administradores ven productos inactivos).
  - `GET /api/productos/:id`: Detalle de producto con categoría poblada.
  - `POST /api/productos`, `PATCH /api/productos/:id`, `DELETE /api/productos/:id`: CRUD administrativo de productos (`requireRol('administrador')`).
- **Módulo Pedidos** (`/api/pedidos`):
  - `POST /`: Creación de pedido (`requireAuth` + `uploadImagen`).
  - `POST /taller`, `PATCH /:id/taller`, `GET /taller/contexto`: pedidos que anota el taller sin cuenta de cliente, su corrección y las sugerencias del formulario (`requireRol('administrador')`).
  - `GET /mis-pedidos`: Historial de pedidos del cliente autenticado (`requireAuth`).
  - `GET /:id`: Consulta individual de pedido asegurando aislamiento por `clienteId` o acceso de administrador.
  - `GET /`: Listado completo de pedidos para el taller (`requireRol('administrador')`).
  - `PATCH /:id/estado`: Transición controlada en la máquina de estados (tabla `TRANSICIONES`; `confirmado` y `en_produccion` exigen lo registrado) (`requireRol('administrador')`).
  - `POST /:id/contacto`: Marca el primer contacto con el cliente; desde `recibido` pasa a `en_revision` (`requireRol('administrador')`).
  - `PATCH /:id/acuerdo`: Registra lo acordado por fuera: fecha de entrega, entrega y anticipo (`requireRol('administrador')`).
  - `PATCH /:id/cancelar`: El cliente cancela su solicitud hasta `en_revision` (`requireAuth`, solo el dueño; ajeno da 404).
- **Healthcheck**:
  - `GET /health`: Endpoint liviano sin autenticación para monitoreo y verificación de despliegue.

**[DECISION]** Los pedidos persisten snapshots embebidos (`producto` y `categoria`) en lugar de referencias vivas. Esto garantiza el cumplimiento del requisito DA05 (integridad histórica): si una categoría o producto se renombra, desactiva o elimina posteriormente, los pedidos existentes preservan intactas las especificaciones exactas bajo las cuales fueron contratados.

### 3. Business Logic Layer (`server/src/modules/*/service.ts`)

La lógica de negocio reside estrictamente en los servicios desacoplados de los controladores:

| Servicio | Responsabilidades Principales |
|---|---|
| `auth.service.ts` | Normalización de email, verificación de no duplicidad, hasheo con bcrypt, comparación de hashes y firma de tokens JWT; sella `autorizacionDatos` al registrar (el cliente envía `aceptaDatos`). |
| `catalog.service.ts` | Filtrado por familia y visibilidad (`activo`), validación de unicidad, borrado lógico/físico de productos y actualización de dimensiones base. |
| `pedidos.service.ts` | Validación de existencia y estado activo de producto/categoría, subida paralela a Cloudinary, persistencia de snapshots embebidos, tabla `TRANSICIONES` de la máquina de estados, compuertas de `confirmado` y `en_produccion` (`faltantesParaAvanzar`), requisitos por familia (`pedidos.requisitos.ts`), concurrencia optimista (un `save()` que pierde la carrera da 409), control de aprobación de dimensiones personalizadas y registro atómico de auditoría en `historialEstados`. |

### 4. Data Access Layer & Persistence (`server/src/models/`)

Acceso a datos a través de esquemas Mongoose fuertemente tipados:

| Modelo | Archivo | Responsabilidad / Particularidades |
|---|---|---|
| `Usuario` | `models/Usuario.ts` | Usuarios del sistema (`cliente` / `administrador`). `password` tiene `select: false` e indexación única sobre `email`. `toJSON` elimina el hash para prevenir fugas accidentales. |
| `Categoria` | `models/Categoria.ts` | Familias canónicas (`toppers`, `superficies`, `senaletica`, `papeleria`), estado `activo` para soft-delete e índice compuesto `{ familia: 1, activo: 1 }`. |
| `Producto` | `models/Producto.ts` | Catálogo de productos con referencia a `Categoria`, especificaciones técnicas libres (Map) y esquema dual de precios (unitario o escalas por volumen). |
| `Contador` | `models/Contador.ts` | Series consecutivas (hoy, el número corto de pedido) con `$inc` atómico. |
| `Pedido` | `models/Pedido.ts` | Documento central con snapshots embebidos (`ICategoriaEmbebida`, `IProductoEmbebido`), subdocumentos de dimensiones y recursos adjuntos, máquina de estados e historial de auditoría inmutable. |

### 5. Database Layer (MongoDB Atlas + Mongoose)

```mermaid
erDiagram
    Usuario ||--o{ Pedido : "cliente realiza"
    Categoria ||--o{ Producto : "clasifica (referencia viva)"
    
    Usuario {
        ObjectId _id PK
        string nombre
        string email UK
        string password "select: false"
        string rol "cliente | administrador"
        Date fechaRegistro
    }

    Categoria {
        ObjectId _id PK
        string nombre
        string descripcion
        string familia "toppers | superficies | senaletica | papeleria"
        Array dimensionesBase "subdocumento IDimensionBase"
        boolean activo
    }

    Producto {
        ObjectId _id PK
        string nombre
        string descripcionTecnica
        ObjectId categoria FK
        Map especificacionesTecnicas
        Array imagenes "URLs Cloudinary"
        Object precio "unitario / escalas"
        boolean activo
    }

    Pedido {
        ObjectId _id PK
        ObjectId cliente FK
        Object producto "snapshot embebido"
        Object categoria "snapshot embebido"
        string descripcion
        Object dimensiones "valor, unidad, esDimensionPersonalizada"
        number cantidad
        string colores
        string materiales
        Array imagenesReferencia "subdocumentos IImagenReferencia"
        string estado "enum EstadoPedido"
        Object contacto "snapshot: nombre, telefono"
        Object entrega "metodo, detalle"
        Date fechaSolicitud
        Date fechaDeseada "lo que pidio el cliente"
        Date fechaEntrega "acordada, la fija el taller"
        Object pago "anticipo: monto, medio, registradoEn"
        Date contactadoEn "primer contacto del taller"
        boolean confirmacionDimensionPersonalizada
        Array historialEstados "subdocumentos IHistorialEstado"
    }
```

- **Políticas de Eliminación**: Desactivación lógica (`activo: false`) en categorías y productos para preservar la integridad referencial.
- **Índices de Alto Rendimiento**:
  - `Usuario`: `{ email: 1 }` (único).
  - `Categoria`: `{ familia: 1, activo: 1 }`.
  - `Producto`: `{ categoria: 1, activo: 1 }`.
  - `Pedido`: `{ cliente: 1, estado: 1 }`, `{ estado: 1, fechaSolicitud: -1 }`, `{ 'dimensiones.esDimensionPersonalizada': 1 }`.

### 6. Client Layer & Hooks (`client/src/`)

- **`AuthContext.tsx`**: Provee el estado global de autenticación (`usuario`, `autenticado`), exponiendo `login`, `registrar` y `logout`.
- **`lib/api.ts`**: Cliente HTTP wrapper sobre `fetch` que administra el token en memoria (`_token`), inyecta cabeceras `Authorization: Bearer <token>` y gestiona serialización JSON y `FormData`.
- **`components/shared/ProtectedRoute.tsx`**: Enrutador de protección que valida sesión activa y rol de usuario, redirigiendo a `/login` o a la ruta designada por `RUTA_INICIO_POR_ROL`.
- **`hooks/useCatalogo.ts`**: Hook de consulta del catálogo con cancelación de peticiones desfasadas (`cleanup flag`) y filtrado por familia.
- **`lib/precio.ts`**: Lógica de cálculo de precios del lado cliente, soportando productos de precio unitario directo y productos con escalas por volumen (familia `superficies`, mínimo 12 unidades).
- **`components/ui/Dialog.tsx` y `Snackbar.tsx`**: diálogo modal con foco atrapado (reemplaza `window.confirm`) y aviso de una línea con región viva (`useSnackbar().avisar`), montado en `App.tsx`.
- **`lib/politicas.ts` y `lib/horario.ts`**: números del taller en un solo lugar y cálculo de la promesa de contacto anclada al horario, en hora de Colombia. El horario sale de `HORARIO_SEMANAL` (lunes a viernes de 8 a 6, sábados de 8 a 4, domingos y festivos sin servicio; `CIERRES_ADICIONALES` para otros cierres anuales, hoy el 31 de diciembre) y toda decisión de "atiende o no" pasa por `horarioDelDia`. Los festivos se calculan (`festivosDelAnio`: Pascua y Ley Emiliani). El servidor repite el cálculo en `modules/pedidos/diasSinServicio.ts` para rechazar una `fechaDeseada` en domingo, festivo o cierre anual.
- **`components/acceso/`, `lib/retorno.ts`, `lib/validarAcceso.ts`, `lib/politicaDatos.ts` y `components/ui/Casilla.tsx`**: registro e ingreso. `PantallaAcceso` y `Constancia` enmarcan `RegistrarPage` y `LoginPage`; `FormularioIngreso` también vive en el diálogo de sesión vencida de `PedidoFormPage`. `rutaDeRetorno`/`conRetorno` validan y escriben `?redirect=` (lo usan `ProtectedRoute` y `ProductoDetailPage`); `validarAcceso.ts` espeja la validación del servidor y traduce errores por código HTTP (`errorDeAcceso`); `politicaDatos.ts` es el texto de la ruta pública `/datos` (`DatosPage`), con una prueba que falla en PR a `main` mientras queden `[PENDIENTE]`. El registro envía `aceptaDatos: true` junto con nombre, correo y contraseña.
- **`lib/pedidoAdmin.ts` y `components/admin/AcuerdoDialog.tsx`**: reglas del panel de Taller (espejo de `faltantesParaAvanzar` con los mismos textos, cola sin contactar, solicitudes vencidas) y el diálogo que asienta fecha con hora, entrega y anticipo. `AdminPedidosPage` muestra cada compuerta como botón deshabilitado con "Falta: ..." y confirma avances y cancelaciones en `Dialog`.
- **`pages/PedidoFormPage.tsx`, `hooks/useSolicitud.ts` y `components/pedido/`**: formulario de solicitud en cuatro momentos (qué, cómo, cuándo, repaso). La página es la carcasa (producto, anillo de progreso, momento activo, barra de acciones, hoja de resumen lateral hasta el repaso, pantalla de éxito con "Lo que enviaste"); `useSolicitud` guarda el estado en memoria, lee el paso de `?paso=` sin dejar saltar momentos sin validar, valida cada momento con `lib/validarSolicitud.ts` y envía una sola vez. Los errores del servidor pasan por la lista blanca de `lib/errorEnvio.ts`. La fecha deseada se elige en `TiraDias` (14 días con servicio como atajo) o en `CalendarioMes` (calendario de mes hasta un año, `ultimaFechaPermitida`); ambos usan `esDiaConServicio` y `primerDiaDisponible` de `lib/horario.ts`, y los días sin servicio quedan deshabilitados. `HojaResumen` es fija (`fija`) solo en el panel lateral.
- **Mapeos de Presentación Centralizados (`types/index.ts`)**: `ETIQUETAS_ESTADO`, `ETIQUETAS_FAMILIA` y `CLASES_ESTADO`, garantizando que ninguna etiqueta o color de estado se declare de forma literal en componentes.

---

## Security Architecture

### In-Memory JWT Authentication

El sistema implementa autenticación JWT sin persistencia en almacenamiento web (`localStorage` o `sessionStorage`) ni cookies:

| Contexto | Implementación | Módulo |
|---|---|---|
| Emisión y Verificación Backend | `jsonwebtoken` (HMAC SHA-256) | `server/src/lib/jwt.ts` |
| Almacenamiento Cliente | Variable en memoria del módulo (`_token`) | `client/src/lib/api.ts` |
| Manejo de Estado en UI | React Context (`AuthProvider`) | `client/src/contexts/AuthContext.tsx` |

- **Ventaja de Seguridad**: Neutraliza el robo persistente de tokens frente a ataques XSS. Si la pestaña se cierra o recarga, el token se descarta inmediatamente por diseño.
- **Mitigación CSRF**: Al enviarse explícitamente mediante encabezados `Authorization: Bearer <token>` en lugar de cookies implícitas del navegador, los endpoints quedan inherentemente protegidos contra ataques Cross-Site Request Forgery estándar.

### RBAC (Role-Based Access Control)

El sistema define 2 roles canónicos: `cliente` y `administrador`.

- **En Backend**: Evaluado mediante `requireAuth` + `requireRol('administrador')`.
- **En Frontend**: Enrutamiento protegido vía `ProtectedRoute` con redirección contextual:
  - Clientes intentando acceder a `/admin/*` son redirigidos a `/mis-pedidos`.
  - Administradores en rutas no privilegiadas son orientados a `/admin/pedidos`.

### File Upload Hardening

La subida de archivos en `server/src/middleware/upload.ts` implementa defensa en profundidad:

1. Límite de tamaño: 5 MB por archivo, máximo 3 archivos por petición.
2. Almacenamiento en memoria: No se crean archivos temporales en el disco del servidor.
3. Validación de cabecera MIME: Filtra peticiones que no declaren `image/jpeg`, `image/png` o `image/webp`.
4. Inspección binaria de magic bytes: Verifica que el buffer inicie con la firma real del tipo declarado (JPEG, PNG o WebP), de modo que un PNG que declara ser JPEG se rechaza, impidiendo la carga de ejecutables o scripts disfrazados.
5. Topes de píxeles: `inspeccionarImagen` lee ancho y alto declarados en la cabecera sin decodificar y rechaza más de 16 MP o 4096 px de lado (un PNG de 33 bytes que declara 30000 x 30000 no llega a Cloudinary).
6. Concurrencia y tiempos: `limitarSubidasEnCurso` admite 4 peticiones con fotos a la vez y 1 por cuenta, y corta las subidas que bajan de ~1 KB/s o tardan más de 60 s en llegar; el servidor corta cabeceras a los 20 s y la petición a los 120 s.
7. Transmisión directa a Cloudinary: Carga por stream (sin copia en base64) en la carpeta aislada `taju/pedidos`, con transformación entrante de 2000 px máximo y calidad automática: lo guardado es la imagen re-codificada, no el archivo original.

---

## Deployment & CI/CD Pipeline

- **Target Platforms** (desplegado):
  - Servidor: Render (free tier), rama `main`.
  - Cliente: Vercel, rama `main`.
  - Base de Datos: MongoDB Atlas Cluster (`taju-dev` y `taju-prod` como databases del mismo cluster).
  - Medios: Cloudinary Media Storage.
- **CI Workflow** (`.github/workflows/ci.yml`):
  El flujo de integración continua se dispara en pushes y PRs hacia las ramas `main` y `dev`, ejecutando dos jobs independientes:
  1. **Job `client`**:
     - `pnpm install --frozen-lockfile`
     - `pnpm --filter taju-client lint`
     - `pnpm --filter taju-client typecheck`
     - `pnpm --filter taju-client build`
     - `pnpm --filter taju-client test`
  2. **Job `server`**:
     - `pnpm install --frozen-lockfile`
     - `pnpm --filter taju-server lint`
     - `pnpm --filter taju-server typecheck`
     - `pnpm --filter taju-server test`
     - `pnpm --filter taju-server build`
- **Keep-alive Workflow** (`.github/workflows/keep-alive.yml`): ping a `/health` cada 10 min para evitar el cold start del free tier de Render durante pruebas de usuario. Ver Known Limitations.

### Supply Chain Security

- **Pnpm Workspaces**: Configuración con `allowBuilds` estricto en `pnpm-workspace.yaml`.
- **Dependencias Exactas**: Todas las dependencias en `package.json`, `client/package.json` y `server/package.json` están fijadas con versiones exactas (sin comodines `^` o `~`).
- **Instalaciones Deterministas**: Uso obligatorio de `--frozen-lockfile` en entornos CI para evitar desincronizaciones silenciosas del árbol de paquetes.

---

## Known Limitations & Technical Debt

| Área | Asunto | Impacto | Mitigación / Estado |
|---|---|---|---|
| Auth Client | Sesión volátil en memoria | Al recargar la página (`F5`), el usuario pierde la sesión activa y debe volver a ingresar sus credenciales | Decisión de diseño asumida para seguridad de taller; mitigada por flujo rápido de login y token de 8h |
| CORS | Configuración permisiva solo fuera de producción | `cors()` sin restricción de origen en `server/src/app.ts` durante desarrollo, para permitir previews sin dominio fijo. En `NODE_ENV=production` exige `CLIENT_URL` y solo ese origen recibe el header; la app falla al armarse si falta la variable | Resuelto |
| Catálogo | Miniatura por orden de arreglo | La primera imagen del arreglo `imagenes[0]` actúa como portada del producto | Mitigado por convención operativa de carga; evaluar selector explícito de imagen principal a futuro |
| Testing Suite | Sin E2E ni cobertura mínima exigida | Vitest cubre unidades e integración (server con mongodb-memory-server, client con jsdom + Testing Library) y corre en CI; no hay pruebas de navegador real | Definir umbral de cobertura y evaluar E2E cuando el flujo de pedidos se estabilice |
| Pedidos | Ventana breve de imagen huérfana en carreras simultáneas | `crearPedido` sube a Cloudinary antes de la transacción; si dos envíos idénticos llegan a la vez, el perdedor recibe 409 y `eliminarImagen` borra sus imágenes en el catch (best-effort, `Promise.allSettled`) | Mitigado: el chequeo previo corta reintentos secuenciales y el catch limpia el caso simultáneo. Si el borrado en Cloudinary falla, queda huérfana igual — sin reintento ni job de barrido |
| Infraestructura | Cold start del free tier de Render | El servidor duerme tras ~15 min sin tráfico; el primer request tras eso puede tardar 30-60s+ o dar timeout del lado del cliente | Mitigado con `keep-alive.yml` (ping cada 10 min). Tradeoff aceptado: consume horas gratis de Render más rápido; definitivo solo con plan pago (sin spin-down) |
| Base de datos | Sin respaldos administrados en Atlas M0 (QS-11) | Una pérdida de datos solo se recupera con un volcado manual previo | Riesgo aceptado con respaldo manual de `mongodump`; ver `.docs/Tecnico/06-respaldo-y-recuperacion.md` |

---

## Verification Command Checklist

Antes de commitear cambios arquitectónicos o de código:

1. `pnpm lint` — Valida reglas de estilo y buenas prácticas ESLint en cliente y servidor.
2. `pnpm typecheck` — Ejecuta `tsc --noEmit` garantizando ausencia de errores de tipos en TypeScript.
3. `pnpm build:client` — Compila y empaqueta el frontend con Vite asegurando un build de producción limpio.
4. `pnpm --filter taju-server build` — Compila el backend de TypeScript a JavaScript en `server/dist/`.
