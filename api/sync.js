// Nube de Pedidos: guarda los pedidos y el catálogo en Vercel Blob.
//
// Cada clave de sincronización tiene su propio espacio (hash SHA-256 de la
// clave), igual que la Agenda: no hace falta configurar ninguna variable con
// la clave, basta con conectar un almacén Blob al proyecto.
//
// La mezcla es por registro: gana el que tenga el `_u` (hora de cambio) más
// nuevo. Así la laptop, la tablet y el celular pueden capturar a la vez.
//
// Para que el archivo vivo no crezca sin fin (la preventa son miles de líneas
// al año), los pedidos entregados o cancelados con fecha de hace más de
// DIAS_VIVOS días salen del archivo vivo y se guardan en un archivo por mes
// (archivo-AAAA-MM.json). GET ?archivo=AAAA-MM devuelve ese mes.
//
// Control Producción lee de aquí los pedidos (GET) desde su propio sitio, por
// eso el endpoint responde a cualquier origen: sin la clave no hay nada que ver.
import { put, list, del } from '@vercel/blob';
import { createHash } from 'node:crypto';

const COLS = ['pedidos', 'catalogo'];
const DIAS_VIVOS = 8;

function mezclar(a, b) {
  const out = {};
  for (const c of COLS) {
    out[c] = Object.assign({}, (a && a[c]) || {});
    const src = (b && b[c]) || {};
    for (const id of Object.keys(src)) {
      const r = src[id], cur = out[c][id];
      if (r && (!cur || (r._u || 0) > (cur._u || 0))) out[c][id] = r;
    }
  }
  return out;
}

const hoyGT = () => new Date(Date.now() - 6 * 3600e3).toISOString().slice(0, 10);
function restarDias(iso, n) {
  const d = new Date(iso + 'T12:00:00Z');
  d.setUTCDate(d.getUTCDate() - n);
  return d.toISOString().slice(0, 10);
}

/* Separa lo que ya no se mueve: cerrado y de hace más de DIAS_VIVOS días. */
function separarArchivo(col) {
  const corte = restarDias(hoyGT(), DIAS_VIVOS);
  const porMes = {};
  for (const [id, p] of Object.entries(col.pedidos || {})) {
    if (!p || !p.fecha || p.fecha >= corte) continue;
    if (!(p.estado === 'entregado' || p.estado === 'cancelado' || p.borrado)) continue;
    const mes = p.fecha.slice(0, 7);
    (porMes[mes] = porMes[mes] || {})[id] = p;
    delete col.pedidos[id];
  }
  return porMes;
}

async function leerJSON(url) {
  const r = await fetch(url, { cache: 'no-store' });
  return r.ok ? r.json() : null;
}

async function ultimo(prefix) {
  const { blobs } = await list({ prefix, limit: 1000 });
  blobs.sort((a, b) => new Date(b.uploadedAt) - new Date(a.uploadedAt));
  return blobs;
}

