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
