/* Crudos semanales de despacho y bodega (las últimas 4 semanas).

   Se guardan los sábados en una carpeta de OneDrive (Crudos Semanales). Pedidos
   los lee en la laptop y saca dos cosas:
   - Para Pedidos: los clientes del sistema y sus precios (monto facturado /
     cantidad), que se juntan con los de los cierres de Resumen de Rutas;
     gana el precio más reciente.
   - Para Control Producción: el despacho por código y día de la semana. El
     día lo manda «Verificado Fecha» (el día que sale el producto). Entran los
     cambios y las reposiciones. Se suma lo de las 4 semanas y se divide entre
     los días de ese día de la semana en que hubo despacho (como PROM_VD:
     AM / AJ = AL). Sube a la nube como registro `promedios`; Producción lo
     junta en su clave madre y lo aplica con un botón. */
(function (raiz) {
  'use strict';
  const D = raiz.Datos, S = raiz.Sistema;

  // ---------- SheetJS, sólo cuando hace falta ----------
  let cargaXLSX = null;
  function xlsx() {
    if (raiz.XLSX) return Promise.resolve(raiz.XLSX);
    if (!cargaXLSX) cargaXLSX = new Promise((ok, mal) => {
      const s = document.createElement('script'); s.src = 'js/vendor/xlsx.full.min.js';
      s.onload = () => ok(raiz.XLSX); s.onerror = () => mal(new Error('No se pudo cargar el lector de Excel.'));
      document.head.appendChild(s);
    });
    return cargaXLSX;
  }

  // ---------- lectura ----------
  const norm = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
  const COLS = {
    /* Bodega: Cliente, Cliente Nombre, Ruta, Descripcion, Monto Factura, Tipo Requerimiento.
       Despacho: Qsys Codigo Cliente, Nombre, Producto Descripcion, Monto Detalle (Monto es el total del pedido),
       Departamento Descripcion (Venta, R, O). */
    fecha: ['fecha'], tipo: ['tiporequerimiento', 'departamentodescripcion', 'tipo'], cliente: ['cliente', 'qsyscodigocliente', 'codigocliente'],
    clienteNombre: ['clientenombre', 'nombrecliente', 'nombre'], ruta: ['ruta'], codigo: ['codigoqsystems', 'codigo', 'codigoproducto'],
    descripcion: ['descripcion', 'productodescripcion'], cantidad: ['cantidad'],
    monto: ['montodetalle', 'montofactura', 'montoventa', 'monto'], verif: ['verificadofecha', 'fechaverificado'],
  };
  const num = (v) => { const n = typeof v === 'number' ? v : parseFloat(String(v ?? '').replace(/,/g, '')); return isFinite(n) ? n : 0; };
  function fechaDe(v) {
    if (v == null || v === '') return null;
    if (typeof v === 'number' && isFinite(v) && v > 1) return new Date(Math.round((v - 25569) * 86400000)).toISOString().slice(0, 10);
    const s = String(v).trim();
    let r = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})/);
    if (r) return (r[3].length === 2 ? '20' + r[3] : r[3]) + '-' + r[2].padStart(2, '0') + '-' + r[1].padStart(2, '0');
    r = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
    return r ? r[1] + '-' + r[2] + '-' + r[3] : null;
  }
  function leerHoja(filas, nombre) {
    let hi = -1, ix = null;
    for (let i = 0; i < Math.min(filas.length, 25); i++) {
      const n = (filas[i] || []).map(norm);
      if (n.includes('cantidad') && COLS.codigo.some((c) => n.includes(c))) {
        hi = i; ix = {};
        for (const [k, alias] of Object.entries(COLS)) { const j = alias.map((a) => n.indexOf(a)).find((j) => j >= 0); if (j != null) ix[k] = j; }
        break;
      }
    }
    if (hi < 0) return null;
    const falta = ['codigo', 'cantidad', 'cliente'].filter((k) => ix[k] == null);
    if (falta.length) throw new Error(`A «${nombre}» le faltan columnas: ${falta.join(', ')}`);
    const g = (f, k) => (ix[k] == null ? null : f[ix[k]]);
    const out = [];
    for (let i = hi + 1; i < filas.length; i++) {
      const f = filas[i]; if (!f) continue;
      const codigo = String(g(f, 'codigo') ?? '').trim(); if (!codigo) continue;
      const fecha = fechaDe(g(f, 'fecha')), verif = fechaDe(g(f, 'verif'));
      if (!fecha && !verif) continue;   // totales u otra basura
      out.push({
        fecha, verif, dia: verif || fecha, sinVerif: !verif,
        tipo: String(g(f, 'tipo') ?? '').trim(), cliente: String(g(f, 'cliente') ?? '').trim().replace(/\.0+$/, ''),
        clienteNombre: String(g(f, 'clienteNombre') ?? '').trim().replace(/\s+/g, ' '), ruta: String(g(f, 'ruta') ?? '').trim().replace(/\.0+$/, ''),
        codigo, descripcion: String(g(f, 'descripcion') ?? '').trim(), cantidad: num(g(f, 'cantidad')), monto: num(g(f, 'monto')),
      });
    }
    return { lineas: out, tieneVerif: ix.verif != null };
  }
  async function leerArchivo(file) {
    const X = await xlsx();
    const wb = X.read(await file.arrayBuffer(), { type: 'array' });
    for (const n of wb.SheetNames) {
      const r = leerHoja(X.utils.sheet_to_json(wb.Sheets[n], { header: 1, raw: true, defval: null }), file.name);
      if (r && r.lineas.length) return { nombre: file.name, ...r };
    }
    throw new Error(`«${file.name}» no parece un crudo del sistema: no encuentro Código y Cantidad.`);
  }

  // ---------- archivos de la carpeta ----------
  /* Los de la última tanda. Con la carpeta Crudos del Centro (subcarpetas «Semanal bodega» y
     «Semanal despacho»), el más nuevo de cada una por su nombre (Bodega_AAAA-MM-DD_al_…).
     Con una carpeta plana (la vieja «Crudos Semanales»): los Excel guardados hasta 2 días
     antes del más nuevo. */
  const esExcel = (n) => /\.(xlsx|xlsm|xls|csv)$/i.test(n) && !n.startsWith('~$');
  async function archivosRecientes() {
    const dir = await S.obtener('crudos', true);
    if (!dir) throw new Error('Sin acceso a la carpeta de crudos.');
    const subs = [];
    for await (const [n, h] of dir.entries()) if (h.kind === 'directory' && /^semanal/i.test(n)) subs.push(h);
    if (subs.length) {
      const fs = [];
      for (const sub of subs) {
        let mejor = null;
        for await (const [n, h] of sub.entries()) { if (h.kind === 'file' && esExcel(n) && (!mejor || n > mejor[0])) mejor = [n, h]; }
        if (mejor) fs.push(await mejor[1].getFile());
      }
      if (!fs.length) throw new Error(`Las carpetas Semanal de «${dir.name}» no tienen archivos.`);
      return { carpeta: dir.name, archivos: fs, ultimo: Math.max(...fs.map((f) => f.lastModified)) };
    }
    const fs = [];
    for await (const [n, h] of dir.entries()) {
      if (h.kind !== 'file' || !esExcel(n)) continue;
      fs.push(await h.getFile());
    }
    if (!fs.length) throw new Error(`La carpeta «${dir.name}» no tiene archivos de Excel.`);
    const max = Math.max(...fs.map((f) => f.lastModified));
    return { carpeta: dir.name, archivos: fs.filter((f) => f.lastModified >= max - 2 * 86400000).sort((a, b) => a.name.localeCompare(b.name)), ultimo: max };
  }

  // ---------- cálculo ----------
  function calcular(lecturas) {
    const lineas = lecturas.flatMap((l) => l.lineas);
    /* Ventana: las 4 semanas del reporte por «Fecha» (sábado a viernes). Lo verificado antes
       del primer día (pedidos del primer sábado verificados el viernes anterior) o después del
       último queda fuera del promedio: si no, ese viernes cuenta como un quinto día con sólo
       una parte del despacho y baja el promedio del viernes. */
    let desde = '', hasta = '';
    lineas.forEach((l) => { if (l.fecha) { if (!desde || l.fecha < desde) desde = l.fecha; if (!hasta || l.fecha > hasta) hasta = l.fecha; } });
    // despacho por código y día de la semana (0 = domingo)
    const porCodigo = {}, desc = {}, mascaras = {}, diasSet = [0, 1, 2, 3, 4, 5, 6].map(() => new Set()), diasCodSet = {};
    let sinVerif = 0, fuera = 0;
    lineas.forEach((l) => {
      if (l.descripcion) desc[l.codigo] = l.descripcion;
      /* Como PROM_VD: el día es el de «Verificado Fecha»; lo que no tiene verificado no entra. */
      if (l.sinVerif) { sinVerif++; return; }
      if (desde && (l.dia < desde || l.dia > hasta)) { fuera++; return; }
      const w = D.diaSemana(l.dia);
      diasSet[w].add(l.dia);
      const v = porCodigo[l.codigo] || (porCodigo[l.codigo] = [0, 0, 0, 0, 0, 0, 0]);
      v[w] += l.cantidad;
      /* Como la columna AJ de PROM_VD: días de ese día de la semana en que salió ESTE código. */
      const dc = diasCodSet[l.codigo] || (diasCodSet[l.codigo] = [0, 1, 2, 3, 4, 5, 6].map(() => new Set()));
      dc[w].add(l.dia);
      /* Semana del día dentro de la ventana (0 a 3), para que Producción cuente los días de la
         clave madre como PROM_VD (un día cuenta si salió cualquiera de sus códigos). */
      const sem = Math.floor((Date.parse(l.dia) - Date.parse(desde)) / (7 * 86400000));
      const mk = mascaras[l.codigo] || (mascaras[l.codigo] = [0, 0, 0, 0, 0, 0, 0]);
      mk[w] |= (1 << sem);
    });
    const dias = diasSet.map((s) => s.size);
    const diasCod = Object.fromEntries(Object.entries(diasCodSet).map(([c, a]) => [c, a.map((s) => s.size)]));
    // clientes y precios (gana el más reciente)
    const clientes = {}, precios = {};
    lineas.slice().sort((a, b) => (a.dia < b.dia ? -1 : 1)).forEach((l) => {
      if (!l.cliente) return;
      const c = clientes[l.cliente] || (clientes[l.cliente] = { nombre: '', rutas: new Set(), ultimo: '' });
      c.nombre = l.clienteNombre || c.nombre; if (l.ruta) c.rutas.add(l.ruta); c.ultimo = l.dia;
      if (/cambio|reposic|muestra|donac/i.test(l.tipo) || /^[ro]$/i.test(l.tipo) || l.cantidad <= 0 || l.monto <= 0) return;
      const p = precios[l.cliente] || (precios[l.cliente] = { lista: {}, dias: {}, dia: '' });
      p.lista[l.codigo] = Math.round(l.monto / l.cantidad * 100) / 100; p.dias[l.codigo] = l.dia; p.dia = l.dia;
    });
    return { lineas: lineas.length, sinVerif, fuera, desde, hasta, dias, diasCod, mascaras, porCodigo, desc, clientes, precios };
  }

  /* Junta clientes y precios con los que ya había (cierres de Rutas u otras semanas). */
  function guardarClientesPrecios(r) {
    const loc = JSON.parse(JSON.stringify(D.preciosLocales() || {}));
    Object.entries(r.precios).forEach(([cod, n]) => {
      const cur = loc[cod] || (loc[cod] = { lista: {}, dias: {}, dia: '' });
      cur.dias = cur.dias || {};
      Object.entries(n.lista).forEach(([c, v]) => {
        const fNueva = n.dias[c], fVieja = cur.dias[c] || (cur.lista[c] != null ? cur.dia : '');
        if (!fVieja || fNueva >= fVieja) { cur.lista[c] = v; cur.dias[c] = fNueva; }
      });
      if (n.dia > (cur.dia || '')) cur.dia = n.dia;
    });
    const sis = D.sistema();
    const lista = new Map(((sis && sis.clientes) || []).map((c) => [c[0], c]));
    Object.entries(r.clientes).forEach(([cod, c]) => {
      const vie = lista.get(cod);
      if (!vie || (c.ultimo || '') >= (vie[3] || '')) lista.set(cod, [cod, c.nombre || (vie && vie[1]) || '', [...c.rutas].slice(0, 3).join(' · ') || (vie && vie[2]) || '', c.ultimo]);
    });
    const arr = [...lista.values()].sort((a, b) => String(a[1]).localeCompare(String(b[1])));
    D.guardarSistema({
      clientes: arr, precios: loc,
      desde: sis && sis.desde && sis.desde < r.desde ? sis.desde : r.desde, hasta: sis && sis.hasta && sis.hasta > r.hasta ? sis.hasta : r.hasta,
      cierres: r.cierres != null ? r.cierres : (sis && sis.cierres) || 0,
    });
  }

  async function leer(pedir) {
    const { carpeta, archivos, ultimo } = await archivosRecientes();
    const lecturas = [];
    for (const f of archivos) lecturas.push(await leerArchivo(f));
    const r = calcular(lecturas);
    guardarClientesPrecios(r);
    D.estado.col.catalogo.promedios = {
      tipo: 'promedios', cargado: new Date().toISOString(), archivos: lecturas.map((l) => l.nombre), desde: r.desde, hasta: r.hasta,
      dias: r.dias, diasCod: r.diasCod, mascaras: r.mascaras, porCodigo: r.porCodigo, desc: r.desc, lineas: r.lineas, sinVerif: r.sinVerif, fuera: r.fuera,
      regla: 'Suma de las 4 semanas por día de Verificado Fecha (incluye cambios y reposiciones) ÷ días de ese día de la semana en que salió el código (como AJ de PROM_VD). Sólo cuenta lo verificado dentro de las 4 semanas del reporte; sin verificado no entra.',
      _u: Date.now(),
    };
    D.guardar();
    D.setCfg('crudosLeidos', String(ultimo));
    return { carpeta, archivos: lecturas.map((l) => ({ nombre: l.nombre, lineas: l.lineas.length, verif: l.tieneVerif })), ...r, clientes: Object.keys(r.clientes).length, conPrecio: Object.keys(r.precios).length };
  }
  /* Al abrir en la laptop: si hay archivos nuevos y ya hay permiso, se leen solos. */
  async function alAbrir() {
    try {
      if (!S.soporta() || (await S.estado('crudos')).estado !== 'ok') return null;
      const { ultimo } = await archivosRecientes();
      if (String(ultimo) === D.cfg('crudosLeidos')) return null;
      return await leer();
    } catch (_) { return null; }
  }

  /** Promedio por código y día (0 = domingo), como PROM_VD. */
  function promedio(rec, cod) {
    const s = (rec.porCodigo || {})[cod] || [0, 0, 0, 0, 0, 0, 0];
    const d = (rec.diasCod || {})[cod] || rec.dias;
    return s.map((v, w) => (d[w] ? v / d[w] : 0));
  }

  raiz.Crudos = { leer, alAbrir, promedio, juntar: guardarClientesPrecios, _calcular: calcular, _leerHoja: leerHoja };
})(window);
