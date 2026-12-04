# Dashboard de Gastos

Web personal para registrar y analizar gastos mensuales, con cuentas de usuario y datos en
Supabase. Textos de la web y conversaciones con el usuario en **español**.

- Web: https://xweke.github.io/dashboard-gastos/ (GitHub Pages, rama `main`, raíz, sin build)
- Repo: https://github.com/xWeke/dashboard-gastos
- Supabase: proyecto `xslyugmpymyarehsewzi` (https://supabase.com/dashboard/project/xslyugmpymyarehsewzi)

## Stack

Todo está en **un único `index.html`** (HTML + `<script>` en línea), sin npm ni build:

- **Tailwind** por CDN (`cdn.tailwindcss.com`)
- **Supabase JS v2** por CDN: auth + base de datos (cliente `db`, clave anon en el propio HTML)
- **Chart.js 4.4.0**: donut por categoría, tendencia y gasto diario
- **SheetJS (xlsx 0.18.5)**: exportar a Excel

Hay **dos** `<script>` de Chart.js y los dos hacen falta: el de la línea ~9 es para la página y
el de dentro de `exportPDF()` (escapado como `<\/script>`) va en la ventana nueva que genera el
informe PDF. No es un duplicado.

## Estilo visual: «Enterprise» (claro + oscuro)

- Inspirado en la skill Enterprise de typeui.sh (no instalada; aplicado a mano). El estilo
  anterior (fondo crema `#f0ebe3`, botones negros) está guardado en la rama git **`estilo-clasico`**.
- **Todo el color sale de tokens CSS** en el `<style>` del `<head>`: `:root` (claro) y `html.dark`
  (oscuro): `--bg`, `--panel`, `--panel-solido`, `--panel-2`, `--campo`, `--linea(-fuerte)`, `--t1`,
  `--t2`, `--suave`, `--tenue`, `--primario` (`#0c5cab`), `--primario-claro`, `--area`, `--barra`.
- El HTML sigue usando clases de Tailwind de gris/blanco (`bg-white`, `text-gray-800`,
  `border-gray-200`, `bg-gray-900`…); la hoja las **reasigna a los tokens** con selectores
  prefijados con `html` (más específicos que Tailwind, sin `!important`). Al añadir HTML nuevo,
  usar esas mismas clases y se adaptará solo a los dos temas.
- Tipografía: **IBM Plex Sans**; cifras en **IBM Plex Mono** (clase `.num` o por id en el resumen).
- Categorías: `.cat-card` (franja de su color a la izquierda) y `.cat-chip` (icono con tinte),
  ambos leen `--c` (el `color` de `CATEGORIES`) en `style`.
- Gráficas: leen los colores con `colorTema('--token')` al pintarse; `applyDark()` llama a
  `renderAll()` para repintarlas al cambiar de tema.
- Tema inicial: preferencia guardada (`localStorage gastos_dark`) o, si no hay, la del sistema;
  se fija en un script del `<head>` antes de pintar (sin parpadeo).
- El informe PDF (`exportPDF`) tiene sus propios estilos y no usa estos tokens.

## Datos (tablas de Supabase)

| Tabla | Uso |
|---|---|
| `expenses` | Gastos (`cat`, importe, fecha, nota…; `group_id` para series recurrentes) |
| `fixed_expenses` | Cuotas fijas mensuales; el gasto del mes se genera solo al cargar si ya ha llegado el día (`generatePendingFixedExpenses`) |
| `budget` | Presupuesto por mes |
| `profiles` | Nombre, apellidos y teléfono del usuario (se crea al registrarse; editable en Ajustes) |
| `savings` | Movimientos de ahorro (aportación +, retirada −); un gasto de categoría **Ahorro** crea uno vinculado por `expense_id` |
| `investment_purchases` | Compras de inversión. **La vista de inversiones se quitó** (se rehará); solo queda el borrado en cascada al eliminar un gasto de categoría Inversiones |

Al borrar un gasto se borra también su registro vinculado en `savings` / `investment_purchases`.

## Funcionalidades

- Login / registro / cierre de sesión con Supabase Auth; **cierre automático tras 30 min de
  inactividad** (`INACTIVITY_LIMIT_MS`).
- Categorías en el objeto `CATEGORIES` (etiqueta, color, icono y presupuesto orientativo):
  vivienda, comida, transporte, ocio, educacion, compras, facturas, creditos, ahorro, salud,
  viajes, regalos, inversiones, suscripciones, otras. Para añadir una, basta con añadirla ahí.
- Gasto puntual, **fijo** (cuota mensual sin fin) o **recurrente** (día del mes + «repetir hasta»);
  las series recurrentes se pueden cancelar desde un mes en adelante.
- **Cabecera**: marca · pestañas **Gastos / Ahorro** (`showGastosView` / `showSavingsView`,
  `marcarPestana`) · selector de mes `‹ Mes Año ›` (`cambiarMes`, `irAMesActual`; el punto azul
  indica que no estás en el mes actual) · menú ☰ (`#appMenu`: presupuesto, cuotas fijas,
  recurrentes, exportar, ajustes, modo oscuro, cerrar sesión).
- Vista Gastos dividida en 4 secciones con **menú inferior** fijo (`#navInferior`, `irSeccion()`;
  solo se ve en Gastos) y un botón central **＋** para añadir gasto:
  - `#sec-resumen`: donut y cifras del mes, «Dónde se va» (top 4 categorías) y «Últimos gastos» (5)
    → `renderResumen()`.
  - `#sec-categorias`: rejilla solo con las categorías con gasto, de mayor a menor; la barra es el
    % que se lleva del **presupuesto total del mes** (o del gasto total si no hay presupuesto); el
    `budget` de `CATEGORIES` no se usa ahí; «Ver todas» muestra las vacías.
  - `#sec-movimientos`: buscador + periodo y lista **agrupada por día** con total diario
    (`filaMovimiento()` pinta cada fila, también en el resumen). El buscador busca en todos los
    gastos de cualquier mes (descripción, nota o categoría, sin tildes).
  - `#sec-graficas`: tendencia y día a día. Las gráficas se repintan al mostrar su sección
    (en una sección oculta no tienen tamaño).
- Modo oscuro (`applyDark` / `toggleDark`), exportación a **Excel** y **PDF**.
- En iOS se bloquea el zoom por gesto (Safari ignora el meta viewport).

## Atajo de iOS (Apple Pay → gasto)

- Edge Function `add-expense-shortcut` en Supabase (desplegada desde el editor del dashboard, no
  está en este repo).
- Atajo «Añadir gasto» (importe → categoría → POST a la function) disparado por una automatización
  al acercar una tarjeta de Cartera para pagar.
- **Solo funciona para un usuario** (el del propio dueño); no está pensado para más usuarios tal cual.
- Pendiente: registrar también los pagos online con la tarjeta Imagin usando su notificación como
  disparador. Falta decidir entre leer importe/comercio del texto (automático pero frágil) o solo
  disparar el atajo y meter los datos a mano.

## Convenciones

- Importes como número; formato `es-ES` con `fmt()` (`1.234,56 €`). Fechas `YYYY-MM-DD`.
- IDs con `crypto.randomUUID()`.
- Las operaciones con la base van en funciones `db*` (`dbInsertExpense`, `dbLoadBudget`…).
- Tras cambiar datos se repinta con `renderAll(month)`.
- Probar abriendo `index.html` en el navegador (requiere iniciar sesión). Publicar = `git push`.
