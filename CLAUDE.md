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
- **Chart.js 4.4.0**: tendencia y gasto diario (y la gráfica del informe PDF)
- **SheetJS (xlsx 0.18.5)**: exportar a Excel

Hay **dos** `<script>` de Chart.js y los dos hacen falta: el de la línea ~9 es para la página y
el de dentro de `exportPDF()` (escapado como `<\/script>`) va en la ventana nueva que genera el
informe PDF. No es un duplicado.

## Estilo visual: «banca» (claro + oscuro)

- Inspirado en apps de banca (referencia del usuario: la app de su banco), sin copiar marca ni logo:
  fondo gris claro, tarjetas blancas de 20px de radio sin bordes ni sombras, texto negro, cifras
  grandes en negrita, iconos de línea en **círculos negros con acento verde**, enlaces azules
  subrayados («Ver todas», «Mostrar más»), botones principales negros en píldora. Nada de emojis
  en pantalla, mayúsculas espaciadas, degradados ni arcoíris de colores.
- El primer estilo (fondo crema `#f0ebe3`, botones negros) está en la rama git **`estilo-clasico`**.
- **Logo**: anillo en porciones (blanco + verde) sobre negro → `icono.svg` (login y favicon) y
  `apple-touch-icon.png` (180×180, cuadrado: iOS redondea las esquinas; nombre en la pantalla de
  inicio: «Gastos»). Si se cambia el SVG, regenerar el PNG (p. ej. con sharp) y no usar
  `pathLength` en el SVG: los conversores a PNG lo ignoran. Las propuestas descartadas están en
  `maquetas/logos*.html` (fuera del repo).
- **Todo el color sale de tokens CSS** en el `<style>` del `<head>`: `:root` (claro) y `html.dark`
  (oscuro): `--bg`, `--panel`, `--panel-2`, `--campo`, `--linea(-fuerte)`, `--t1`, `--t2`, `--suave`,
  `--tenue`, `--tinta` (botones), `--circulo` / `--acento` (iconos), `--enlace`, `--rojo`,
  `--graf-linea`, `--graf-area`, `--graf-barra`.
- Fuente del sistema (San Francisco en iPhone); cifras con `font-variant-numeric: tabular-nums`
  (clase `.num`). `fmt()` pone siempre punto de miles (`1.684,56`).
- Iconos de categoría: `ICONOS_CAT` (SVG de línea) + `icoCat(cat)`; el `icon` emoji de
  `CATEGORIES` solo se usa en el informe PDF y en el desplegable de categoría.
- El HTML sigue usando clases de Tailwind de gris/blanco (`bg-white`, `text-gray-800`,
  `border-gray-200`, `bg-gray-900`…); la hoja las **reasigna a los tokens** con selectores
  prefijados con `html` (más específicos que Tailwind, sin `!important`). Al añadir HTML nuevo,
  usar esas mismas clases y se adaptará solo a los dos temas.
- Gráficas monocromas (línea negra/blanca; barras grises con el día de hoy en `--acento`).
- Gráficas: leen los colores con `colorTema('--token')` al pintarse; `applyDark()` llama a
  `renderAll()` para repintarlas al cambiar de tema.
- Tema inicial: preferencia guardada (`localStorage gastos_dark`) o, si no hay, la del sistema;
  se fija en un script del `<head>` antes de pintar (sin parpadeo).
- El informe PDF (`exportPDF`) tiene sus propios estilos y no usa estos tokens. **Se abre dentro de la app**
  (capa `#informe` con iframe `srcdoc`, botones Cerrar / Guardar PDF), no en ventana nueva: en el iPhone
  con la app en pantalla de inicio la ventana nueva no dejaba volver y `window.print()` no funcionaba.
  El PDF se genera al abrir el informe en un iframe oculto de 860px (`#informeGen`) con html2canvas +
  jsPDF (cdnjs), cortando las páginas A4 al final de filas/tarjetas; «Guardar PDF» usa el menú de
  compartir en móvil (`navigator.share` con el archivo) y descarga en ordenador. En pantallas
  estrechas (≤600px) el detalle oculta las columnas Categoría y Nota (`.col-cat`, `.col-nota`) y las
  muestra debajo de la descripción (`.sub`), para que el importe no quede fuera de la pantalla.

## Datos (tablas de Supabase)

