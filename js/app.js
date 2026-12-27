/* Pantallas de Pedidos. */
(function () {
  'use strict';
  const VERSION = 'V.2026.33';
  const D = window.Datos, S = window.Sistema, V = window.Vistas;
  const { $, esc, n0, n2, q, kpi, toast, DIAS_C } = window.UI;
  const ui = { tab: 'ped', filtro: 'vivos', fFecha: '', rFecha: '', rAgr: (() => { try { return localStorage.getItem('pedidos.resAgrupa') || 'prod'; } catch (_) { return 'prod'; } })() };

  // ---------- pestañas ----------
  function irA(tab) {
    ui.tab = tab;
    document.querySelectorAll('.tabs button').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.tab === tab)));
    $('#pPed').hidden = tab !== 'ped'; $('#pRes').hidden = tab !== 'res'; $('#pAju').hidden = tab !== 'aju';
    $('#pCli').hidden = tab !== 'cli'; $('#pTen').hidden = tab !== 'ten'; $('#pPrep').hidden = tab !== 'prep'; $('#pPro').hidden = tab !== 'pro';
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
    const uxb = pres ? Number(pres.uxb) || 1 : 1, bxp = pres ? D.bxpDe(pres, $('#pdCliente').value.trim()) : 0;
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
    const eq = p ? D.eqDe(p) : 1;
    partes.push(c.el.clave ? `va a <b>${esc(c.el.clave)}</b> en Producción${eq !== 1 ? ` × ${eq}${c.cant ? ` = <b>${n0(Math.round(c.bolsas * eq * 100) / 100)} bolsas de ${esc(c.el.clave)}</b>` : ''}` : ''}` : '<b>no entra al cálculo de producción</b>');
    const pr = p && D.precioDe($('#pdCliente').value, p.cod);
    if (pr) partes.push(`precio del cliente <b>${q(pr)}</b>${c.cant ? ` = <b>${q(pr * c.bolsas)}</b>` : ''}`);
    $('#pdPista').innerHTML = partes.join(' · ') + '. La fecha y el cliente se quedan puestos para seguir agregando.';
  }
  ['#pdProd', '#pdCant', '#pdUnidad', '#pdCliente'].forEach((s) => $(s).addEventListener('input', () => { if (s === '#pdProd') pintarUnidades(); pista(); }));
  /* Cliente: al entrar a la casilla se borra para escribir el siguiente cliente de una vez
     (y aparece la lista completa). Si se sale sin escribir nada, vuelve el que estaba. */
  (() => {
    const c = $('#pdCliente'); let antes = '';
    c.addEventListener('focus', () => { antes = c.value; if (antes) { c.value = ''; pista(); } });
    c.addEventListener('blur', () => { if (!c.value.trim() && antes) { c.value = antes; pista(); pintarFijos(); } });
    c.addEventListener('change', ponerHabitual);
  })();
  /* Producto habitual: si en los últimos 90 días el cliente pidió siempre (o casi siempre, 90 %)
     la misma presentación, al elegirlo se pone sola y el cursor salta a la cantidad.
     Ej. Lai Lai → 15PL1U. Si se teclea otro producto, manda lo tecleado. */
  function habitualDe(cliente) {
    const n = D.normNom(cliente); if (!n) return null;
    const desde = D.sumarDias(D.hoyISO(), -90), cuenta = {};
    let tot = 0;
    D.pedidosLista().forEach((p) => {
      if (!p || p.borrado || p.estado === 'cancelado' || D.normNom(p.cliente) !== n || (p.fecha || '') < desde) return;
      const k = p.codigo || p.clave; if (!k) return;
      cuenta[k] = (cuenta[k] || 0) + 1; tot++;
    });
    const top = Object.entries(cuenta).sort((x, y) => y[1] - x[1])[0];
    return top && tot >= 2 && top[1] / tot >= 0.9 ? { cod: top[0], veces: top[1] } : null;
  }
  function ponerHabitual() {
    const prod = $('#pdProd'); if (editando) return;
    if (prod.value.trim() && prod.dataset.auto !== '1') return;
    const h = habitualDe($('#pdCliente').value);
    if (!h) { if (prod.dataset.auto === '1') { prod.value = ''; prod.dataset.auto = ''; pintarUnidades(); pista(); } return; }
    prod.value = h.cod; prod.dataset.auto = '1';
    pintarUnidades(); pista();
    toast(`${h.cod}: producto habitual de ${$('#pdCliente').value.trim()}`);
    $('#pdCant').focus();
  }
  $('#pdProd').addEventListener('input', () => { $('#pdProd').dataset.auto = ''; });
  $('#pdProd').addEventListener('change', () => { pintarUnidades(); pista(); });
  /* ---------- modificar un pedido ----------
     «Editar» sube el pedido al formulario de captura; «Guardar cambios» lo actualiza en su lugar
     (mismo id, mismo estado) en vez de borrarlo y volver a capturarlo. */
  let editando = null;
  function editar(id) {
    const p = D.estado.col.pedidos[id]; if (!p) return;
    editando = id;
    $('#pdFecha').value = p.fecha; $('#pdCliente').value = p.cliente || '';
    $('#pdProd').value = p.codigo || p.clave || '';
    pintarUnidades();
    const pres = p.codigo ? D.presentacionDe(p.codigo) : null;
    const u = p.pidio === 'uni' && pres ? 'uni' : p.pidio === 'parr' && pres && pres.bxp > 0 ? 'parr' : 'bol';
    $('#pdUnidad').value = u;
    $('#pdCant').value = u === 'uni' ? (Number(p.unidades) || 0) : u === 'parr' ? Math.round((Number(p.bolsas) || 0) / pres.bxp * 100) / 100 : (Number(p.bolsas) || 0);
    $('#pdCuenta').checked = !!p.cuenta; $('#pdTemp').checked = !!p.temporada; $('#pdAgenda').checked = !!p.agenda;
    $('#btnAgregar').textContent = 'Guardar cambios';
    $('#btnCancelarEd').hidden = false;
    const ed = $('#pdEditando'); ed.hidden = false;
    ed.innerHTML = `<h4>Modificando el pedido de ${esc(p.cliente || 'sin cliente')} · ${esc(nombreDe(p))} ${n0(p.bolsas)} b para el ${esc(D.fechaCorta(p.fecha))}</h4><p>Cambia lo que necesites (día, cliente, producto, cantidad) y toca <b>Guardar cambios</b>. Su estado se conserva.</p>`;
    pista(); pintarFijos();
    $('#pdCant').focus(); $('#pdCant').select();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }
  function terminarEdicion() {
    editando = null;
    $('#btnAgregar').textContent = 'Agregar';
    $('#btnCancelarEd').hidden = true;
    $('#pdEditando').hidden = true;
    $('#pdProd').value = ''; $('#pdCant').value = ''; $('#pdCuenta').checked = false; $('#pdTemp').checked = false; $('#pdAgenda').checked = false;
    pintarUnidades(); pista();
  }
  $('#btnCancelarEd').addEventListener('click', terminarEdicion);
  /* Validación de duplicados: mismo día, cliente, producto y unidades (o bolsas si no hay unidades)
     que otro pedido vivo. No bloquea: pide confirmar. */
  function duplicadoDe({ fecha, cliente, codigo, clave, unidades, bolsas }, excluir) {
    const n = D.normNom(cliente || ''), prod = codigo || clave || '';
    return D.pedidosLista().find((p) => p.id !== excluir && p.estado !== 'cancelado' && p.fecha === fecha && D.normNom(p.cliente || '') === n
      && (p.codigo || p.clave || '') === prod
      && ((Number(unidades) > 0 || Number(p.unidades) > 0) ? Math.round(Number(p.unidades) || 0) === Math.round(Number(unidades) || 0) : Math.round(Number(p.bolsas) || 0) === Math.round(Number(bolsas) || 0)));
  }
  function confirmarDuplicado(d, prod) {
    return confirm(`⚠ Posible pedido duplicado\n\nYa hay un pedido igual:\n${d.cliente || 'sin cliente'} · ${prod} · ${n0(d.unidades)} unidades (${n0(d.bolsas)} b)\npara el ${D.fechaCorta(d.fecha)}, capturado ${d.creado ? new Date(d.creado).toLocaleString('es-GT', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : ''}.\n\n¿Lo agrego de todos modos?`);
  }
  function agregar() {
    const fecha = $('#pdFecha').value, cliente = $('#pdCliente').value.trim();
    const c = convertir();
    if (!fecha) return toast('Falta el día de entrega');
    if (!c) return toast('Elige un producto del catálogo');
    if (!(c.bolsas > 0)) return toast('Falta la cantidad');
    const prodSel = c.pres ? c.pres.cod : c.el.clave;
    const dup = duplicadoDe({ fecha, cliente, codigo: c.pres ? c.pres.cod : '', clave: c.el.clave, unidades: c.unidades, bolsas: c.bolsas }, editando);
    if (dup && !confirmarDuplicado(dup, prodSel)) return toast('No se guardó: revisa el pedido duplicado');
    if (editando) {
      const p = D.estado.col.pedidos[editando];
      if (!p) { terminarEdicion(); return toast('Ese pedido ya no existe'); }
      const codigo = c.pres ? c.pres.cod : '';
      const campos = { fecha, cliente, clave: c.el.clave, codigo, bolsas: c.bolsas, unidades: c.unidades, eq: c.pres ? D.eqDe(c.pres) : 1, cuenta: $('#pdCuenta').checked && !$('#pdTemp').checked && !!c.el.clave, temporada: $('#pdTemp').checked && !!c.el.clave, agenda: $('#pdAgenda').checked, pidio: c.u, editado: new Date().toISOString() };
      /* Si cambió el cliente o el producto, el precio guardado ya no aplica: se toma el de la lista. */
      if (codigo !== (p.codigo || '') || D.normNom(cliente) !== D.normNom(p.cliente || '')) {
        const pr = D.precioDe(cliente, codigo);
        campos.precio = pr ? Math.round(pr * 100) / 100 : null;
      }
      D.cambiar(editando, campos);
      toast(`Pedido modificado: ${codigo || c.el.clave} ${n0(c.bolsas)} b para ${cliente || 'sin cliente'}`);
      terminarEdicion(); pintarFijos();
      return;
    }
    D.nuevoPedido({
      fecha, cliente, clave: c.el.clave, codigo: c.pres ? c.pres.cod : '',
      bolsas: c.bolsas, unidades: c.unidades, cuenta: $('#pdCuenta').checked, temporada: $('#pdTemp').checked && !!c.el.clave, agenda: $('#pdAgenda').checked, pidio: c.u,
    });
    toast(`Agregado: ${c.pres ? c.pres.cod : c.el.clave} ${n0(c.bolsas)} b para ${cliente || 'sin cliente'}`);
    pintarFijos();
    $('#pdProd').value = ''; $('#pdCant').value = ''; $('#pdCuenta').checked = false; $('#pdTemp').checked = false; $('#pdAgenda').checked = false;
    pintarUnidades(); pista(); $('#pdProd').focus();
  }
  $('#btnAgregar').addEventListener('click', agregar);
  /* Un pedido suma al sugerido normal o va a la Temporada (Programa de planta), nunca a los dos. */
  $('#pdTemp').addEventListener('change', (e) => { if (e.target.checked) $('#pdCuenta').checked = false; });
  $('#pdCuenta').addEventListener('change', (e) => { if (e.target.checked) $('#pdTemp').checked = false; });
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
    let n = 0, saltados = 0;
    box.querySelectorAll('[data-fcant]').forEach((inp) => {
      const bol = Math.round(Number(inp.value) || 0); if (!(bol > 0)) return;
      const pres = D.presentacionDe(inp.dataset.fcant);
      const dup = duplicadoDe({ fecha: iso, cliente: ficha.nombre, codigo: inp.dataset.fcant, unidades: pres ? bol * (Number(pres.uxb) || 1) : 0, bolsas: bol });
      if (dup && !confirmarDuplicado(dup, inp.dataset.fcant)) { saltados++; return; }
      D.nuevoPedido({ fecha: iso, cliente: ficha.nombre, codigo: inp.dataset.fcant, clave: pres ? pres.clave : inp.dataset.fcant, bolsas: bol, unidades: pres ? bol * (Number(pres.uxb) || 1) : 0, pidio: 'bol' });
      n++;
    });
    if (!n) return toast(saltados ? 'No se agregó nada: eran duplicados' : 'Llena las bolsas de al menos una clave');
    fijosAbiertos.delete(ficha.id);
    toast(`${n} pedido${n === 1 ? '' : 's'} de ${ficha.nombre} para el ${D.fechaCorta(iso)}`);
  });
  $('#pdFecha').addEventListener('change', pintarFijos);

  // ---------- lista ----------
  const ETIQ = window.UI.ESTADOS;
  /* El estado de trabajo del pedido, sin la alerta de producción. */
  const fino = (p) => (p.estado === 'entregado' || p.estado === 'cancelado' || p.estado === 'preparado' ? p.estado : 'pendiente');
  const tocaHoy = (p) => p.clave && D.sumarDias(p.fecha, -D.anticipacion(p.clave)) <= D.hoyISO() && D.abierto(D.estadoPedido(p));
  const nombreDe = (p) => p.codigo || ((D.producto(p.clave) || {}).alias) || p.clave;
  const qqDe = (p) => { const r = (D.producto(p.clave) || {}).rend; return r ? (Number(p.bolsas) || 0) / r : null; };

  function visibles() {
    return D.pedidosLista().filter((p) => {
      if (ui.fFecha && p.fecha !== ui.fFecha) return false;
      const e = D.estadoPedido(p);
      if (ui.filtro === 'vivos') return D.abierto(e) || e === 'vencido' || e === 'espera';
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

    const por = { pendiente: 0, preparado: 0, vencido: 0, espera: 0, entregado: 0, cancelado: 0 };
    lista.forEach((p) => { por[D.estadoPedido(p)]++; });
    const vivos = D.pedidosVivos();
    const suman = vivos.filter((p) => p.cuenta).length;
    const valor = vivos.reduce((a, p) => a + (D.valorDe(p) || 0), 0);
    $('#kpis').innerHTML = kpi('Recibidos', n0(por.pendiente)) + kpi('Preparados', n0(por.preparado))
      + kpi('Bolsas comprometidas', n0(vivos.reduce((a, p) => a + (Number(p.bolsas) || 0), 0)))
      + (valor ? kpi('Valor por despachar', q(valor)) : '')
      + kpi('Suman al sugerido', n0(suman), suman ? 'alerta' : '')
      + (vivos.some((p) => p.temporada) ? kpi('Van a Temporada', n0(vivos.filter((p) => p.temporada).length)) : '')
      + kpi('Vencidos sin cerrar', n0(por.vencido), por.vencido ? 'alerta' : 'bien');

    window.Espera.pintar();
    const av = [];
    if (por.vencido) av.push(['warn', por.vencido === 1 ? 'Hay un pedido vencido sin cerrar' : `${por.vencido} pedidos vencidos sin cerrar`,
      'Ya pasó su fecha de entrega, no se marcaron preparados y dejaron de contar para el cálculo. Márcalos despachados o cancélalos.']);
    const hoyToca = vivos.filter((p) => p.cuenta && tocaHoy(p));
    if (hoyToca.length) av.push(['', `${hoyToca.length} pedido${hoyToca.length === 1 ? '' : 's'} que suma${hoyToca.length === 1 ? '' : 'n'} hay que producirlo${hoyToca.length === 1 ? '' : 's'} hoy`,
      hoyToca.map((p) => `${nombreDe(p)} ${n0(p.bolsas)} b para ${p.cliente || 'sin cliente'} (${D.fechaCorta(p.fecha)})`).join(' · ')]);
    $('#avisos').innerHTML = av.map(([c, h, t]) => `<div class="aviso ${c}"><h4>${esc(h)}</h4><p>${esc(t)}</p></div>`).join('');

    $('#filtros').innerHTML = [['vivos', 'Por despachar'], ['todos', 'Todos'], ['cerrados', 'Despachados y cancelados']]
      .map(([id, t]) => `<button class="btn ${ui.filtro === id ? '' : 'sec'} mini" type="button" data-filtro="${id}">${t}</button>`).join('');
    $('#fFecha').value = ui.fFecha; $('#btnFechaNo').hidden = !ui.fFecha;
    { /* Botones de todo el día: trabajan sobre el día elegido en «Ver sólo un día» (o mañana si no hay). */
      const dia = ui.fFecha || D.sumarDias(D.hoyISO(), 1);
      const delDia = lista.filter((p) => p.fecha === dia && p.estado !== 'cancelado');
      const nRec = delDia.filter((p) => fino(p) === 'pendiente').length, nPrep = delDia.filter((p) => fino(p) === 'preparado').length;
      const bp = $('#btnTodosPrep'), bd = $('#btnTodosDesp');
      bp.dataset.dia = bd.dataset.dia = dia;
      bp.disabled = !nRec; bd.disabled = !nPrep;
      bp.textContent = `${D.fechaCorta(dia)}: ${nRec} a Preparado`;
      bd.textContent = `${D.fechaCorta(dia)}: ${nPrep} a Despachado`;
    }

    const vis = visibles();
    $('#btnExcel').disabled = !vis.length;
    $('#thead').innerHTML = `<tr><th class="l">Día entrega</th><th class="l">Cliente</th><th class="l">Producto</th>
      <th>Unidades</th><th>Bolsas</th><th>QQ</th><th>Valor</th><th class="l">Suma</th><th class="l" title="Va al Programa de planta (Temporada Despacho)">Temp.</th><th class="l" title="Aparece en la Agenda el día de despacho para programar su ruta">Agenda</th><th class="l">Producir antes de</th><th class="l">Estado</th><th class="l"></th></tr>`;
    if (!vis.length) {
      $('#tbody').innerHTML = `<tr><td colspan="13" class="l dim" style="padding:18px">${lista.length ? 'No hay pedidos con ese filtro.' : 'Todavía no hay pedidos. Agrega el primero arriba, o tráelos de Control Producción en Ajustes.'}</td></tr>`;
      return;
    }
    $('#tbody').innerHTML = vis.map((p) => {
      const e = D.estadoPedido(p), f = fino(p);
      const et = ETIQ[f], hoyProd = D.abierto(e) && tocaHoy(p);
      const ant = p.clave ? D.anticipacion(p.clave) : 0;
      const sinCalc = !p.clave;
      const nom = nombreDe(p), qq = qqDe(p);
      const pie = sinCalc ? 'no entra al cálculo' : (p.codigo && p.clave !== p.codigo ? p.clave : '');
      return `<tr class="${e === 'vencido' || e === 'espera' ? 'ojo' : ''}">
        <td class="l">${esc(D.fechaCorta(p.fecha))}</td>
        <td class="l">${esc(p.cliente || '—')}</td>
        <td class="l"><b>${esc(nom)}</b>${pie ? `<span class="mini">${esc(pie)}</span>` : ''}</td>
        <td class="${p.pidio === 'uni' ? '' : 'dim'}">${p.unidades ? (p.pidio === 'uni' ? `<b>${n0(p.unidades)}</b>` : n0(p.unidades)) : ''}</td>
        <td><input class="inb" inputmode="numeric" data-bolsas="${esc(p.id)}" value="${esc(p.bolsas)}" aria-label="Bolsas de ${esc(nom)}"></td>
        <td class="dim">${qq == null ? '' : n2(qq)}</td>
        <td class="dim">${(() => { const v = D.valorDe(p); return v == null ? '' : q(v); })()}</td>
        <td class="l"><input type="checkbox" data-cuenta="${esc(p.id)}" ${p.cuenta ? 'checked' : ''} ${sinCalc ? 'disabled' : ''} title="${sinCalc ? 'Esta presentación no se produce en Producción' : 'Suma al sugerido de producción'}"></td>
        <td class="l"><input type="checkbox" data-temp="${esc(p.id)}" ${p.temporada ? 'checked' : ''} ${sinCalc ? 'disabled' : ''} title="${sinCalc ? 'Esta presentación no se produce en Producción' : 'Va al Programa de planta (Temporada Despacho)'}"></td>
        <td class="l"><input type="checkbox" data-agenda="${esc(p.id)}" ${p.agenda ? 'checked' : ''} title="Aparece en la Agenda el día de despacho"></td>
        <td class="l ${hoyProd ? '' : 'dim'}">${p.clave && p.cuenta && !sinCalc ? esc(D.fechaCorta(D.sumarDias(p.fecha, -ant))) + (hoyProd ? ' <span class="chipe hoy">hoy</span>' : ant ? ` <span class="mini" style="display:inline">${ant} d antes</span>` : '') : ''}</td>
        <td class="l"><span class="chipe ${et[0]}">${esc(et[1])}</span>${e === 'vencido' ? '<span class="mini">fecha pasada</span>' : e === 'espera' ? '<span class="mini">sin despachar</span>' : p.salio && p.salio !== p.fecha && f === 'entregado' ? `<span class="mini">salió ${esc(D.fechaCorta(p.salio))}</span>` : ''}</td>
        <td class="l acc">${f === 'pendiente'
          ? `<button class="btn sec mini" type="button" data-preparado="${esc(p.id)}">Preparado</button>`
          : f === 'preparado'
            ? `<button class="btn mini" type="button" data-entregado="${esc(p.id)}">Despachado</button>`
            : `<button class="btn sec mini" type="button" data-reabrir="${esc(p.id)}">Reabrir</button>`}
          <button class="btn sec mini" type="button" data-editar="${esc(p.id)}" aria-label="Modificar" title="Modificar este pedido">✎</button>
          <button class="btn sec mini" type="button" data-borrar="${esc(p.id)}" aria-label="Borrar">×</button></td></tr>`;
    }).join('');
  }
  function todoElDia(de, a, nombre) {
    const dia = $('#btnTodosPrep').dataset.dia; if (!dia) return;
    const ids = D.pedidosLista().filter((p) => p.fecha === dia && p.estado !== 'cancelado' && fino(p) === de).map((p) => p.id);
    if (!ids.length) return toast('No hay pedidos para cambiar ese día');
    if (!confirm(`¿Pasar a ${nombre} los ${ids.length} pedido${ids.length === 1 ? '' : 's'} del ${D.fechaCorta(dia)}?`)) return;
    const n = D.cambiarVarios(ids, { estado: a });
    toast(`${n} pedido${n === 1 ? '' : 's'} del ${D.fechaCorta(dia)} a ${nombre}`);
  }
  $('#btnTodosPrep').addEventListener('click', () => todoElDia('pendiente', 'preparado', 'Preparado'));
  $('#btnTodosDesp').addEventListener('click', () => todoElDia('preparado', 'entregado', 'Despachado'));
  document.addEventListener('click', (e) => {
    const t = e.target.closest('[data-filtro],[data-preparado],[data-entregado],[data-reabrir],[data-borrar],[data-editar]');
    if (!t) return;
    if (t.dataset.editar) { editar(t.dataset.editar); return; }
    if (t.dataset.filtro) { ui.filtro = t.dataset.filtro; return pintar(); }
    if (t.dataset.preparado) { D.cambiar(t.dataset.preparado, { estado: 'preparado' }); return; }
    if (t.dataset.entregado) { D.cambiar(t.dataset.entregado, { estado: 'entregado' }); return; }
    if (t.dataset.reabrir) { D.cambiar(t.dataset.reabrir, { estado: 'pendiente', salio: null }); return; }
    if (t.dataset.borrar) {
      const p = D.estado.col.pedidos[t.dataset.borrar];
      if (p && confirm(`¿Borrar el pedido de ${nombreDe(p)} (${n0(p.bolsas)} b) para ${p.cliente || 'sin cliente'}?`)) { D.borrar(p.id); if (editando === p.id) terminarEdicion(); }
    }
  });
  document.addEventListener('change', (e) => {
    const b = e.target.closest('[data-bolsas]'), c = e.target.closest('[data-cuenta]'), tp = e.target.closest('[data-temp]'), ag = e.target.closest('[data-agenda]');
    if (b) { const v = Math.max(0, Math.round(Number(b.value) || 0)); const p = D.estado.col.pedidos[b.dataset.bolsas]; if (p) { const pres = p.codigo && D.presentacionDe(p.codigo); D.cambiar(p.id, { bolsas: v, unidades: pres ? v * (Number(pres.uxb) || 1) : p.unidades }); } }
    if (c) D.cambiar(c.dataset.cuenta, c.checked ? { cuenta: true, temporada: false } : { cuenta: false });
    if (tp) D.cambiar(tp.dataset.temp, tp.checked ? { temporada: true, cuenta: false } : { temporada: false });
    if (ag) D.cambiar(ag.dataset.agenda, { agenda: ag.checked });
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
      p.cuenta ? 'Sí' : 'No', p.temporada ? 'Sí' : 'No', p.agenda ? 'Sí' : 'No', ({ uni: 'Unidades', bol: 'Bolsas', parr: 'Parrillas' })[p.pidio] || '', ETIQ[fino(p)][1]];
  }
  const COLS_X = ['Día entrega', 'Cliente', 'Código', 'Descripción', 'Clave', 'Unidades', 'Bolsas', 'Parrillas', 'QQ', 'Precio', 'Valor', 'Suma al sugerido', 'Va a Temporada', 'Agenda', 'Pidió en', 'Estado'];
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
    /* Por clave madre; adentro, cada presentación con quién la pidió. */
    const grupos = new Map();
    ps.forEach((p) => {
      const cod = p.codigo || p.clave, m = D.madreDe(cod);
      const g = grupos.get(m) || { k: m, l: [], pres: new Map() };
      g.l.push(p);
      if (!g.pres.has(cod)) g.pres.set(cod, []);
      g.pres.get(cod).push(p);
      grupos.set(m, g);
    });
    const suma = (l, k) => l.reduce((a, p) => a + (Number(p[k]) || 0), 0);
    const filas = [...grupos.values()].map((g) => ({ ...g, bol: suma(g.l, 'bolsas'), uni: suma(g.l, 'unidades'), val: g.l.reduce((a, p) => a + (D.valorDe(p) || 0), 0),
      clientes: new Set(g.l.map((p) => p.cliente)).size, suma: g.l.some((p) => p.cuenta) })).sort((a, b) => b.bol - a.bol);
    const valTot = ps.reduce((a, p) => a + (D.valorDe(p) || 0), 0);
    $('#kpisRes').innerHTML = kpi(D.fechaCorta(iso), n0(ps.length) + ' pedidos') + kpi('Clientes', n0(new Set(ps.map((p) => p.cliente)).size))
      + kpi('Bolsas', n0(filas.reduce((a, f) => a + f.bol, 0)))
      + (valTot ? kpi('Valor', q(valTot)) : '')
      + kpi('Preparados', n0(ps.filter((p) => p.estado === 'preparado').length) + ' de ' + n0(ps.length))
      + kpi('Despachados', n0(ps.filter((p) => p.estado === 'entregado').length) + ' de ' + n0(ps.length));
    document.querySelectorAll('[data-agr]').forEach((b) => b.classList.toggle('on', b.dataset.agr === ui.rAgr));
    if (!filas.length) { $('#resTabla').innerHTML = `<p class="dim" style="padding:18px">Sin pedidos para el ${esc(D.fechaCorta(iso))}.</p>`; return; }
    /* Parrillas enteras + bolsas sueltas (sin decimales). */
    const parrB = (b, pres, cli) => { const bxp = pres && D.bxpDe(pres, cli); b = Number(b) || 0; if (!bxp) return ''; const pa = Math.floor(b / bxp), su = Math.round(b - pa * bxp); return `${n0(pa)} + ${n0(su)}`; };
    const chip = (p) => { const t = ETIQ[fino(p)]; return `<span class="chipe ${t[0]}">${esc(t[1])}</span>`; };
    if (ui.rAgr === 'cli') { pintarResumenCliente(ps, valTot, suma, parrB, chip); return; }
    const enPrep = new Set(D.prepCfg().productos);
    const chkPrep = (c) => `<label class="dim" data-prodprep style="display:inline-flex;gap:4px;align-items:center;cursor:pointer;white-space:nowrap" title="Su tarjeta queda en Preparación hasta que lo desmarques"><input type="checkbox" data-prodprep="${esc(c)}" ${enPrep.has(c) ? 'checked' : ''}> A Preparación</label>`;
    $('#resTabla').innerHTML = `<table><thead><tr><th class="l">Clave</th><th class="l">Presentaciones</th><th>Clientes</th><th>Unidades</th><th>Bolsas</th>${valTot ? '<th>Valor</th>' : ''}<th class="l"></th></tr></thead>
      ${filas.map((f) => `<tbody><tr class="fila-res" data-abre="${esc(f.k)}" style="cursor:pointer">
        <td class="l"><b>${esc(f.k)}</b></td>
        <td class="l">${[...f.pres.keys()].map(esc).join(' · ')}</td>
        <td>${n0(f.clientes)}</td><td class="dim">${f.uni ? n0(f.uni) : ''}</td><td><b>${n0(f.bol)}</b></td>${valTot ? `<td class="dim">${f.val ? q(f.val) : ''}</td>` : ''}
        <td class="l">${f.pres.size === 1 ? chkPrep([...f.pres.keys()][0]) : ''} ${f.suma ? '<span class="chipe suma">Suma</span>' : ''} <span class="dim">▾</span></td></tr>
        <tr data-det="${esc(f.k)}" hidden><td colspan="${valTot ? 7 : 6}" class="l"><div class="detalle"><table><thead><tr><th class="l">Presentación</th><th class="l">Cliente</th><th>Unidades</th><th>Bolsas</th><th>Parrillas + bolsas</th><th class="l">Estado</th></tr></thead><tbody>
          ${[...f.pres.entries()].sort((a, b) => suma(b[1], 'bolsas') - suma(a[1], 'bolsas')).map(([c, l]) => {
            const pres = D.presentacionDe(c);
            return `<tr class="sub-t"><td class="l"><b>${esc(c)}</b> <span class="dim">${esc(pres ? pres.desc : '')}</span></td><td class="l dim">${n0(l.length)} cliente${l.length === 1 ? '' : 's'}</td>
              <td class="dim">${suma(l, 'unidades') ? n0(suma(l, 'unidades')) : ''}</td><td><b>${n0(suma(l, 'bolsas'))}</b></td><td class="pb">${parrB(suma(l, 'bolsas'), pres)}</td><td class="l">${chkPrep(c)}</td></tr>`
              + l.slice().sort((a, b) => b.bolsas - a.bolsas).map((p) => `<tr><td></td><td class="l">${esc(p.cliente || 'sin cliente')}</td><td class="dim">${p.unidades ? n0(p.unidades) : ''}</td><td><b>${n0(p.bolsas)}</b></td>
              <td class="pb dim">${parrB(p.bolsas, pres, p.cliente)}</td><td class="l">${chip(p)}</td></tr>`).join('');
          }).join('')}
        </tbody></table></div></td></tr></tbody>`).join('')}</table>`;
  }
  /* Por cliente: una fila por cliente con sus productos; adentro, cada pedido. */
  /* Parrillas del cliente: por presentación, bolsas ÷ bolsas por parrilla al entero de arriba, y se suman (como en Preparación). */
  function parrCliente(l) {
    const por = {}; l.forEach((p) => { const c = p.codigo || p.clave; por[c] = (por[c] || 0) + (Number(p.bolsas) || 0); });
    let t = 0, sin = 0;
    for (const [c, b] of Object.entries(por)) { const pr = D.presentacionDe(c), bxp = pr && D.bxpDe(pr, l[0] && l[0].cliente); if (bxp > 0) t += Math.ceil(b / bxp); else if (b) sin++; }
    return { t, sin };
  }
  function pintarResumenCliente(ps, valTot, suma, parrB, chip) {
    const cl = new Map();
    ps.forEach((p) => { const k = p.cliente || 'sin cliente'; (cl.get(k) || cl.set(k, []).get(k)).push(p); });
    const filas = [...cl.entries()].map(([k, l]) => ({ k, l, bol: suma(l, 'bolsas'), uni: suma(l, 'unidades'), val: l.reduce((a, p) => a + (D.valorDe(p) || 0), 0),
      parr: parrCliente(l), prods: [...new Set(l.map((p) => D.madreDe(p.codigo || p.clave)))], prep: l.filter((p) => p.estado === 'preparado').length, desp: l.filter((p) => p.estado === 'entregado').length })).sort((a, b) => b.bol - a.bol);
    const estado = (f) => f.desp === f.l.length ? '<span class="chipe entr">Despachado</span>' : f.prep + f.desp === f.l.length ? '<span class="chipe prep">Preparado</span>' : (f.prep || f.desp) ? `<span class="dim">${n0(f.prep + f.desp)} de ${n0(f.l.length)} listos</span>` : '';
    $('#resTabla').innerHTML = `<table><thead><tr><th class="l">Cliente</th><th class="l">Productos</th><th>Pedidos</th><th>Unidades</th><th>Bolsas</th><th>Parrillas</th>${valTot ? '<th>Valor</th>' : ''}<th class="l"></th></tr></thead>
      ${filas.map((f) => `<tbody><tr class="fila-res" data-abre="c:${esc(f.k)}" style="cursor:pointer">
        <td class="l"><b>${esc(f.k)}</b></td><td class="l">${f.prods.map(esc).join(' · ')}</td><td>${n0(f.l.length)}</td>
        <td class="dim">${f.uni ? n0(f.uni) : ''}</td><td><b>${n0(f.bol)}</b></td><td><b>${n0(f.parr.t)}</b>${f.parr.sin ? ' <span class="dim" title="Hay presentaciones sin bolsas por parrilla en Productos">+?</span>' : ''}</td>${valTot ? `<td class="dim">${f.val ? q(f.val) : ''}</td>` : ''}
        <td class="l">${estado(f)} <span class="dim">▾</span></td></tr>
         <tr data-det="c:${esc(f.k)}" hidden><td colspan="${valTot ? 8 : 7}" class="l"><div class="detalle"><table><thead><tr><th class="l">Presentación</th><th>Unidades</th><th>Bolsas</th><th>Parrillas + bolsas</th>${valTot ? '<th>Valor</th>' : ''}<th class="l">Estado</th></tr></thead><tbody>
          ${f.l.slice().sort((a, b) => b.bolsas - a.bolsas).map((p) => { const c = p.codigo || p.clave, pres = D.presentacionDe(c), v = D.valorDe(p);
            return `<tr><td class="l"><b>${esc(c)}</b> <span class="dim">${esc(pres ? pres.desc : '')}</span></td><td class="dim">${p.unidades ? n0(p.unidades) : ''}</td><td><b>${n0(p.bolsas)}</b></td>
              <td class="pb dim">${parrB(p.bolsas, pres, p.cliente)}</td>${valTot ? `<td class="dim">${v ? q(v) : ''}</td>` : ''}<td class="l">${chip(p)}</td></tr>`; }).join('')}
        </tbody></table></div></td></tr></tbody>`).join('')}
      <tbody><tr class="totales"><td class="l"><b>Total · ${n0(filas.length)} clientes</b></td><td></td><td>${n0(ps.length)}</td><td class="dim">${n0(filas.reduce((a, f) => a + f.uni, 0))}</td><td><b>${n0(filas.reduce((a, f) => a + f.bol, 0))}</b></td><td><b>${n0(filas.reduce((a, f) => a + f.parr.t, 0))}</b></td>${valTot ? `<td class="dim">${q(valTot)}</td>` : ''}<td></td></tr></tbody></table>`;
  }
  document.querySelectorAll('[data-agr]').forEach((b) => b.addEventListener('click', () => { ui.rAgr = b.dataset.agr; try { localStorage.setItem('pedidos.resAgrupa', ui.rAgr); } catch (_) {} pintar(); }));
  document.addEventListener('click', (e) => {
    if (e.target.closest('[data-prodprep]')) return;
    const f = e.target.closest('[data-abre]'); if (!f) return;
    const d = document.querySelector(`tr[data-det="${CSS.escape(f.dataset.abre)}"]`); if (d) d.hidden = !d.hidden;
  });
  $('#rFecha').addEventListener('change', (e) => { ui.rFecha = e.target.value; pintar(); });
  /* Producto a Preparación: queda fijo hasta que se desmarque (no se repinta para no cerrar el detalle abierto). */
  document.addEventListener('change', (e) => {
    const t = e.target.closest('input[data-prodprep]'); if (!t) return;
    const c = t.dataset.prodprep, l = new Set(D.prepCfg().productos); if (t.checked) l.add(c); else l.delete(c);
    D.fijarPrepCfg({ productos: [...l] });
    document.querySelectorAll(`input[data-prodprep="${CSS.escape(c)}"]`).forEach((x) => { x.checked = t.checked; });
    toast(t.checked ? `${c}: su tarjeta queda en Preparación` : `${c} ya no va a Preparación`);
  });
  $('#rAnt').addEventListener('click', () => { ui.rFecha = D.sumarDias(diaResumen(), -1); pintar(); });
  $('#rSig').addEventListener('click', () => { ui.rFecha = D.sumarDias(diaResumen(), 1); pintar(); });
  $('#btnResExcel').addEventListener('click', () => { const iso = diaResumen(); bajarExcel(pedidosDelDia(iso), `pedidos ${iso}.xlsx`); });

  // ---------- ajustes ----------
  function pintarAjustes() {
    $('#clave').placeholder = D.clave() ? '•••••••• (guardada)' : 'escribe una clave';
    const s = D.sync;
    $('#syncTxt').innerHTML = !D.clave() ? 'Sin clave: los pedidos quedan sólo en este equipo.'
      : s.estado === 'error' ? `<span style="color:var(--rj)">No se pudo sincronizar: ${esc(s.error)}</span>`
        + (/almac/i.test(s.error) ? '<br>Falta conectar un almacén <b>Blob</b> al proyecto <b>pedidos_pana</b> en Vercel (Storage → Create → Blob → conectar al proyecto).' : '')
      : `Última sincronización: <b>${s.ultima ? D.fechaHora(s.ultima) : '—'}</b>.`;
    $('#btnTraer').disabled = !D.hayProduccion(); $('#btnCatalogo').disabled = !D.hayProduccion();
    if (!D.hayProduccion() && !$('#traerTxt').dataset.hecho) $('#traerTxt').innerHTML = 'En este equipo no hay datos de Control Producción a la vista. Abre esta app desde el <b>Centro de Control</b> en el equipo donde usas Producción.';
    const pres = D.presentaciones(), prods = D.productos();
    $('#catTxt').innerHTML = `<div>Presentaciones: <b>${n0(pres.length)}</b> (${n0(pres.filter((p) => p.clave).length)} entran al cálculo)</div>
      <div>Claves de Producción: <b>${n0(prods.length)}</b>${prods.length ? '' : ' — trae el catálogo para ver QQ y anticipación'}</div>
      <div>Pedidos en este equipo: <b>${n0(D.pedidosLista().length)}</b></div>`;
    if (!$('#mesArch').value) $('#mesArch').value = D.hoyISO().slice(0, 7);
    pintarCarpetas();
    pintarMadres();
    pintarCrudos();
    if (D.estado.col.catalogo.promedios && !$('#cruTxt').innerHTML) $('#cruTxt').innerHTML = resumenCrudos(null);
  }

  // ---------- agrupar en clave madre ----------
  let madreFiltro = '';
  function pintarMadres() {
    const m = D.madres(), b = madreFiltro.toLowerCase();
    const pres = D.presentaciones().filter((p) => !b || (p.cod + ' ' + (p.desc || '') + ' ' + D.madreDe(p.cod)).toLowerCase().includes(b));
    const claves = [...new Set(D.productos().map((p) => p.clave).concat(D.presentaciones().map((p) => D.madreDe(p.cod))))].filter(Boolean).sort();
    $('#dlMadres').innerHTML = claves.map((c) => `<option value="${esc(c)}">`).join('');
    $('#madTabla').innerHTML = `<table><thead><tr><th class="l">Presentación</th><th class="l">Descripción</th><th class="l">Clave madre</th><th class="l"></th></tr></thead><tbody>
      ${pres.map((p) => `<tr><td class="l"><b>${esc(p.cod)}</b></td><td class="l dim">${esc(p.desc || '')}</td>
        <td class="l"><input class="inb" style="width:120px;text-align:left" list="dlMadres" data-madre="${esc(p.cod)}" value="${esc(m[p.cod] || '')}" placeholder="${esc(D.madreDe(p.cod))}"></td>
        <td class="l dim">${m[p.cod] ? 'puesta a mano' : 'la de Producción'}</td></tr>`).join('')}</tbody></table>`;
  }
  document.addEventListener('change', (e) => { const t = e.target.closest('[data-madre]'); if (t) { D.fijarMadre(t.dataset.madre, t.value.trim().toUpperCase() === t.value.trim() ? t.value.trim() : t.value.trim()); toast(`${t.dataset.madre} → ${D.madreDe(t.dataset.madre)}`); } });
  $('#madBuscar').addEventListener('input', (e) => { madreFiltro = e.target.value; pintarMadres(); });

  // ---------- precios del sistema y carpeta de respaldos ----------
  async function pintarCarpetas() {
    const sis = D.sistema();
    const fichas = D.fichas(), ligadas = fichas.filter((f) => f.codSis).length;
    $('#preTxt').innerHTML = (sis
      ? `Clientes del sistema: <b>${n0(sis.clientes.length)}</b>, leídos de ${n0(sis.cierres)} cierres (${esc(D.fechaCorta(sis.desde))} a ${esc(D.fechaCorta(sis.hasta))}), el ${esc(D.fechaHora(sis.actualizado))}.`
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
  // ---------- crudos semanales ----------
  const DIAS_L = ['LUN', 'MAR', 'MIÉ', 'JUE', 'VIE', 'SÁB', 'DOM'], ORDEN = [1, 2, 3, 4, 5, 6, 0];
  async function pintarCrudos() {
    const st = S.soporta() ? await S.estado('crudos') : { estado: 'no' };
    $('#cruDir').innerHTML = st.estado === 'sin' ? 'sin elegir' : st.estado === 'no' ? 'este equipo no lee carpetas (hazlo en la laptop)' : `<b>${esc(st.nombre)}</b>${st.estado === 'pedir' ? ' (pide permiso al leer)' : ''}`;
    $('#btnCruDir').textContent = st.estado === 'sin' ? 'Elegir carpeta' : 'Cambiar carpeta';
    $('#btnCruDir').disabled = $('#btnCrudos').disabled = !S.soporta();
    const pr = D.estado.col.catalogo.promedios;
    $('#cruUlt').innerHTML = pr ? `Última lectura: <b>${esc(D.fechaHora(pr.cargado))}</b> · ${esc(D.fechaCorta(pr.desde))} a ${esc(D.fechaCorta(pr.hasta))}` : 'Todavía no se han leído.';
  }
  function resumenCrudos(r) {
    const pr = D.estado.col.catalogo.promedios;
    const cods = Object.keys(pr.porCodigo).sort((a, b) => pr.porCodigo[b].reduce((x, y) => x + y, 0) - pr.porCodigo[a].reduce((x, y) => x + y, 0));
    return `${r ? `Leídos: ${r.archivos.map((a) => `<b>${esc(a.nombre)}</b> (${n0(a.lineas)} líneas${a.verif ? '' : ', <span style="color:var(--am)">sin columna Verificado Fecha</span>'})`).join(', ')}.
      <br><b>${n0(r.clientes)}</b> clientes, <b>${n0(r.conPrecio)}</b> con precios (ya juntos con los de Rutas).${r.sinVerif ? ` ${n0(r.sinVerif)} líneas sin Verificado Fecha no entran al promedio (como en PROM_VD).` : ''}<br>` : ''}
      Días con despacho: ${ORDEN.map((w, i) => `${DIAS_L[i]} <b>${pr.dias[w]}</b>`).join(' · ')}
      <details style="margin-top:8px"><summary style="cursor:pointer">Promedio por código y día (bolsas) — ${n0(cods.length)} códigos</summary>
      <div class="tablabox" style="max-height:380px;margin-top:8px"><table><thead><tr><th class="l">Código</th><th class="l">Clave madre</th>${DIAS_L.map((d) => `<th>${d}</th>`).join('')}<th>4 semanas</th></tr></thead><tbody>
      ${cods.map((c) => { const p = window.Crudos.promedio(pr, c); return `<tr><td class="l"><b>${esc(c)}</b> <span class="dim">${esc(pr.desc[c] || '')}</span></td><td class="l dim">${esc(D.madreDe(c))}</td>
        ${ORDEN.map((w) => `<td>${p[w] ? n0(p[w]) : ''}</td>`).join('')}<td class="dim">${n0(pr.porCodigo[c].reduce((a, b) => a + b, 0))}</td></tr>`; }).join('')}
      </tbody></table></div></details>
      <p>${avisoPromProd()}</p>`;
  }
  /* Los promedios que calcula Documentos al cargar los crudos semanales y que Producción aplica solo. */
  function avisoPromProd() {
    const pr = D.estado.col.catalogo.promedios || {};
    let ap = null; try { ap = JSON.parse(localStorage.getItem('panprod_promCrudos') || 'null'); } catch (_) {}
    const rango = pr.desde ? `venta del ${D.fechaLarga(pr.desde)} al ${D.fechaLarga(pr.hasta)}` : '';
    if (ap && pr._u && ap.aplicado === pr._u) {
      const inf = ap.aplicadoInfo || {};
      return `<b style="color:var(--ok,#00d98a)">Promedio aplicado en Control Producción</b>${inf.cuando ? ' el ' + esc(D.fechaHora(inf.cuando)) : ''} (${esc(rango)}${inf.cambian != null ? ', ' + n0(inf.cambian) + ' claves cambiaron' : ''}).`;
    }
    return `Control Producción los aplica solo al abrirlo (${esc(rango)}) y avisa en Promedios.`;
  }
  /* Si Documentos calculó promedios más nuevos que los de aquí, se toman (y suben a la nube con lo demás). */
  function tomarPromDocumentos(avisar) {
    let x = null; try { x = JSON.parse(localStorage.getItem('rz.promCrudos') || 'null'); } catch (_) {}
    const nuevo = x && x.promedios, cur = D.estado.col.catalogo.promedios;
    if (!nuevo || !nuevo._u || (cur && (cur._u || 0) >= nuevo._u)) return false;
    D.estado.col.catalogo.promedios = nuevo; D.guardar();
    if (avisar) toast(`Promedio de venta actualizado con los crudos semanales (${D.fechaLarga(nuevo.desde)} al ${D.fechaLarga(nuevo.hasta)}). ${avisoPromProd().replace(/<[^>]+>/g, '')}`);
    if ($('#cruTxt')) $('#cruTxt').innerHTML = resumenCrudos(null);
    return true;
  }
  $('#btnCrudos').addEventListener('click', async () => {
    $('#cruTxt').textContent = 'Leyendo crudos…';
    try {
      if ((await S.estado('crudos')).estado === 'sin') await S.elegir('crudos');
      const r = await window.Crudos.leer(true);
      $('#cruTxt').innerHTML = resumenCrudos(r);
    } catch (e) { $('#cruTxt').textContent = e.name === 'AbortError' ? '' : 'No se pudo: ' + e.message; }
    pintarCrudos();
  });
  $('#btnCruDir').addEventListener('click', async () => { try { await S.elegir('crudos'); pintarCrudos(); } catch (e) { if (e.name !== 'AbortError') toast(e.message); } });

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
    else if (ui.tab === 'prep') V.preparacion.pintar();
    else if (ui.tab === 'pro') window.Productos.pintar();
    else pintarAjustes();
    D.publicarResumen();
  }
  /* Se repinta una vez por vuelta: un cambio dentro de un «change» que
     quita el foco no debe reconstruir la pantalla a media edición. */
  let pinta = null;
  D.alCambiar(() => { if (pinta) return; pinta = setTimeout(() => { pinta = null; pintar(); }, 0); });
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
  tomarPromDocumentos(true);
  window.addEventListener('storage', (e) => {
    if (e.key === 'rz.promCrudos') tomarPromDocumentos(true);
    if (e.key === 'panprod_promCrudos') {
      let a = null, b = null; try { a = JSON.parse(e.oldValue || 'null'); b = JSON.parse(e.newValue || 'null'); } catch (_) {}
      if (b && b.aplicado && (!a || a.aplicado !== b.aplicado)) toast(avisoPromProd().replace(/<[^>]+>/g, ''));
      if ($('#cruTxt') && D.estado.col.catalogo.promedios) $('#cruTxt').innerHTML = resumenCrudos(null);
    }
  });
  setTimeout(async () => {
    const c = await window.Crudos.alAbrir();
    if (c) toast(`Crudos de la semana leídos: ${n0(c.clientes)} clientes, ${n0(Object.keys(c.porCodigo).length)} códigos`);
    if (await S.preciosAlAbrir() || c) pintar();
    revisarRespaldo();
  }, 2500);
})();
