/* Ayudas de pantalla compartidas. */
(function (raiz) {
  'use strict';
  const $ = (s) => document.querySelector(s);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const n0 = (v) => (Number(v) || 0).toLocaleString('es-GT', { maximumFractionDigits: 0 });
  const n2 = (v) => (Number(v) || 0).toLocaleString('es-GT', { maximumFractionDigits: 2 });
  const q = (v) => 'Q' + (Number(v) || 0).toLocaleString('es-GT', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const q0 = (v) => 'Q' + (Number(v) || 0).toLocaleString('es-GT', { maximumFractionDigits: 0 });
  const kpi = (t, v, c = '') => `<div class="kpi ${c}"><small>${esc(t)}</small><strong>${v}</strong></div>`;
  function toast(t) { const el = $('#toast'); el.textContent = t; el.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => el.classList.remove('on'), 3200); }
  const DIAS_C = ['DOM', 'LUN', 'MAR', 'MIÉ', 'JUE', 'VIE', 'SÁB'];
  /* Orden de la semana de trabajo: lunes primero. */
  const SEMANA = [1, 2, 3, 4, 5, 6, 0];
  const ESTADOS = {
    pendiente: ['pend', 'Recibido'], preparado: ['prep', 'Preparado'], hoy: ['hoy', 'Producir hoy'], vencido: ['venc', 'Vencido'],
    entregado: ['entr', 'Despachado'], cancelado: ['canc', 'Cancelado'],
  };
  raiz.UI = { $, esc, n0, n2, q, q0, kpi, toast, DIAS_C, SEMANA, ESTADOS };
})(window);