| Tabla | Uso |
|---|---|
| `expenses` | Gastos (`cat`, importe, fecha, nota…; `group_id` para series recurrentes) |
| `fixed_expenses` | Cuotas fijas mensuales; el gasto del mes se genera solo al cargar si ya ha llegado el día (`generatePendingFixedExpenses`) |
| `budget` | Presupuesto por mes |
| `profiles` | Nombre, apellidos y teléfono del usuario (se crea al registrarse; editable en Ajustes) |
| `savings` | Movimientos de ahorro (aportación +, retirada −); un gasto de categoría **Ahorro** crea uno vinculado por `expense_id` (y se sincroniza al editar el gasto). Columna `tipo`: `'ajuste'` para los ajustes del total («Ajustar total») y `'externo'` para lo añadido desde la pestaña Ahorro con la casilla sin marcar («Lo aparto de lo que tengo para gastar este mes» al aportar / «Lo paso a la cuenta para gastarlo» al retirar; marcada → `'movimiento'`; al **aportar** marcada se crea además un gasto de categoría Ahorro vinculado, como desde «Añadir gasto», y al editar una aportación que cuenta en el mes sin gasto se le crea): suman al total pero **no** al ahorrado del mes ni a «Te quedan» (`cuentaEnMes`). Sí cuentan en el mes: los vinculados a un gasto de categoría Ahorro, las retiradas «para gastarlo» y las «Sacado del ahorro» del importador. Los antiguos sin tipo siguen contando |
| `incomes` | Ingresos que suman a lo disponible del mes (`amount`, `date`, `description`, `note`); RLS «ingresos propios» ([supabase/incomes.sql](supabase/incomes.sql)). Se añaden desde el menú («Añadir ingreso») o el importador («Sumar al presupuesto»); **no** tocan la cifra de `budget` |
| `savings_goal` | Objetivo de ahorro, una fila por usuario (`amount`, `name`, `target_month` AAAA-MM); RLS «objetivo propio» ([supabase/savings_goal.sql](supabase/savings_goal.sql)) |
| `investment_purchases` | Compras de inversión. **La vista de inversiones se quitó** (se rehará); solo queda el borrado en cascada al eliminar un gasto de categoría Inversiones |

Al borrar un gasto se borra también su registro vinculado en `savings` / `investment_purchases`.

## Funcionalidades

- **Pantalla de acceso** estilo app de banca: franja verde con el logo, tarjeta encima y hoja
  inferior «Opciones de acceso» (⋮: cambiar usuario, crear cuenta, modo oscuro). El dispositivo
  recuerda nombre, email y último acceso en `localStorage gastos_usuario` (`recordarUsuario` al
  entrar): saluda «Hola, X», oculta el email (`sr-only`, sigue ahí para el autorrelleno del
  llavero) y pide solo la contraseña. «Cambiar usuario» lo borra. Sin Face ID (decisión del usuario).
- Login / registro / cierre de sesión con Supabase Auth; **cierre automático tras 30 min de
  inactividad** (`INACTIVITY_LIMIT_MS`).
- Categorías en el objeto `CATEGORIES` (etiqueta, color, icono y presupuesto orientativo):
  vivienda, comida, transporte, ocio, educacion, compras, facturas, creditos, ahorro, salud,
  viajes, regalos, inversiones, suscripciones, otras. Para añadir una, basta con añadirla ahí.
- Gasto puntual, **fijo** (cuota mensual sin fin) o **recurrente** (día del mes + «repetir hasta»);
  las series recurrentes se pueden cancelar desde un mes en adelante.
- **Cabecera**: marca · pestañas **Gastos / Ahorro** (`showGastosView` / `showSavingsView`,
  `marcarPestana`) · selector de mes `‹ Mes Año ›` (`cambiarMes`; pulsar el mes abre `#selMes`: año con flechas, rejilla de 12 meses con punto verde en los que tienen gastos e «Ir al mes actual»; el punto azul
  indica que no estás en el mes actual) · menú del icono de usuario (`#appMenu`: presupuesto, cuotas fijas,
  recurrentes, exportar, ajustes, modo oscuro, cerrar sesión).