async function readBody(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  if (typeof req.body === 'string') return JSON.parse(req.body);
  const chunks = [];
  for await (const ch of req) chunks.push(ch);
  return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-Pedidos-Key');
  if (req.method === 'OPTIONS') return res.status(204).end();

  const key = String(req.headers['x-pedidos-key'] || '');
  if (key.length < 8) return res.status(401).json({ error: 'Clave inválida' });
  const ns = createHash('sha256').update('pedidos:' + key).digest('hex');
  const base = `pedidos/${ns}/`;
  try {
    const mes = String((req.query && req.query.archivo) || '');
    if (req.method === 'GET' && /^\d{4}-\d{2}$/.test(mes)) {
      const bs = await ultimo(`${base}archivo-${mes}`);
      return res.status(200).json({ data: bs[0] ? await leerJSON(bs[0].url) : null });
    }
    if (req.method === 'GET' && req.query && req.query.meses !== undefined) {
      const { blobs } = await list({ prefix: `${base}archivo-`, limit: 1000 });
      const meses = [...new Set(blobs.map((b) => (b.pathname.match(/archivo-(\d{4}-\d{2})/) || [])[1]).filter(Boolean))].sort();
      return res.status(200).json({ meses });
    }

    /* Documentos del Centro de Control guardados aparte, uno por nombre:
       - rend: tabla madre de rendimientos y capacidades (tema/rz-rend.js).
       - ventas-AAAA: historial de ventas por día y clave de bodega y despacho (tema/rz-ventas.js).
       - temporadas: pedidos y programación de producción de temporadas altas (tema/rz-temporadas.js).
       - clientes: maestro de clientes por cadena (tema/rz-clientes.js del Centro de Control).
       - enviado: lo despachado de las claves de temporada por día y cliente (tema/rz-enviado.js).
       - eventos: fechas especiales y sus factores de venta por código (tema/rz-eventos.js).
       - forecast: forecast guardado por mes y semana, y ajustes aprobados (tendencias/forecast.js).
       Gana el de `actualizado` más nuevo; el viejo responde 409 con lo que hay. */
    const doc = String((req.query && req.query.doc) || '');
    if (doc === 'rend' || doc === 'clientes' || doc === 'enviado' || doc === 'temporadas' || doc === 'eventos' || doc === 'forecast' || /^ventas-\d{4}$/.test(doc)) {
      const bs = await ultimo(`${base}${doc}-`);
      const cur = bs[0] ? await leerJSON(bs[0].url) : null;
      if (req.method === 'GET') return res.status(200).json({ data: cur });
      if (req.method === 'POST') {
        const body = await readBody(req);
        const t = body && (body.rend || body.doc);
        const valido = t && t.actualizado && (doc === 'rend' || doc === 'clientes' ? Array.isArray(t.filas) : doc === 'temporadas' ? Array.isArray(t.temporadas) : doc === 'eventos' ? Array.isArray(t.eventos) : doc === 'forecast' ? t.fotos && typeof t.fotos === 'object' : t.dias && typeof t.dias === 'object');
        if (!valido) return res.status(400).json({ error: 'Documento inválido' });
        if (cur && cur.actualizado && cur.actualizado > t.actualizado) return res.status(409).json({ data: cur });
        await put(`${base}${doc}.json`, JSON.stringify(t), { access: 'public', addRandomSuffix: true, contentType: 'application/json', cacheControlMaxAge: 60 });
        if (bs.length > 4) await del(bs.slice(4).map((b) => b.url));
        return res.status(200).json({ data: doc === 'ventas' || /^ventas-/.test(doc) ? { actualizado: t.actualizado } : t });
      }
    }

    const vivos = await ultimo(`${base}vivo`);
    const current = vivos[0] ? await leerJSON(vivos[0].url) : null;
    if (req.method === 'GET') return res.status(200).json({ data: current });

    if (req.method === 'POST') {
      const body = await readBody(req);
      if (!body || typeof body.col !== 'object') return res.status(400).json({ error: 'Datos inválidos' });
      const col = mezclar(current && current.col, body.col);
      const porMes = separarArchivo(col);
      for (const [m, recs] of Object.entries(porMes)) {
        const bs = await ultimo(`${base}archivo-${m}`);
        const prev = bs[0] ? await leerJSON(bs[0].url) : null;
        const junto = mezclar({ pedidos: (prev && prev.pedidos) || {} }, { pedidos: recs }).pedidos;
        await put(`${base}archivo-${m}.json`, JSON.stringify({ v: 1, mes: m, pedidos: junto }), {
          access: 'public', addRandomSuffix: true, contentType: 'application/json', cacheControlMaxAge: 60,
        });
        if (bs.length > 1) await del(bs.slice(1).map((b) => b.url));
      }
      const merged = { v: 1, col, savedAt: Date.now() };
      await put(`${base}vivo.json`, JSON.stringify(merged), {
        access: 'public', addRandomSuffix: true, contentType: 'application/json', cacheControlMaxAge: 60,
      });
      // Conserva las 5 versiones más recientes del archivo vivo como respaldo
      const viejas = vivos.slice(4).map((b) => b.url);
      if (viejas.length) await del(viejas);
      return res.status(200).json({ data: merged, archivados: Object.values(porMes).reduce((a, r) => a + Object.keys(r).length, 0) });
    }
    res.setHeader('Allow', 'GET, POST, OPTIONS');
    return res.status(405).json({ error: 'Método no permitido' });
  } catch (e) {
    console.error(e);
    const sinAlmacen = /token|store|BLOB/i.test(String(e && e.message));
    return res.status(sinAlmacen ? 503 : 500).json({
      error: sinAlmacen ? 'Falta conectar el almacén Blob al proyecto' : 'Error de almacenamiento',
      detalle: String((e && e.message) || e).slice(0, 200),
    });
  }
}
