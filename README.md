# Tesoros Infantiles 🧸

Tienda online de juguetes, libros, material escolar y aprendizaje infantil, construida con
**React + Vite + Tailwind CSS + Supabase**. El cierre de venta se realiza por WhatsApp
(no incluye pasarela de pago en línea).

---

## 1. Requisitos

- Node.js 18 o superior
- Una cuenta en [Supabase](https://supabase.com)
- Una cuenta en [Netlify](https://netlify.com) (para desplegar)

---

## 2. Configuración de Supabase

### 2.1. Crear el proyecto
1. Entra a [supabase.com](https://supabase.com) y crea un nuevo proyecto.
2. Guarda la **Project URL** y la **anon public key** (Settings → API) — las usarás en el paso 4.

### 2.2. Ejecutar las migraciones SQL
1. Ve a **SQL Editor → New query**.
2. Copia y ejecuta el contenido de `supabase/migrations/001_init.sql`.
   Esto crea las tablas `products`, `categories`, `orders`, activa RLS y agrega las
   4 categorías iniciales.
3. Copia y ejecuta el contenido de `supabase/migrations/003_age_groups.sql`.
   Esto agrega la columna `age_groups` a `products`, usada por el filtro de
   grupo etario (0-12 meses, 1-2, 2-3, 3-4, 4-5, 5-6 años) del catálogo y del
   panel admin.
4. **Si ya tenías la tienda funcionando (Versión 1)**, copia y ejecuta también
   `supabase/migrations/004_v2_patch.sql`. Este parche es **idempotente y no
   destructivo**: solo agrega columnas nuevas con `ADD COLUMN IF NOT EXISTS`
   (columna `condition` en `products`, y `address_type`, `delivery_medium`,
   `carrier_company`, `pickup_location`, `pickup_address_to_confirm` en
   `orders`). No borra ni modifica ningún dato existente, y se puede volver a
   ejecutar sin errores ni duplicados.
   Si estás desplegando la tienda **desde cero**, puedes ejecutar este script
   igual — simplemente no encontrará nada que migrar de una v1 previa, pero
   deja las columnas listas.
5. **Versiones posteriores (V3 a V7):** ejecuta en orden las migraciones `005` a `023`
   (todas idempotentes). No vuelvas a ejecutar `010` ni `012` después de la `015`.
   La `019_v7_settings.sql` (V7) agrega el rango configurable de «Stock bajo» y los
   textos del Catálogo PDF a `store_settings`. La `020_v7_meta_connection.sql` (V7 · M1)
   crea las tablas de la conexión con Facebook (`meta_connections`, `meta_secrets`,
   `meta_oauth_states`); los tokens solo los puede leer el servidor. La
   `021_v7_meta_sources.sql` (V7 · M2) guarda lo leído de Facebook (`meta_runs`,
   `meta_source_items`); no toca los productos. La `022_v7_meta_candidates.sql` (V7 · M3)
   agrega los productos detectados (`meta_candidates`) y las reglas del catálogo
   (`meta_keyword_rules`). La `023_v7_meta_review.sql` (V7 · M4) agrega la confirmación por
   publicación y los datos de producto de cada ficha revisada (categoría, stock…). La
   `024_v7_meta_import.sql` (V7 · M5) agrega la importación como borrador (RPC
   `meta_import_candidate`, `meta_images`, `meta_product_links`), la galería de fotos de la
   página y el enlace manual de Marketplace. Solo se copian al Storage las imágenes elegidas
   de los productos importados (carpeta `products/meta/`). La
   `025_v7_meta_duplicates.sql` (V7 · M5b) agrega el manejo de posibles duplicados («Descartar por
   duplicado», «Confirmar para importar») y hace que la base de datos lleve la cuenta real de productos de
   cada publicación (incluidos los agregados a mano). La `026_v7_meta_post_link.sql` (V7 · M5c)
   agrega el enlace «Ver en Facebook» que se puede poner a mano en un producto del catálogo. La
   `027_v7_meta_groups_emojis.sql` (V7 · M5d) fija los grupos de posibles duplicados, agrega «No pertenece a
   este grupo» y la opción de importar la descripción con o sin emojis. **Ejecútala antes de desplegar.** La
   `028_v7_meta_reimport.sql` (V7 · M5e) devuelve a «Listos para importar» la ficha de un producto eliminado en
   Productos, para volver a importarlo reutilizando sus fotos.
   La `029_v7_product_delete.sql` (V7 · M5f) permite «Eliminar producto y sus fotos» y borra del Storage las fotos
   quitadas en «Editar producto» que ningún otro producto usa.
   La `030_v7_age_range.sql` (V7 · FASE 1) agrega la edad mínima y máxima en meses (`min_age_months`,
   `max_age_months`) y convierte los grupos etarios anteriores. **Ejecútala antes de desplegar.**
   La `031_v7_admin_product_counts.sql` (V7 · FASE 4) agrega la función de solo lectura que cuenta los productos
   por categoría en Administración → Productos.
   La `032_v7_catalog_pdf.sql` (V7 · FASE 5) agrega «Desc. Catálogo PDF» (productos y Facebook → Revisar producto),
   el texto «Tienda online» del encabezado del PDF y hace que la importación de Facebook copie el resumen. **Ejecútala antes de desplegar.**

### 2.3. Configurar Storage (imágenes)
1. Ve a **Storage → New bucket**.
2. Nómbralo exactamente `product-images` y márcalo como **público**.
3. Vuelve a **SQL Editor** y ejecuta el contenido de `supabase/migrations/002_storage.sql`
   (agrega las políticas de lectura pública y escritura solo para usuarios autenticados).

### 2.4. Crear el primer usuario administrador
El registro público está deshabilitado a propósito: solo tú controlas quién entra al panel.
1. Ve a **Authentication → Users → Add user**.
2. Ingresa el correo y una contraseña para tu cuenta de administrador.
3. Con ese correo y contraseña podrás iniciar sesión en `/admin/login`.

> Para agregar más administradores en el futuro, repite este paso desde el dashboard de Supabase.

---

## 3. Configuración local del proyecto

```bash
# 1. Instalar dependencias
npm install

# 2. Crear el archivo de variables de entorno
cp .env.example .env
```

Edita `.env` con los datos de tu proyecto de Supabase:

```
VITE_SUPABASE_URL=https://tu-proyecto.supabase.co
VITE_SUPABASE_ANON_KEY=tu-anon-key-aqui
```

```bash
# 3. Correr en modo desarrollo
npm run dev
```

La tienda estará disponible en `http://localhost:5173` y el panel admin en
`http://localhost:5173/admin/login`.

---

## 4. Cargar tus productos

1. Entra a `/admin/login` con tu cuenta de administrador.
2. Ve a **Categorías** y ajusta/agrega las que necesites (ya vienen 4 precargadas).
3. Ve a **Productos → Nuevo producto** y comienza a cargar tu catálogo (nombre, precio,
   categoría, stock, variantes como talla/edad/color, y hasta 4 imágenes por producto).

---

## 5. Desplegar en Netlify

### Opción A: desde el dashboard de Netlify
1. Sube este proyecto a un repositorio de GitHub/GitLab.
2. En Netlify: **Add new site → Import an existing project** y conecta el repositorio.
3. Build command: `npm run build` — Publish directory: `dist` (ya está en `netlify.toml`).
4. En **Site settings → Environment variables**, agrega:
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_ANON_KEY`
5. Despliega. Netlify usará automáticamente `netlify.toml` (incluye el redirect necesario
   para que las rutas de React Router funcionen).
6. **Módulo «Importar desde Facebook» (V7):** necesita variables **solo de servidor**
   (`META_*`, `SUPABASE_SERVICE_ROLE_KEY`, `ADMIN_EMAILS`). Los nombres están en
   `.env.example` y los pasos en `ENTREGA_V7-M1.md`. Los valores secretos se cargan solo
   en Netlify, marcados como secretos; nunca con prefijo `VITE_` ni en el repositorio.
   Las funciones están en `netlify/functions/` y su código común en `netlify/lib/meta/`.
   `meta-import` (M5) crea los borradores y actualiza las fotos del catálogo; usa las mismas
   variables que las demás funciones de Facebook (no hay variables nuevas).
   En local, `npm run dev` no ejecuta funciones: para probarlas usa `netlify dev`.

### Opción B: Netlify CLI
```bash
npm install -g netlify-cli
netlify deploy --build
netlify env:set VITE_SUPABASE_URL "https://tu-proyecto.supabase.co"
netlify env:set VITE_SUPABASE_ANON_KEY "tu-anon-key-aqui"
netlify deploy --prod
```

---

## 6. Editar el número de WhatsApp

El número está centralizado en `src/lib/whatsapp.js`:

```js
export const WHATSAPP_NUMBER = '59169413321' // formato internacional, sin '+' ni espacios
```

---

## 7. Estructura del proyecto

```
tesoros-infantiles/
├── src/
│   ├── components/
│   │   ├── Layout/     → Navbar, Footer, Layout general
│   │   ├── Product/    → Tarjeta de producto, grid, carrusel de imágenes
│   │   ├── Cart/       → Fila de producto en el carrito
│   │   ├── Admin/      → Layout admin, modales de producto/categoría
│   │   └── UI/         → Logo, botones, spinner, estados vacíos
│   ├── pages/           → Home, Tienda, Detalle, Carrito, Pedido, 404
│   │   └── admin/        → Dashboard, Productos, Categorías, Pedidos
│   ├── hooks/           → useProducts, useCategories
│   ├── context/         → CartContext (carrito + localStorage), AuthContext
│   ├── lib/              → cliente de Supabase, helpers de WhatsApp
│   └── styles/           → index.css (Tailwind + tokens de diseño)
├── supabase/
│   └── migrations/       → SQL de tablas, RLS y Storage
└── netlify.toml
```

---

## 8. Notas

- El carrito se guarda en `localStorage`, así que no se pierde al cerrar la pestaña.
- Los pedidos enviados desde el formulario se guardan automáticamente en la tabla `orders`
  como respaldo — el panel admin solo permite **consultarlos**, no editarlos.
- Si Supabase falla al guardar un pedido, el pedido igual se envía por WhatsApp (no se
  bloquea la venta por un problema técnico).
- Cada producto del catálogo muestra su stock (con aviso de "¡Últimas unidades!" cuando
  quedan 5 o menos) y un botón **"Consultar Producto…"** que abre WhatsApp con el nombre,
  precio, edad recomendada, stock e imagen de ese producto específico.
- El botón "Agregar al carrito" está siempre visible en cada tarjeta (no depende de pasar
  el mouse por encima) y se deshabilita automáticamente cuando el stock es 0.
- El grupo etario de cada producto se asigna desde el panel admin (Productos → Nuevo/Editar)
  y se puede filtrar desde la tienda pública.
- **Condición del producto** (`Nuevo`, `Usado`, `Oferta Nuevo`, `Oferta Usado`): se asigna
  desde el panel admin y se muestra con un badge de color en el listado, el detalle del
  producto, el carrito y el resumen del pedido.
- **Ícono de carrito unificado**: todo el proyecto usa un único componente
  (`src/components/UI/CartIcon.jsx`). Si quieres reemplazarlo por un ícono personalizado,
  solo edita ese archivo — no hace falta tocar ningún otro componente. La cabecera además
  muestra el texto "Ver Carrito" junto al ícono, en desktop y mobile.
- **Formulario "Finalizar Pedido" (v2)**: el primer campo es el método de entrega
  (Retiro en Tienda es la opción por defecto). Según lo que elija el cliente, se despliegan
  campos distintos:
  - *Envío a Domicilio*: Cercado/Cochabamba (con Delivery o Guarda Equipaje + dirección) o
    Provincia/Otro Departamento (empresa de transporte + provincia).
  - *Retiro en Tienda*: selector de punto de retiro, con un campo adicional de dirección a
    confirmar si elige "Otro Lugar".
  El campo "Referencia de ubicación" fue eliminado. Al enviar, el pedido se guarda en
  Supabase (tabla `orders`, incluyendo las columnas nuevas del parche v2) y se abre
  WhatsApp con el mensaje formateado, en una sola acción.
