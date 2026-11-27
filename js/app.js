/* Pantallas de Pedidos. */
(function () {
  'use strict';
  const VERSION = 'V.1';
  const D = window.Datos;
  const $ = (s) => document.querySelector(s);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const n0 = (v) => (Number(v) || 0).toLocaleString('es-GT', { maximumFractionDigits: 0 });
  const n2 = (v) => (Number(v) || 0).toLocaleString('es-GT', { maximumFractionDigits: 2 });
  const ui = { tab: 'ped', filtro: 'vivos', fFecha: '', rFecha: '' };

  function toast(t) { const el = $('#toast'); el.textContent = t; el.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => el.classList.remove('on'), 2600); }

  // ---------- pestañas ----------
  function irA(tab) {
    ui.tab = tab;
    document.querySelectorAll('.tabs button').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.tab === tab)));
    $('#pPed').hidden = tab !== 'ped'; $('#pRes').hidden = tab !== 'res'; $('#pAju').hidden = tab !== 'aju';
    pintar();
  }
  document.querySelectorAll('.tabs button').forEach((b) => b.addEventListener('click', () => irA(b.dataset.tab)));

  // ---------- captura ----------
  const UNIDADES = { uni: 'Unidades', bol: 'Bolsas', parr: 'Parrillas' };
  function elegido() { return D.elegir($('#pdProd').value); }
  function pintarUnidades() {
    const el = elegido(), sel = $('#pdUnidad'), antes = sel.value;
    const pres = el && el.pres;
    const ops = pres ? ['uni', 'bol'].concat(pres.bxp > 0 ? ['parr'] : []) : ['bol'];
    sel.innerHTML = ops.map((u) => `<option value="${u}">${UNIDADES[u]}</option>`).join('');
    sel.value = ops.includes(antes) ? antes : ops[0];
  }
  /* De lo que se tecleó a bolsas y unidades, como lo hacía Producción. */
  function convertir() {
    const el = elegido(); if (!el) return null;
    const pres = el.pres, u = $('#pdUnidad').value, cant = Number($('#pdCant').value) || 0;
    const uxb = pres ? Number(pres.uxb) || 1 : 1, bxp = pres ? Number(pres.bxp) || 0 : 0;
    let bolsas, unidades;
    if (u === 'uni') { unidades = Math.round(cant); bolsas = Math.ceil(cant / uxb); }
    else if (u === 'parr') { bolsas = Math.round(cant * bxp); unidades = bolsas * uxb; }
    else { bolsas = Math.round(cant); unidades = pres ? bolsas * uxb : 0; }
    return { el, pres, u, cant, bolsas, unidades, bxp };
  }
  function pista() {
    const c = convertir(), txt = $('#pdProd').value.trim();
    if (!txt) { $('#pdPista').innerHTML = 'Teclea el código de la presentación (como lo pide el cliente) o la clave del producto.'; return; }
    if (!c) { $('#pdPista').innerHTML = `<b>${esc(txt)}</b> no está en el catálogo. Revisa el código o actualiza el catálogo en Ajustes.`; return; }
    const p = c.pres, partes = [];
    if (p) partes.push(`<b>${esc(p.cod)}</b> ${esc(p.desc || '')} · ${n0(p.uxb)} uni por bolsa${p.bxp ? ` · ${n0(p.bxp)} bolsas por parrilla` : ''}`);
    else partes.push(`<b>${esc(c.el.clave)}</b> en bolsas de la clave`);
    if (c.cant) partes.push(`= <b>${n0(c.bolsas)} bolsas</b>${c.unidades ? ` (${n0(c.unidades)} uni)` : ''}`);
    partes.push(c.el.clave ? `va a <b>${esc(c.el.clave)}</b> en Producción` : '<b>no entra al cálculo de producción</b>');
    $('#pdPista').innerHTML = partes.join(' · ') + '. La fecha y el cliente se quedan puestos para seguir agregando.';
  }
  ['#pdProd', '#pdCant', '#pdUnidad'].forEach((s) => $(s).addEventListener('input', () => { if (s === '#pdProd') pintarUnidades(); pista(); }));
  $('#pdProd').addEventListener('change', () => { pintarUnidades(); pista(); });
  function agregar() {
    const fecha = $('#pdFecha').value, cliente = $('#pdCliente').value.trim();
    const c = convertir();
    if (!fecha) return toast('Falta el día de entrega');
    if (!c) return toast('Elige un producto del catálogo');
    if (!(c.bolsas > 0)) return toast('Falta la cantidad');
    D.nuevoPedido({
      fecha, cliente, clave: c.el.clave, codigo: c.pres ? c.pres.cod : '',
      bolsas: c.bolsas, unidades: c.unidades, cuenta: $('#pdCuenta').checked, pidio: c.u,
    });
    toast(`Agregado: ${c.pres ? c.pres.cod : c.el.clave} ${n0(c.bolsas)} b para ${cliente || 'sin cliente'}`);
    $('#pdProd').value = ''; $('#pdCant').value = ''; $('#pdCuenta').checked = false;
    pintarUnidades(); pista(); $('#pdProd').focus();
  }
  $('#btnAgregar').addEventListener('click', agregar);
  $('#pdCant').addEventListener('keydown', (e) => { if (e.key === 'Enter') agregar(); });

  // ---------- lista ----------
  const ETIQ = {
    pendiente: ['pend', 'Pendiente'], hoy: ['hoy', 'Producir hoy'], vencido: ['venc', 'Vencido'],
    entregado: ['entr', 'Entregado'], cancelado: ['canc', 'Cancelado'],
  };
  const tocaHoy = (p) => p.clave && D.sumarDias(p.fecha, -D.anticipacion(p.clave)) <= D.hoyISO() && D.estadoPedido(p) === 'pendiente';
  const nombreDe = (p) => p.codigo || ((D.producto(p.clave) || {}).alias) || p.clave;
  const qqDe = (p) => { const r = (D.producto(p.clave) || {}).rend; return r ? (Number(p.bolsas) || 0) / r : null; };
  const kpi = (t, v, c = '') => `<div class="kpi ${c}"><small>${esc(t)}</small><strong>${v}</strong></div>`;

  function visibles() {
    return D.pedidosLista().filter((p) => {
      if (ui.fFecha && p.fecha !== ui.fFecha) return false;
      const e = D.estadoPedido(p);
      if (ui.filtro === 'vivos') return e === 'pendiente' || e === 'vencido';
      if (ui.filtro === 'cerrados') return e === 'entregado' || e === 'cancelado';
      return true;
    });
  }
  function pintarPedidos() {
    const lista = D.pedidosLista();
    $('#pdProds').innerHTML = D.presentacionesActivas().map((p) => `<option value="${esc(p.cod)}">${esc(p.desc || '')}${p.clave ? '' : ' · no entra al cálculo'}</option>`).join('')
      + D.productos().filter((p) => !D.presentaciones().some((x) => x.cod === p.clave)).map((p) => `<option value="${esc(p.clave)}">${esc(p.alias || 'clave de Producción')}</option>`).join('');
    $('#pdClientes').innerHTML = D.clientes().map((c) => `<option value="${esc(c)}">`).join('');
    if (!$('#pdFecha').value) $('#pdFecha').value = D.sumarDias(D.hoyISO(), 1);

    const por = { pendiente: 0, vencido: 0, entregado: 0, cancelado: 0 };
    lista.forEach((p) => { por[D.estadoPedido(p)]++; });
    const vivos = D.pedidosVivos();
    const suman = vivos.filter((p) => p.cuenta).length;
    $('#kpis').innerHTML = kpi('Pedidos pendientes', n0(por.pendiente))
      + kpi('Bolsas comprometidas', n0(vivos.reduce((a, p) => a + (Number(p.bolsas) || 0), 0)))
      + kpi('Suman al sugerido', n0(suman), suman ? 'alerta' : '')
      + kpi('Vencidos sin cerrar', n0(por.vencido), por.vencido ? 'alerta' : 'bien');

    const av = [];
    if (por.vencido) av.push(['warn', por.vencido === 1 ? 'Hay un pedido vencido sin cerrar' : `${por.vencido} pedidos vencidos sin cerrar`,
      'Ya pasó su fecha de entrega y dejaron de contar para el cálculo. Márcalos entregados o cancélalos.']);
    const hoyToca = vivos.filter((p) => p.cuenta && tocaHoy(p));
    if (hoyToca.length) av.push(['', `${hoyToca.length} pedido${hoyToca.length === 1 ? '' : 's'} que suma${hoyToca.length === 1 ? '' : 'n'} hay que producirlo${hoyToca.length === 1 ? '' : 's'} hoy`,
      hoyToca.map((p) => `${nombreDe(p)} ${n0(p.bolsas)} b para ${p.cliente || 'sin cliente'} (${D.fechaCorta(p.fecha)})`).join(' · ')]);
    $('#avisos').innerHTML = av.map(([c, h, t]) => `<div class="aviso ${c}"><h4>${esc(h)}</h4><p>${esc(t)}</p></div>`).join('');

    $('#filtros').innerHTML = [['vivos', 'Pendientes'], ['todos', 'Todos'], ['cerrados', 'Cerrados']]
      .map(([id, t]) => `<button class="btn ${ui.filtro === id ? '' : 'sec'} mini" type="button" data-filtro="${id}">${t}</button>`).join('');
    $('#fFecha').value = ui.fFecha; $('#btnFechaNo').hidden = !ui.fFecha;

    const vis = visibles();
    $('#btnExcel').disabled = !vis.length;
    $('#thead').innerHTML = `<tr><th class="l">Día entrega</th><th class="l">Cliente</th><th class="l">Producto</th>
      <th>Unidades</th><th>Bolsas</th><th>QQ</th><th class="l">Suma</th><th class="l">Producir antes de</th><th class="l">Estado</th><th class="l"></th></tr>`;
    if (!vis.length) {
      $('#tbody').innerHTML = `<tr><td colspan="10" class="l dim" style="padding:18px">${lista.length ? 'No hay pedidos con ese filtro.' : 'Todavía no hay pedidos. Agrega el primero arriba, o tráelos de Control Producción en Ajustes.'}</td></tr>`;
      return;
    }
    $('#tbody').innerHTML = vis.map((p) => {
      const e = D.estadoPedido(p);
      const et = ETIQ[e === 'pendiente' && tocaHoy(p) ? 'hoy' : e];
      const ant = p.clave ? D.anticipacion(p.clave) : 0;
      const sinCalc = !p.clave;
      const nom = nombreDe(p), qq = qqDe(p);
      const pie = sinCalc ? 'no entra al cálculo' : (p.codigo && p.clave !== p.codigo ? p.clave : '');
      return `<tr class="${e === 'vencido' ? 'ojo' : ''}">
        <td class="l">${esc(D.fechaCorta(p.fecha))}</td>
        <td class="l">${esc(p.cliente || '—')}</td>
        <td class="l"><b>${esc(nom)}</b>${pie ? `<span class="mini">${esc(pie)}</span>` : ''}</td>
        <td class="${p.pidio === 'uni' ? '' : 'dim'}">${p.unidades ? (p.pidio === 'uni' ? `<b>${n0(p.unidades)}</b>` : n0(p.unidades)) : ''}</td>
        <td><input class="inb" inputmode="numeric" data-bolsas="${esc(p.id)}" value="${esc(p.bolsas)}" aria-label="Bolsas de ${esc(nom)}"></td>
        <td class="dim">${qq == null ? '' : n2(qq)}</td>
        <td class="l"><input type="checkbox" data-cuenta="${esc(p.id)}" ${p.cuenta ? 'checked' : ''} ${sinCalc ? 'disabled' : ''} title="${sinCalc ? 'Esta presentación no se produce en Producción' : 'Suma al sugerido de producción'}"></td>
        <td class="l dim">${p.clave ? esc(D.fechaCorta(D.sumarDias(p.fecha, -ant))) + (ant ? ` <span class="mini" style="display:inline">${ant} d antes</span>` : '') : ''}</td>
        <td class="l"><span class="chipe ${et[0]}">${esc(et[1])}</span></td>
        <td class="l acc">${e === 'pendiente' || e === 'vencido'
          ? `<button class="btn sec mini" type="button" data-entregado="${esc(p.id)}">Entregado</button>`
          : `<button class="btn sec mini" type="button" data-reabrir="${esc(p.id)}">Reabrir</button>`}
          <button class="btn sec mini" type="button" data-borrar="${esc(p.id)}" aria-label="Borrar">×</button></td></tr>`;
    }).join('');
  }
  document.addEventListener('click', (e) => {
    const t = e.target.closest('[data-filtro],[data-entregado],[data-reabrir],[data-borrar]');
    if (!t) return;
    if (t.dataset.filtro) { ui.filtro = t.dataset.filtro; return pintar(); }
    if (t.dataset.entregado) { D.cambiar(t.dataset.entregado, { estado: 'entregado' }); return; }
    if (t.dataset.reabrir) { D.cambiar(t.dataset.reabrir, { estado: 'pendiente' }); return; }
    if (t.dataset.borrar) {
      const p = D.estado.col.pedidos[t.dataset.borrar];
      if (p && confirm(`¿Borrar el pedido de ${nombreDe(p)} (${n0(p.bolsas)} b) para ${p.cliente || 'sin cliente'}?`)) D.borrar(p.id);
    }
  });
  document.addEventListener('change', (e) => {
    const b = e.target.closest('[data-bolsas]'), c = e.target.closest('[data-cuenta]');
    if (b) { const v = Math.max(0, Math.round(Number(b.value) || 0)); const p = D.estado.col.pedidos[b.dataset.bolsas]; if (p) { const pres = p.codigo && D.presentacionDe(p.codigo); D.cambiar(p.id, { bolsas: v, unidades: pres ? v * (Number(pres.uxb) || 1) : p.unidades }); } }
    if (c) D.cambiar(c.dataset.cuenta, { cuenta: c.checked });
  });
  $('#fFecha').addEventListener('change', (e) => { ui.fFecha = e.target.value; pintar(); });
  $('#btnFechaNo').addEventListener('click', () => { ui.fFecha = ''; pintar(); });

  // ---------- Excel ----------
  function filaExcel(p) {
    const pres = p.codigo ? D.presentacionDe(p.codigo) : null, qq = qqDe(p);
    return [p.fecha, p.cliente || '', p.codigo || '', pres ? pres.desc || '' : ((D.producto(p.clave) || {}).alias || ''), p.clave || '',
      Number(p.unidades) || 0, Number(p.bolsas) || 0, pres && pres.bxp ? Math.round((Number(p.bolsas) || 0) / pres.bxp * 100) / 100 : '',
      qq == null ? '' : Math.round(qq * 100) / 100, p.cuenta ? 'Sí' : 'No', ({ uni: 'Unidades', bol: 'Bolsas', parr: 'Parrillas' })[p.pidio] || '',
      ({ pendiente: 'Pendiente', vencido: 'Vencido', entregado: 'Entregado', cancelado: 'Cancelado' })[D.estadoPedido(p)]];
  }
  const COLS_X = ['Día entrega', 'Cliente', 'Código', 'Descripción', 'Clave', 'Unidades', 'Bolsas', 'Parrillas', 'QQ', 'Suma al sugerido', 'Pidió en', 'Estado'];
  async function bajarExcel(lista, nombre) {
    const { blob } = await window.Excel.escribirLibro([{ nombre: 'Pedidos', cols: COLS_X, filas: lista.map(filaExcel) }], nombre);
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = nombre; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    toast(`Exportados ${n0(lista.length)} pedidos`);
  }
  $('#btnExcel').addEventListener('click', () => bajarExcel(visibles(), `pedidos ${D.hoyISO()}.xlsx`));

  // ---------- resumen del día ----------
  function diaResumen() {
    if (ui.rFecha) return ui.rFecha;
    const hoy = D.hoyISO();
    const f = D.pedidosLista().filter((p) => { const e = D.estadoPedido(p); return (e === 'pendiente') && p.fecha >= hoy; }).map((p) => p.fecha).sort()[0];
    return f || D.sumarDias(hoy, 1);
  }
  function pedidosDelDia(iso) { return D.pedidosLista().filter((p) => p.fecha === iso && D.estadoPedido(p) !== 'cancelado'); }
  function pintarResumen() {
    const iso = diaResumen(); $('#rFecha').value = iso;
    const ps = pedidosDelDia(iso);
    const grupos = new Map();
    ps.forEach((p) => { const k = p.codigo || p.clave; if (!grupos.has(k)) grupos.set(k, []); grupos.get(k).push(p); });
    const filas = [...grupos.entries()].map(([k, l]) => {
      const pres = D.presentacionDe(k);
      const bol = l.reduce((a, p) => a + (Number(p.bolsas) || 0), 0), uni = l.reduce((a, p) => a + (Number(p.unidades) || 0), 0);
      return { k, pres, l, bol, uni, parr: pres && pres.bxp ? bol / pres.bxp : null, suma: l.some((p) => p.cuenta) };
    }).sort((a, b) => b.bol - a.bol);
    $('#kpisRes').innerHTML = kpi(D.fechaCorta(iso), n0(ps.length) + ' pedidos') + kpi('Clientes', n0(new Set(ps.map((p) => p.cliente)).size))
      + kpi('Bolsas', n0(filas.reduce((a, f) => a + f.bol, 0))) + kpi('Entregados', n0(ps.filter((p) => p.estado === 'entregado').length) + ' de ' + n0(ps.length));
    if (!filas.length) { $('#resTabla').innerHTML = `<p class="dim" style="padding:18px">Sin pedidos para el ${esc(D.fechaCorta(iso))}.</p>`; return; }
    $('#resTabla').innerHTML = `<table><thead><tr><th class="l">Producto</th><th class="l">Descripción</th><th>Clientes</th><th>Unidades</th><th>Bolsas</th><th>Parrillas</th><th class="l"></th></tr></thead>
      ${filas.map((f) => `<tbody><tr class="fila-res" data-abre="${esc(f.k)}" style="cursor:pointer">
        <td class="l"><b>${esc(f.k)}</b></td><td class="l dim">${esc(f.pres ? f.pres.desc : ((D.producto(f.k) || {}).alias || ''))}</td>
        <td>${n0(f.l.length)}</td><td>${f.uni ? n0(f.uni) : ''}</td><td><b>${n0(f.bol)}</b></td><td class="dim">${f.parr == null ? '' : n2(f.parr)}</td>
        <td class="l">${f.suma ? '<span class="chipe suma">Suma</span>' : ''}</td></tr>
        <tr data-det="${esc(f.k)}" hidden><td colspan="7" class="l"><div class="detalle"><table><thead><tr><th class="l">Cliente</th><th>Unidades</th><th>Bolsas</th><th>Parrillas</th><th class="l">Estado</th></tr></thead><tbody>
          ${f.l.slice().sort((a, b) => b.bolsas - a.bolsas).map((p) => `<tr><td class="l">${esc(p.cliente || 'sin cliente')}</td><td>${p.unidades ? n0(p.unidades) : ''}</td><td><b>${n0(p.bolsas)}</b></td>
            <td class="dim">${f.pres && f.pres.bxp ? n2(p.bolsas / f.pres.bxp) : ''}</td><td class="l"><span class="chipe ${ETIQ[D.estadoPedido(p)][0]}">${esc(ETIQ[D.estadoPedido(p)][1])}</span></td></tr>`).join('')}
        </tbody></table></div></td></tr></tbody>`).join('')}</table>`;
  }
  document.addEventListener('click', (e) => {
    const f = e.target.closest('[data-abre]'); if (!f) return;
    const d = document.querySelector(`tr[data-det="${CSS.escape(f.dataset.abre)}"]`); if (d) d.hidden = !d.hidden;
  });
  $('#rFecha').addEventListener('change', (e) => { ui.rFecha = e.target.value; pintar(); });
  $('#btnResExcel').addEventListener('click', () => { const iso = diaResumen(); bajarExcel(pedidosDelDia(iso), `pedidos ${iso}.xlsx`); });

  // ---------- ajustes ----------
  function pintarAjustes() {
    $('#clave').placeholder = D.clave() ? '•••••••• (guardada)' : 'escribe una clave';
    const s = D.sync;
    $('#syncTxt').innerHTML = !D.clave() ? 'Sin clave: los pedidos quedan sólo en este equipo.'
      : s.estado === 'error' ? `<span style="color:var(--rj)">No se pudo sincronizar: ${esc(s.error)}</span>`
        + (/almac/i.test(s.error) ? '<br>Falta conectar un almacén <b>Blob</b> al proyecto <b>pedidos_pana</b> en Vercel (Storage → Create → Blob → conectar al proyecto).' : '')
      : `Última sincronización: <b>${s.ultima ? new Date(s.ultima).toLocaleString('es-GT') : '—'}</b>.`;
    $('#btnTraer').disabled = !D.hayProduccion(); $('#btnCatalogo').disabled = !D.hayProduccion();
    if (!D.hayProduccion() && !$('#traerTxt').dataset.hecho) $('#traerTxt').innerHTML = 'En este equipo no hay datos de Control Producción a la vista. Abre esta app desde el <b>Centro de Control</b> en el equipo donde usas Producción.';
    const pres = D.presentaciones(), prods = D.productos();
    $('#catTxt').innerHTML = `<div>Presentaciones: <b>${n0(pres.length)}</b> (${n0(pres.filter((p) => p.clave).length)} entran al cálculo)</div>
      <div>Claves de Producción: <b>${n0(prods.length)}</b>${prods.length ? '' : ' — trae el catálogo para ver QQ y anticipación'}</div>
      <div>Pedidos en este equipo: <b>${n0(D.pedidosLista().length)}</b></div>`;
    if (!$('#mesArch').value) $('#mesArch').value = D.hoyISO().slice(0, 7);
  }
  $('#btnClave').addEventListener('click', async () => {
    const k = $('#clave').value.trim();
    if (k && k.length < 8) return toast('La clave necesita 8 caracteres o más');
    $('#clave').value = '';
    await D.fijarClave(k);
    toast(k ? 'Clave guardada' : 'Sincronización apagada');
  });
  $('#btnSync').addEventListener('click', () => D.sincronizar());
  $('#btnTraer').addEventListener('click', () => {
    const c = D.catalogoDeProduccion(), r = D.pedidosDeProduccion();
    $('#traerTxt').dataset.hecho = '1';
    $('#traerTxt').innerHTML = `Listo: <b>${n0(r.nuevos)}</b> pedidos nuevos copiados (de ${n0(r.vivos)} vivos y ${n0(r.viejos)} cerrados que tenía Producción en este equipo). Catálogo: ${n0(c)} cambios.`
      + (D.clave() ? ' Se suben a la nube en un momento; lo cerrado de hace más de 8 días va al archivo del mes.' : ' Pon una clave arriba para que lleguen a tus otros equipos.');
  });
  $('#btnCatalogo').addEventListener('click', () => { const c = D.catalogoDeProduccion(); toast(c ? `Catálogo actualizado (${c} cambios)` : 'El catálogo ya estaba al día'); });
  $('#btnArch').addEventListener('click', async () => {
    const mes = $('#mesArch').value; if (!mes) return;
    if (!D.clave()) return toast('El archivo vive en la nube: pon tu clave primero');
    $('#archTxt').textContent = 'Bajando…';
    try {
      const ps = Object.values(await D.archivoDelMes(mes)).filter((p) => !p.borrado).sort((a, b) => a.fecha.localeCompare(b.fecha));
      $('#archTxt').textContent = `${n0(ps.length)} pedidos archivados en ${mes}.`;
      if (ps.length) bajarExcel(ps, `pedidos archivo ${mes}.xlsx`);
    } catch (e) { $('#archTxt').textContent = 'No se pudo: ' + e.message; }
  });

  // ---------- banda, estado de la nube ----------
  function pintarBanda() {
    $('#banda').innerHTML = D.clave() ? '' : `<div class="banda"><span>Sin nube: los pedidos quedan sólo en este equipo y Control Producción de tus otros equipos no los ve.</span>
      <button class="btn mini" type="button" id="btnIrClave">Poner clave</button></div>`;
    const b = $('#btnIrClave'); if (b) b.onclick = () => { irA('aju'); $('#clave').focus(); };
    const s = D.sync, chip = $('#chipSync');
    chip.className = 'chip-sync ' + (D.clave() ? s.estado : '');
    chip.querySelector('span').textContent = !D.clave() ? 'Sin nube' : s.estado === 'trabajando' ? 'Sincronizando…' : s.estado === 'error' ? 'Sin conexión a la nube' : 'Sincronizado';
  }

  function pintar() {
    pintarBanda();
    if (ui.tab === 'ped') pintarPedidos();
    else if (ui.tab === 'res') pintarResumen();
    else pintarAjustes();
    D.publicarResumen();
  }
  D.alCambiar(pintar);
  D.alSync(() => { pintarBanda(); if (ui.tab === 'aju') pintarAjustes(); });

  // ---------- instalar, nube al volver, centro de control ----------
  let promptInst = null;
  addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); promptInst = e; $('#btnInstalar').hidden = false; });
  $('#btnInstalar').addEventListener('click', async () => { if (!promptInst) return; promptInst.prompt(); await promptInst.userChoice; promptInst = null; $('#btnInstalar').hidden = true; });
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
  let ultimo = 0;
  const traer = () => { if (Date.now() - ultimo < 15000) return; ultimo = Date.now(); D.sincronizar(); };
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') traer(); });
  setInterval(() => { if (document.visibilityState === 'visible') traer(); }, 90000);
  /* Dentro del Centro de Control: al volver a mostrarse, trae lo último. */
  addEventListener('message', (e) => { if (e.data && e.data.tipo === 'cc:mostrar') traer(); });
  /* Otra pestaña o el centro cambiaron los datos en este mismo equipo. */
  addEventListener('storage', (e) => { if (e.key === 'pedpana.col' && e.newValue) { try { D.estado.col = JSON.parse(e.newValue); } catch (_) {} pintar(); } });

  $('#ver').textContent = VERSION;
  pintarUnidades(); pista();
  irA('ped');
  traer();
})();
