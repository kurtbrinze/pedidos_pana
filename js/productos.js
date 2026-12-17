/* Productos (presentaciones) de Pedidos.
   - El catálogo: las de fábrica más las agregadas o corregidas aquí (registros `pres:<cod>`
     que viajan con la nube). Se edita en la tabla: descripción, unidades por bolsa, bolsas por
     parrilla, clave de Producción y si está activa.
   - «En los crudos y no en el catálogo»: los códigos que salen en los crudos semanales de bodega
     y despacho (registro `promedios`, con su descripción y lo despachado en 4 semanas) y todavía
     no están aquí. Se agregan marcándolos; la clave de Producción se sugiere con la tabla
     Codigo_Prod del libro de Producción y las unidades por bolsa con el número del código. */
(function (raiz) {
  'use strict';
  const D = raiz.Datos, F = raiz.CatalogoFabrica;
  const { $, esc, n0, toast } = raiz.UI;
  const ui = { busca: '', variantes: false, marcados: new Set() };

  const uxbSugerido = (cod) => { const m = String(cod).match(/^(\d+)[A-Z]/i); return m ? Math.min(+m[1], 500) : 1; };
  const claveSugerida = (cod) => {
    const cp = F.CLAVE_PRODUCCION || {};
    if (cp[cod]) return cp[cod];
    const prods = D.productos().map((p) => p.clave);
    return prods.find((c) => c.toLowerCase() === String(cod).toLowerCase()) || '';
  };
  /* Variantes del sistema que nadie pide: reposición, obsequio, cambio (R, O, C al final de una
     clave que ya existe) y bolsas o cajas de empaque. */
  function esVariante(cod, todos) {
    if (/^(bolsa|caja|domo)/i.test(cod)) return true;
    const m = String(cod).match(/^(.+?)[ROC]$/);
    return !!(m && todos.has(m[1]));
  }

  function nuevos() {
    const pr = D.estado.col.catalogo.promedios;
    if (!pr || !pr.porCodigo) return null;
    const ya = new Set(D.presentaciones().map((p) => p.cod.toUpperCase()));
    const todos = new Set(Object.keys(pr.porCodigo));
    return Object.keys(pr.porCodigo)
      .filter((c) => !ya.has(c.toUpperCase()))
      .map((c) => ({ cod: c, desc: (pr.desc || {})[c] || '', total: (pr.porCodigo[c] || []).reduce((a, b) => a + (Number(b) || 0), 0), variante: esVariante(c, todos) }))
      .sort((a, b) => b.total - a.total);
  }

  /* Desde fuera (un cambio guardado, la nube) no se repinta mientras se escribe en una casilla:
     se perdería el foco al pasar a la siguiente. */
  function pintar(forzar) {
    const el = $('#proCuerpo'); if (!el) return;
    const a = document.activeElement;
    if (forzar !== true && a && el.contains(a) && a.matches('input[type=text],input[type=number],input[type=search]')) return;
    const claves = [...new Set(D.productos().map((p) => p.clave).concat(Object.values(F.CLAVE_PRODUCCION || {})))].sort();
    const dl = `<datalist id="dlClavesProd">${claves.map((c) => `<option value="${esc(c)}">`).join('')}</datalist>`;
    const b = ui.busca.toLowerCase();
    const lista = D.presentaciones().filter((p) => !b || (p.cod + ' ' + (p.desc || '') + ' ' + (p.clave || '')).toLowerCase().includes(b));
    const filas = lista.map((p) => `<tr>
        <td class="l"><b>${esc(p.cod)}</b>${D.esDeFabrica(p.cod) ? '' : ' <span class="dim" title="Agregado aquí">· nuevo</span>'}</td>
        <td class="l"><input type="text" data-pp="${esc(p.cod)}" data-k="desc" value="${esc(p.desc || '')}" style="min-width:220px;width:100%"></td>
        <td><input class="inb" type="number" min="1" data-pp="${esc(p.cod)}" data-k="uxb" value="${esc(p.uxb ?? '')}"></td>
        <td>${p.bxpMadre ? `<span title="Viene de la tabla madre Rendimientos y capacidades del Centro de Control${p.bxpPropio != null ? ' (aquí decía ' + esc(p.bxpPropio) + ')' : ''}"><b>${esc(p.bxp)}</b> <span class="dim">madre</span></span>` : `<input class="inb" type="number" min="0" data-pp="${esc(p.cod)}" data-k="bxp" value="${esc(p.bxp ?? '')}">`}</td>
        <td class="l"><input type="text" list="dlClavesProd" data-pp="${esc(p.cod)}" data-k="clave" value="${esc(p.clave || '')}" placeholder="no entra al cálculo" style="width:120px"></td>
        <td><input class="inb" type="number" min="0" step="any" data-pp="${esc(p.cod)}" data-k="eq" value="${esc(p.eq ?? '')}" placeholder="${esc(String(D.eqAuto(p)))}" title="Bolsas de ${esc(p.clave || 'la clave')} por cada bolsa de ${esc(p.cod)}. Vacío = ${esc(String(D.eqAuto(p)))}" ${p.clave ? '' : 'disabled'}></td>
        <td><input type="checkbox" data-pp="${esc(p.cod)}" data-k="activa" ${p.activa !== false ? 'checked' : ''} aria-label="Activo ${esc(p.cod)}"></td>
        <td><button type="button" class="btn sec mini" data-guardar="${esc(p.cod)}" style="min-width:96px">${Date.now() - ((ui.ok || {})[p.cod] || 0) < 2500 ? '✓ Guardado' : 'Guardar'}</button></td></tr>`).join('');
    const N = nuevos();
    let bloqueN;
    if (!N) bloqueN = `<p class="sub">Lee los crudos semanales (Ajustes → Crudos semanales) para ver aquí los productos que se despachan y todavía no están en el catálogo.</p>`;
    else {
      const ver = N.filter((x) => ui.variantes || !x.variante);
      const ocultas = N.length - ver.length;
      bloqueN = `<p class="sub">${n0(N.length)} códigos de los crudos semanales no están en el catálogo, ordenados por lo despachado en 4 semanas.${ocultas ? ` Se esconden ${n0(ocultas)} variantes de reposición, obsequio, cambio y empaque.` : ''}</p>
        <div class="fila" style="margin-bottom:10px">
          <label style="display:flex;gap:6px;align-items:center"><input type="checkbox" id="proVar" ${ui.variantes ? 'checked' : ''}> Mostrar variantes y empaques</label>
          <button class="btn sec mini" id="proTodos">Marcar todos los visibles</button>
          <button class="btn" id="proAgregar" ${ui.marcados.size ? '' : 'disabled'}>Agregar ${ui.marcados.size || ''} marcados</button>
        </div>
        <div class="tablabox" style="max-height:420px"><table><thead><tr><th></th><th class="l">Código</th><th class="l">Descripción en el sistema</th><th>Despachado 4 sem</th><th>U/bolsa sugerido</th><th class="l">Clave Producción sugerida</th></tr></thead><tbody>
        ${ver.map((x) => `<tr><td><input type="checkbox" data-nuevo="${esc(x.cod)}" ${ui.marcados.has(x.cod) ? 'checked' : ''} aria-label="Agregar ${esc(x.cod)}"></td><td class="l"><b>${esc(x.cod)}</b></td><td class="l">${esc(x.desc)}</td><td>${n0(x.total)}</td><td>${uxbSugerido(x.cod)}</td><td class="l">${esc(claveSugerida(x.cod)) || '<span class="dim">—</span>'}</td></tr>`).join('') || '<tr><td colspan="6" class="dim">Nada nuevo.</td></tr>'}
        </tbody></table></div>`;
    }
    el.innerHTML = `${dl}
      <div class="card">
        <h3>Catálogo de productos</h3>
        <p class="sub">Los cambios se guardan al salir de cada casilla (o con el botón <b>Guardar</b> de la fila) y llegan a los demás equipos con la nube. <b>U/bolsa</b>: unidades por bolsa · <b>Bolsas/parrilla</b> · <b>Clave Producción</b>: el producto al que le suma (vacía = se captura pero no entra al cálculo) · <b>Equivale a</b>: cuántas bolsas de esa clave vale una bolsa de este producto (ej. 12DCN → 6CG2N = 2: 2 bolsas pedidas cuentan 4 en Producción). Vacío = U/bolsa del producto ÷ U/bolsa de la clave, o 1.</p>
        <div class="fila" style="margin-bottom:10px">
          <input type="search" id="proBusca" placeholder="Buscar código, descripción o clave…" value="${esc(ui.busca)}" style="min-width:260px">
          <button class="btn" id="proNuevo">+ Agregar producto</button>
          <span class="dim">${n0(D.presentaciones().length)} productos</span>
        </div>
        <div class="tablabox" style="max-height:520px"><table><thead><tr><th class="l">Código</th><th class="l">Descripción</th><th>U/bolsa</th><th>Bolsas/parrilla</th><th class="l">Clave Producción</th><th title="Bolsas de la clave de Producción por cada bolsa de este producto">Equivale a</th><th>Activo</th><th></th></tr></thead><tbody>${filas || '<tr><td colspan="8" class="dim">Sin resultados.</td></tr>'}</tbody></table></div>
      </div>
      <div class="card"><h3>En los crudos y no en el catálogo</h3>${bloqueN}</div>`;

    $('#proBusca').oninput = (e) => { ui.busca = e.target.value; clearTimeout(pintar.t); pintar.t = setTimeout(() => { pintar(true); const i = $('#proBusca'); i.focus(); i.setSelectionRange(i.value.length, i.value.length); }, 250); };
    $('#proNuevo').onclick = () => {
      const cod = (prompt('Código del producto (como lo pide el cliente o como sale en el sistema, ej. 12DCN):') || '').trim();
      if (!cod) return;
      if (D.presentacionDe(cod)) { toast('Ese código ya está en el catálogo'); ui.busca = cod; pintar(true); return; }
      const pr = D.estado.col.catalogo.promedios;
      D.guardarPres({ cod, desc: (pr && pr.desc && pr.desc[cod]) || '', uxb: uxbSugerido(cod), bxp: 0, clave: claveSugerida(cod) });
      ui.busca = cod; ui.nuevo = cod; toast('Producto creado: completa sus datos y presiona Guardar'); pintar(true);
      const d = el.querySelector(`[data-pp="${CSS.escape(cod)}"][data-k="desc"]`); if (d) d.focus();
    };
    /* Botón de la fila: muestra «✓ Guardado» un momento, sin mover la tabla. */
    const marcar = (cod) => {
      (ui.ok = ui.ok || {})[cod] = Date.now();
      const b = el.querySelector(`[data-guardar="${CSS.escape(cod)}"]`); if (!b) return;
      b.textContent = '✓ Guardado'; clearTimeout(b._t); b._t = setTimeout(() => { b.textContent = 'Guardar'; }, 1800);
    };
    const valor = (inp) => { const k = inp.dataset.k, v = inp.type === 'checkbox' ? inp.checked : inp.value.trim(); return [k, k === 'uxb' || k === 'bxp' ? Number(v) || 0 : v]; };
    el.querySelectorAll('[data-pp]').forEach((inp) => inp.addEventListener('change', () => {
      const [k, v] = valor(inp);
      D.guardarPres({ cod: inp.dataset.pp, [k]: v });
      if (k === 'eq' || k === 'clave') { pintar(true); marcar(inp.dataset.pp); } else marcar(inp.dataset.pp);
    }));
    /* mousedown evita que la casilla pierda el foco antes (su «change» repintaría la tabla y el clic se perdería). */
    el.querySelectorAll('[data-guardar]').forEach((b) => { b.onmousedown = (e) => { e.preventDefault(); guardarFila(b); }; b.onclick = (e) => { if (e.detail === 0) guardarFila(b); }; });
    function guardarFila(b) {
      const cod = b.dataset.guardar, reg = { cod };
      el.querySelectorAll(`[data-pp="${CSS.escape(cod)}"]`).forEach((inp) => { const [k, v] = valor(inp); reg[k] = v; });
      D.guardarPres(reg);
      toast(`Producto ${cod} guardado`);
      if (ui.nuevo === cod) { ui.nuevo = null; }
      pintar(true); marcar(cod);
    }
    if (N) {
      $('#proVar').onchange = (e) => { ui.variantes = e.target.checked; pintar(true); };
      $('#proTodos').onclick = () => { N.filter((x) => ui.variantes || !x.variante).forEach((x) => ui.marcados.add(x.cod)); pintar(true); };
      el.querySelectorAll('[data-nuevo]').forEach((c) => c.onchange = () => { if (c.checked) ui.marcados.add(c.dataset.nuevo); else ui.marcados.delete(c.dataset.nuevo); const b2 = $('#proAgregar'); b2.disabled = !ui.marcados.size; b2.textContent = `Agregar ${ui.marcados.size || ''} marcados`; });
      $('#proAgregar').onclick = () => {
        const porCod = new Map(N.map((x) => [x.cod, x]));
        let n = 0;
        ui.marcados.forEach((cod) => { const x = porCod.get(cod); if (!x) return; D.guardarPres({ cod, desc: x.desc, uxb: uxbSugerido(cod), bxp: 0, clave: claveSugerida(cod) }); n++; });
        ui.marcados.clear();
        toast(`${n} productos agregados. Revisa U/bolsa y bolsas por parrilla.`);
        pintar(true);
      };
    }
  }

  raiz.Productos = { pintar };
})(window);