- Vista Gastos dividida en 4 secciones con **menú inferior** fijo (`#navInferior`, `irSeccion()`;
  solo se ve en Gastos) con un botón **Añadir** en el centro:
  - `#sec-resumen`: **gastado** del mes (negro; **sin** los gastos de categoría `ahorro`) y **ahorrado**
    (verde: suma de `savings` del mes, aportaciones − retiradas). Barra de presupuesto en dos tramos
    (negro gastado + verde ahorrado) con sus % debajo; «Te quedan» = presupuesto **+ ingresos del mes** (`incomes`) − gastado − ahorrado; el disponible (`disponibleDe(m)`) se usa también en la barra, el % de categorías, el ritmo del mes y la línea de presupuesto de «Mes a mes». accesos rápidos en círculos, «En qué
    gastas» (top 4 categorías) y «Últimos movimientos» (3)
    → `renderResumen()`.
  - `#sec-categorias`: lista solo con las categorías con gasto, de mayor a menor; la barra es el
    % que se lleva del **presupuesto total del mes** (o del gasto total si no hay presupuesto); el
    `budget` de `CATEGORIES` no se usa ahí; «Ver todas» muestra las vacías.
  - `#sec-movimientos`: buscador + periodo y lista **agrupada por día** con total diario
    (`filaMovimiento()` pinta cada fila, también en el resumen). El buscador busca en todos los
    gastos de cualquier mes (descripción, nota o categoría, sin tildes). Entre los gastos salen también, en verde y
    con +, las retiradas del ahorro que pasan al disponible (`esIngresoAhorro`: negativas, sin gasto y que cuentan en
    el mes) como «Sacado del ahorro» (`filaIngresoAhorro`; tocar = `editarAhorro`); no suman al gastado ni al contador. Igual los ingresos de `incomes` (`filaIngresoPpto`, tocar = `openIngresoModal`, que también sirve para añadirlos a mano).
  - `#sec-graficas` (`renderGraficas(month)`, todo sobre el mes elegido; «gastado» sin la categoría
    Ahorro): **Este mes** → ritmo del mes (acumulado vs ritmo ideal del presupuesto vs mes anterior),
    calendario de calor (HTML, `color-mix` con `--t`), día a día, frente al mes anterior por categoría
    (barras divergentes HTML; si el mes está en curso compara con los mismos días), dónde más gastas
    (ranking por descripción) y fijos/variables (`fixed_expense_id` o `recurring_group_id`).
    **Evolución** → mes a mes 12 meses (gastado + ahorrado apilados, línea de presupuesto de
    `presupuestosMes`, cargado con `dbLoadBudgets`), categorías en el tiempo (top 5 + resto, 6 meses)
    y media por día de la semana (3 meses). Las de Chart.js (`pintaGrafica`) solo se pintan con la
    sección visible (oculta no tienen tamaño); las HTML siempre.
  - Pestaña Ahorro: «Evolución del ahorro» (saldo total a fin de cada mes, 12 meses, `renderAhorroEvol`).
    Tarjeta **objetivo** (`renderObjetivo`: progreso con el total, €/mes que faltan hasta `target_month` contando el
    mes actual y cuándo llegarías al ritmo de los 3 últimos meses cerrados, `ritmoAhorro`). Movimientos: tocar uno
    lo edita (`editarAhorro`; los vinculados a un gasto abren el gasto, los ajustes no se editan); borrar uno
    vinculado borra también su gasto (si no, el gasto seguiría restando de «Te quedan»). Notas con `esc()`.
- Modo oscuro (`applyDark` / `toggleDark`), exportación a **Excel** y **PDF**. Los informes (`datosInforme`) usan el mismo criterio
  que la app: el total gastado **sin** la categoría Ahorro, y el ahorro aparte (movimientos que cuentan en el mes:
  apartado +, sacado −, neto) en la hoja «Ahorro» del Excel y la sección «Ahorro» del PDF; los `incomes` del periodo en la hoja/sección «Ingresos».
