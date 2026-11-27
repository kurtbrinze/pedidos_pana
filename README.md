# Pedidos · Panadería

App instalable (PWA) para los pedidos y la preventa de la panadería. Antes era
la pestaña **Pedidos** de Control Producción; ahora es una app aparte, con su
propia nube, y Control Producción sólo lee de aquí lo que suma al sugerido.
Estilo Rinze Studio.

## Qué hace (etapa 1)

- **Captura** en unidades, bolsas o parrillas, con la conversión de cada
  presentación (unidades por bolsa, bolsas por parrilla) y a qué clave de
  Producción le pega.
- **«Suma al sugerido»**: sólo esos pedidos entran al cálculo de producción.
  La preventa diaria ya está en el promedio de venta.
- **Lista** con estados (pendiente, producir hoy, vencido, entregado,
  cancelado), filtros, bolsas editables, QQ y «producir antes de».
- **Resumen del día**: qué empacar por producto y quién lo pidió.
- **Excel** de la lista, del resumen del día y del archivo de un mes.
- **Traer de Control Producción**: copia los pedidos (también los cerrados que
  guardaba cada equipo) y el catálogo (presentaciones, claves, rendimiento y
  anticipación). Funciona abriendo Pedidos desde el Centro de Control, donde
  las dos apps comparten sitio.
- **Tarjeta** en el Centro de Control: pedidos de hoy y mañana, bolsas,
  clientes, lo que suma y vencidos (`cc.insight.pedidos`).

## Nube

`api/sync.js` guarda en **Vercel Blob**. Cada clave de sincronización tiene su
espacio (hash de la clave): no hay variables que configurar, sólo hace falta
**un almacén Blob conectado al proyecto** (Vercel → Storage → Create → Blob →
conectar a `pedidos_pana`).

- Mezcla por pedido: gana el cambio más nuevo (`_u`), así varios equipos
  capturan a la vez. Borrar deja una marca para que no vuelva.
- Lo entregado o cancelado de hace más de 8 días pasa a `archivo-AAAA-MM.json`
  para que el archivo vivo siga ligero. `GET ?archivo=AAAA-MM` lo devuelve.
- Responde a cualquier origen porque Control Producción lo lee desde su propio
  sitio; sin la clave no hay nada que ver.

Control Producción usa la **misma clave** para leer los pedidos.

## Versiones

- **V.1** — App separada de Control Producción: captura, lista, resumen del
  día, Excel, nube con archivo mensual, traspaso desde Producción, tarjeta del
  Centro de Control, instalable.

## V.2 — Clientes, fijos, estados, precios, tendencias y respaldos

- **Estados**: Recibido → Preparado → Despachado (y Cancelado). Se guardan como `pendiente`, `preparado`, `entregado` y `cancelado` para que Control Producción los lea igual: lo recibido y lo preparado cuentan; lo despachado ya no.
- **Clientes**: ficha por cliente (`cli:<id>` en el catálogo) con contacto, teléfono, zona, dirección, camión habitual, notas, sus productos y los **fijos** por día de la semana (claves sin cantidades). Los pedidos se ligan por nombre; si se corrige el nombre en la ficha, los pedidos vivos lo siguen.
- **Fijos del día**: al elegir la fecha en Pedidos aparecen los clientes que suelen pedir ese día con sus claves; sólo se crean los pedidos a los que les pones bolsas.
- **Precios**: se leen de los cierres de Resumen de Rutas (`Hx\Cierres\AAAA-MM-DD.json`, últimos 60): monto facturado / cantidad, el más reciente por cliente del sistema y código. Desde el Centro de Control se reutiliza la carpeta Hx que ya eligió Rutas (mismo sitio). El índice completo queda en el equipo; a la nube suben la lista de clientes del sistema (`sistema`) y los precios de los clientes con ficha (`precios:<código>`). El precio se guarda en el pedido al capturarlo.
- **Tendencias**: por semana (normal o Walmart), por cliente y por producto, en bolsas, unidades o quetzales; últimas 4 semanas contra las 4 anteriores; días de la semana en que pide. Junta lo vivo con el archivo mensual de la nube.
- **Respaldos y cortes**: carpeta de OneDrive elegible y cambiable (`Respaldos\Pedidos_AAAA-MM.xlsx`, `Cortes\Pedidos_corte_…xlsx`). El respaldo del mes anterior se guarda solo el día 1 o la primera vez que se abre la app después en la laptop; si el navegador pide permiso, aparece un aviso con botón. Hojas: Pedidos (con precio y valor), Por cliente, Productos más pedidos, Por semana.
- **Centro de Control**: el resumen publica por día cada clave con unidades y bolsas, el valor y cuántos van preparados y despachados.
