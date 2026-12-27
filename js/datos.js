/* Datos de Pedidos: el estado en el navegador, el catálogo, la nube y el
   traspaso desde Control Producción.

   Un pedido es producto comprometido para una fecha, un cliente y una
   presentación. Tiene la misma forma que tenía dentro de Producción, para que
   Producción lo siga leyendo sin cambiar su cálculo. La mayoría es preventa de
   todos los días, que el promedio de venta ya contiene: sólo los marcados con
   `cuenta` («Suma al sugerido») entran al cálculo de producción.

   Cada registro lleva `_u` (hora del último cambio): la nube mezcla por
   registro y gana el más nuevo, así varios equipos capturan a la vez. */
(function (raiz) {
  'use strict';
  const F = raiz.CatalogoFabrica;
  const K = 'pedpana.';
  const leer = (k, d) => { try { const v = localStorage.getItem(K + k); return v == null ? d : JSON.parse(v); } catch (_) { return d; } };
  const grabar = (k, v) => { try { localStorage.setItem(K + k, JSON.stringify(v)); return true; } catch (_) { return false; } };
  const cfg = (k, d = '') => { try { const v = localStorage.getItem(K + k); return v == null ? d : v; } catch (_) { return d; } };
  const setCfg = (k, v) => { try { v == null ? localStorage.removeItem(K + k) : localStorage.setItem(K + k, String(v)); } catch (_) {} };

  const COLS = ['pedidos', 'catalogo'];
  const estado = { col: leer('col', null) || { pedidos: {}, catalogo: {} } };
  COLS.forEach((c) => { estado.col[c] = estado.col[c] || {}; });

  let alCambiar = () => {};
  let cambios = 0;   // sube con cada cambio local: si cambia mientras se sube, se vuelve a subir
  const ahora = () => Date.now();
  function guardar(local) {
    grabar('col', estado.col);
    if (!local) { setCfg('pendiente', '1'); cambios++; programarSubida(); }
    alCambiar();
  }

  // ---------- fechas ----------
  const pad = (n) => String(n).padStart(2, '0');
  const isoDe = (d) => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  const hoyISO = () => isoDe(new Date());
  function sumarDias(iso, n) { const [y, m, d] = iso.split('-').map(Number); return isoDe(new Date(y, m - 1, d + n, 12)); }
  const DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
  function fechaCorta(iso) {
    if (!iso) return '';
    const [y, m, d] = iso.split('-').map(Number);
    const f = new Date(y, m - 1, d, 12);
    return DIAS[f.getDay()].slice(0, 3).toUpperCase() + ' ' + pad(d) + '/' + MESES[m - 1];
  }
  /* Fechas en pantalla y reportes: 11/DIC/2026 (los datos siguen en aaaa-mm-dd). */
  const MESES = ['ENE', 'FEB', 'MAR', 'ABR', 'MAY', 'JUN', 'JUL', 'AGO', 'SEP', 'OCT', 'NOV', 'DIC'];
  function fechaLarga(iso) { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || ''); return m ? m[3] + '/' + MESES[+m[2] - 1] + '/' + m[1] : ''; }
  function fechaDM(iso) { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || ''); return m ? m[3] + '/' + MESES[+m[2] - 1] : ''; }
  /** Fecha y hora de un momento (Date, número o texto ISO): 11/DIC/2026 10:52. */
  function fechaHora(t) { const d = t instanceof Date ? t : new Date(t); if (isNaN(d)) return ''; return pad(d.getDate()) + '/' + MESES[d.getMonth()] + '/' + d.getFullYear() + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes()); }

  // ---------- catálogo ----------
  /* Las presentaciones de fábrica con lo que se trajo de Producción encima
     (registros `pres:<cod>`), y los productos de Producción (`prod:<clave>`)
     con su alias, rendimiento en bolsas por quintal y anticipación. */
  let presMemo = null, presFirma = '';
  function presentaciones() {
    const recs = Object.values(estado.col.catalogo).filter((r) => r && r.tipo === 'pres');
    const madre = window.RZRend ? RZRend.datos() : null;
    const firma = recs.map((r) => r.cod + r._u).join('|') + '#' + (madre ? madre.actualizado || 'ini' : '');
    if (presMemo && firma === presFirma) return presMemo;
    const out = F.PRESENTACIONES.map((p) => ({ ...p }));
    const porCod = new Map(out.map((p) => [p.cod, p]));
    recs.forEach((r) => {
      const { tipo, _u, ...v } = r;
      const vieja = porCod.get(v.cod);
      if (vieja) Object.assign(vieja, v); else { const n = { desc: '', uxb: 1, bxp: 0, clave: '', ...v }; out.push(n); porCod.set(n.cod, n); }
    });
    const orden = new Map(F.ORDEN_PREVENTA.map((c, i) => [c, i]));
    out.sort((a, b) => (orden.has(a.cod) ? orden.get(a.cod) : 999) - (orden.has(b.cod) ? orden.get(b.cod) : 999));
    /* Bolsas por parrilla: manda la tabla madre del Centro de Control (Rendimientos y capacidades)
       cuando la presentación está allá (por clave o alias); si no, la de este catálogo. */
    if (madre) out.forEach((p) => {
      const f = RZRend.fila(p.cod), v = f && !f.cliente && Number(f.bxp);
      if (v > 0) { if (p.bxp !== v) p.bxpPropio = p.bxp; p.bxp = v; p.bxpMadre = true; }
    });
    presFirma = firma; presMemo = out;
    return out;
  }
  const presentacionDe = (cod) => presentaciones().find((p) => p.cod === cod) || null;
  /* Bolsas por parrilla para un cliente: si la tabla madre tiene una fila propia del cliente
     (p. ej. "10HM5 Belca"), esa; si no, la de la presentación. */
  function bxpDe(pres, cliente) {
    const pr = typeof pres === 'string' ? presentacionDe(pres) : pres;
    if (!pr) return 0;
    if (cliente && window.RZRend) { const f = RZRend.fila(pr.cod); const v = RZRend.bxp(f ? f.clave : pr.cod, cliente); if (v > 0) return v; }
    return Number(pr.bxp) || 0;
  }
  const presentacionesActivas = () => presentaciones().filter((p) => p.activa !== false);
  const producto = (clave) => estado.col.catalogo['prod:' + clave] || null;
  const productos = () => Object.values(estado.col.catalogo).filter((r) => r && r.tipo === 'prod');

  /* Lo que se teclea en «Producto»: el código de una presentación, o una
     clave de Producción sola (se pide en bolsas de la clave). */
  function elegir(txt) {
    const t = String(txt || '').trim();
    if (!t) return null;
    const pres = presentacionDe(t) || presentaciones().find((p) => p.cod.toLowerCase() === t.toLowerCase());
    if (pres) return { pres, clave: pres.clave || '' };
    const prod = producto(t) || productos().find((p) => p.clave.toLowerCase() === t.toLowerCase());
    if (prod) return { pres: null, clave: prod.clave };
    return null;
  }

  /* Agregar o corregir una presentación: queda como registro `pres:<cod>` encima del catálogo
     de fábrica y viaja con la nube a los demás equipos. */
  function guardarPres(v) {
    const cod = String(v.cod || '').trim(); if (!cod) return null;
    const cur = estado.col.catalogo['pres:' + cod] || {};
    const rec = { ...cur, ...v, cod, tipo: 'pres', _u: ahora() };
    ['uxb', 'bxp'].forEach((k) => { if (rec[k] != null) rec[k] = Math.max(0, Number(rec[k]) || 0); });
    if ('eq' in v) { const e = Number(v.eq); if (v.eq === '' || v.eq == null || !(e > 0)) delete rec.eq; else rec.eq = Math.round(e * 10000) / 10000; }
    estado.col.catalogo['pres:' + cod] = rec;
    /* Los pedidos pendientes de esa presentación toman la equivalencia nueva:
       es la que Producción usa para convertirlos a bolsas de la clave. */
    if ('eq' in v || 'clave' in v || 'uxb' in v) {
      const e = eqDe(cod), hoy = new Date(); const iso = hoy.getFullYear() + '-' + String(hoy.getMonth() + 1).padStart(2, '0') + '-' + String(hoy.getDate()).padStart(2, '0');
      Object.values(estado.col.pedidos || {}).forEach((p) => {
        if (p && p.codigo === cod && p.estado === 'pendiente' && (p.fecha || '') >= iso && p.eq !== e) { p.eq = e; p._u = ahora(); }
      });
    }
    guardar();
    return rec;
  }
  const esDeFabrica = (cod) => F.PRESENTACIONES.some((p) => p.cod === cod);

  /* Equivalencia: cuántas bolsas de la clave de Producción vale una bolsa de la
     presentación. Ej. 12DCN (12 uni) → 6CG2N (bolsa de 6) = 2: un pedido de 2
     bolsas de 12DCN cuenta 4 bolsas de 6CG2N en Producción. Lo escrito a mano
     manda; si no, se divide U/bolsa de la presentación entre la de la clave
     cuando ambas se conocen; si no, 1. */
  function eqAuto(pres) {
    const prod = pres && pres.clave ? producto(pres.clave) : null;
    const a = Number(pres && pres.uxb) || 0, b = Number(prod && prod.uxb) || 0;
    return a > 0 && b > 0 ? Math.round((a / b) * 10000) / 10000 : 1;
  }
  function eqDe(cod) {
    const pres = typeof cod === 'string' ? presentacionDe(cod) : cod;
    if (!pres) return 1;
    const e = Number(pres.eq);
    return pres.eq !== '' && pres.eq != null && e > 0 ? e : eqAuto(pres);
  }

  // ---------- pedidos ----------
  const nuevoId = () => 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  function nuevoPedido({ fecha, cliente, clave, bolsas, nota, codigo, unidades, cuenta, temporada, agenda, pidio, precio }) {
    const id = nuevoId();
    const pres = codigo ? presentacionDe(codigo) : null;
    const uni = Math.max(0, Math.round(Number(unidades) || 0));
    const bol = bolsas != null && bolsas !== ''
      ? Math.max(0, Math.round(Number(bolsas) || 0))
      : (pres && pres.uxb > 0 ? Math.ceil(uni / pres.uxb) : uni);
    const p = {
      id, fecha, cliente: String(cliente || '').trim(),
      clave: clave || (pres ? pres.clave : '') || '',
      codigo: String(codigo || '').trim(),
      unidades: uni, bolsas: bol,
      /* Bolsas de la clave de Producción por bolsa pedida (ver eqDe). */
      eq: pres ? eqDe(pres) : 1,
      pidio: ['uni', 'bol', 'parr'].includes(pidio) ? pidio : 'bol',
      cuenta: !!cuenta && !temporada, temporada: !!temporada, agenda: !!agenda, estado: 'pendiente', nota: String(nota || '').trim(),
      creado: new Date().toISOString(), _u: ahora(),
    };
    /* El precio se guarda al capturar: si después cambia la lista, el
       histórico conserva el de ese día. */
    const pr = Number(precio) > 0 ? Number(precio) : precioDe(p.cliente, p.codigo);
    if (pr) p.precio = Math.round(pr * 100) / 100;
    estado.col.pedidos[id] = p;
    guardar();
    return p;
  }
  /* Preparado sin despachar: ya pasó su día de entrega y sigue en Preparado. Al salir de ahí queda anotado en
     el pedido (`espera`) cuándo y cómo, para el historial por cliente; se va con él al archivo del mes.
     Si se pasa a otra fecha deja de sumar al sugerido y a la Temporada: ese pan ya está hecho. */
  const enEspera = (p, hoy) => !!p && !p.borrado && p.estado === 'preparado' && p.fecha < (hoy || hoyISO());
  function cambiosDe(p, campos) {
    if (campos.borrado || !enEspera(p)) return campos;
    const hoy = hoyISO(), est = campos.estado || p.estado, b = Number(campos.bolsas != null ? campos.bolsas : p.bolsas) || 0, c = { ...campos };
    const ev = { f: p.fecha, t: campos.salio || hoy, b, u: b ? Math.round((valorDe(p) || 0) / (Number(p.bolsas) || 1) * 100) / 100 : 0, ...(p.temporada ? { temp: true } : {}) };
    if (campos.ev) Object.assign(ev, campos.ev);
    else if (est === 'entregado') { ev.r = 'despachado'; ev.sale = b; }
    else if (est === 'cancelado') { ev.r = 'bodega'; ev.bod = b; }
    else if (est === 'preparado' && campos.fecha && campos.fecha !== p.fecha && campos.fecha >= hoy) { ev.r = 'fecha'; ev.a = campos.fecha; }
    delete c.ev;
    if (!ev.r) return c;
    if (est === 'entregado' && !c.salio) c.salio = hoy;
    if (est === 'cancelado') c.nota = sumarNota(p.nota, 'Regresó a bodega el ' + fechaDM(hoy));
    if (ev.r === 'fecha') { c.cuenta = false; c.temporada = false; c.nota = sumarNota(p.nota, 'Preparado para el ' + fechaDM(p.fecha)); }
    c.espera = (p.espera || []).concat(ev);
    return c;
  }
  const sumarNota = (n, t) => [String(n || '').trim(), t].filter(Boolean).join(' · ');
  function cambiar(id, campos) {
    const p = estado.col.pedidos[id];
    if (!p) return null;
    Object.assign(p, cambiosDe(p, campos), { _u: ahora() });
    guardar();
    return p;
  }
  /* Varios a la vez (p. ej. todo el día a Preparado o a Despachado): un solo guardado y una sola subida. */
  function cambiarVarios(ids, campos) {
    let n = 0; const t = ahora();
    ids.forEach((id) => { const p = estado.col.pedidos[id]; if (p) { Object.assign(p, cambiosDe(p, campos), { _u: t }); n++; } });
    if (n) guardar();
    return n;
  }
  /* Borrar deja una marca: sin ella la nube lo devolvería en la siguiente
     mezcla. La marca sale sola con el archivo del mes. */
  const borrar = (id) => cambiar(id, { borrado: true, estado: 'cancelado' });

  const pedidosLista = () => Object.values(estado.col.pedidos)
    .filter((p) => p && !p.borrado && p.fecha && (p.clave || p.codigo))
    .sort((a, b) => (a.fecha === b.fecha ? String(a.cliente).localeCompare(String(b.cliente)) : a.fecha.localeCompare(b.fecha)));
  /* Estados guardados: pendiente (se muestra «Recibido»), preparado,
     entregado (se muestra «Despachado») y cancelado. Se guardan con esos
     nombres para que Control Producción los siga leyendo igual: lo recibido y
     lo preparado cuentan; lo despachado y lo cancelado ya no. */
  function estadoPedido(p, hoy) {
    const h = hoy || hoyISO();
    if (p.estado === 'entregado') return 'entregado';
    if (p.estado === 'cancelado') return 'cancelado';
    if (enEspera(p, h)) return 'espera';
    if (p.fecha < h) return 'vencido';
    return p.estado === 'preparado' ? 'preparado' : 'pendiente';
  }
  const abierto = (e) => e === 'pendiente' || e === 'preparado';
  const pedidosVivos = (hoy) => pedidosLista().filter((p) => abierto(estadoPedido(p, hoy)));
  const clientes = () => [...new Set(fichas().map((c) => c.nombre).concat(pedidosLista().map((p) => p.cliente)).filter(Boolean))]
    .sort((a, b) => a.localeCompare(b));

  // ---------- clientes (fichas) ----------
  /* Registros `cli:<id>` en el catálogo: datos de contacto, el código del
     cliente en el sistema (para los precios), sus productos y los fijos por
     día de la semana (claves sin cantidades). Los pedidos se ligan por nombre. */
  const normNom = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
  const fichas = () => Object.values(estado.col.catalogo).filter((r) => r && r.tipo === 'cli' && !r.borrado)
    .sort((a, b) => String(a.nombre).localeCompare(String(b.nombre)));
  function fichaDe(nombre) { const n = normNom(nombre); return n ? fichas().find((c) => normNom(c.nombre) === n) || null : null; }
  function guardarFicha(datos) {
    const id = datos.id || ('cli:' + nuevoId().slice(1));
    const cur = estado.col.catalogo[id] || {};
    estado.col.catalogo[id] = { productos: [], fijos: {}, ...cur, ...datos, id, tipo: 'cli', _u: ahora() };
    vincularPrecios();
    guardar();
    return estado.col.catalogo[id];
  }
  function borrarFicha(id) { const c = estado.col.catalogo[id]; if (c) { c.borrado = true; c._u = ahora(); guardar(); } }
  /* Si se corrige el nombre en la ficha, los pedidos vivos lo siguen. */
  function renombrarCliente(viejo, nuevo) {
    const v = normNom(viejo); let n = 0;
    if (!v || !nuevo) return 0;
    Object.values(estado.col.pedidos).forEach((p) => { if (p && normNom(p.cliente) === v && p.cliente !== nuevo) { p.cliente = nuevo; p._u = ahora(); n++; } });
    if (n) guardar();
    return n;
  }
  const diaSemana = (iso) => { const [y, m, d] = iso.split('-').map(Number); return new Date(y, m - 1, d, 12).getDay(); };
  /* Clientes con fijos para el día de la semana de esa fecha. */
  const fijosDelDia = (iso) => { const w = String(diaSemana(iso)); return fichas().filter((c) => ((c.fijos || {})[w] || []).length).map((c) => ({ ficha: c, claves: c.fijos[w] })); };

  // ---------- clave madre ----------
  /* Para el resumen del día las presentaciones se juntan en su clave madre
     (20CZ5, 16CZ5, 15CZ5, CZ5Gr → CZ5). Se parametriza en Ajustes; si no se
     ha puesto, se usa la clave de Producción de la presentación. */
  const madres = () => (estado.col.catalogo.madres && estado.col.catalogo.madres.mapa) || {};
  function madreDe(cod) {
    if (!cod) return '';
    const m = madres()[cod];
    if (m) return m;
    const pres = presentacionDe(cod);
    return (pres && pres.clave) || cod;
  }
  function fijarMadre(cod, madre) {
    const mapa = { ...madres() };
    const v = String(madre || '').trim();
    if (v) mapa[cod] = v; else delete mapa[cod];
    estado.col.catalogo.madres = { tipo: 'madres', mapa, _u: ahora() };
    guardar();
  }

  // ---------- preparación por parrillas (tarjetas tipo BELCA) ----------
  /* Lo que se apunta en la tarjeta (parrillas listas y bolsas sueltas) se
     guarda por cliente y fecha en `prep:<ficha>|<fecha>`, para verlo igual en
     la laptop y en la tablet. */
  const prepId = (fichaId, fecha) => 'prep:' + fichaId + '|' + fecha;
  const prepDe = (fichaId, fecha) => (estado.col.catalogo[prepId(fichaId, fecha)] || {}).v || {};
  function fijarPrep(fichaId, fecha, cod, campo, valor) {
    const id = prepId(fichaId, fecha);
    const cur = estado.col.catalogo[id] || { tipo: 'prep', ficha: fichaId, fecha, v: {} };
    const v = JSON.parse(JSON.stringify(cur.v || {}));
    v[cod] = v[cod] || {};
    if (valor === '' || valor == null) delete v[cod][campo]; else v[cod][campo] = Number(valor) || 0;
    estado.col.catalogo[id] = { ...cur, v, _u: ahora() };
    guardar();
  }

  /* Qué más va a Preparación además de los clientes con ficha: productos (presentaciones) y rutas de temporada.
     Queda fijo hasta que se quite. `prepcfg` = { productos:[cod], rutas:{ <temporadaId>: [ruta] } }. */
  const prepCfg = () => { const c = estado.col.catalogo.prepcfg || {}; return { productos: c.productos || [], rutas: c.rutas || {} }; };
  function fijarPrepCfg(cambio) {
    const cur = prepCfg(), nuevo = { ...cur, ...cambio };
    estado.col.catalogo.prepcfg = { tipo: 'prepcfg', productos: nuevo.productos, rutas: nuevo.rutas, _u: ahora() };
    guardar();
  }

  // ---------- precios (de los cierres de Resumen de Rutas) ----------
  /* El crudo del sistema trae el monto facturado por línea: precio = monto /
     cantidad, el más reciente por cliente y código. El índice completo vive
     sólo en este equipo (son cientos de clientes); a la nube suben la lista de
     clientes del sistema y los precios de los clientes que tienen ficha. */
  const sistema = () => estado.col.catalogo.sistema || null;
  const preciosLocales = () => leer('preciosSis', {}) || {};
  function guardarSistema({ clientes: cs, precios, desde, hasta, cierres }) {
    grabar('preciosSis', precios);
    estado.col.catalogo.sistema = { tipo: 'sistema', clientes: cs, desde, hasta, cierres, actualizado: new Date().toISOString(), _u: ahora() };
    vincularPrecios();
    guardar();
  }
  function vincularPrecios() {
    const loc = preciosLocales();
    fichas().forEach((f) => {
      const x = f.codSis && loc[f.codSis];
      if (!x) return;
      const id = 'precios:' + f.codSis, cur = estado.col.catalogo[id];
      if (cur && JSON.stringify(cur.lista) === JSON.stringify(x.lista) && cur.dia === x.dia) return;
      estado.col.catalogo[id] = { tipo: 'precios', cod: f.codSis, lista: x.lista, dia: x.dia, _u: ahora() };
    });
  }
  const preciosDe = (codSis) => (codSis && estado.col.catalogo['precios:' + codSis]) || null;
  function precioDe(cliente, codigo) {
    const f = fichaDe(cliente);
    const r = f && preciosDe(f.codSis);
    const v = r && codigo ? Number(r.lista[codigo]) : 0;
    return v > 0 ? v : null;
  }
  /* Valor de un pedido: con el precio guardado al capturarlo o, si no tenía,
     con el precio actual del cliente. */
  function valorDe(p) {
    const pr = Number(p.precio) > 0 ? Number(p.precio) : precioDe(p.cliente, p.codigo);
    return pr ? pr * (Number(p.bolsas) || 0) : null;
  }
  /* Días antes de la entrega en que hay que producirlo (de Producción). */
  const anticipacion = (clave) => Math.max(0, Number((producto(clave) || {}).anticip) || 0);

  /* Lo cerrado hace más de ocho días sale del estado vivo, igual que en la
     nube (que lo pasa al archivo del mes). */
  const DIAS_VIVOS = 8;
  function podar() {
    const corte = sumarDias(hoyISO(), -DIAS_VIVOS);
    let n = 0;
    for (const [id, p] of Object.entries(estado.col.pedidos)) {
      if (p && p.fecha && p.fecha < corte && (p.estado === 'entregado' || p.estado === 'cancelado' || p.borrado)) { delete estado.col.pedidos[id]; n++; }
    }
    return n;
  }

  // ---------- nube ----------
  const API = './api/sync';
  const clave = () => cfg('clave');
  const sync = { estado: 'apagada', ultima: Number(cfg('ultima', '0')) || 0, error: '' };
  let alSync = () => {};
  let corriendo = null, temporizador = null;
  function programarSubida() {
    if (!clave()) return;
    clearTimeout(temporizador);
    temporizador = setTimeout(() => sincronizar(), 1500);
  }
  function mezclarLocal(remota) {
    if (!remota) return;
    for (const c of COLS) {
      const src = remota[c] || {};
      for (const id of Object.keys(src)) {
        const r = src[id], cur = estado.col[c][id];
        if (r && (!cur || (r._u || 0) > (cur._u || 0))) estado.col[c][id] = r;
      }
    }
  }
  async function sincronizar() {
    if (!clave()) { sync.estado = 'apagada'; alSync(); return; }
    if (corriendo) return corriendo;
    corriendo = (async () => {
      sync.estado = 'trabajando'; sync.error = ''; alSync();
      try {
        const pend = cfg('pendiente') === '1';
        const marca = cambios;
        const r = await fetch(API, pend
          ? { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Pedidos-Key': clave() }, body: JSON.stringify({ col: estado.col }) }
          : { headers: { 'X-Pedidos-Key': clave() }, cache: 'no-store' });
        const j = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(j.error || ('Error ' + r.status));
        mezclarLocal(j.data && j.data.col);
        if (pend) {
          /* La nube ya devolvió todo mezclado (y sin lo archivado): lo de
             aquí que no vino de vuelta y está cerrado y viejo, sale. */
          podar();
          if (cambios === marca) setCfg('pendiente', null); else programarSubida();
        }
        grabar('col', estado.col);
        sync.estado = 'ok'; sync.ultima = Date.now(); setCfg('ultima', sync.ultima);
        alCambiar();
      } catch (e) {
        sync.estado = 'error'; sync.error = String(e.message || e);
      } finally { corriendo = null; alSync(); }
    })();
    return corriendo;
  }
  function fijarClave(k) {
    setCfg('clave', String(k || '').trim() || null);
    if (clave()) { setCfg('pendiente', '1'); return sincronizar(); }
    sync.estado = 'apagada'; alSync();
  }
  async function archivoDelMes(mes) {
    const r = await fetch(API + '?archivo=' + encodeURIComponent(mes), { headers: { 'X-Pedidos-Key': clave() }, cache: 'no-store' });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error || ('Error ' + r.status));
    return (j.data && j.data.pedidos) || {};
  }

  // ---------- traspaso desde Control Producción ----------
  /* Dentro del Centro de Control, Producción y Pedidos se sirven desde el
     mismo sitio, así que Pedidos puede leer lo que Producción guardó en este
     equipo (claves panprod_*). */
  const leerProd = (k) => { try { const v = localStorage.getItem('panprod_' + k); return v == null ? null : JSON.parse(v); } catch (_) { return null; } };
  const hayProduccion = () => !!leerProd('params');
  function catalogoDeProduccion() {
    const P = leerProd('params');
    if (!P) return 0;
    let n = 0;
    const poner = (id, rec) => {
      const cur = estado.col.catalogo[id];
      const { _u, ...sinU } = cur || {};
      if (cur && JSON.stringify(sinU) === JSON.stringify(rec)) return;
      estado.col.catalogo[id] = { ...rec, _u: ahora() }; n++;
    };
    const base = (P.pedidos || {}).anticipacion;
    Object.entries(P.prod || {}).forEach(([cl, f]) => {
      const fam = (P.familias || {})[f.familia] || {};
      const ant = fam.anticipacion != null ? fam.anticipacion : base;
      poner('prod:' + cl, { tipo: 'prod', clave: cl, alias: f.alias || '', rend: Number(f.rend) || 0, uxb: Number(f.uxb) || 0, anticip: Math.max(0, Number(ant) || 0) });
    });
    (P.presentacionesPropias || []).forEach((v) => { if (v && v.cod) poner('pres:' + v.cod, { tipo: 'pres', ...v }); });
    if (n) guardar();
    return n;
  }
  function pedidosDeProduccion() {
    const vivos = leerProd('pedidos') || {};
    const viejos = leerProd('pedidosViejos') || {};
    let nuevos = 0;
    [viejos, vivos].forEach((fuente) => Object.values(fuente).forEach((p) => {
      if (!p || !p.id || estado.col.pedidos[p.id]) return;
      estado.col.pedidos[p.id] = { ...p, _u: Date.parse(p.creado || '') || ahora() };
      nuevos++;
    }));
    if (nuevos) guardar();
    return { nuevos, vivos: Object.keys(vivos).length, viejos: Object.keys(viejos).length };
  }

  // ---------- resumen para el Centro de Control ----------
  let resumenPrevio = '';
  function publicarResumen() {
    try {
      const hoy = hoyISO();
      const dia = (iso) => {
        const ps = pedidosLista().filter((p) => p.fecha === iso && estadoPedido(p) !== 'cancelado');
        const porProd = {};
        ps.forEach((p) => { const k = p.codigo || p.clave; porProd[k] = (porProd[k] || 0) + (Number(p.bolsas) || 0); });
        return {
          fecha: iso, pedidos: ps.length, clientes: new Set(ps.map((p) => p.cliente)).size,
          bolsas: ps.reduce((a, p) => a + (Number(p.bolsas) || 0), 0),
          entregados: ps.filter((p) => p.estado === 'entregado').length,
          suman: ps.filter((p) => p.cuenta).length,
          top: Object.entries(porProd).sort((a, b) => b[1] - a[1]).slice(0, 4).map(([k, b]) => ({ prod: k, bolsas: b })),
          prods: Object.values(ps.reduce((m, p) => {
            const k = p.codigo || p.clave;
            const x = m[k] || (m[k] = { prod: k, uni: 0, bol: 0, clientes: 0 });
            x.uni += Number(p.unidades) || 0; x.bol += Number(p.bolsas) || 0; x.clientes++;
            return m;
          }, {})).sort((a, b) => b.uni - a.uni || b.bol - a.bol),
          unidades: ps.reduce((a, p) => a + (Number(p.unidades) || 0), 0),
          valor: Math.round(ps.reduce((a, p) => a + (valorDe(p) || 0), 0)),
          preparados: ps.filter((p) => p.estado === 'preparado').length,
        };
      };
      const datos = {
        dias: [dia(hoy), dia(sumarDias(hoy, 1))],
        /* La tarjeta del Centro navega por días (arriba el día que se ve, abajo el siguiente):
           de una semana atrás a dos adelante. */
        serie: (() => { const fs = new Set(); for (let k = -7; k <= 15; k++) fs.add(sumarDias(hoy, k)); return [...fs].sort().map(dia); })(),
        vencidos: pedidosLista().filter((p) => estadoPedido(p) === 'vencido').length,
        espera: new Set(pedidosLista().filter((p) => enEspera(p)).map((p) => p.fecha + '|' + normNom(p.cliente))).size,
        pendientes: pedidosVivos().length,
        suman: pedidosVivos().filter((p) => p.cuenta).length,
      };
      const firma = JSON.stringify(datos);
      if (firma === resumenPrevio) return;
      resumenPrevio = firma;
      const msg = { v: 1, app: 'pedidos', actualizado: new Date().toISOString(), datos };
      localStorage.setItem('cc.insight.pedidos', JSON.stringify(msg));
      if (window.parent !== window) window.parent.postMessage({ tipo: 'cc:insight', id: 'pedidos', insight: msg }, '*');
    } catch (_) { /* el resumen nunca debe romper la app */ }
  }

  raiz.Datos = {
    estado, cfg, setCfg, hoyISO, sumarDias, fechaCorta, fechaLarga, fechaDM, fechaHora, MESES,
    presentaciones, presentacionesActivas, presentacionDe, bxpDe, eqDe, eqAuto, producto, productos, elegir, guardarPres, esDeFabrica,
    nuevoPedido, cambiar, cambiarVarios, borrar, pedidosLista, estadoPedido, enEspera, sumarNota, abierto, pedidosVivos, clientes, anticipacion,
    normNom, fichas, fichaDe, guardarFicha, borrarFicha, renombrarCliente, diaSemana, fijosDelDia,
    madres, madreDe, fijarMadre, prepDe, fijarPrep, prepCfg, fijarPrepCfg, nuevoId,
    sistema, preciosLocales, guardarSistema, preciosDe, precioDe, valorDe, guardar, leer, grabar,
    sync, sincronizar, fijarClave, clave, archivoDelMes,
    hayProduccion, catalogoDeProduccion, pedidosDeProduccion,
    publicarResumen,
    alCambiar: (fn) => { alCambiar = fn; }, alSync: (fn) => { alSync = fn; },
  };
})(window);
