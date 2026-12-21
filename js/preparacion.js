/* Preparación por parrillas: la tarjeta de BELCA que vivía en Control
   Producción, ahora por cliente y parametrizable desde su ficha.

   Lo preparado se cuenta en parrillas del cliente (el 10HM5 le lleva 9
   bolsas); lo que falta se convierte a parrillas de bodega (8 bolsas), que son
   las que hay que bajar. El pedido sale de los pedidos del cliente para esa
   fecha. Con «Despacho parcial» se despacha lo preparado y el saldo pasa a
   otra fecha como pedido nuevo. */
(function (raiz) {
  'use strict';
  const D = raiz.Datos;
  const { $, esc, n0, n2, toast } = raiz.UI;
  const st = { fecha: '' };
  const num = (v) => Number(v) || 0;
  const r2 = (n) => Math.round(n * 100) / 100;

  const fichasPrep = () => D.fichas().filter((f) => f.prep && f.prep.activo && Object.keys(f.prep.filas || {}).length);
  const pedidosDe = (f, fecha) => D.pedidosLista().filter((p) => p.fecha === fecha && D.normNom(p.cliente) === D.normNom(f.nombre) && p.estado !== 'cancelado');

  function fechaPorDefecto() {
    const hoy = D.hoyISO(), fs = fichasPrep();
    const prox = D.pedidosLista().filter((p) => p.fecha >= hoy && D.abierto(D.estadoPedido(p)) && fs.some((f) => D.normNom(f.nombre) === D.normNom(p.cliente))).map((p) => p.fecha).sort()[0];
    return prox || D.sumarDias(hoy, 1);
  }
  /* Siguiente día hábil: el domingo no se despacha. */
  function siguienteHabil(iso) { let d = D.sumarDias(iso, 1); if (D.diaSemana(d) === 0) d = D.sumarDias(d, 1); return d; }

  function calcular(f, fecha) {
    const ps = pedidosDe(f, fecha), v = D.prepDe(f.id, fecha);
    const cods = Object.keys(f.prep.filas);
    ps.forEach((p) => { if (p.codigo && !cods.includes(p.codigo)) cods.push(p.codigo); });
    return cods.map((cod) => {
      const cfg = f.prep.filas[cod] || {}, pres = D.presentacionDe(cod);
      const cli = num(cfg.cli) || (pres && D.bxpDe(pres, f.nombre)) || 1, bod = num(cfg.bod) || (pres && num(pres.bxp)) || cli;
      const lp = ps.filter((p) => p.codigo === cod && p.estado !== 'entregado');
      const desp = ps.filter((p) => p.codigo === cod && p.estado === 'entregado').reduce((a, p) => a + num(p.bolsas), 0);
      const d = v[cod] || {};
      const listo = r2(num(d.parr) * cli + num(d.bolsas));
      const pedido = lp.reduce((a, p) => a + num(p.bolsas), 0);
      const falta = r2(Math.max(0, pedido - listo));
      const parrFalta = Math.floor(falta / bod);
      return {
        cod, pres, cli, bod, enTarjeta: !!f.prep.filas[cod], pedidos: lp, desp, parr: d.parr, bolsas: d.bolsas, listo, pedido, falta,
        pedParr: Math.floor(pedido / cli), pedSueltas: r2(pedido - Math.floor(pedido / cli) * cli), pedParrTot: Math.ceil(pedido / cli),
        parrFalta, sueltasFalta: r2(falta - parrFalta * bod), bajar: Math.ceil(falta / bod),
        parrFaltaCli: Math.floor(falta / cli), sueltasFaltaCli: r2(falta - Math.floor(falta / cli) * cli),
      };
    });
  }

  function tarjeta(f, fecha) {
    const filas = calcular(f, fecha);
    const hay = filas.some((x) => x.pedido || x.desp);
    const totParr = filas.reduce((a, x) => a + (x.pedido ? x.pedParrTot : 0), 0);
    const faltaTot = filas.reduce((a, x) => a + x.falta, 0), listoTot = filas.reduce((a, x) => a + Math.min(x.listo, x.pedido), 0);
    const th2 = (a, b) => `<th>${a}<span class="mini">${b}</span></th>`;
    return `<div class="card prep" data-pficha="${esc(f.id)}">
      <div class="fijos-cab"><h3>${esc(f.nombre)}</h3><span class="dim">Lo preparado se cuenta en parrillas del cliente; lo que falta se convierte a parrillas de bodega, que son las que hay que bajar.</span></div>
      ${hay ? '' : `<p class="dim" style="margin:6px 0 10px">Sin pedidos de ${esc(f.nombre)} para el ${esc(D.fechaCorta(fecha))}.</p>`}
      <div class="tablabox"><table><thead><tr><th class="l">Clave</th>${th2('Parrillas', 'listas')}${th2('Bolsas', 'sueltas')}${th2('Preparado', 'bolsas')}${th2('Pedido', 'bolsas')}${th2('Pedido', 'parr + bolsas')}${th2('Falta', 'bolsas')}${th2('Falta bodega', 'parr + bolsas')}${th2('Falta cliente', 'parr + bolsas')}${th2('Bajar', 'parrillas')}</tr></thead><tbody>
      ${filas.map((x) => `<tr><td class="l"><b>${esc(x.cod)}</b><span class="mini">${x.cli} por parrilla al cliente · ${x.bod} en bodega${x.enTarjeta ? '' : ' · no está en la ficha'}${x.desp ? ` · ${n0(x.desp)} ya despachadas` : ''}</span></td>
        <td><input class="inb" inputmode="decimal" data-pp="${esc(x.cod)}" data-pc="parr" value="${esc(x.parr ?? '')}" aria-label="Parrillas listas ${esc(x.cod)}"></td>
        <td><input class="inb" inputmode="decimal" data-pp="${esc(x.cod)}" data-pc="bolsas" value="${esc(x.bolsas ?? '')}" aria-label="Bolsas sueltas ${esc(x.cod)}"></td>
        <td class="dim">${x.listo ? n2(x.listo) : ''}</td>
        <td>${x.pedido ? `<b>${n0(x.pedido)}</b>` : '<span class="dim">—</span>'}</td>
        <td>${x.pedido ? `<b>${n0(x.pedParr)}</b>${x.pedSueltas ? ` + <b>${n2(x.pedSueltas)}</b>` : ''}<span class="mini">${n0(x.pedParrTot)} parrillas</span>` : ''}</td>
        <td class="${x.falta ? 'baja' : ''}"><b>${x.falta ? n2(x.falta) : '—'}</b></td>
        <td>${x.falta ? `<b>${n0(x.parrFalta)}</b> + <b>${n2(x.sueltasFalta)}</b><span class="mini">parrillas de ${n0(x.bod)}</span>` : ''}</td>
        <td>${x.falta ? `<b>${n0(x.parrFaltaCli)}</b> + <b>${n2(x.sueltasFaltaCli)}</b><span class="mini">parrillas de ${n0(x.cli)}</span>` : ''}</td>
        <td><b>${x.bajar ? n0(x.bajar) : '—'}</b></td></tr>`).join('')}
      </tbody><tfoot><tr class="totales"><td class="l"><b>TOTAL PARRILLAS</b></td><td></td><td></td><td></td><td></td><td><b>${n0(totParr)}</b></td><td></td><td></td><td></td><td></td></tr></tfoot></table></div>
      ${hay ? `<div class="fila" style="margin-top:10px">
        <button class="btn sec" type="button" data-pacc="prep">Marcar preparado</button>
        <button class="btn sec" type="button" data-pacc="todo" ${faltaTot ? 'title="Despacha todo el pedido aunque falte"' : ''}>Despachar completo</button>
        <button class="btn" type="button" data-pacc="parcial" ${faltaTot ? '' : 'disabled'} title="Despacha lo apuntado como listo y pasa lo que falta a otra fecha">Despacho parcial…</button>
        <span class="dim" style="font-size:12.5px">${!faltaTot ? (listoTot ? 'Completo: no hay saldo.' : '') : listoTot ? `Faltan <b>${n2(faltaTot)}</b> bolsas: «Despacho parcial» despacha las ${n2(listoTot)} listas y pasa el saldo a otra fecha.` : `Faltan <b>${n2(faltaTot)}</b> bolsas. Apunta las parrillas listas y bolsas sueltas; lo que no apuntes pasa completo al saldo.`}</span>
      </div>` : ''}
    </div>`;
  }

  /* ---------- tarjetas de solo cálculo: por producto y por ruta de temporada ----------
     Mismo cálculo que BELCA con un solo tamaño de parrilla (el de bodega del producto). */
  const bxpCod = (cod, cliente) => { const pres = D.presentacionDe(cod); let b = pres ? num(D.bxpDe(pres, cliente)) || num(pres.bxp) : 0;
    if (!b) { try { b = num(raiz.RZRend && raiz.RZRend.bxp(cod)); } catch (_) {} } return b || 1; };
  function tarjetaCalc(o) {
    const v = D.prepDe(o.id, st.fecha);
    const filas = o.filas.map((x) => {
      const d = v[x.cod] || {}, bxp = x.bxp;
      const listo = r2(num(d.parr) * bxp + num(d.bolsas)), falta = r2(Math.max(0, x.pedido - listo)), pf = Math.floor(falta / bxp);
      return { ...x, parr: d.parr, bolsas: d.bolsas, listo, falta, pedParr: Math.floor(x.pedido / bxp), pedSueltas: r2(x.pedido - Math.floor(x.pedido / bxp) * bxp), pedParrTot: Math.ceil(x.pedido / bxp), parrFalta: pf, sueltasFalta: r2(falta - pf * bxp), bajar: Math.ceil(falta / bxp) };
    });
    const th2 = (a, b) => `<th>${a}<span class="mini">${b}</span></th>`;
    const totParr = filas.reduce((a, x) => a + (x.pedido ? x.pedParrTot : 0), 0), totBajar = filas.reduce((a, x) => a + x.bajar, 0);
    return `<div class="card prep" data-pficha="${esc(o.id)}">
      <div class="fijos-cab"><h3>${esc(o.titulo)} <span class="chipe ${o.chip || 'suma'}" style="margin-left:6px">${esc(o.badge)}</span></h3><span class="dim">${o.sub}</span></div>
      <div class="tablabox"><table><thead><tr><th class="l">Clave</th>${th2('Parrillas', 'listas')}${th2('Bolsas', 'sueltas')}${th2('Preparado', 'bolsas')}${th2('Pedido', 'bolsas')}${th2('Pedido', 'parr + bolsas')}${th2('Falta', 'bolsas')}${th2('Falta', 'parr + bolsas')}${th2('Bajar', 'parrillas')}</tr></thead><tbody>
      ${filas.map((x) => `<tr><td class="l"><b>${esc(x.cod)}</b><span class="mini">${n0(x.bxp)} bolsas por parrilla${x.nota ? ' · ' + x.nota : ''}</span></td>
        <td><input class="inb" inputmode="decimal" data-pp="${esc(x.cod)}" data-pc="parr" value="${esc(x.parr ?? '')}" aria-label="Parrillas listas ${esc(x.cod)}"></td>
        <td><input class="inb" inputmode="decimal" data-pp="${esc(x.cod)}" data-pc="bolsas" value="${esc(x.bolsas ?? '')}" aria-label="Bolsas sueltas ${esc(x.cod)}"></td>
        <td class="dim">${x.listo ? n2(x.listo) : ''}</td>
        <td>${x.pedido ? `<b>${n0(x.pedido)}</b>` : '<span class="dim">—</span>'}</td>
        <td>${x.pedido ? `<b>${n0(x.pedParr)}</b>${x.pedSueltas ? ` + <b>${n2(x.pedSueltas)}</b>` : ''}<span class="mini">${n0(x.pedParrTot)} parrillas</span>` : ''}</td>
        <td class="${x.falta ? 'baja' : ''}"><b>${x.falta ? n2(x.falta) : '—'}</b></td>
        <td>${x.falta ? `<b>${n0(x.parrFalta)}</b> + <b>${n2(x.sueltasFalta)}</b>` : ''}</td>
        <td><b>${x.bajar ? n0(x.bajar) : '—'}</b></td></tr>`).join('')}
      </tbody><tfoot><tr class="totales"><td class="l"><b>TOTAL PARRILLAS</b></td><td></td><td></td><td></td><td></td><td><b>${n0(totParr)}</b></td><td></td><td></td><td><b>${totBajar ? n0(totBajar) : ''}</b></td></tr></tfoot></table></div>
      ${o.pie || ''}</div>`;
  }
  /* Por producto: suma lo pedido de esa presentación por todos los clientes que NO tienen su propia tarjeta. */
  function tarjetasProducto() {
    const cfg = D.prepCfg(), conFicha = new Set(fichasPrep().map((f) => D.normNom(f.nombre)));
    return cfg.productos.map((cod) => {
      const ps = D.pedidosLista().filter((p) => p.fecha === st.fecha && (p.codigo || p.clave) === cod && p.estado !== 'cancelado' && p.estado !== 'entregado' && !conFicha.has(D.normNom(p.cliente)));
      const por = {}; ps.forEach((p) => { por[p.cliente || 'sin cliente'] = (por[p.cliente || 'sin cliente'] || 0) + num(p.bolsas); });
      const pedido = r2(ps.reduce((a, p) => a + num(p.bolsas), 0)), pres = D.presentacionDe(cod);
      const clientes = Object.entries(por).sort((a, b) => b[1] - a[1]);
      return tarjetaCalc({ id: 'prod:' + cod, titulo: cod + (pres && pres.desc ? ' · ' + pres.desc : ''), badge: 'Por producto',
        sub: `Total de los pedidos del ${esc(D.fechaCorta(st.fecha))} · ${clientes.length} cliente${clientes.length === 1 ? '' : 's'}${conFicha.size ? ' · los clientes con tarjeta propia se cuentan en la suya' : ''}`,
        filas: [{ cod, pedido, bxp: bxpCod(cod) }],
        pie: clientes.length ? `<p class="dim" style="margin:10px 0 4px;font-size:12px">De dónde sale el pedido</p><div class="fila" style="gap:6px;flex-wrap:wrap">${clientes.map(([c, b]) => `<span class="chipe">${esc(c)} · ${n0(b)}</span>`).join('')}</div>` : `<p class="dim" style="margin:8px 0 0">Sin pedidos de ${esc(cod)} para el ${esc(D.fechaCorta(st.fecha))}.</p>` });
    });
  }
  /* Rutas de temporada marcadas: aparece desde 2 días antes de la carga hasta el día de carga; una tarjeta por ruta y día de carga. */
  const temps = () => { try { return (raiz.RZTemp && raiz.RZTemp.lista()) || []; } catch (_) { return []; } };
  function tarjetasTemporada() {
    const cfg = D.prepCfg(), out = [];
    temps().filter((t) => t.activa !== false).forEach((t) => {
      const rutas = cfg.rutas[t.id] || []; if (!rutas.length) return;
      rutas.forEach((ruta) => {
        const cargas = [...new Set((t.lineas || []).filter((l) => l.ruta === ruta && l.carga >= st.fecha && l.carga <= D.sumarDias(st.fecha, 2)).map((l) => l.carga))].sort();
        cargas.forEach((c) => {
          const ls = (t.lineas || []).filter((l) => l.ruta === ruta && l.carga === c), q = {};
          ls.forEach((l) => Object.entries(l.q || {}).forEach(([k, n]) => { if (num(n)) q[k] = (q[k] || 0) + num(n); }));
          const claves = (t.claves || []).filter((k) => q[k]).concat(Object.keys(q).filter((k) => !(t.claves || []).includes(k)));
          if (!claves.length) return;
          const dias = Math.round((new Date(c + 'T12:00') - new Date(st.fecha + 'T12:00')) / 864e5);
          out.push(tarjetaCalc({ id: 'temp:' + t.id + ':' + ruta + ':' + c, titulo: ruta, badge: 'Temporada · ' + (t.cadena || t.nombre), chip: 'temp',
            sub: `Carga ${esc(D.fechaCorta(c))}${dias ? ` · faltan ${dias} día${dias === 1 ? '' : 's'}` : ' · hoy'} · ${(() => { const n = new Set(ls.map((l) => l.suc)).size; return n + (n === 1 ? ' tienda' : ' tiendas'); })()}${ruta === t.rutaCedi ? ' · CEDI de la cadena' : ''}`,
            filas: claves.map((k) => ({ cod: k, pedido: r2(q[k]), bxp: bxpCod(k) })) }));
        });
      });
    });
    return out;
  }
  function selectorFuentes() {
    const cfg = D.prepCfg(), ts = temps().filter((t) => t.activa !== false && (t.lineas || []).length);
    const prods = cfg.productos.length ? `<div class="fila" style="gap:8px;flex-wrap:wrap;align-items:center"><span class="dim">Productos:</span>${cfg.productos.map((c) => `<span class="chipe">${esc(c)} <a href="#" data-prodquitar="${esc(c)}" title="Quitar de Preparación" aria-label="Quitar ${esc(c)} de Preparación">×</a></span>`).join('')}</div>` : '<p class="dim" style="margin:0">Productos: márcalos en Resumen del día › Agrupar por Producto.</p>';
    const tmp = ts.length ? ts.map((t) => { const sel = cfg.rutas[t.id] || []; return `<div class="fila" style="gap:12px;flex-wrap:wrap;align-items:center;margin-top:6px"><span class="dim">${esc(t.cadena || t.nombre)}${t.cadena && t.nombre !== t.cadena ? ' · ' + esc(t.nombre) : ''}:</span>${[...new Set((t.lineas || []).map((l) => l.ruta).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'es')).map((r) => `<label class="dim" style="display:inline-flex;gap:5px;align-items:center;cursor:pointer"><input type="checkbox" data-temprut="${esc(t.id)}" data-r="${esc(r)}" ${sel.includes(r) ? 'checked' : ''}> ${esc(r)}${r === t.rutaCedi ? ' (CEDI)' : ''}</label>`).join('')}</div>`; }).join('') : '<p class="dim" style="margin:6px 0 0">Sin temporadas activas.</p>';
    return `<details class="card" ${st.selAbierto ? 'open' : ''} data-selfuentes><summary style="cursor:pointer"><b>Agregar a Preparación</b> <span class="dim">· productos y rutas de temporada (las rutas salen desde 2 días antes de su carga)</span></summary><div style="margin-top:10px">${prods}${tmp}</div></details>`;
  }

  function pintar() {
    if (!st.fecha) st.fecha = fechaPorDefecto();
    $('#prepFecha').value = st.fecha;
    const fs = fichasPrep();
    if (!fs.length && !D.prepCfg().productos.length && !Object.values(D.prepCfg().rutas).some((r) => r.length)) {
      const belca = D.fichaDe('BELCA');
      $('#prepCuerpo').innerHTML = `<div class="card vacio"><b>Ningún cliente tiene tarjeta de preparación.</b>
        <p class="dim">Se activa en la ficha del cliente (Clientes → Editar → Preparación por parrillas), con las bolsas por parrilla del cliente y de bodega de cada producto.</p>
        <div class="fila" style="margin-top:10px"><button class="btn" type="button" id="prepBelca">${belca ? 'Activar la tarjeta en la ficha de BELCA' : 'Crear BELCA como estaba en Producción'}</button></div>
        <p class="pista">Con 10PM3 (6 bolsas por parrilla del cliente y 6 en bodega) y 10HM5 (9 y 8), igual que en Control Producción.</p></div>` + selectorFuentes();
      return;
    }
    /* Repintar sin saltar: se recuerda la casilla con el cursor (tarjeta + producto + columna) y dónde
       estaba en la pantalla; después se vuelve a poner el cursor ahí y se corrige el desplazamiento. */
    const a = document.activeElement, enCasilla = a && a.matches && a.matches('#prepCuerpo [data-pp]');
    const clave = enCasilla ? [a.closest('[data-pficha]') && a.closest('[data-pficha]').dataset.pficha, a.dataset.pp, a.dataset.pc] : null;
    const y0 = enCasilla ? a.getBoundingClientRect().top : null, sel = enCasilla ? [a.selectionStart, a.selectionEnd] : null;
    const altoAntes = $('#prepCuerpo').offsetHeight;
    $('#prepCuerpo').style.minHeight = altoAntes + 'px';
    $('#prepCuerpo').innerHTML = selectorFuentes() + fs.map((f) => tarjeta(f, st.fecha)).join('') + tarjetasProducto().join('') + tarjetasTemporada().join('');
    requestAnimationFrame(() => { $('#prepCuerpo').style.minHeight = ''; });
    if (clave) {
      const n = [...$('#prepCuerpo').querySelectorAll('[data-pp]')].find((x) => x.dataset.pp === clave[1] && x.dataset.pc === clave[2] && (!clave[0] || (x.closest('[data-pficha]') || {}).dataset?.pficha === clave[0]));
      if (n) {
        n.focus({ preventScroll: true });
        try { if (sel && sel[0] != null) n.setSelectionRange(sel[0], sel[1]); } catch (_) {}
        const dy = n.getBoundingClientRect().top - y0; if (Math.abs(dy) > 1) window.scrollBy(0, dy);
      }
    }
  }
  /* Moverse entre casillas con el teclado: ↑ ↓ y Enter en la misma columna de la tarjeta; ← → en la fila. */
  function moverPrep(inp, dr, dc) {
    const card = inp.closest('[data-pficha]') || $('#prepCuerpo');
    const todos = [...card.querySelectorAll('[data-pp]')];
    if (dr) {
      const col = todos.filter((x) => x.dataset.pc === inp.dataset.pc);
      const sig = col[col.indexOf(inp) + dr]; if (sig) { sig.focus(); sig.select(); return true; }
      return false;
    }
    const sig = todos[todos.indexOf(inp) + dc]; if (sig) { sig.focus(); sig.select(); return true; }
    return false;
  }
  document.addEventListener('keydown', (e) => {
    const t = e.target; if (!t.matches || !t.matches('#prepCuerpo [data-pp]')) return;
    let ok = false;
    if (e.key === 'ArrowDown' || (e.key === 'Enter' && !e.shiftKey)) ok = moverPrep(t, 1, 0);
    else if (e.key === 'ArrowUp' || (e.key === 'Enter' && e.shiftKey)) ok = moverPrep(t, -1, 0);
    else if (e.key === 'ArrowRight' && t.selectionStart === t.value.length) ok = moverPrep(t, 0, 1);
    else if (e.key === 'ArrowLeft' && t.selectionStart === 0 && t.selectionEnd === 0) ok = moverPrep(t, 0, -1);
    if (ok || e.key === 'Enter') e.preventDefault();
  });

  // ---------- acciones ----------
  function despachar(f, fecha, parcial) {
    const filas = calcular(f, fecha);
    let saldo = null;
    if (parcial) {
      const def = siguienteHabil(fecha);
      const resp = prompt(`Despachar lo preparado de ${f.nombre} el ${D.fechaCorta(fecha)} y pasar lo que falta a otra fecha.\n\n`
        + filas.filter((x) => x.pedido).map((x) => `${x.cod}: sale ${n2(Math.min(x.listo, x.pedido))} de ${n0(x.pedido)} · saldo ${n2(x.falta)}`).join('\n')
        + '\n\nFecha del saldo (AAAA-MM-DD):', def);
      if (resp == null) return;
      saldo = String(resp).trim();
      if (!/^\d{4}-\d{2}-\d{2}$/.test(saldo) || saldo <= fecha) return toast('Fecha del saldo no válida');
    }
    let partidos = 0, movidos = 0, nuevos = 0;
    filas.forEach((x) => {
      let queda = parcial ? Math.min(x.listo, x.pedido) : Infinity;
      x.pedidos.slice().sort((a, b) => num(b.bolsas) - num(a.bolsas)).forEach((p) => {
        const b = num(p.bolsas), pres = p.codigo ? D.presentacionDe(p.codigo) : null, uxb = pres ? num(pres.uxb) || 1 : 0;
        const sale = Math.min(b, queda); queda -= sale;
        if (sale >= b) { D.cambiar(p.id, { estado: 'entregado' }); return; }
        const resto = Math.round((b - sale) * 100) / 100;
        if (sale <= 0) { D.cambiar(p.id, { fecha: saldo, estado: 'pendiente', nota: notaSaldo(p.nota, fecha) }); movidos++; return; }
        D.cambiar(p.id, { bolsas: sale, unidades: uxb ? sale * uxb : p.unidades, estado: 'entregado', nota: ((p.nota || '') + ' · despacho parcial').trim().replace(/^· /, '') });
        D.nuevoPedido({ fecha: saldo, cliente: p.cliente, clave: p.clave, codigo: p.codigo, bolsas: resto, unidades: uxb ? resto * uxb : 0, cuenta: p.cuenta, pidio: 'bol', precio: p.precio, nota: notaSaldo('', fecha) });
        partidos++; nuevos++;
      });
    });
    toast(parcial ? `Despachado lo preparado. Saldo para el ${D.fechaCorta(saldo)}: ${nuevos + movidos} pedido${nuevos + movidos === 1 ? '' : 's'}.` : `Pedido de ${f.nombre} despachado`);
  }
  const notaSaldo = (nota, fecha) => [nota, 'Saldo del ' + D.fechaCorta(fecha)].filter(Boolean).join(' · ');

  document.addEventListener('change', (e) => {
    const t = e.target.closest('[data-pp]');
    if (t) { const card = t.closest('[data-pficha]'); D.fijarPrep(card.dataset.pficha, st.fecha, t.dataset.pp, t.dataset.pc, String(t.value).trim()); return; }
    if (e.target.id === 'prepFecha') { st.fecha = e.target.value || fechaPorDefecto(); pintar(); return; }
    const tr = e.target.closest('[data-temprut]');
    if (tr) { const cfg = D.prepCfg(), rutas = { ...cfg.rutas }, l = new Set(rutas[tr.dataset.temprut] || []); if (tr.checked) l.add(tr.dataset.r); else l.delete(tr.dataset.r); rutas[tr.dataset.temprut] = [...l]; D.fijarPrepCfg({ rutas }); st.selAbierto = true; pintar(); }
  });
  document.addEventListener('click', (e) => {
    if (e.target.id === 'pAnt' || e.target.id === 'pSig') { st.fecha = D.sumarDias(st.fecha || fechaPorDefecto(), e.target.id === 'pAnt' ? -1 : 1); pintar(); return; }
    if (e.target.id === 'prepBelca') {
      const cur = D.fichaDe('BELCA');
      const filas = { '10PM3': { cli: 6, bod: 6 }, '10HM5': { cli: 9, bod: 8 } };
      const productos = [...new Set(((cur && cur.productos) || []).concat(Object.keys(filas)))];
      D.guardarFicha({ ...(cur || { nombre: 'BELCA', fijos: {} }), productos, prep: { activo: true, filas } });
      return toast('Tarjeta de BELCA lista');
    }
    const q = e.target.closest('[data-prodquitar]');
    if (q) { e.preventDefault(); D.fijarPrepCfg({ productos: D.prepCfg().productos.filter((c) => c !== q.dataset.prodquitar) }); st.selAbierto = true; pintar(); toast(q.dataset.prodquitar + ' ya no va a Preparación'); return; }
    const b = e.target.closest('[data-pacc]'); if (!b) return;
    const f = D.estado.col.catalogo[b.closest('[data-pficha]').dataset.pficha];
    const acc = b.dataset.pacc;
    if (acc === 'prep') { pedidosDe(f, st.fecha).filter((p) => p.estado === 'pendiente').forEach((p) => D.cambiar(p.id, { estado: 'preparado' })); toast('Marcado como preparado'); }
    else if (acc === 'todo') { if (confirm(`¿Despachar completo el pedido de ${f.nombre} del ${D.fechaCorta(st.fecha)}?`)) despachar(f, st.fecha, false); }
    else despachar(f, st.fecha, true);
  });

  document.addEventListener('toggle', (e) => { if (e.target.matches && e.target.matches('[data-selfuentes]')) st.selAbierto = e.target.open; }, true);
  raiz.addEventListener('rz-temp-cambio', () => { if ($('#prepCuerpo') && $('#prepCuerpo').offsetParent) pintar(); });
  raiz.Vistas.preparacion = { pintar };
})(window);
