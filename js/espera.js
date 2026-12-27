/* Preparado sin despachar: pedidos que se prepararon y no salieron el día de su entrega.
   - Tarjeta en Pedidos (sólo si hay): una fila por cliente y día, con Despachado, Parcial, Nueva fecha y Cancelar.
   - Historial por cliente en Clientes: cuántas veces pasó, cuánto esperó y en qué terminó. Se lee de lo anotado en
     cada pedido (`espera`, ver datos.js), también en el archivo mensual de la nube. */
(function (raiz) {
  'use strict';
  const D = window.Datos, { $, esc, n0, n2, q, q0, toast } = window.UI;
  const num = (v) => Number(v) || 0;
  const dias = (a, b) => Math.max(0, Math.round((new Date(b + 'T12:00') - new Date(a + 'T12:00')) / 864e5));
  const cod = (p) => p.codigo || p.clave;
  const valor = (l) => l.reduce((a, p) => a + (D.valorDe(p) || 0), 0);
  /** Una entrada por cliente y día de entrega, lo más viejo primero. */
  function grupos() {
    const hoy = D.hoyISO(), m = new Map();
    D.pedidosLista().filter((p) => D.enEspera(p, hoy)).forEach((p) => { const k = p.fecha + '|' + D.normNom(p.cliente); if (!m.has(k)) m.set(k, { k, fecha: p.fecha, cliente: p.cliente || 'Sin cliente', dias: dias(p.fecha, hoy), l: [] }); m.get(k).l.push(p); });
    return [...m.values()];
  }
  const chip = (n) => `<span class="chipe ${n > 1 ? 'rojo' : 'ama'}">${n} ${n === 1 ? 'día' : 'días'}</span>`;
  const SHARE = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 9V5l7 7-7 7v-4.1c-5 0-8.5 1.6-11 5.1 1-5 4-10 11-11z"/></svg>';
  function pintar() {
    const box = $('#espera'); if (!box) return; const G = grupos();
    if (!G.length) { box.innerHTML = ''; return; }
    box.innerHTML = `<div class="card esp ${G.some((g) => g.dias > 1) ? 'tarde' : ''}"><div class="esp-cab"><div><h3>Preparado sin despachar</h3>
      <p class="sub">Ya pasó su día de entrega y el producto sigue apartado. ${G.length} ${G.length === 1 ? 'pedido' : 'pedidos'}${((v) => (v ? ' · ' + q0(v) : ''))(valor(G.flatMap((g) => g.l)))}</p></div>
      <button class="btn sec mini" type="button" data-esp="share" title="Compartir la lista" aria-label="Compartir la lista">${SHARE}</button></div>
      <div class="tablabox"><table><thead><tr><th class="l">Cliente</th><th class="l">Día entrega</th><th class="l">Esperando</th><th class="l">Productos</th><th>Bolsas</th><th>Valor</th><th class="l"></th></tr></thead><tbody>
      ${G.map((g) => { const v = valor(g.l); return `<tr><td class="l"><b>${esc(g.cliente)}</b></td><td class="l">${esc(D.fechaLarga(g.fecha))}</td><td class="l">${chip(g.dias)}</td>
        <td class="l prods">${g.l.map((p) => `${esc(cod(p))} <b>${n0(p.bolsas)}</b>`).join(' · ')}</td><td>${n0(g.l.reduce((a, p) => a + num(p.bolsas), 0))}</td><td class="dim">${v ? q(v) : ''}</td>
        <td class="l acc" data-k="${esc(g.k)}"><button class="btn mini" type="button" data-esp="todo">Despachado</button><button class="btn sec mini" type="button" data-esp="parcial">Parcial</button><button class="btn sec mini" type="button" data-esp="fecha">Nueva fecha</button><button class="btn sec mini" type="button" data-esp="bodega">Cancelar</button></td></tr>`; }).join('')}
      </tbody></table></div></div>`;
  }

  // ---------- acciones ----------
  const TXT = { todo: ['Despachado', 'Marcar despachado'], parcial: ['Despacho parcial', 'Guardar'], fecha: ['Nueva fecha', 'Cambiar fecha'], bodega: ['Cancelar pedido', 'Cancelar pedido'] };
  let dlg = null, act = null;
  function abrir(acc, g) {
    if (!dlg) { dlg = document.createElement('dialog'); dlg.className = 'dlgbox dlg-esp'; dlg.id = 'dlgEsp'; document.body.appendChild(dlg); }
    act = { acc, g }; const hoy = D.hoyISO(), man = D.sumarDias(hoy, 1);
    const salio = `<div class="campo"><label for="eSalio">¿Qué día salió?</label><input type="date" id="eSalio" value="${hoy}" min="${g.fecha}" max="${hoy}"></div>`;
    const cuerpo = {
      todo: `${salio}`,
      parcial: `<p class="sub">Escribe cuántas bolsas se llevó de cada producto.</p><div class="tablabox"><table><thead><tr><th class="l">Producto</th><th>Preparado</th><th>Se llevó</th><th>Queda</th></tr></thead><tbody>
        ${g.l.map((p) => `<tr><td class="l"><b>${esc(cod(p))}</b></td><td>${n0(p.bolsas)}</td><td><input class="inb" inputmode="numeric" autocomplete="off" data-elleva="${esc(p.id)}" value="${esc(p.bolsas)}" aria-label="Bolsas que se llevó de ${esc(cod(p))}"></td><td data-equeda="${esc(p.id)}">0</td></tr>`).join('')}</tbody></table></div>
        <div class="fila">${salio}<div class="campo"><label for="eResto">Lo que queda</label><select id="eResto"><option value="fecha">Sigue preparado para otro día</option><option value="bodega">Regresa a bodega</option></select></div>
        <div class="campo" id="eRestoF"><label for="eFecha">Nueva fecha</label><input type="date" id="eFecha" value="${man}" min="${hoy}"></div></div>`,
      fecha: `<div class="campo"><label for="eFecha">¿Qué día sale?</label><input type="date" id="eFecha" value="${hoy}" min="${hoy}"></div><p class="sub">Sigue como Preparado y aparece en ese día. No vuelve a sumar a Control Producción ni a Temporada, porque el pan ya está hecho.</p>`,
      bodega: '<p class="sub">El pedido queda cancelado y el pan regresa a bodega.</p>',
    }[acc];
    dlg.innerHTML = `<form class="dlg" id="eForm" novalidate><h3>${TXT[acc][0]} · ${esc(g.cliente)}</h3><p class="sub">Entrega del ${esc(D.fechaLarga(g.fecha))}${acc === 'parcial' ? '' : ': ' + g.l.map((p) => `${esc(cod(p))} ${n0(p.bolsas)}`).join(' · ')}</p>${cuerpo}
      <div class="fila dlg-pie" style="justify-content:flex-end"><button class="btn sec" type="button" data-ecerrar>Cerrar</button><button class="btn" type="submit">${TXT[acc][1]}</button></div></form>`;
    dlg.showModal(); if (acc === 'parcial') { const i = dlg.querySelector('[data-elleva]'); i.focus(); i.select(); }
  }
  const leerInt = (s) => (/^\s*\d+\s*$/.test(s) ? +s : NaN);
  /* Lo mismo que el despacho parcial de Preparación: lo que salió se cierra en este pedido y el resto pasa a otro,
     que sigue preparado, o regresa a bodega. */
  function parcial(g, salio) {
    const L = g.l.map((p) => ({ p, b: num(p.bolsas), s: leerInt(dlg.querySelector(`[data-elleva="${p.id}"]`).value) }));
    const mal = L.find((x) => !(x.s >= 0 && x.s <= x.b)); if (mal) return `Revisa ${cod(mal.p)}: debe ser entre 0 y ${n0(mal.b)}`;
    if (!L.some((x) => x.s > 0)) return 'No se llevó nada: usa Nueva fecha o Cancelar';
    const bod = $('#eResto').value === 'bodega', nf = $('#eFecha').value, queda = L.some((x) => x.s < x.b);
    if (queda && !bod && !(nf && nf >= D.hoyISO())) return 'Falta la nueva fecha';
    L.forEach(({ p, b, s }) => {
      if (s >= b) { D.cambiar(p.id, { estado: 'entregado', salio }); return; }
      if (s <= 0) { D.cambiar(p.id, bod ? { estado: 'cancelado' } : { fecha: nf }); return; }
      const pres = p.codigo ? D.presentacionDe(p.codigo) : null, uxb = pres ? num(pres.uxb) || 1 : 0, f0 = p.fecha, r = b - s, u = (D.valorDe(p) || 0) / b;
      D.cambiar(p.id, { bolsas: s, unidades: uxb ? s * uxb : p.unidades, estado: 'entregado', salio, nota: D.sumarNota(p.nota, 'despacho parcial' + (bod ? `, ${n0(r)} b a bodega` : '')), ev: { r: 'parcial', b, u: Math.round(u * 100) / 100, sale: s, ...(bod ? { bod: r } : { a: nf, sig: r }) } });
      if (!bod) { const n = D.nuevoPedido({ fecha: nf, cliente: p.cliente, clave: p.clave, codigo: p.codigo, bolsas: r, unidades: uxb ? r * uxb : 0, cuenta: false, temporada: false, agenda: p.agenda, pidio: 'bol', precio: p.precio, nota: 'Saldo, preparado para el ' + D.fechaDM(f0) }); D.cambiar(n.id, { estado: 'preparado' }); }
    });
    return '';
  }
  function guardar() {
    const { acc } = act, g = grupos().find((x) => x.k === act.g.k); if (!g) { dlg.close(); return toast('Ese pedido ya cambió'); }
    const ids = g.l.map((p) => p.id), sal = $('#eSalio') ? $('#eSalio').value : '';
    if ($('#eSalio') && !(sal >= g.fecha && sal <= D.hoyISO())) return toast('El día que salió debe estar entre el de entrega y hoy');
    if (acc === 'todo') { D.cambiarVarios(ids, { estado: 'entregado', salio: sal }); toast(`Pedido de ${g.cliente} despachado`); }
    else if (acc === 'bodega') { D.cambiarVarios(ids, { estado: 'cancelado' }); toast(`Pedido de ${g.cliente} cancelado: el pan regresa a bodega`); }
    else if (acc === 'fecha') { const f = $('#eFecha').value; if (!(f && f >= D.hoyISO())) return toast('Elige una fecha de hoy en adelante'); D.cambiarVarios(ids, { fecha: f }); toast(`Pedido de ${g.cliente} para el ${D.fechaCorta(f)}`); }
    else { const e = parcial(g, sal); if (e) return toast(e); toast(`Despacho parcial de ${g.cliente} guardado`); }
    dlg.close();
  }
  async function compartir() {
    const t = '*Preparado sin despachar*\n' + D.fechaLarga(D.hoyISO()) + '\n\n' + grupos().map((g) => `*${g.cliente}*\nEntrega ${D.fechaLarga(g.fecha)} (${g.dias} ${g.dias === 1 ? 'día' : 'días'})\n` + g.l.map((p) => `${cod(p)}: ${n0(p.bolsas)} bolsas`).join('\n')).join('\n\n');
    if (navigator.share) { try { await navigator.share({ text: t }); return; } catch (e) { if (e && e.name === 'AbortError') return; } }
    try { await navigator.clipboard.writeText(t); toast('Lista copiada: pégala en el chat'); } catch (_) { toast('No se pudo compartir en este equipo'); }
  }
  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-esp]'); if (b) { if (b.dataset.esp === 'share') return compartir(); const g = grupos().find((x) => x.k === b.closest('[data-k]').dataset.k); if (g) abrir(b.dataset.esp, g); return; }
    if (e.target.closest('[data-ecerrar]')) dlg.close();
    const h = e.target.closest('[data-ehist]'); if (h) { e.preventDefault(); his.cli = his.cli === h.dataset.ehist ? '' : h.dataset.ehist; pintarHist(); }
  });
  document.addEventListener('submit', (e) => { if (e.target.id === 'eForm') { e.preventDefault(); guardar(); } });
  document.addEventListener('input', (e) => { const i = e.target.closest && e.target.closest('[data-elleva]'); if (!i) return; const p = D.estado.col.pedidos[i.dataset.elleva], v = leerInt(i.value), r = p ? num(p.bolsas) - v : NaN; dlg.querySelector(`[data-equeda="${i.dataset.elleva}"]`).textContent = r >= 0 ? n0(r) : '—'; });
  document.addEventListener('change', (e) => { if (e.target.id === 'eResto') $('#eRestoF').style.visibility = e.target.value === 'bodega' ? 'hidden' : ''; });
  document.addEventListener('keydown', (e) => { const i = e.target.closest && e.target.closest('[data-elleva]'); if (!i || !['ArrowDown', 'ArrowUp'].includes(e.key)) return; e.preventDefault(); const L = [...dlg.querySelectorAll('[data-elleva]')], s = L[L.indexOf(i) + (e.key === 'ArrowDown' ? 1 : -1)]; if (s) { s.focus(); s.select(); } });

  // ---------- historial ----------
  const his = { arch: null, cargando: false, cli: '' };
  const RES = { despachado: 'Se despachó después', parcial: 'Despacho parcial', fecha: 'Se pasó a otra fecha', bodega: 'Regresó a bodega', espera: 'Sigue esperando' };
  /** Eventos del último año: lo archivado en la nube y lo vivo, más lo que sigue esperando hoy. */
  function eventos() {
    const m = {}; (his.arch || []).forEach((p) => { m[p.id] = p; }); Object.values(D.estado.col.pedidos).forEach((p) => { if (p && p.id) m[p.id] = p; });
    const o = [], hoy = D.hoyISO(); Object.values(m).forEach((p) => { if (!p || p.borrado) return; (p.espera || []).forEach((x) => o.push({ ...x, p, cliente: p.cliente || 'Sin cliente' })); if (D.enEspera(p, hoy)) o.push({ f: p.fecha, t: hoy, b: num(p.bolsas), u: (D.valorDe(p) || 0) / (num(p.bolsas) || 1), r: 'espera', p, cliente: p.cliente || 'Sin cliente' }); });
    return o.sort((a, b) => (a.f < b.f ? 1 : -1));
  }
  const vecesDe = (nombre) => { const n = D.normNom(nombre); return new Set(eventos().filter((x) => D.normNom(x.cliente) === n).map((x) => x.f)).size; };
  async function historial() {
    pintarHist(); if (his.arch || his.cargando) return; his.cargando = true;
    try { his.arch = (await window.Sistema.historial(D.sumarDias(D.hoyISO(), -365), D.hoyISO(), true)).filter((p) => p.espera); } catch (_) { his.arch = []; }
    his.cargando = false; pintarHist();
  }
  function pintarHist() {
    const box = $('#cliEspera'); if (!box) return; const E = eventos();
    const g = new Map(); E.forEach((x) => { const k = D.normNom(x.cliente); if (!g.has(k)) g.set(k, { k, n: x.cliente, l: [] }); g.get(k).l.push(x); });
    const F = [...g.values()].map((c) => { const v = new Map(); c.l.forEach((x) => v.set(x.f, Math.max(v.get(x.f) || 0, dias(x.f, x.t)))); const s = (f) => c.l.reduce((a, x) => a + f(x), 0); return { ...c, veces: v.size, prom: [...v.values()].reduce((a, b) => a + b, 0) / v.size, ult: [...v.keys()].sort().pop(), b: s((x) => num(x.b)), sale: s((x) => num(x.sale)), bod: s((x) => num(x.bod)), vbod: s((x) => num(x.bod) * num(x.u)) }; }).sort((a, b) => b.veces - a.veces || b.b - a.b);
    const det = F.find((c) => c.k === his.cli);
    box.innerHTML = `<div class="card"><h3>Historial de preparado sin despachar</h3><p class="sub">Pedidos que no salieron el día de su entrega, en los últimos 12 meses. Una vez = un día de entrega. Se registra desde el 27/DIC/2026. Toca un cliente para ver el detalle.</p>
      ${F.length ? `<div class="tablabox"><table><thead><tr><th class="l">Cliente</th><th>Veces</th><th class="l">Última</th><th>Días de espera (promedio)</th><th>Bolsas</th><th>Salieron después</th><th>Regresaron a bodega</th><th>Valor regresado</th></tr></thead><tbody>
      ${F.map((c) => `<tr><td class="l"><a href="#" data-ehist="${esc(c.k)}"><b>${esc(c.n)}</b></a></td><td>${c.veces}</td><td class="l">${esc(D.fechaLarga(c.ult))}</td><td>${n2(Math.round(c.prom * 10) / 10)}</td><td>${n0(c.b)}</td><td>${n0(c.sale)}</td><td>${n0(c.bod)}</td><td>${c.vbod ? q(c.vbod) : ''}</td></tr>`).join('')}</tbody></table></div>` : `<p class="dim">${his.cargando ? 'Leyendo el archivo…' : 'Todavía no hay registros.'}</p>`}
      ${det ? `<h4 style="margin:14px 0 8px">${esc(det.n)}</h4><div class="tablabox"><table><thead><tr><th class="l">Día entrega</th><th class="l">Producto</th><th>Bolsas</th><th class="l">Qué pasó</th><th class="l">Fecha</th><th>Días</th></tr></thead><tbody>
      ${det.l.map((x) => `<tr><td class="l">${esc(D.fechaLarga(x.f))}</td><td class="l"><b>${esc(cod(x.p))}</b></td><td>${n0(x.b)}</td><td class="l">${RES[x.r] || ''}${x.r === 'parcial' ? `: salieron ${n0(x.sale)}, ${x.bod ? n0(x.bod) + ' a bodega' : n0(x.sig) + ' para el ' + D.fechaDM(x.a)}` : x.r === 'fecha' ? ': ' + D.fechaDM(x.a) : ''}</td><td class="l">${x.r === 'espera' ? '' : esc(D.fechaLarga(x.t))}</td><td>${dias(x.f, x.t)}</td></tr>`).join('')}</tbody></table></div>` : ''}</div>`;
  }
  raiz.Espera = { pintar, historial, vecesDe, grupos };
})(window);
