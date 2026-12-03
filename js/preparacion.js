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

  function pintar() {
    if (!st.fecha) st.fecha = fechaPorDefecto();
    $('#prepFecha').value = st.fecha;
    const fs = fichasPrep();
    if (!fs.length) {
      const belca = D.fichaDe('BELCA');
      $('#prepCuerpo').innerHTML = `<div class="card vacio"><b>Ningún cliente tiene tarjeta de preparación.</b>
        <p class="dim">Se activa en la ficha del cliente (Clientes → Editar → Preparación por parrillas), con las bolsas por parrilla del cliente y de bodega de cada producto.</p>
        <div class="fila" style="margin-top:10px"><button class="btn" type="button" id="prepBelca">${belca ? 'Activar la tarjeta en la ficha de BELCA' : 'Crear BELCA como estaba en Producción'}</button></div>
        <p class="pista">Con 10PM3 (6 bolsas por parrilla del cliente y 6 en bodega) y 10HM5 (9 y 8), igual que en Control Producción.</p></div>`;
      return;
    }
    $('#prepCuerpo').innerHTML = fs.map((f) => tarjeta(f, st.fecha)).join('');
  }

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
    if (e.target.id === 'prepFecha') { st.fecha = e.target.value || fechaPorDefecto(); pintar(); }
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
    const b = e.target.closest('[data-pacc]'); if (!b) return;
    const f = D.estado.col.catalogo[b.closest('[data-pficha]').dataset.pficha];
    const acc = b.dataset.pacc;
    if (acc === 'prep') { pedidosDe(f, st.fecha).filter((p) => p.estado === 'pendiente').forEach((p) => D.cambiar(p.id, { estado: 'preparado' })); toast('Marcado como preparado'); }
    else if (acc === 'todo') { if (confirm(`¿Despachar completo el pedido de ${f.nombre} del ${D.fechaCorta(st.fecha)}?`)) despachar(f, st.fecha, false); }
    else despachar(f, st.fecha, true);
  });

  raiz.Vistas.preparacion = { pintar };
})(window);