- **Importar extracto** (menú → `openImportModal`): PDF de movimientos de CaixaBank / imagin
  (filas «Concepto  dd/mm/aaaa  -1,25€  Saldo€»). Se lee en el navegador con **pdf.js 3.11.174**
  (cdnjs, se carga al usarlo) agrupando el texto por líneas (`lineasDelPdf` + `RE_MOVIMIENTO`).
  Un ingreso con el mismo concepto e importe que un cargo lo anula («Devuelto», no se ofrece como
  ingreso). El resto de **ingresos** salen en su propia sección, desmarcados, con dos destinos:
  **Sumar al presupuesto** (crea una fila en `incomes`; «Ya lo tienes» si hay un ingreso con la misma fecha e importe —o está en el antiguo `localStorage gastos_ingresos_importados`, de cuando se sumaba al `budget`— y «¿Ya lo tienes?» a ≤3 días) o **Sacado del ahorro** (retirada negativa
  en `savings`). El destino elegido por concepto se recuerda en `gastos_tipo_ingreso`. Los cargos repetidos (mismo día, concepto e importe) se
  agrupan en uno «Concepto (×N)» con nota «N cargos de X €». Se desmarcan también los que coinciden en fecha e importe
  con un gasto existente («Ya lo tienes»). Categoría propuesta: la que el usuario eligió antes para
  ese concepto (`localStorage gastos_cat_concepto`) o las reglas `REGLAS_CAT`; si no, «Otras».
  Pantalla de revisión (casilla, descripción y categoría editables) y alta en bloque con
  `dbInsertExpenses` (los de categoría Ahorro crean su movimiento en `savings`).
  Además del «Ya lo tienes» exacto, un gasto con el mismo importe a ≤3 días de otro existente sale
  con el aviso «¿Ya lo tienes? Hay uno igual el dd/mm» (se deja marcado).
  Si coincide (importe, ≤3 días) con un movimiento de ahorro apuntado a mano (sin gasto, no ajuste) sale
  «Ya está en tu ahorro (aportación/retirada del dd/mm)»: los cargos se desmarcan (p. ej. el traspaso de una paga
  extra ya aportada en la pestaña Ahorro; añadirlo duplicaría). `prepararImportacion(movs, origen)` es común al PDF y al banco.
- **Conexión con el banco** (imagin por defecto; bloque arriba del importador, `#impBanco`): PSD2 de solo lectura vía
  **Enable Banking** (modo «restricted production», gratis para tus propias cuentas). Ver la sección
  «Conexión con el banco».
- En iOS se bloquea el zoom por gesto (Safari ignora el meta viewport).

## Conexión con el banco (Enable Banking)

- Edge Function `banco` en [supabase/functions/banco/index.ts](supabase/functions/banco/index.ts)
  (un solo fichero, se puede pegar en el editor del dashboard). Firma JWT RS256 con la clave de la
  app de Enable Banking (acepta .pem PKCS#8 o PKCS#1). Acciones: `estado`, `conectar` (POST /auth
  con el máximo `maximum_consent_validity` del banco), `sesion` (POST /sessions con el `code`),
  `movimientos` (`desde`; solo `status BOOK`, concepto = `remittance_information` o el nombre del
  comercio/ordenante, importe con signo por `credit_debit_indicator`), `desconectar`.
- Secretos: `EB_APP_ID`, `EB_PRIVATE_KEY` y opcional `EB_BANCO` (nombre del banco en Enable Banking; por defecto `imagin`, la cuenta del usuario; la app muestra el que devuelve `estado`). Tabla `bank_links` ([supabase/bank_links.sql](supabase/bank_links.sql)),
  RLS sin políticas: solo la toca la función con la service role.
- Cliente: `llamarBanco(accion)` (`db.functions.invoke`), `comprobarBanco` / `pintarBanco` al abrir el
  importador, `conectarBanco` (redirige al banco con `state` guardado en `gastos_banco_state`),
  `procesarVueltaBanco` tras el login (la URL `?code&state` se captura y limpia **antes** de
  `createClient` en `vueltaBanco`), `traerMovimientosBanco` → `prepararImportacion(…, 'banco')`.
  «Desde» por defecto: último sync − 5 días o el día 1 del mes.
- **Saldo real** (acción `saldo`: `/accounts/{uid}/balances`, prefiere ITAV/CLAV, suma las cuentas y lo guarda en
  `bank_links.balance` / `balance_at`): fila «En imagin» bajo «Te quedan» (`#saldoBanco`, `pintarSaldoBanco`)
  con «Actualizado …» y, en el mes actual, la diferencia con «Te quedan» (`disponibleMes`). Al entrar
  (`actualizarSaldoBanco`) usa el guardado vía `estado` y solo lo pide al banco si tiene más de 3 h; ↻ lo
  fuerza; también se refresca tras «Traer». Todas las llamadas llevan `Psu-Ip-Address` / `Psu-User-Agent`
  (petición con el usuario delante: no gasta el cupo de ~4 consultas en segundo plano).
- URL de vuelta registrada en Enable Banking: `https://xweke.github.io/dashboard-gastos/`.
- El permiso del banco caduca (90-180 días): la función responde `codigo: 'caducado'` y el bloque
  ofrece «Renovar». El banco limita las consultas sin el usuario delante (~4/día).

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
