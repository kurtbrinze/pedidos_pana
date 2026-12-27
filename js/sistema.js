/* Lo que Pedidos hace con carpetas de OneDrive (Chrome / Edge en la PC):
   - leer los cierres que guarda Resumen de Rutas (Hx\Cierres\AAAA-MM-DD.json)
     para sacar la lista de clientes del sistema y sus precios;
   - guardar el respaldo mensual y los cortes en la carpeta de Pedidos.
   El permiso de cada carpeta se recuerda en IndexedDB; el navegador puede
   pedir confirmarlo con un clic al volver a abrir la app. */
(function (raiz) {
  'use strict';
  const D = raiz.Datos;
  const DB = 'pedidos_pana', STORE = 'carpetas';
  const soporta = () => typeof raiz.showDirectoryPicker === 'function';

  function abrirDB(nombre, crear) {
    return new Promise((ok, mal) => {
      const r = indexedDB.open(nombre, 1);
      r.onupgradeneeded = () => { if (crear) r.result.createObjectStore(STORE); else { r.transaction.abort(); } };
      r.onsuccess = () => ok(r.result); r.onerror = () => mal(r.error);
    });
  }
  async function leerHandle(db, k) {
    try {
      const d = await abrirDB(db, db === DB);
      if (!d.objectStoreNames.contains(STORE)) return null;
      return await new Promise((ok) => { const r = d.transaction(STORE).objectStore(STORE).get(k); r.onsuccess = () => ok(r.result || null); r.onerror = () => ok(null); });
    } catch (_) { return null; }
  }
  async function guardarHandle(k, h) {
    const d = await abrirDB(DB, true);
    return new Promise((ok, mal) => { const t = d.transaction(STORE, 'readwrite'); t.objectStore(STORE).put(h, k); t.oncomplete = ok; t.onerror = () => mal(t.error); });
  }

  /* Carpetas: 'hx' = la de Pedidos (respaldos y cortes); 'rutas' = la Hx de
     Resumen de Rutas. Si Pedidos se abre desde el Centro de Control, Rutas
     vive en el mismo sitio y su carpeta Hx ya elegida se puede reutilizar. */
  const cache = {};
  async function handle(k) {
    if (cache[k]) return cache[k];
    /* Crudos: manda la carpeta Crudos que se eligió en Documentos del Centro (mismo sitio
       dentro del centro); si no hay, la que se eligió aquí. */
    let h = k === 'crudos' ? await leerHandle('centro_docs', 'crudos') : null;
    if (!h) h = await leerHandle(DB, k);
    if (!h && k === 'rutas') h = await leerHandle('rutas_pana', 'hx');
    if (h) cache[k] = h;
    return h;
  }
  async function estado(k) {
    const h = await handle(k);
    if (!h) return { estado: 'sin' };
    let p = 'prompt';
    try { p = await h.queryPermission({ mode: k === 'rutas' || k === 'crudos' ? 'read' : 'readwrite' }); } catch (_) {}
    return { estado: p === 'granted' ? 'ok' : 'pedir', nombre: h.name };
  }
  async function elegir(k) {
    if (!soporta()) throw new Error('Este navegador no permite elegir carpetas. Usa Chrome o Edge en la PC.');
    const h = await raiz.showDirectoryPicker({ id: 'pedidos_' + k, mode: k === 'rutas' || k === 'crudos' ? 'read' : 'readwrite' });
    cache[k] = h; await guardarHandle(k, h);
    return h.name;
  }
  /** La carpeta lista para usar; con pedir=true puede abrir el aviso de permiso (necesita un clic). */
  async function obtener(k, pedir) {
    const h = await handle(k);
    if (!h) return null;
    const modo = { mode: k === 'rutas' || k === 'crudos' ? 'read' : 'readwrite' };
    let p = await h.queryPermission(modo);
    if (p !== 'granted' && pedir) p = await h.requestPermission(modo);
    return p === 'granted' ? h : null;
  }
  async function subcarpeta(dir, nombre, crear) { return dir.getDirectoryHandle(nombre, { create: !!crear }); }
  async function existe(dir, nombre) { try { await dir.getFileHandle(nombre); return true; } catch (_) { return false; } }
  async function escribir(dir, nombre, blob) {
    const fh = await dir.getFileHandle(nombre, { create: true });
    const w = await fh.createWritable(); await w.write(blob); await w.close();
  }
  function descargar(nombre, blob) {
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = nombre;
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }

  // ---------- clientes y precios desde los cierres de Rutas ----------
  /* Cierre v2: { dia, campos:[...], lineas:[[clase, fecha, tipo, cliente,
     clienteNombre, tienda, ruta, vale, …, codigo, cantidad, monto]] }. */
  async function leerCierres(dias = 60) {
    const hx = await obtener('rutas', true);
    if (!hx) throw new Error('Sin acceso a la carpeta Hx de Resumen de Rutas.');
    let dir;
    try { dir = await subcarpeta(hx, 'Cierres'); } catch (_) { throw new Error('En «' + hx.name + '» no hay carpeta Cierres. Elige la carpeta Hx de Resumen de Rutas.'); }
    const nombres = [];
    for await (const [n, h] of dir.entries()) if (h.kind === 'file' && /^\d{4}-\d{2}-\d{2}\.json$/.test(n)) nombres.push(n);
    nombres.sort().reverse();
    const usar = nombres.slice(0, dias);
    if (!usar.length) throw new Error('La carpeta Cierres todavía no tiene cierres guardados.');
    const clientes = {}, precios = {};
    let lineas = 0;
    // Del más viejo al más nuevo: el precio que queda es el último.
    for (const n of usar.slice().reverse()) {
      let f;
      try { f = JSON.parse(await (await (await dir.getFileHandle(n)).getFile()).text()); } catch (_) { continue; }
      const ix = {}; (f.campos || []).forEach((k, i) => { ix[k] = i; });
      if (ix.cliente == null || ix.codigo == null) continue;
      const rutas = f.rutas || {};
      (f.lineas || []).forEach((r) => {
        const cod = String(r[ix.cliente] || '').trim(); if (!cod) return;
        const c = clientes[cod] || (clientes[cod] = { cod, nombre: '', rutas: new Set(), ultimo: '' });
        c.nombre = String(r[ix.clienteNombre] || c.nombre).trim();
        if (r[ix.ruta]) c.rutas.add(String(r[ix.ruta]) + (rutas[r[ix.ruta]] ? ' ' + rutas[r[ix.ruta]] : ''));
        c.ultimo = f.dia;
        const cant = Number(r[ix.cantidad]) || 0, monto = Number(r[ix.monto]) || 0;
        if (r[ix.tipo] === 'Cambios' || cant <= 0 || monto <= 0) return;
        const pc = precios[cod] || (precios[cod] = { lista: {}, dias: {}, dia: '' });
        const c2 = String(r[ix.codigo]).trim();
        pc.lista[c2] = Math.round(monto / cant * 100) / 100;
        pc.dias[c2] = f.dia; pc.dia = f.dia;
        lineas++;
      });
    }
    const desde = usar[usar.length - 1].slice(0, 10), hasta = usar[0].slice(0, 10);
    /* Se junta con lo que ya había (crudos semanales): gana el precio más reciente. */
    raiz.Crudos.juntar({ clientes, precios, desde, hasta, cierres: usar.length });
    const lista = Object.keys(clientes);
    D.setCfg('preciosLeidos', Date.now());
    return { clientes: lista.length, conPrecio: Object.keys(precios).length, lineas, desde, hasta, cierres: usar.length, carpeta: hx.name };
  }
  /* Al abrir en la PC: si ya hay permiso (sin preguntar) y pasó un día, se
     vuelven a leer los precios solos. */
  async function preciosAlAbrir() {
    try {
      if (!soporta()) return null;
      if (Date.now() - (Number(D.cfg('preciosLeidos', '0')) || 0) < 20 * 3600e3) return null;
      if ((await estado('rutas')).estado !== 'ok') return null;
      return await leerCierres();
    } catch (_) { return null; }
  }

  // ---------- semanas ----------
  const pad = (n) => String(n).padStart(2, '0');
  function semISO(iso) {
    const [y, m, d] = iso.split('-').map(Number);
    const t = new Date(Date.UTC(y, m - 1, d)); const dia = t.getUTCDay() || 7;
    t.setUTCDate(t.getUTCDate() + 4 - dia);
    const y0 = new Date(Date.UTC(t.getUTCFullYear(), 0, 1));
    return t.getUTCFullYear() + '-S' + pad(Math.ceil(((t - y0) / 86400000 + 1) / 7));
  }
  /* Semana Walmart: de sábado a viernes; el año empieza el sábado más
     cercano al 1 de febrero. Código AAAAWW, igual que la Agenda. */
  function inicioWM(a) { const f = new Date(Date.UTC(a, 1, 1)); const dif = (f.getUTCDay() + 1) % 7; const s = new Date(f); s.setUTCDate(f.getUTCDate() - dif); if (dif > 3) s.setUTCDate(s.getUTCDate() + 7); return s; }
  function semWM(iso) {
    const [y, m, d] = iso.split('-').map(Number); const t = new Date(Date.UTC(y, m - 1, d));
    let a = y + 1; while (inicioWM(a) > t) a--;
    return String(a) + pad(Math.floor((t - inicioWM(a)) / (7 * 86400000)) + 1);
  }
  /* Lunes de la semana ISO o sábado de la semana Walmart de una fecha. */
  function inicioSemana(iso, wm) {
    const [y, m, d] = iso.split('-').map(Number); const t = new Date(y, m - 1, d, 12);
    const atras = wm ? (t.getDay() + 1) % 7 : (t.getDay() + 6) % 7;
    return D.sumarDias(iso, -atras);
  }

  // ---------- historial (vivo + archivo de la nube) ----------
  const archivos = {};   // mes → pedidos
  function meses(desde, hasta) { const out = []; let [y, m] = desde.split('-').map(Number); const [y2, m2] = hasta.split('-').map(Number); while (y < y2 || (y === y2 && m <= m2)) { out.push(y + '-' + pad(m)); if (++m > 12) { m = 1; y++; } } return out; }
  /** Pedidos (sin borrados ni cancelados) entre dos fechas, juntando el archivo mensual de la nube. */
  async function historial(desde, hasta, conCancelados) {
    const porId = {};
    if (D.clave()) {
      for (const mes of meses(desde.slice(0, 7), hasta.slice(0, 7))) {
        if (!archivos[mes] || mes >= D.hoyISO().slice(0, 7)) {
          try { archivos[mes] = await D.archivoDelMes(mes); } catch (_) { archivos[mes] = archivos[mes] || {}; }
        }
        Object.assign(porId, archivos[mes]);
      }
    }
    Object.values(D.estado.col.pedidos).forEach((p) => { if (p && p.id) porId[p.id] = p; });
    return Object.values(porId).filter((p) => p && !p.borrado && p.fecha && p.fecha >= desde && p.fecha <= hasta
      && (conCancelados || p.estado !== 'cancelado')).sort((a, b) => a.fecha.localeCompare(b.fecha) || String(a.cliente).localeCompare(String(b.cliente)));
  }

  // ---------- reporte (respaldo mensual y cortes) ----------
  const r2 = (v) => Math.round((Number(v) || 0) * 100) / 100;
  const ESTADO_TXT = { pendiente: 'Recibido', preparado: 'Preparado', entregado: 'Despachado', cancelado: 'Cancelado', vencido: 'Vencido', espera: 'Preparado sin despachar' };
  function hojas(ps, titulo) {
    const detalle = ps.map((p) => {
      const pres = p.codigo ? D.presentacionDe(p.codigo) : null, v = D.valorDe(p);
      const pr = Number(p.precio) > 0 ? Number(p.precio) : D.precioDe(p.cliente, p.codigo);
      return [p.fecha, semISO(p.fecha), semWM(p.fecha), p.cliente || '', p.codigo || '', pres ? pres.desc || '' : '', p.clave || '',
        Number(p.unidades) || 0, Number(p.bolsas) || 0, pr ? r2(pr) : '', v == null ? '' : r2(v), ESTADO_TXT[D.estadoPedido(p)] || p.estado || ''];
    });
    const agrupar = (clave) => {
      const m = new Map();
      ps.forEach((p) => {
        const k = clave(p); const x = m.get(k) || { k, ped: 0, uni: 0, bol: 0, val: 0, dias: new Set(), cli: new Set(), prod: {} };
        x.ped++; x.uni += Number(p.unidades) || 0; x.bol += Number(p.bolsas) || 0; x.val += D.valorDe(p) || 0;
        x.dias.add(p.fecha); x.cli.add(p.cliente || 'sin cliente'); const c = p.codigo || p.clave; x.prod[c] = (x.prod[c] || 0) + (Number(p.bolsas) || 0);
        m.set(k, x);
      });
      return [...m.values()];
    };
    const top = (o) => Object.entries(o).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k, b]) => k + ' (' + b + ')').join(', ');
    const totB = ps.reduce((a, p) => a + (Number(p.bolsas) || 0), 0) || 1;
    const porCli = agrupar((p) => p.cliente || 'sin cliente').sort((a, b) => b.val - a.val || b.bol - a.bol)
      .map((x) => [x.k, x.ped, x.dias.size, x.uni, x.bol, r2(x.val), top(x.prod)]);
    const porProd = agrupar((p) => p.codigo || p.clave).sort((a, b) => b.bol - a.bol)
      .map((x, i) => { const pres = D.presentacionDe(x.k); return [i + 1, x.k, pres ? pres.desc || '' : '', x.cli.size, x.uni, x.bol, r2(x.bol / totB * 100), r2(x.val)]; });
    const porSem = agrupar((p) => inicioSemana(p.fecha, false)).sort((a, b) => a.k.localeCompare(b.k))
      .map((x) => [x.k, semISO(x.k), semWM(x.k), x.ped, x.cli.size, x.uni, x.bol, r2(x.val)]);
    return [
      { nombre: 'Pedidos', cols: ['Día entrega', 'Semana', 'Semana WM', 'Cliente', 'Código', 'Descripción', 'Clave', 'Unidades', 'Bolsas', 'Precio', 'Valor', 'Estado'], filas: detalle },
      { nombre: 'Por cliente', cols: ['Cliente', 'Pedidos', 'Días con pedido', 'Unidades', 'Bolsas', 'Valor', 'Lo que más pide (bolsas)'], filas: porCli },
      { nombre: 'Productos más pedidos', cols: ['#', 'Código', 'Descripción', 'Clientes', 'Unidades', 'Bolsas', '% de bolsas', 'Valor'], filas: porProd },
      { nombre: 'Por semana', cols: ['Lunes', 'Semana', 'Semana WM', 'Pedidos', 'Clientes', 'Unidades', 'Bolsas', 'Valor'], filas: porSem },
      { nombre: 'Info', cols: ['Dato', 'Valor'], filas: [['Reporte', titulo], ['Generado', D.fechaHora(new Date())], ['Pedidos', ps.length],
        ['Precios', 'Del crudo de Resumen de Rutas: monto facturado / cantidad, por cliente. Valor = bolsas × precio.'], ['Cancelados', 'No se incluyen']] },
    ];
  }
  /** Genera un reporte y lo guarda en la carpeta de Pedidos (o lo descarga). */
  async function generar(desde, hasta, tipo, pedir) {
    const ps = await historial(desde, hasta);
    const titulo = tipo === 'respaldo' ? 'Respaldo ' + desde.slice(0, 7) : 'Corte ' + desde + ' a ' + hasta;
    const h = new Date();
    const nombre = tipo === 'respaldo' ? `Pedidos_${desde.slice(0, 7)}.xlsx`
      : `Pedidos_corte_${hasta}_${pad(h.getHours())}${pad(h.getMinutes())}.xlsx`;
    const { blob } = await raiz.Excel.escribirLibro(hojas(ps, titulo), nombre);
    const hx = soporta() ? await obtener('hx', pedir) : null;
    if (hx) {
      const sub = await subcarpeta(hx, tipo === 'respaldo' ? 'Respaldos' : 'Cortes', true);
      await escribir(sub, nombre, blob);
      return { nombre, donde: hx.name + '\\' + (tipo === 'respaldo' ? 'Respaldos' : 'Cortes'), pedidos: ps.length };
    }
    descargar(nombre, blob);
    return { nombre, donde: 'Descargas', pedidos: ps.length };
  }
  /* Respaldo del mes anterior: el día 1 o la primera vez que se abra la app
     después. Si hace falta un clic para el permiso, avisa en vez de hacerlo. */
  function mesAnterior() { const [y, m] = D.hoyISO().split('-').map(Number); return m === 1 ? (y - 1) + '-12' : y + '-' + pad(m - 1); }
  function ultimoDia(mes) { const [y, m] = mes.split('-').map(Number); return mes + '-' + pad(new Date(y, m, 0).getDate()); }
  async function respaldoPendiente() {
    const mes = mesAnterior();
    if (D.cfg('respaldo') >= mes) return null;
    if (!soporta()) return null;
    const st = await estado('hx');
    if (st.estado === 'ok') {
      const hx = await obtener('hx', false);
      try { const sub = await subcarpeta(hx, 'Respaldos', true); if (await existe(sub, `Pedidos_${mes}.xlsx`)) { D.setCfg('respaldo', mes); return null; } } catch (_) {}
    }
    return { mes, estado: st.estado };
  }
  async function hacerRespaldo(mes, pedir) {
    const r = await generar(mes + '-01', ultimoDia(mes), 'respaldo', pedir);
    if (r.donde !== 'Descargas' || !soporta()) D.setCfg('respaldo', mes);
    return r;
  }

  raiz.Sistema = {
    soporta, estado, elegir, obtener, leerCierres, preciosAlAbrir,
    _carpeta: (k, h) => { cache[k] = h; },   // para pruebas
    semISO, semWM, inicioSemana, historial, generar, respaldoPendiente, hacerRespaldo, mesAnterior, ultimoDia,
  };
})(window);
