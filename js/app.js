/* Pantallas de Pedidos. */
(function () {
  'use strict';
  const VERSION = 'V.2';
  const D = window.Datos, S = window.Sistema, V = window.Vistas;
  const { $, esc, n0, n2, q, kpi, toast, DIAS_C } = window.UI;
  const ui = { tab: 'ped', filtro: 'vivos', fFecha: '', rFecha: '' };

  // ---------- pestañas ----------
  function irA(tab) {
    ui.tab = tab;
    document.querySelectorAll('.tabs button').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.tab === tab)));
    $('#pPed').hidden = tab !== 'ped'; $('#pRes').hidden = tab !== 'res'; $('#pAju').hidden = tab !== 'aju';
    $('#pCli').hidden = tab !== 'cli'; $('#pTen').hidden = tab !== 'ten';
    pintar();
  }
  /* Desde otras pantallas: capturar para un cliente o ver su tendencia. */
  window.App = {
    capturarPara(nombre) { irA('ped'); $('#pdCliente').value = nombre; pista(); pintarFijos(); $('#pdProd').focus(); },
    tendenciaDe(nombre) { V.tendencias.cliente(nombre); irA('ten'); },
    irA,
  };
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
    const pr = p && D.precioDe($('#pdCliente').value, p.cod);
    if (pr) partes.push(`precio del cliente <b>${q(pr)}</b>${c.cant ? ` = <b>${q(pr * c.bolsas)}</b>` : ''}`);
    $('#pdPista').innerHTML = partes.join(' · ') + '. La fecha y el cliente se quedan puestos para seguir agregando.';
  }
  ['#pdProd', '#pdCant', '#pdUnidad', '#pdCliente'].forEach((s) => $(s).addEventListener('input', () => { if (s === '#pdProd') pintarUnidades(); pista(); }));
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
    pintarFijos();
    $('#pdProd').value = ''; $('#pdCant').value = ''; $('#pdCuenta').checked = false;
    pintarUnidades(); pista(); $('#pdProd').focus();
  }
  $('#btnAgregar').addEventListener('click', agregar);
  $('#pdCant').addEventListener('keydown', (e) => { if (e.key === 'Enter') agregar(); });

  // ---------- fijos del día ----------
  /* Los clientes que suelen pedir el día de la semana de la fecha elegida,
     con sus claves y las cantidades vacías: sólo se crean los que llenes. */
  const fijosAbiertos = new Set();
  function pintarFijos() {
    const iso = $('#pdFecha').value, box = $('#fijos');
    if (!iso) { box.innerHTML = ''; return; }
    const lista = D.fijosDelDia(iso);
    if (!lista.length) { box.innerHTML = ''; return; }
    const delDia = D.pedidosLista().filter((p) => p.fecha === iso && p.estado !== 'cancelado');
    box.innerHTML = `<div class="card fijos"><div class="fijos-cab"><h3>Fijos del ${esc(D.fechaCorta(iso))}</h3>
      <span class="dim">${n0(lista.length)} cliente${lista.length === 1 ? '' : 's'} suele${lista.length === 1 ? '' : 'n'} pedir este día. Llena las bolsas y agrega; lo vacío no se crea.</span></div>
      ${lista.map(({ ficha, claves }) => {
        const ya = delDia.filter((p) => D.normNom(p.cliente) === D.normNom(ficha.nombre));
        const abierto = fijosAbiertos.has(ficha.id);
        return `<div class="fijo ${ya.length ? 'hecho' : ''}">
          <button type="button" class="fijo-cab" data-fijo="${esc(ficha.id)}" aria-expanded="${abierto}">
            <b>${esc(ficha.nombre)}</b><span class="dim">${claves.map(esc).join(' · ')}</span>
            ${ya.length ? `<span class="chipe entr">${n0(ya.length)} capturado${ya.length === 1 ? '' : 's'}</span>` : '<span class="chipe pend">Falta</span>'}
          </button>
          ${abierto ? `<div class="fijo-cuerpo"><div class="fijo-grid">${claves.map((cod) => {
            const pres = D.presentacionDe(cod), y = ya.find((p) => p.codigo === cod), pr = D.precioDe(ficha.nombre, cod);
            return `<label class="fijo-it"><span><b>${esc(cod)}</b> <small class="dim">${esc(pres ? pres.desc : '')}${pr ? ' · ' + q(pr) : ''}</small></span>
              <input class="inb" inputmode="numeric" data-fcant="${esc(cod)}" placeholder="${y ? n0(y.bolsas) + ' ya' : 'bolsas'}"></label>`;
          }).join('')}</div>
          <div class="fila" style="margin-top:8px"><button class="btn mini" type="button" data-fagregar="${esc(ficha.id)}">Agregar pedidos de ${esc(ficha.nombre)}</button></div></div>` : ''}
        </div>`;
      }).join('')}</div>`;
  }
  document.addEventListener('click', (e) => {
    const a = e.target.closest('[data-fijo]');
    if (a) { const id = a.dataset.fijo; fijosAbiertos.has(id) ? fijosAbiertos.delete(id) : fijosAbiertos.add(id); pintarFijos(); return; }
    const b = e.target.closest('[data-fagregar]');
    if (!b) return;
    const ficha = D.estado.col.catalogo[b.dataset.fagregar], iso = $('#pdFecha').value;
    const box = b.closest('.fijo-cuerpo');
    let n = 0;
    box.querySelectorAll('[data-fcant]').forEach((inp) => {
      const bol = Math.round(Number(inp.value) || 0); if (!(bol > 0)) return;
      const pres = D.presentacionDe(inp.dataset.fcant);
      D.nuevoPedido({ fecha: iso, cliente: ficha.nombre, codigo: inp.dataset.fcant, clave: pres ? pres.clave : inp.dataset.fcant, bolsas: bol, unidades: pres ? bol * (Number(pres.uxb) || 1) : 0, pidio: 'bol' });
      n++;
    });
    if (!n) return toast('Llena las bolsas de al menos una clave');
    fijosAbiertos.delete(ficha.id);
    toast(`${n} pedido${n === 1 ? '' : 's'} de ${ficha.nombre} para el ${D.fechaCorta(iso)}`);
  });
  $('#pdFecha').addEventListener('change', pintarFijos);

  // ---------- lista ----------
  const ETIQ = window.UI.ESTADOS;
  const tocaHoy = (p) => p.clave && D.sumarDias(p.fecha, -D.anticipacion(p.clave)) <= D.hoyISO() && D.abierto(D.estadoPedido(p));
  const nombreDe = (p) => p.codigo || ((D.producto(p.clave) || {}).alias) || p.clave;
  const qqDe = (p) => { const r = (D.producto(p.clave) || {}).rend; return r ? (Number(p.bolsas) || 0) / r : null; };

  function visibles() {
    return D.pedidosLista().filter((p) => {
      if (ui.fFecha && p.fecha !== ui.fFecha) return false;
      const e = D.estadoPedido(p);
      if (ui.filtro === 'vivos') return D.abierto(e) || e === 'vencido';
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
    pintarFijos();

    const por = { pendiente: 0, preparado: 0, vencido: 0, entregado: 0, cancelado: 0 };
    lista.forEach((p) => { por[D.estadoPedido(p)]++; });
    const vivos = D.pedidosVivos();
    const suman = vivos.filter((p) => p.cuenta).length;
    const valor = vivos.reduce((a, p) => a + (D.valorDe(p) || 0), 0);
    $('#kpis').innerHTML = kpi('Recibidos', n0(por.pendiente)) + kpi('Preparados', n0(por.preparado))
      + kpi('Bolsas comprometidas', n0(vivos.reduce((a, p) => a + (Number(p.bolsas) || 0), 0)))
      + (valor ? kpi('Valor por despachar', q(valor)) : '')
      + kpi('Suman al sugerido', n0(suman), suman ? 'alerta' : '')
      + kpi('Vencidos sin cerrar', n0(por.vencido), por.vencido ? 'alerta' : 'bien');

    const av = [];
    if (por.vencido) av.push(['warn', por.vencido === 1 ? 'Hay un pedido vencido sin cerrar' : `${por.vencido} pedidos vencidos sin cerrar`,
      'Ya pasó su fecha de entrega y dejaron de contar para el cálculo. Márcalos despachados o cancélalos.']);
    const hoyToca = vivos.filter((p) => p.cuenta && tocaHoy(p));
    if (hoyToca.length) av.push(['', `${hoyToca.length} pedido${hoyToca.length === 1 ? '' : 's'} que suma${hoyToca.length === 1 ? '' : 'n'} hay que producirlo${hoyToca.length === 1 ? '' : 's'} hoy`,
      hoyToca.map((p) => `${nombreDe(p)} ${n0(p.bolsas)} b para ${p.cliente || 'sin cliente'} (${D.fechaCorta(p.fecha)})`).join(' · ')]);
    $('#avisos').innerHTML = av.map(([c, h, t]) => `<div class="aviso ${c}"><h4>${esc(h)}</h4><p>${esc(t)}</p></div>`).join('');

    $('#filtros').innerHTML = [['vivos', 'Por despachar'], ['todos', 'Todos'], ['cerrados', 'Despachados y cancelados']]
      .map(([id, t]) => `<button class="btn ${ui.filtro === id ? '' : 'sec'} mini" type="button" data-filtro="${id}">${t}</button>`).join('');
    $('#fFecha').value = ui.fFecha; $('#btnFechaNo').hidden = !ui.fFecha;

    const vis = visibles();
    $('#btnExcel').disabled = !vis.length;
    $('#thead').innerHTML = `<tr><th class="l">Día entrega</th><th class="l">Cliente</th><th class="l">Producto</th>
      <th>Unidades</th><th>Bolsas</th><th>QQ</th><th>Valor</th><th class="l">Suma</th><th class="l">Producir antes de</th><th class="l">Estado</th><th class="l"></th></tr>`;
    if (!vis.length) {
      $('#tbody').innerHTML = `<tr><td colspan="11" class="l dim" style="padding:18px">${lista.length ? 'No hay pedidos con ese filtro.' : 'Todavía no hay pedidos. Agrega el primero arriba, o tráelos de Control Producción en Ajustes.'}</td></tr>`;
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
        <td class="dim">${(() => { const v = D.valorDe(p); return v == null ? '' : q(v); })()}</td>
        <td class="l"><input type="checkbox" data-cuenta="${esc(p.id)}" ${p.cuenta ? 'checked' : ''} ${sinCalc ? 'disabled' : ''} title="${sinCalc ? 'Esta presentación no se produce en Producción' : 'Suma al sugerido de producción'}"></td>
        <td class="l dim">${p.clave ? esc(D.fechaCorta(D.sumarDias(p.fecha, -ant))) + (ant ? ` <span class="mini" style="display:inline">${ant} d antes</span>` : '') : ''}</td>
        <td class="l"><span class="chipe ${et[0]}">${esc(et[1])}</span></td>
        <td class="l acc">${e === 'pendiente'
          ? `<button class="btn sec mini" type="button" data-preparado="${esc(p.id)}">Preparado</button>`
          : e === 'preparado' || e === 'vencido'
            ? `<button class="btn mini" type="button" data-entregado="${esc(p.id)}">Despachado</button>`
            : `<button class="btn sec mini" type="button" data-reabrir="${esc(p.id)}">Reabrir</button>`}
          <button class="btn sec mini" type="button" data-borrar="${esc(p.id)}" aria-label="Borrar">×</button></td></tr>`;
    }).join('');
  }
  document.addEventListener('click', (e) => {
    const t = e.target.closest('[data-filtro],[data-preparado],[data-entregado],[data-reabrir],[data-borrar]');
    if (!t) return;
    if (t.dataset.filtro) { ui.filtro = t.dataset.filtro; return pintar(); }
    if (t.dataset.preparado) { D.cambiar(t.dataset.preparado, { estado: 'preparado' }); return; }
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
    const pres = p.codigo ? D.presentacionDe(p.codigo) : null, qq = qqDe(p), v = D.valorDe(p);
    const pr = Number(p.precio) > 0 ? Number(p.precio) : D.precioDe(p.cliente, p.codigo);
    return [p.fecha, p.cliente || '', p.codigo || '', pres ? pres.desc || '' : ((D.producto(p.clave) || {}).alias || ''), p.clave || '',
      Number(p.unidades) || 0, Number(p.bolsas) || 0, pres && pres.bxp ? Math.round((Number(p.bolsas) || 0) / pres.bxp * 100) / 100 : '',
      qq == null ? '' : Math.round(qq * 100) / 100, pr == null ? '' : Math.round(pr * 100) / 100, v == null ? '' : Math.round(v * 100) / 100,
      p.cuenta ? 'Sí' : 'No', ({ uni: 'Unidades', bol: 'Bolsas', parr: 'Parrillas' })[p.pidio] || '', ETIQ[D.estadoPedido(p)][1]];
  }
  const COLS_X = ['Día entrega', 'Cliente', 'Código', 'Descripción', 'Clave', 'Unidades', 'Bolsas', 'Parrillas', 'QQ', 'Precio', 'Valor', 'Suma al sugerido', 'Pidió en', 'Estado'];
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
    const f = D.pedidosLista().filter((p) => D.abierto(D.estadoPedido(p)) && p.fecha >= hoy).map((p) => p.fecha).sort()[0];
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
      + kpi('Bolsas', n0(filas.reduce((a, f) => a + f.bol, 0)))
      + (ps.some((p) => D.valorDe(p)) ? kpi('Valor', q(ps.reduce((a, p) => a + (D.valorDe(p) || 0), 0))) : '')
      + kpi('Preparados', n0(ps.filter((p) => p.estado === 'preparado').length) + ' de ' + n0(ps.length))
      + kpi('Despachados', n0(ps.filter((p) => p.estado === 'entregado').length) + ' de ' + n0(ps.length));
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
    pintarCarpetas();
  }

  // ---------- precios del sistema y carpeta de respaldos ----------
  async function pintarCarpetas() {
    const sis = D.sistema();
    const fichas = D.fichas(), ligadas = fichas.filter((f) => f.codSis).length;
    $('#preTxt').innerHTML = (sis
      ? `Clientes del sistema: <b>${n0(sis.clientes.length)}</b>, leídos de ${n0(sis.cierres)} cierres (${esc(D.fechaCorta(sis.desde))} a ${esc(D.fechaCorta(sis.hasta))}), el ${esc(new Date(sis.actualizado).toLocaleString('es-GT'))}.`
      : 'Todavía no se han leído los cierres de Resumen de Rutas.')
      + ` Fichas con código del sistema: <b>${n0(ligadas)}</b> de ${n0(fichas.length)}.`
      + (S.soporta() ? '' : '<br>En este equipo no se pueden leer carpetas: hazlo en la laptop (Chrome o Edge). Los precios llegan aquí por la nube.');
    const [r, h] = S.soporta() ? await Promise.all([S.estado('rutas'), S.estado('hx')]) : [{ estado: 'no' }, { estado: 'no' }];
    $('#rutasDir').innerHTML = r.estado === 'sin' ? 'sin elegir' : r.estado === 'no' ? '—' : `<b>${esc(r.nombre)}</b>${r.estado === 'pedir' ? ' (pide permiso al leer)' : ''}`;
    $('#hxDir').innerHTML = h.estado === 'sin' ? 'sin elegir — los reportes se descargan' : h.estado === 'no' ? 'este equipo no guarda en carpetas: se descargan' : `<b>${esc(h.nombre)}</b>${h.estado === 'pedir' ? ' (pide permiso al guardar)' : ''}`;
    $('#btnHx').textContent = h.estado === 'sin' ? 'Elegir carpeta' : 'Cambiar carpeta';
    $('#btnHx').disabled = $('#btnRutasDir').disabled = $('#btnPrecios').disabled = !S.soporta();
    const ult = D.cfg('respaldo');
    $('#respTxt').innerHTML = `Respaldo automático: el día 1 de cada mes (o la primera vez que abras Pedidos en la laptop después) se guarda el Excel del mes anterior en <b>Respaldos</b>. Último: <b>${ult ? esc(ult) : 'ninguno'}</b>.`;
    if (!$('#corDesde').value) { $('#corDesde').value = D.hoyISO().slice(0, 8) + '01'; $('#corHasta').value = D.hoyISO(); }
  }
  async function leerPrecios() {
    $('#preRes').textContent = 'Leyendo cierres…';
    try {
      if ((await S.estado('rutas')).estado === 'sin') await S.elegir('rutas');
      const r = await S.leerCierres();
      $('#preRes').innerHTML = `Listo: <b>${n0(r.clientes)}</b> clientes, <b>${n0(r.conPrecio)}</b> con precios, de ${n0(r.cierres)} cierres (${esc(r.desde)} a ${esc(r.hasta)}). Liga cada ficha con su cliente del sistema en <b>Clientes</b>.`;
    } catch (e) { if (e.name !== 'AbortError') $('#preRes').textContent = 'No se pudo: ' + e.message; else $('#preRes').textContent = ''; }
    pintarCarpetas();
  }
  $('#btnPrecios').addEventListener('click', leerPrecios);
  $('#btnRutasDir').addEventListener('click', async () => { try { await S.elegir('rutas'); await leerPrecios(); } catch (e) { if (e.name !== 'AbortError') toast(e.message); } });
  $('#btnHx').addEventListener('click', async () => { try { const n = await S.elegir('hx'); toast('Carpeta de respaldos: ' + n); pintarCarpetas(); revisarRespaldo(); } catch (e) { if (e.name !== 'AbortError') toast(e.message); } });
  $('#btnCorte').addEventListener('click', async () => {
    const d = $('#corDesde').value, h = $('#corHasta').value;
    if (!d || !h || d > h) return toast('Revisa las fechas del corte');
    $('#corTxt').textContent = 'Generando…';
    try { const r = await S.generar(d, h, 'corte', true); $('#corTxt').innerHTML = `Guardado <b>${esc(r.nombre)}</b> en ${esc(r.donde)} (${n0(r.pedidos)} pedidos).`; }
    catch (e) { $('#corTxt').textContent = 'No se pudo: ' + e.message; }
  });
  $('#btnRespAhora').addEventListener('click', () => respaldar(S.mesAnterior()));

  /* Respaldo del mes anterior pendiente: se hace solo si ya hay permiso;
     si falta la carpeta o el permiso, queda un aviso con un botón. */
  let respaldoAviso = null;
  async function respaldar(mes) {
    try {
      const r = await S.hacerRespaldo(mes, true);
      respaldoAviso = null; pintarBanda();
      toast(`Respaldo ${mes} guardado en ${r.donde}`);
      if (ui.tab === 'aju') pintarCarpetas();
    } catch (e) { toast('No se pudo guardar el respaldo: ' + e.message); }
  }
  async function revisarRespaldo() {
    const p = await S.respaldoPendiente();
    if (!p) { respaldoAviso = null; pintarBanda(); return; }
    if (p.estado === 'ok') { await respaldar(p.mes); return; }
    respaldoAviso = p; pintarBanda();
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
    if (respaldoAviso) {
      $('#banda').innerHTML += `<div class="banda"><span>Falta guardar el respaldo de <b>${esc(respaldoAviso.mes)}</b> en tu carpeta de OneDrive.${respaldoAviso.estado === 'sin' ? ' Primero elige la carpeta.' : ''}</span>
        <button class="btn mini" type="button" id="btnResp">${respaldoAviso.estado === 'sin' ? 'Elegir carpeta' : 'Guardar respaldo'}</button></div>`;
      $('#btnResp').onclick = async () => {
        if (respaldoAviso.estado === 'sin') { try { await S.elegir('hx'); } catch (e) { return; } }
        respaldar(respaldoAviso.mes);
      };
    }
    const b = $('#btnIrClave'); if (b) b.onclick = () => { irA('aju'); $('#clave').focus(); };
    const s = D.sync, chip = $('#chipSync');
    chip.className = 'chip-sync ' + (D.clave() ? s.estado : '');
    chip.querySelector('span').textContent = !D.clave() ? 'Sin nube' : s.estado === 'trabajando' ? 'Sincronizando…' : s.estado === 'error' ? 'Sin conexión a la nube' : 'Sincronizado';
  }

  function pintar() {
    pintarBanda();
    if (ui.tab === 'ped') pintarPedidos();
    else if (ui.tab === 'res') pintarResumen();
    else if (ui.tab === 'cli') V.clientes.pintar();
    else if (ui.tab === 'ten') V.tendencias.pintar();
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
  /* En la laptop: precios del día y respaldo del mes, sin estorbar. */
  setTimeout(async () => { if (await S.preciosAlAbrir()) pintar(); revisarRespaldo(); }, 2500);
})();
