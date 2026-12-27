/* Pantallas de Clientes y Tendencias. */
(function (raiz) {
  'use strict';
  const D = raiz.Datos, S = raiz.Sistema;
  const { $, esc, n0, n2, q, q0, kpi, toast, DIAS_C, SEMANA } = raiz.UI;
  const app = () => raiz.App;

  // =================== CLIENTES ===================
  const cli = { buscar: '', edit: null, prods: [], fijos: {}, prep: { activo: false, filas: {} } };

  function sinFicha() {
    const con = new Set(D.fichas().map((f) => D.normNom(f.nombre)));
    return [...new Set(D.pedidosLista().map((p) => p.cliente).filter(Boolean))].filter((n) => !con.has(D.normNom(n))).sort((a, b) => a.localeCompare(b));
  }
  function statsDe(nombre) {
    const n = D.normNom(nombre);
    const ps = D.pedidosLista().filter((p) => D.normNom(p.cliente) === n && p.estado !== 'cancelado');
    const hoy = D.hoyISO();
    const abiertos = ps.filter((p) => D.abierto(D.estadoPedido(p)));
    const proximo = abiertos.map((p) => p.fecha).filter((f) => f >= hoy).sort()[0];
    const ultimo = ps.map((p) => p.fecha).filter((f) => f <= hoy).sort().pop();
    return { abiertos: abiertos.length, valor: abiertos.reduce((a, p) => a + (D.valorDe(p) || 0), 0), proximo, ultimo };
  }
  function diasFijos(f) {
    return SEMANA.filter((w) => ((f.fijos || {})[w] || []).length).map((w) => `${DIAS_C[w]} <small>${(f.fijos[w] || []).length}</small>`);
  }
  function pintarClientes() {
    window.Espera.historial();
    const faltan = sinFicha();
    $('#cliBar').innerHTML = `<div class="campo"><label for="cliBuscar">Buscar</label><input type="search" id="cliBuscar" value="${esc(cli.buscar)}" placeholder="nombre, zona, código" style="min-width:220px"></div>
      <button class="btn" type="button" id="cliNuevo">Nuevo cliente</button>
      ${D.sistema() && D.fichas().some((f) => !f.codSis) ? `<button class="btn sec" type="button" id="cliCodigos">Completar códigos del sistema (${n0(D.fichas().filter((f) => !f.codSis).length)})</button>` : ''}
      ${faltan.length ? `<button class="btn sec" type="button" id="cliDesdePed" title="${esc(faltan.join(', '))}">Crear fichas de los pedidos (${n0(faltan.length)})</button>` : ''}`;
    const b = D.normNom(cli.buscar);
    const fs = D.fichas().filter((f) => !b || D.normNom([f.nombre, f.zona, f.direccion, f.codSis, f.contacto, f.camion].join(' ')).includes(b));
    if (!D.fichas().length) {
      $('#cliGrid').innerHTML = `<div class="card vacio"><b>Todavía no hay fichas de clientes.</b><p class="dim">Crea una con «Nuevo cliente»${faltan.length ? ' o arma de un jalón las de los clientes que ya tienen pedidos' : ''}.
        En cada ficha pones sus productos y qué días suele pedir; si la ligas con su código del sistema, sus precios salen de los cierres de Resumen de Rutas.</p></div>`;
      return;
    }
    if (!fs.length) { $('#cliGrid').innerHTML = '<p class="dim">Ningún cliente coincide.</p>'; return; }
    $('#cliGrid').innerHTML = fs.map((f) => {
      const st = statsDe(f.nombre), pr = D.preciosDe(f.codSis), dias = diasFijos(f);
      return `<article class="ficha">
        <header><h4>${esc(f.nombre)}</h4>${f.codSis ? `<span class="chipe pend" title="Código en el sistema">${esc(f.codSis)}</span>` : '<span class="chipe venc" title="Sin código: no hay precios">sin código</span>'}</header>
        <div class="ficha-dat">
          ${f.contacto || f.telefono ? `<div>${esc([f.contacto, f.telefono].filter(Boolean).join(' · '))}</div>` : ''}
          ${f.direccion || f.zona ? `<div class="dim">${esc([f.zona, f.direccion].filter(Boolean).join(' · '))}</div>` : ''}
          ${f.camion ? `<div class="dim">Camión: ${esc(f.camion)}</div>` : ''}
        </div>
        <div class="ficha-fijos">${dias.length ? 'Fijos: ' + dias.join(' · ') : '<span class="dim">Sin días fijos</span>'}</div>
        <div class="ficha-prods">${(f.productos || []).length ? f.productos.map((c) => { const v = pr && pr.lista[c]; return `<span class="prod">${esc(c)}${v ? ` <small>${q(v)}</small>` : ''}</span>`; }).join('') : '<span class="dim">Sin productos</span>'}</div>
        <div class="ficha-st">
          <span>Último: <b>${st.ultimo ? esc(D.fechaCorta(st.ultimo)) : '—'}</b></span>
          <span>Próximo: <b>${st.proximo ? esc(D.fechaCorta(st.proximo)) : '—'}</b></span>
          <span>Abiertos: <b>${n0(st.abiertos)}</b>${st.valor ? ` · ${q0(st.valor)}` : ''}</span>
          ${((v) => (v ? `<span title="Veces que su pedido quedó preparado sin despachar">Sin despachar a tiempo: <b>${n0(v)}</b></span>` : ''))(window.Espera.vecesDe(f.nombre))}
        </div>
        ${pr ? `<div class="dim mini-t">Precios al ${esc(D.fechaCorta(pr.dia))}</div>` : ''}
        <footer><button class="btn sec mini" type="button" data-cedit="${esc(f.id)}">Editar</button>
          <button class="btn sec mini" type="button" data-ccap="${esc(f.id)}">Capturar pedido</button>
          <button class="btn sec mini" type="button" data-cten="${esc(f.id)}">Tendencia</button></footer>
      </article>`;
    }).join('');
  }

  // ---------- completar códigos del sistema ----------
  /* Propone para cada ficha sin código el cliente del sistema con el nombre
     más parecido (lista leída de los cierres y crudos). Los muy parecidos
     vienen marcados; se revisan y se aplican de un jalón. */
  const VACIAS = new Set(['SA', 'S', 'A', 'DE', 'LA', 'EL', 'LOS', 'LAS', 'Y', 'CIA', 'LTDA', 'SOCIEDAD', 'ANONIMA', 'TIENDA', 'TDA', 'SUPER', 'COMERCIAL', 'DEL']);
  const fichas2 = (s) => D.normNom(s).toUpperCase().replace(/[^A-Z0-9 ]/g, ' ').split(/\s+/).filter((w) => w && !VACIAS.has(w));
  function parecido(a, b) {
    const A = fichas2(a), B = fichas2(b);
    if (!A.length || !B.length) return 0;
    const sb = new Set(B); let comun = 0;
    A.forEach((w) => { if (sb.has(w) || B.some((x) => x.length >= 4 && w.length >= 4 && (x.startsWith(w) || w.startsWith(x)))) comun++; });
    const cont = comun / A.length;                    // cuánto del nombre de la ficha aparece
    const jac = comun / (new Set([...A, ...B]).size);  // parecido total
    return Math.round((cont * 0.7 + jac * 0.3) * 100);
  }
  let propuestas = [];
  function abrirCodigos() {
    const sis = D.sistema(); if (!sis) return toast('Primero lee los precios o los crudos en Ajustes');
    const usados = new Set(D.fichas().map((f) => f.codSis).filter(Boolean));
    propuestas = D.fichas().filter((f) => !f.codSis).map((f) => {
      const cands = sis.clientes.map((c) => ({ c, p: parecido(f.nombre, c[1]) })).filter((x) => x.p > 0).sort((a, b) => b.p - a.p).slice(0, 6);
      const mejor = cands[0];
      return { f, cands, sel: mejor && mejor.p >= 60 && !usados.has(mejor.c[0]) ? mejor.c[0] : '', ok: !!(mejor && mejor.p >= 80 && !usados.has(mejor.c[0])) };
    });
    $('#dlgCli').innerHTML = `<div class="dlg">
      <h3>Completar códigos del sistema</h3>
      <p class="sub">Para cada cliente, el del sistema con el nombre más parecido (de ${n0(sis.clientes.length)} clientes leídos de los cierres y crudos).
        Los marcados se van a guardar; revisa los demás y escoge el correcto o «ninguno».</p>
      <div class="tablabox" style="max-height:60vh"><table><thead><tr><th class="l">Guardar</th><th class="l">Cliente en Pedidos</th><th class="l">Cliente del sistema</th><th>Parecido</th></tr></thead><tbody>
      ${propuestas.map((x, i) => `<tr><td class="l"><input type="checkbox" data-cok="${i}" ${x.ok ? 'checked' : ''}></td><td class="l"><b>${esc(x.f.nombre)}</b></td>
        <td class="l"><select data-csel="${i}" style="min-width:300px"><option value="">— ninguno —</option>${x.cands.map((k) => `<option value="${esc(k.c[0])}" ${k.c[0] === x.sel ? 'selected' : ''}>${esc(k.c[0])} — ${esc(k.c[1])}${k.c[2] ? ' · ' + esc(k.c[2]) : ''} (${k.p}%)</option>`).join('')}</select></td>
        <td>${x.cands[0] ? x.cands[0].p + '%' : '—'}</td></tr>`).join('')}
      </tbody></table></div>
      <div class="fila dlg-pie"><span class="dim" id="codCuenta" style="flex:1"></span><button class="btn sec" type="button" id="codCancel">Cancelar</button><button class="btn" type="button" id="codAplicar">Guardar códigos</button></div></div>`;
    contarCodigos();
    $('#dlgCli').showModal();
  }
  function contarCodigos() { const n = propuestas.filter((x) => x.ok && x.sel).length; const el = $('#codCuenta'); if (el) el.textContent = `${n} de ${propuestas.length} se van a guardar`; }
  document.addEventListener('change', (e) => {
    const s = e.target.closest('[data-csel]'), k = e.target.closest('[data-cok]');
    if (s) { const x = propuestas[s.dataset.csel]; x.sel = s.value; x.ok = !!s.value; const c = $(`[data-cok="${s.dataset.csel}"]`); if (c) c.checked = x.ok; contarCodigos(); }
    if (k) { propuestas[k.dataset.cok].ok = k.checked; contarCodigos(); }
  });
  function aplicarCodigos() {
    const l = propuestas.filter((x) => x.ok && x.sel);
    if (!l.length) return toast('No hay códigos marcados');
    l.forEach((x) => D.guardarFicha({ ...x.f, codSis: x.sel }));
    $('#dlgCli').close();
    toast(`${l.length} clientes con su código del sistema; sus precios ya se ligaron`);
  }

  // ---------- editor ----------
  function abrirEditor(id) {
    const f = id ? D.estado.col.catalogo[id] : null;
    cli.edit = id || null;
    cli.prods = f ? (f.productos || []).slice() : [];
    cli.fijos = f ? JSON.parse(JSON.stringify(f.fijos || {})) : {};
    cli.prep = f && f.prep ? JSON.parse(JSON.stringify(f.prep)) : { activo: false, filas: {} };
    const sis = D.sistema();
    const sisTxt = (cod) => { const c = sis && sis.clientes.find((x) => x[0] === cod); return c ? c[0] + ' — ' + c[1] : (cod || ''); };
    $('#dlgCli').innerHTML = `<form method="dialog" class="dlg">
      <h3>${f ? 'Editar cliente' : 'Nuevo cliente'}</h3>
      <div class="fila">
        <div class="campo grow"><label for="fNom">Nombre (como lo capturas en los pedidos)</label><input id="fNom" value="${esc(f ? f.nombre : '')}" required></div>
        <div class="campo grow"><label for="fSis">Cliente en el sistema (para precios)</label>
          <input id="fSis" list="dlSis" value="${esc(f ? sisTxt(f.codSis) : '')}" placeholder="${sis ? 'busca por código o nombre' : 'lee los cierres en Ajustes'}" autocomplete="off">
          <datalist id="dlSis">${sis ? sis.clientes.map((c) => `<option value="${esc(c[0] + ' — ' + c[1])}">${esc(c[2] || '')}</option>`).join('') : ''}</datalist></div>
      </div>
      <div class="fila">
        <div class="campo grow"><label for="fCont">Contacto</label><input id="fCont" value="${esc(f ? f.contacto || '' : '')}"></div>
        <div class="campo"><label for="fTel">Teléfono</label><input id="fTel" inputmode="tel" value="${esc(f ? f.telefono || '' : '')}"></div>
        <div class="campo"><label for="fZona">Zona</label><input id="fZona" value="${esc(f ? f.zona || '' : '')}"></div>
      </div>
      <div class="fila">
        <div class="campo grow"><label for="fDir">Dirección</label><input id="fDir" value="${esc(f ? f.direccion || '' : '')}"></div>
        <div class="campo"><label for="fCam">Camión habitual</label><input id="fCam" value="${esc(f ? f.camion || '' : '')}"></div>
      </div>
      <div class="campo"><label for="fNota">Notas</label><textarea id="fNota" rows="2">${esc(f ? f.notas || '' : '')}</textarea></div>
      <h4>Productos y días fijos</h4>
      <p class="sub">Marca qué días suele pedir cada clave. Esos días aparecen en «Fijos del día» al capturar, con las cantidades vacías.</p>
      <div class="fila">
        <div class="campo"><label for="fAdd">Agregar producto</label><input id="fAdd" list="dlPres" autocomplete="off" spellcheck="false" placeholder="código" style="min-width:150px">
          <datalist id="dlPres">${D.presentacionesActivas().map((p) => `<option value="${esc(p.cod)}">${esc(p.desc || '')}</option>`).join('')}</datalist></div>
        <button class="btn sec" type="button" id="fAddBtn">Agregar</button>
        ${f ? `<button class="btn sec" type="button" id="fDePed">Traer de sus pedidos</button>` : ''}
      </div>
      <div id="fProds"></div>
      <h4>Preparación por parrillas</h4>
      <label class="sw"><input type="checkbox" id="fPrep" ${cli.prep.activo ? 'checked' : ''}> Este cliente tiene tarjeta de preparación (como BELCA): se prepara en sus parrillas y lo que falta se baja en parrillas de bodega</label>
      <div id="fPrepT"></div>
      <div class="fila dlg-pie">
        ${f ? '<button class="btn sec peligro" type="button" id="fBorrar">Borrar ficha</button>' : ''}
        <span style="flex:1"></span>
        <button class="btn sec" type="button" id="fCancel">Cancelar</button>
        <button class="btn" type="button" id="fGuardar">Guardar</button>
      </div></form>`;
    pintarProds();
    $('#fPrep').onchange = (e) => { cli.prep.activo = e.target.checked; pintarPrepCfg(); };
    const dlg = $('#dlgCli');
    $('#fCancel').onclick = () => dlg.close();
    $('#fAddBtn').onclick = agregarProd;
    $('#fAdd').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); agregarProd(); } });
    if ($('#fDePed')) $('#fDePed').onclick = () => {
      const n = D.normNom(f.nombre); let k = 0;
      D.pedidosLista().filter((p) => D.normNom(p.cliente) === n && p.codigo).forEach((p) => { if (!cli.prods.includes(p.codigo)) { cli.prods.push(p.codigo); k++; } });
      pintarProds(); toast(k ? `${k} productos agregados` : 'No hay productos nuevos en sus pedidos');
    };
    if ($('#fBorrar')) $('#fBorrar').onclick = () => { if (confirm(`¿Borrar la ficha de ${f.nombre}? Sus pedidos no se tocan.`)) { D.borrarFicha(f.id); dlg.close(); } };
    $('#fGuardar').onclick = guardarEditor;
    dlg.showModal();
    if (!f) $('#fNom').focus();
  }
  function agregarProd() {
    const v = $('#fAdd').value.trim(); if (!v) return;
    const pres = D.presentacionDe(v) || D.presentaciones().find((p) => p.cod.toLowerCase() === v.toLowerCase());
    if (!pres) return toast(`${v} no está en el catálogo`);
    if (!cli.prods.includes(pres.cod)) cli.prods.push(pres.cod);
    $('#fAdd').value = ''; pintarProds();
  }
  /* Bolsas por parrilla del cliente y de bodega, por producto. */
  function pintarPrepCfg() {
    const box = $('#fPrepT'); if (!box) return;
    if (!cli.prep.activo) { box.innerHTML = ''; return; }
    if (!cli.prods.length) { box.innerHTML = '<p class="dim">Agrega arriba sus productos.</p>'; return; }
    box.innerHTML = `<div class="tablabox"><table class="fijos-t"><thead><tr><th class="l">Producto</th><th>En tarjeta</th><th>Bolsas por parrilla del cliente</th><th>Bolsas por parrilla de bodega</th></tr></thead><tbody>
      ${cli.prods.map((c) => { const r = cli.prep.filas[c] || {}; const pres = D.presentacionDe(c); return `<tr><td class="l"><b>${esc(c)}</b> <span class="dim">${esc(pres ? pres.desc : '')}</span></td>
        <td><input type="checkbox" data-pon="${esc(c)}" ${cli.prep.filas[c] ? 'checked' : ''}></td>
        <td><input class="inb" inputmode="numeric" data-pcli="${esc(c)}" value="${esc(r.cli ?? '')}" placeholder="${pres && pres.bxp ? pres.bxp : ''}"></td>
        <td><input class="inb" inputmode="numeric" data-pbod="${esc(c)}" value="${esc(r.bod ?? '')}" placeholder="${pres && pres.bxp ? pres.bxp : ''}"></td></tr>`; }).join('')}
    </tbody></table></div>`;
  }
  function pintarProds() {
    pintarPrepCfg();
    const sisCod = ($('#fSis') && $('#fSis').value.split(' — ')[0].trim()) || '';
    const loc = D.preciosLocales()[sisCod], pr = D.preciosDe(sisCod);
    const lista = (loc && loc.lista) || (pr && pr.lista) || {};
    if (!cli.prods.length) { $('#fProds').innerHTML = '<p class="dim">Sin productos todavía.</p>'; return; }
    $('#fProds').innerHTML = `<div class="tablabox"><table class="fijos-t"><thead><tr><th class="l">Producto</th><th>Precio</th>${SEMANA.map((w) => `<th>${DIAS_C[w]}</th>`).join('')}<th></th></tr></thead><tbody>
      ${cli.prods.map((c) => { const pres = D.presentacionDe(c); return `<tr><td class="l"><b>${esc(c)}</b> <span class="dim">${esc(pres ? pres.desc : '')}</span></td>
        <td class="dim">${lista[c] ? q(lista[c]) : ''}</td>
        ${SEMANA.map((w) => `<td><input type="checkbox" data-fd="${esc(c)}|${w}" ${((cli.fijos[w] || []).includes(c)) ? 'checked' : ''} aria-label="${esc(c)} ${DIAS_C[w]}"></td>`).join('')}
        <td><button class="btn sec mini" type="button" data-fquita="${esc(c)}" aria-label="Quitar ${esc(c)}">×</button></td></tr>`; }).join('')}
    </tbody></table></div>`;
  }
  document.addEventListener('change', (e) => {
    const t = e.target.closest('[data-fd]');
    if (t) {
      const [c, w] = t.dataset.fd.split('|'); const l = cli.fijos[w] = (cli.fijos[w] || []).filter((x) => x !== c);
      if (t.checked) l.push(c);
      return;
    }
    if (e.target.id === 'fSis') pintarProds();
    const on = e.target.closest('[data-pon]'), pc = e.target.closest('[data-pcli]'), pb = e.target.closest('[data-pbod]');
    if (on) { const c = on.dataset.pon; if (on.checked) { const pres = D.presentacionDe(c); cli.prep.filas[c] = cli.prep.filas[c] || { cli: pres && pres.bxp || 0, bod: pres && pres.bxp || 0 }; } else delete cli.prep.filas[c]; pintarPrepCfg(); }
    if (pc || pb) { const c = (pc || pb).dataset.pcli || (pc || pb).dataset.pbod; cli.prep.filas[c] = cli.prep.filas[c] || {}; cli.prep.filas[c][pc ? 'cli' : 'bod'] = Math.max(0, Number((pc || pb).value) || 0); pintarPrepCfg(); }
  });
  function guardarEditor() {
    const nombre = $('#fNom').value.trim().replace(/\s+/g, ' ');
    if (!nombre) return toast('Falta el nombre');
    const otro = D.fichaDe(nombre);
    if (otro && otro.id !== cli.edit) return toast(`Ya hay una ficha para ${otro.nombre}`);
    const sisV = $('#fSis').value.trim(), codSis = sisV ? sisV.split(' — ')[0].trim() : '';
    const sis = D.sistema();
    if (codSis && sis && !sis.clientes.some((c) => c[0] === codSis) && !confirm(`El código ${codSis} no está en los cierres leídos. ¿Guardarlo así?`)) return;
    const fijos = {};
    Object.entries(cli.fijos).forEach(([w, l]) => { const k = l.filter((c) => cli.prods.includes(c)); if (k.length) fijos[w] = k; });
    const antes = cli.edit ? D.estado.col.catalogo[cli.edit] : null;
    D.guardarFicha({
      id: cli.edit || undefined, nombre, codSis, contacto: $('#fCont').value.trim(), telefono: $('#fTel').value.trim(), zona: $('#fZona').value.trim(),
      direccion: $('#fDir').value.trim(), camion: $('#fCam').value.trim(), notas: $('#fNota').value.trim(), productos: cli.prods.slice(), fijos,
      prep: { activo: !!cli.prep.activo, filas: Object.fromEntries(Object.entries(cli.prep.filas).filter(([c]) => cli.prods.includes(c))) },
    });
    if (antes && antes.nombre !== nombre) { const n = D.renombrarCliente(antes.nombre, nombre); if (n) toast(`${n} pedidos cambiaron a ${nombre}`); }
    $('#dlgCli').close();
    toast('Ficha guardada');
  }
  document.addEventListener('click', (e) => {
    const t = e.target.closest('[data-cedit],[data-ccap],[data-cten],[data-fquita],#cliNuevo,#cliDesdePed,#cliCodigos,#codAplicar,#codCancel');
    if (!t) return;
    if (t.id === 'cliCodigos') return abrirCodigos();
    if (t.id === 'codCancel') return $('#dlgCli').close();
    if (t.id === 'codAplicar') return aplicarCodigos();
    if (t.id === 'cliNuevo') return abrirEditor(null);
    if (t.id === 'cliDesdePed') {
      const faltan = sinFicha();
      if (!confirm(`Se crean ${faltan.length} fichas con los productos que ya pidieron:\n${faltan.join(', ')}`)) return;
      faltan.forEach((nombre) => {
        const n = D.normNom(nombre);
        const prods = [...new Set(D.pedidosLista().filter((p) => D.normNom(p.cliente) === n && p.codigo).map((p) => p.codigo))];
        D.guardarFicha({ nombre, productos: prods, fijos: {} });
      });
      return toast(`${faltan.length} fichas creadas`);
    }
    if (t.dataset.fquita) { cli.prods = cli.prods.filter((c) => c !== t.dataset.fquita); return pintarProds(); }
    const f = D.estado.col.catalogo[t.dataset.cedit || t.dataset.ccap || t.dataset.cten];
    if (!f) return;
    if (t.dataset.cedit) abrirEditor(f.id);
    else if (t.dataset.ccap) app().capturarPara(f.nombre);
    else app().tendenciaDe(f.nombre);
  });
  document.addEventListener('input', (e) => { if (e.target.id === 'cliBuscar') { cli.buscar = e.target.value; const pos = e.target.selectionStart; pintarClientes(); const i = $('#cliBuscar'); i.focus(); i.setSelectionRange(pos, pos); } });

  // =================== TENDENCIAS ===================
  const ten = { cliente: '', semanas: 12, wm: false, medida: 'bol', datos: null, firma: '', cargando: false };
  const MEDIDAS = { bol: ['Bolsas', (p) => Number(p.bolsas) || 0, n0], uni: ['Unidades', (p) => Number(p.unidades) || 0, n0], val: ['Valor', (p) => D.valorDe(p) || 0, q0] };

  async function cargar() {
    const hoy = D.hoyISO();
    const ini = S.inicioSemana(D.sumarDias(hoy, -7 * (ten.semanas - 1)), ten.wm);
    const fin = D.sumarDias(S.inicioSemana(hoy, ten.wm), 6);
    const firma = [ini, fin, D.clave() ? 1 : 0].join('|');
    if (ten.datos && ten.firma === firma) return;
    ten.cargando = true; pintarTendencias();
    try { ten.datos = { ini, fin, ps: await S.historial(ini, fin) }; ten.firma = firma; ten.t = Date.now(); }
    catch (e) { ten.datos = { ini, fin, ps: [], error: e.message }; }
    ten.cargando = false;
  }
  function controles() {
    const cs = D.clientes();
    return `<div class="campo"><label for="tCli">Cliente</label><select id="tCli" style="min-width:220px"><option value="">Todos los clientes</option>
        ${cs.map((c) => `<option ${D.normNom(c) === D.normNom(ten.cliente) ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select></div>
      <div class="campo"><label for="tSem">Período</label><select id="tSem">${[8, 12, 26, 52].map((n) => `<option value="${n}" ${n === ten.semanas ? 'selected' : ''}>Últimas ${n} semanas</option>`).join('')}</select></div>
      <div class="campo"><label for="tWm">Semanas</label><select id="tWm"><option value="0" ${ten.wm ? '' : 'selected'}>Normales (lun–dom)</option><option value="1" ${ten.wm ? 'selected' : ''}>Walmart (sáb–vie)</option></select></div>
      <div class="campo"><label for="tMed">Medir en</label><select id="tMed">${Object.entries(MEDIDAS).map(([k, m]) => `<option value="${k}" ${k === ten.medida ? 'selected' : ''}>${m[0]}</option>`).join('')}</select></div>`;
  }
  function grafica(sem, fmt) {
    const W = 1100, H = 230, pl = 8, pb = 34, pt = 22, max = Math.max(1, ...sem.map((s) => s.v));
    const bw = (W - pl * 2) / sem.length, cada = sem.length > 26 ? 4 : sem.length > 13 ? 2 : 1;
    const hoyIni = S.inicioSemana(D.hoyISO(), ten.wm);
    return `<svg class="graf" viewBox="0 0 ${W} ${H}" role="img" aria-label="Tendencia semanal">
      <line x1="${pl}" x2="${W - pl}" y1="${H - pb}" y2="${H - pb}" class="eje"/>
      ${sem.map((s, i) => {
        const h = (H - pb - pt) * s.v / max, x = pl + i * bw + bw * 0.14, w = bw * 0.72, y = H - pb - h;
        return `<g><title>${esc(s.etq)}: ${fmt(s.v)} · ${n0(s.ped)} pedidos</title>
          <rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${w.toFixed(1)}" height="${Math.max(h, s.v ? 1.5 : 0).toFixed(1)}" rx="3" class="${s.ini === hoyIni ? 'bar actual' : 'bar'}"/>
          ${s.v && sem.length <= 26 ? `<text x="${(x + w / 2).toFixed(1)}" y="${(y - 5).toFixed(1)}" class="val">${fmt(s.v)}</text>` : ''}
          ${i % cada === 0 ? `<text x="${(x + w / 2).toFixed(1)}" y="${H - pb + 15}" class="etq">${esc(s.corta)}</text><text x="${(x + w / 2).toFixed(1)}" y="${H - pb + 28}" class="etq2">${esc(s.cod)}</text>` : ''}</g>`;
      }).join('')}</svg>`;
  }
  function pintarTendencias() {
    $('#tenBar').innerHTML = controles();
    const box = $('#tenCuerpo');
    if (ten.cargando || !ten.datos) { box.innerHTML = '<p class="dim" style="padding:14px">Juntando pedidos (también los archivados en la nube)…</p>'; if (!ten.cargando) cargar().then(pintarTendencias); return; }
    const [nomM, val, fmt] = MEDIDAS[ten.medida];
    const n = D.normNom(ten.cliente);
    const ps = ten.datos.ps.filter((p) => !n || D.normNom(p.cliente) === n);
    // semanas
    const sem = [];
    for (let ini = ten.datos.ini; ini <= ten.datos.fin; ini = D.sumarDias(ini, 7)) {
      const [, m, d] = ini.split('-');
      sem.push({ ini, v: 0, ped: 0, corta: D.fechaDM(ini), cod: ten.wm ? 'WM' + S.semWM(ini).slice(4) : S.semISO(ini).slice(5), etq: (ten.wm ? 'Semana WM ' + S.semWM(ini) : 'Semana ' + S.semISO(ini)) + ' (desde ' + D.fechaCorta(ini) + ')' });
    }
    const idx = new Map(sem.map((s, i) => [s.ini, i]));
    ps.forEach((p) => { const i = idx.get(S.inicioSemana(p.fecha, ten.wm)); if (i != null) { sem[i].v += val(p); sem[i].ped++; } });
    const total = sem.reduce((a, s) => a + s.v, 0);
    // últimas 4 semanas completas contra las 4 anteriores
    const hoyIni = S.inicioSemana(D.hoyISO(), ten.wm), compl = sem.filter((s) => s.ini < hoyIni);
    const u4 = compl.slice(-4).reduce((a, s) => a + s.v, 0), p4 = compl.slice(-8, -4).reduce((a, s) => a + s.v, 0);
    const cambio = p4 ? (u4 - p4) / p4 * 100 : null;
    const porDia = [0, 0, 0, 0, 0, 0, 0]; const fechas = new Set();
    ps.forEach((p) => { if (!fechas.has(p.fecha)) { fechas.add(p.fecha); porDia[D.diaSemana(p.fecha)]++; } });
    const totDias = fechas.size || 1;
    const ultimo = ps.map((p) => p.fecha).filter((f) => f <= D.hoyISO()).sort().pop();
    const avisoArch = !D.clave() ? '<div class="aviso warn"><p>Sin clave de nube sólo se ven los pedidos de este equipo de los últimos días. Con la clave también entra el archivo mensual.</p></div>' : '';
    if (!ps.length) { box.innerHTML = avisoArch + `<div class="card vacio"><b>Sin pedidos ${ten.cliente ? 'de ' + esc(ten.cliente) + ' ' : ''}en este período.</b></div>`; return; }
    // tablas
    const filasDe = (clave, etiqueta) => {
      const m = new Map();
      ps.forEach((p) => {
        const k = clave(p), x = m.get(k) || { k, v: 0, u4: 0, p4: 0, ped: 0 };
        const v = val(p), si = S.inicioSemana(p.fecha, ten.wm), pos = compl.findIndex((s) => s.ini === si), nC = compl.length;
        x.v += v; x.ped++;
        if (pos >= nC - 4 && pos >= 0) x.u4 += v; else if (pos >= nC - 8 && pos >= 0) x.p4 += v;
        m.set(k, x);
      });
      return [...m.values()].sort((a, b) => b.v - a.v).map((x) => {
        const c = x.p4 ? (x.u4 - x.p4) / x.p4 * 100 : null;
        return `<tr ${etiqueta === 'cli' ? `data-tcli="${esc(x.k)}" style="cursor:pointer"` : ''}><td class="l"><b>${esc(x.k)}</b>${etiqueta === 'prod' ? ` <span class="dim">${esc((D.presentacionDe(x.k) || {}).desc || '')}</span>` : ''}</td>
          <td>${n0(x.ped)}</td><td><b>${fmt(x.v)}</b></td><td class="dim">${total ? n2(x.v / total * 100) + '%' : ''}</td>
          <td>${fmt(x.u4)}</td><td class="dim">${fmt(x.p4)}</td><td class="${c == null ? 'dim' : c >= 0 ? 'sube' : 'baja'}">${c == null ? '—' : (c >= 0 ? '▲ ' : '▼ ') + n0(Math.abs(c)) + '%'}</td></tr>`;
      }).join('');
    };
    const cab = (t) => `<thead><tr><th class="l">${t}</th><th>Pedidos</th><th>${esc(nomM)}</th><th>%</th><th>Últ. 4 sem.</th><th>4 anteriores</th><th>Cambio</th></tr></thead>`;
    box.innerHTML = avisoArch + `<div class="kpis">
        ${kpi(nomM + ' en el período', fmt(total))}
        ${kpi('Promedio por semana', fmt(total / sem.length))}
        ${kpi('Últimas 4 vs 4 anteriores', cambio == null ? '—' : (cambio >= 0 ? '▲ ' : '▼ ') + n0(Math.abs(cambio)) + '%', cambio == null ? '' : cambio >= 0 ? 'bien' : 'alerta')}
        ${kpi('Pedidos', n0(ps.length))}
        ${kpi('Último pedido', ultimo ? D.fechaCorta(ultimo) : '—')}
      </div>
      <div class="card"><h3>${esc(nomM)} por semana${ten.cliente ? ' · ' + esc(ten.cliente) : ''}</h3>${grafica(sem, fmt)}
        <div class="dias-sem">${SEMANA.map((w) => `<div><small>${DIAS_C[w]}</small><i style="height:${Math.round(porDia[w] / totDias * 46) + 2}px"></i><span>${n0(porDia[w] / totDias * 100)}%</span></div>`).join('')}</div>
        <p class="pista">Las barras de abajo: en qué días de la semana ${ten.cliente ? 'suele pedir' : 'caen los pedidos'} (porcentaje de días con pedido). La semana en curso va resaltada y no entra en la comparación.</p></div>
      ${ten.cliente ? '' : `<div class="card"><h3>Por cliente</h3><p class="sub">Toca un cliente para ver su tendencia.</p><div class="tablabox"><table>${cab('Cliente')}<tbody>${filasDe((p) => p.cliente || 'sin cliente', 'cli')}</tbody></table></div></div>`}
      <div class="card"><h3>Productos más pedidos</h3><div class="tablabox"><table>${cab('Producto')}<tbody>${filasDe((p) => p.codigo || p.clave, 'prod')}</tbody></table></div></div>`;
  }
  document.addEventListener('change', (e) => {
    const id = e.target.id;
    if (id === 'tCli') { ten.cliente = e.target.value; pintarTendencias(); }
    else if (id === 'tSem') { ten.semanas = Number(e.target.value); ten.datos = null; pintarTendencias(); }
    else if (id === 'tWm') { ten.wm = e.target.value === '1'; ten.datos = null; pintarTendencias(); }
    else if (id === 'tMed') { ten.medida = e.target.value; pintarTendencias(); }
  });
  document.addEventListener('click', (e) => { const t = e.target.closest('[data-tcli]'); if (t) { ten.cliente = t.dataset.tcli; pintarTendencias(); raiz.scrollTo({ top: 0, behavior: 'smooth' }); } });

  raiz.Vistas = {
    clientes: { pintar: pintarClientes },
    tendencias: {
      /* Al volver a la pestaña se recarga el historial (puede haber pedidos nuevos). */
      pintar() { if (Date.now() - (ten.t || 0) > 60000) ten.datos = null; pintarTendencias(); },
      cliente(nombre) { ten.cliente = nombre; },
    },
  };
})(window);
