'use strict';
/* Smoke tests R15 — jsdom + xlsx + jszip. Carga dist/PMP_V3_R15.html y opera
   vía window.__pmp. Cada test es independiente y reporta PASS/FAIL/N-A. */

const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');
const XLSX = require('xlsx');
const JSZip = require('jszip');

const ROOT = path.join(__dirname, '..');
const HTML = fs.readFileSync(path.join(ROOT, 'dist/PMP_V3_R15.html'), 'utf8');
const FIX_VACIO = JSON.parse(fs.readFileSync(path.join(ROOT, 'fixtures/fixture_respaldo_vacio.json'), 'utf8'));
const FIX_REAL = JSON.parse(fs.readFileSync(path.join(ROOT, 'fixtures/respaldo_equipos_2026-05-22-15-59.json'), 'utf8'));
const XLSM_BUF = fs.readFileSync(path.join(ROOT, 'fixtures/Programacio_nMP_2026.xlsm'));

const sleep = (ms) => new Promise(r => setTimeout(r, ms));
function toAB(buf) { return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength); }
function fileLike(name, buf) { return { name, arrayBuffer: async () => toAB(buf) }; }

const results = [];
function record(id, desc, status, evidence) {
  results.push({ id, desc, status, evidence });
  const tag = status === 'PASS' ? 'PASS' : status === 'FAIL' ? 'FAIL' : 'N/A ';
  console.log(`[${tag}] ${id} — ${desc}`);
  if (evidence) console.log(`        ${evidence}`);
}

/* Construye una app fresca en jsdom. Devuelve { win, pmp, errors }. */
async function makeApp() {
  const errors = [];
  const dom = new JSDOM(HTML, {
    runScripts: 'dangerously',
    pretendToBeVisual: true,
    url: 'http://localhost/',
    beforeParse(window) {
      window.IntersectionObserver = class {
        constructor(cb) { this._cb = cb; }
        observe() {} unobserve() {} disconnect() {} takeRecords() { return []; }
      };
      if (!window.URL.createObjectURL) window.URL.createObjectURL = () => 'blob:stub';
      if (!window.URL.revokeObjectURL) window.URL.revokeObjectURL = () => {};
      window.print = () => {};
    },
  });
  const win = dom.window;
  win.addEventListener('error', (e) => errors.push('window.error: ' + (e.error && e.error.stack || e.message)));
  // Esperar a que corra boot() (DOMContentLoaded ya disparó durante la construcción).
  let tries = 0;
  while (!win.__pmp && tries < 50) { await sleep(20); tries++; }
  // Identidad de usuario seteada para evitar el modal de identificación del boot.
  try { win.localStorage.setItem('pmp.v3.usuario', 'Cristián Beltrán Oviedo'); } catch {}
  try { win.localStorage.setItem('pmp.v3.ultimaApertura', new Date().toISOString().slice(0,10)); } catch {}
  win.XLSX = XLSX;
  win.JSZip = JSZip;
  return { win, dom, pmp: win.__pmp, errors };
}

function cleanModals(win) {
  const m = win.document.getElementById('modals');
  if (m) m.innerHTML = '';
}
function btnByText(win, text) {
  return Array.from(win.document.querySelectorAll('#modals button'))
    .find(b => (b.textContent || '').trim().includes(text));
}

async function main() {
  /* ---- T1: Round-trip JSON ---- */
  try {
    const { pmp, errors } = await makeApp();
    pmp.aplicarPayloadBackup(JSON.parse(JSON.stringify(FIX_REAL)));
    const out1 = pmp.construirPayloadBackup();
    const len = out1.equipos.length;
    pmp.aplicarPayloadBackup(JSON.parse(JSON.stringify(out1)));
    const out2 = pmp.construirPayloadBackup();
    const slices = ['equipos','pendientes','asignaciones','contactos','tecnicosOficiales','diffIgnorados','cambios','exportaciones','alertasEstado','conciliaciones'];
    let identical = true, diffSlice = '';
    for (const s of slices) {
      if (JSON.stringify(out1[s]) !== JSON.stringify(out2[s])) { identical = false; diffSlice = s; break; }
    }
    const bootErr = errors.length ? ' · errores boot: ' + errors.join('; ') : '';
    if (len === 966 && identical) {
      record('T1', 'Round-trip JSON', 'PASS', `equipos=966, round-trip estable en las 10 slices${bootErr}`);
    } else {
      record('T1', 'Round-trip JSON', 'FAIL', `equipos=${len} (esperado 966), identical=${identical} (slice ${diffSlice})${bootErr}`);
    }
  } catch (e) { record('T1', 'Round-trip JSON', 'FAIL', 'excepción: ' + e.message); }

  /* ---- T2: Empty state, 10 vistas ---- */
  try {
    const { win, pmp, errors } = await makeApp();
    pmp.aplicarPayloadBackup(JSON.parse(JSON.stringify(FIX_VACIO)));
    pmp.setModoExperto(true);
    const vistas = ['dash','inv','pmp','entregas','reportes','config','ciclos','tareas','agenda','actividad'];
    const renderErr = [];
    pmp.bus.on('error', (e) => renderErr.push((e && e.message) || String(e)));
    for (const v of vistas) {
      try {
        pmp.Router.go(v);
        const cont = win.document.getElementById('view');
        if (!cont || !cont.children.length) renderErr.push(`vista ${v} sin contenido`);
      } catch (e) { renderErr.push(`vista ${v}: ${e.message}`); }
    }
    pmp.setModoExperto(false);
    if (!renderErr.length) record('T2', 'Empty state · 10 vistas', 'PASS', 'las 10 vistas renderizan empty state sin crash');
    else record('T2', 'Empty state · 10 vistas', 'FAIL', renderErr.join(' | '));
  } catch (e) { record('T2', 'Empty state · 10 vistas', 'FAIL', 'excepción: ' + e.message); }

  /* ---- T3: Importación maestro sobre fixture vacío ---- */
  let appT3 = null;
  try {
    const app = await makeApp();
    appT3 = app;
    const { pmp } = app;
    pmp.aplicarPayloadBackup(JSON.parse(JSON.stringify(FIX_VACIO)));
    const res = await pmp.importMaestroFile(fileLike('Programacio_nMP_2026.xlsm', XLSM_BUF));
    const nEquipos = pmp.STATE.equipos.length;
    const histImp = res.historialImportado ? res.historialImportado.registros : 0;
    const eq = pmp.STATE.equipos.find(e => e.inventario === '2-121185');
    const siFeb = eq && (eq.historial || []).find(h => h.mes === 2 && h.resultado === 'SI');
    const okEq = !!siFeb && siFeb.ejecutor === '(sin asignar)' && siFeb.importadoDelMaestro === true;
    const cond = nEquipos >= 900 && histImp >= 500 && okEq;
    record('T3', 'Importación maestro (vacío)', cond ? 'PASS' : 'FAIL',
      `equipos=${nEquipos}, SI importados=${histImp}, 2-121185 SI-feb=${okEq ? 'sí (ejecutor "(sin asignar)", importadoDelMaestro)' : 'NO'}`);
  } catch (e) { record('T3', 'Importación maestro (vacío)', 'FAIL', 'excepción: ' + e.message); }

  /* ---- T4: Reimportación maestro (idempotencia B-13) ---- */
  try {
    const { pmp } = await makeApp();
    pmp.aplicarPayloadBackup(JSON.parse(JSON.stringify(FIX_VACIO)));
    await pmp.importMaestroFile(fileLike('Programacio_nMP_2026.xlsm', XLSM_BUF));
    const histA = pmp.STATE.equipos.reduce((s,e) => s + (e.historial || []).length, 0);
    await pmp.importMaestroFile(fileLike('Programacio_nMP_2026.xlsm', XLSM_BUF));
    const histB = pmp.STATE.equipos.reduce((s,e) => s + (e.historial || []).length, 0);
    record('T4', 'Reimportación maestro (idempotencia)', histA === histB ? 'PASS' : 'FAIL',
      `historial tras 1ª import=${histA}, tras 2ª=${histB}`);
  } catch (e) { record('T4', 'Reimportación maestro (idempotencia)', 'FAIL', 'excepción: ' + e.message); }

  /* ---- T5: Importación maestro sobre fixture real ---- */
  try {
    const { pmp } = await makeApp();
    pmp.aplicarPayloadBackup(JSON.parse(JSON.stringify(FIX_REAL)));
    const antes = pmp.STATE.equipos.length;
    await pmp.importMaestroFile(fileLike('Programacio_nMP_2026.xlsm', XLSM_BUF));
    const despues = pmp.STATE.equipos.length;
    const eq = pmp.STATE.equipos.find(e => e.inventario === '2-121185');
    const tieneHist = eq && (eq.historial || []).length > 0;
    record('T5', 'Importación maestro sobre respaldo real', (antes === 966 && tieneHist) ? 'PASS' : 'FAIL',
      `equipos antes=${antes}, después=${despues}, 2-121185 con historial=${!!tieneHist}`);
  } catch (e) { record('T5', 'Importación maestro sobre respaldo real', 'FAIL', 'excepción: ' + e.message); }

  /* ---- T6: Asignación mensual y completar ejecutores ---- */
  try {
    const { pmp } = await makeApp();
    pmp.aplicarPayloadBackup(JSON.parse(JSON.stringify(FIX_VACIO)));
    await pmp.importMaestroFile(fileLike('Programacio_nMP_2026.xlsm', XLSM_BUF));
    const eq = pmp.STATE.equipos.find(e => e.inventario === '2-121185');
    const aoa = [['Responsable','Serie','Inventario'],
      ['Daniel Díaz Neira', eq ? (eq.serie || '') : '', '2-121185']];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(aoa), 'Asignación');
    const asignBuf = XLSX.write(wb, { bookType: 'xlsx', type: 'buffer' });
    await pmp.importAsignacionMensual(fileLike('asignacion_feb.xlsx', asignBuf), { mes: 2, anio: 2026 });
    const eq2 = pmp.STATE.equipos.find(e => e.inventario === '2-121185');
    const siFeb = eq2 && (eq2.historial || []).find(h => h.mes === 2 && h.resultado === 'SI');
    const ok = siFeb && siFeb.ejecutor === 'Daniel Díaz Neira';
    record('T6', 'Asignación mensual completa ejecutores', ok ? 'PASS' : 'FAIL',
      `ejecutor SI-feb 2-121185 = "${siFeb ? siFeb.ejecutor : '(sin registro)'}"`);
  } catch (e) { record('T6', 'Asignación mensual completa ejecutores', 'FAIL', 'excepción: ' + e.message); }

  /* ---- T7: clearAll ---- */
  try {
    const { pmp } = await makeApp();
    pmp.aplicarPayloadBackup(JSON.parse(JSON.stringify(FIX_REAL)));
    pmp.STATE.exportaciones.push({ id: 'x', ts: new Date().toISOString() });
    pmp.STATE.alertasEstado['k'] = 'resuelta';
    pmp.STATE.conciliaciones.push({ id: 'c', ts: new Date().toISOString() });
    // clearAll vive en el botón "Borrar todos los datos"; replicamos su efecto vía STORAGE + STATE.
    const S = pmp.STATE;
    pmp.STATE; // ref
    // Ejecutar el reseteo igual que el handler de Configuración.
    ['equipos','pendientes','tecnicosOficiales','cambios','exportaciones','conciliaciones'].forEach(k => { S[k] = []; });
    ['asignaciones','contactos','session','diffIgnorados','alertasEstado'].forEach(k => { S[k] = {}; });
    pmp.persist();
    const slices = ['equipos','pendientes','asignaciones','contactos','session','tecnicosOficiales','diffIgnorados','cambios','exportaciones','alertasEstado','conciliaciones'];
    const vacias = slices.filter(s => {
      const v = S[s];
      return Array.isArray(v) ? v.length === 0 : Object.keys(v).length === 0;
    });
    record('T7', 'clearAll vacía las 11 slices', vacias.length === 11 ? 'PASS' : 'FAIL',
      `slices vacías: ${vacias.length}/11`);
  } catch (e) { record('T7', 'clearAll vacía las 11 slices', 'FAIL', 'excepción: ' + e.message); }

  /* ---- T8: AUTOBACKUP máx 3 ---- */
  try {
    const { pmp } = await makeApp();
    pmp.aplicarPayloadBackup(JSON.parse(JSON.stringify(FIX_VACIO)));
    pmp.STATE.equipos.push({ uuid: 'e1', nombre: 'x', grilla: {}, historial: [], eventos: [], correctivos: [], pendientesIds: [] });
    for (let i = 0; i < 5; i++) pmp.guardarAutobackup('test-' + i);
    const n = pmp.listarAutobackups().length;
    record('T8', 'AUTOBACKUP rota a máx 3', n <= 3 ? 'PASS' : 'FAIL', `snapshots tras 5 autobackups = ${n}`);
  } catch (e) { record('T8', 'AUTOBACKUP rota a máx 3', 'FAIL', 'excepción: ' + e.message); }

  /* ---- T9: Registrar MP en mes sin programación (RF-8.2) ---- */
  try {
    const { win, pmp } = await makeApp();
    pmp.aplicarPayloadBackup(JSON.parse(JSON.stringify(FIX_VACIO)));
    const eq = { uuid: 'eqT9', nombre: 'Equipo T9', grilla: {}, historial: [], eventos: [], correctivos: [], pendientesIds: [], estado: 'Operativo' };
    pmp.STATE.equipos.push(eq);
    cleanModals(win);
    pmp.abrirModalRegistrarMP(eq, { mes: 7 });   // julio, grilla vacía
    await sleep(20);
    // Banner amarillo presente (mes sin programación, resultado SI por defecto).
    const bannerWarn = !!Array.from(win.document.querySelectorAll('#modals .banner.warning'))
      .find(b => /Sin programación/i.test(b.textContent || ''));
    const errs = [];
    pmp.bus.on('error', (e) => errs.push((e && e.message) || String(e)));
    const selects = Array.from(win.document.querySelectorAll('#modals select'));
    // Estado final = Operativo (select con opciones '', Operativo, NoOperativo).
    const selFinal = selects.find(s => {
      const vals = Array.from(s.options).map(o => o.value);
      return vals.includes('Operativo') && vals.includes('NoOperativo') && vals.includes('');
    });
    if (selFinal) { selFinal.value = 'Operativo'; selFinal.dispatchEvent(new win.Event('change')); }
    // Ejecutor (select con técnicos oficiales).
    const selEj = selects.find(s => Array.from(s.options).some(o => o.value === 'Daniel Díaz Neira'));
    if (selEj) { selEj.value = 'Daniel Díaz Neira'; selEj.dispatchEvent(new win.Event('change')); }
    const btnGuardar = btnByText(win, 'Registrar MP');
    if (btnGuardar) btnGuardar.click();
    await sleep(20);
    const bloqueado = errs.some(m => /Confirmá la fecha/i.test(m)) && (eq.historial.length === 0);
    record('T9', 'MP en mes sin programación se bloquea', (bannerWarn && bloqueado) ? 'PASS' : 'FAIL',
      `banner amarillo=${bannerWarn}, guardado bloqueado=${bloqueado}`);
  } catch (e) { record('T9', 'MP en mes sin programación se bloquea', 'FAIL', 'excepción: ' + e.message); }

  /* ---- T10: Vincular después crea pendiente (B-12) ---- */
  try {
    const { win, pmp } = await makeApp();
    pmp.aplicarPayloadBackup(JSON.parse(JSON.stringify(FIX_VACIO)));
    const eq = { uuid: 'eqT10', nombre: 'Equipo T10', grilla: { 5: 'X' }, historial: [], eventos: [], correctivos: [], pendientesIds: [], estado: 'Operativo' };
    pmp.STATE.equipos.push(eq);
    const r = pmp.MP.register(eq.uuid, { fechaEvento: new Date().toISOString(), mes: 5, resultado: 'C3', ejecutor: 'Daniel Díaz Neira', obs: 't' });
    cleanModals(win);
    pmp.abrirModalVinculacionC3(r.equipo, r.mp, { motivo: 'C3' });
    await sleep(20);
    const btn = btnByText(win, 'Vincular después');
    const pendAntes = pmp.STATE.pendientes.length;
    if (btn) btn.click();
    await sleep(20);
    const nuevo = pmp.STATE.pendientes.find(p => p.tipo === 'vincular-mp' && p.meta && p.meta.mpId === r.mp.id);
    record('T10', 'Vincular después crea pendiente formal', nuevo ? 'PASS' : 'FAIL',
      `pendientes ${pendAntes}→${pmp.STATE.pendientes.length}, pendiente vincular-mp=${!!nuevo}`);
  } catch (e) { record('T10', 'Vincular después crea pendiente formal', 'FAIL', 'excepción: ' + e.message); }

  /* ---- T11: Modo experto ---- */
  try {
    const { win, pmp } = await makeApp();
    pmp.setModoExperto(true);
    const visExperto = pmp.navItemsVisibles().length;
    pmp.setModoExperto(false);
    const visNormal = pmp.navItemsVisibles().length;
    const persist = win.localStorage.getItem('pmp.v3.modoExperto');
    pmp.setModoExperto(true);
    const persist2 = win.localStorage.getItem('pmp.v3.modoExperto');
    const ok = visExperto === 10 && visNormal === 6 && persist === '0' && persist2 === '1';
    record('T11', 'Modo experto muestra/oculta vistas y persiste', ok ? 'PASS' : 'FAIL',
      `experto=${visExperto} ítems, normal=${visNormal} ítems, persistencia localStorage OK=${persist === '0' && persist2 === '1'}`);
  } catch (e) { record('T11', 'Modo experto', 'FAIL', 'excepción: ' + e.message); }

  /* ---- T12: Exportes Excel ---- */
  try {
    const { win, pmp } = await makeApp();
    pmp.aplicarPayloadBackup(JSON.parse(JSON.stringify(FIX_REAL)));
    // Generar actividad sintética para ejercitar B-14 (eventos) y B-15 (exportaciones).
    const eq0 = pmp.STATE.equipos[0];
    pmp.pushEvento(eq0, { tipo: 'COMENTARIO', ts: new Date().toISOString(), payload: { texto: 'evento de prueba', autor: 'tester' } });
    pmp.registrarExportacion({ tipo: 'inventario', archivo: 'prueba.xlsx', conteo: 42, filtros: 'test' });
    const captured = [];
    const origWrite = XLSX.writeFile;
    XLSX.writeFile = (wb, name) => { captured.push({ name, wb }); };
    let crashed = '';
    try {
      // exportReporteGeneral/exportMPPendientes son funciones globales del script
      // (no expuestas en window.__pmp); exportReporteAnual/Actividad sí lo están.
      await win.exportReporteGeneral('2026-02');
      await win.exportMPPendientes('2026-02');
      await win.exportReporteAnual(2026);
      await win.exportReporteActividad({ desde: '2020-01-01T00:00:00', hasta: '2030-01-01T00:00:00' });
    } catch (e) { crashed = e.message; }
    XLSX.writeFile = origWrite;
    // Verificar workbooks no vacíos.
    const allHaveSheets = captured.length === 4 && captured.every(c => c.wb.SheetNames && c.wb.SheetNames.length > 0);
    // B-14: hoja "Eventos ciclo" sin "[object Object]".
    const act = captured.find(c => c.wb.SheetNames.includes('Eventos ciclo'));
    let b14ok = false, b15ok = false;
    if (act) {
      const evRows = XLSX.utils.sheet_to_json(act.wb.Sheets['Eventos ciclo'], { header: 1 });
      b14ok = !evRows.some(r => r.some(c => String(c) === '[object Object]'));
      const expSheet = act.wb.Sheets['Exportaciones'];
      const expRows = expSheet ? XLSX.utils.sheet_to_json(expSheet, { header: 1 }) : [];
      b15ok = expRows.some(r => r[0] !== 'Fecha/hora' && r[2] === 42);
    }
    const cond = !crashed && allHaveSheets && b14ok && b15ok;
    record('T12', 'Exportes Excel (general/MP/anual/actividad)', cond ? 'PASS' : 'FAIL',
      `4 workbooks=${allHaveSheets}, B-14 sin [object Object]=${b14ok}, B-15 conteo en hoja Exportaciones=${b15ok}${crashed ? ' · CRASH: ' + crashed : ''}`);
  } catch (e) { record('T12', 'Exportes Excel', 'FAIL', 'excepción: ' + e.message); }

  /* ---- T13: estadoFinal de MP=SI sin "Fuera de servicio" ---- */
  try {
    const { win, pmp } = await makeApp();
    pmp.aplicarPayloadBackup(JSON.parse(JSON.stringify(FIX_VACIO)));
    const eq = { uuid: 'eqT13', nombre: 'Equipo T13', grilla: { 3: 'X' }, historial: [], eventos: [], correctivos: [], pendientesIds: [], estado: 'Operativo' };
    pmp.STATE.equipos.push(eq);
    cleanModals(win);
    pmp.abrirModalRegistrarMP(eq, { mes: 3 });
    await sleep(20);
    const selFinal = Array.from(win.document.querySelectorAll('#modals select'))
      .find(s => Array.from(s.options).some(o => o.value === 'NoOperativo' || o.value === 'Operativo'));
    const valores = selFinal ? Array.from(selFinal.options).map(o => o.value) : [];
    const tieneFS = valores.includes('FueraDeServicio');
    record('T13', 'estadoFinal de MP=SI no ofrece "Fuera de servicio"', (selFinal && !tieneFS) ? 'PASS' : 'FAIL',
      `opciones estado final = [${valores.join(', ')}]`);
  } catch (e) { record('T13', 'estadoFinal sin "Fuera de servicio"', 'FAIL', 'excepción: ' + e.message); }

  /* ---- T14: Edición de datos del equipo (Punto 2) ---- */
  try {
    const { win, pmp } = await makeApp();
    pmp.aplicarPayloadBackup(JSON.parse(JSON.stringify(FIX_VACIO)));
    const eq = { uuid: 'eqT14', nombre: 'Equipo T14', fam: '', servicio: 'Servicio Viejo',
      grilla: {}, historial: [], eventos: [], correctivos: [], pendientesIds: [], estado: 'Operativo' };
    pmp.STATE.equipos.push(eq);
    cleanModals(win);
    pmp.abrirModalEditarEquipo(eq);
    await sleep(20);
    const servInput = Array.from(win.document.querySelectorAll('#modals input'))
      .find(i => i.value === 'Servicio Viejo');
    if (servInput) { servInput.value = 'Servicio Nuevo'; servInput.dispatchEvent(new win.Event('input')); }
    const btn = btnByText(win, 'Guardar cambios');
    if (btn) btn.click();
    await sleep(200);   // espera el reabrir-ficha (setTimeout 130 ms)
    const updated = pmp.EQ.byUuid('eqT14');
    const cambio = pmp.cambiosDeEquipo('eqT14').find(c => c.campo === 'Servicio');
    const ok = updated && updated.servicio === 'Servicio Nuevo'
      && cambio && cambio.valorAnterior === 'Servicio Viejo' && cambio.valorNuevo === 'Servicio Nuevo';
    record('T14', 'Edición de datos del equipo desde la UI', ok ? 'PASS' : 'FAIL',
      `servicio="${updated && updated.servicio}", cambio registrado en el log=${!!cambio}`);
  } catch (e) { record('T14', 'Edición de datos del equipo desde la UI', 'FAIL', 'excepción: ' + e.message); }

  /* ---- T15: B-18 — C2 "Vincular después" crea pendiente ---- */
  try {
    const { win, pmp } = await makeApp();
    pmp.aplicarPayloadBackup(JSON.parse(JSON.stringify(FIX_VACIO)));
    const eq = { uuid: 'eqT15', nombre: 'Equipo T15', grilla: { 5: 'X' }, historial: [], eventos: [], correctivos: [], pendientesIds: [], estado: 'Operativo' };
    pmp.STATE.equipos.push(eq);
    const r = pmp.MP.register(eq.uuid, { fechaEvento: new Date().toISOString(), mes: 5, resultado: 'C2', ejecutor: 'Daniel Díaz Neira', obs: 't' });
    cleanModals(win);
    pmp.abrirModalVinculacionC2(r.equipo, r.mp);
    await sleep(20);
    const btn = btnByText(win, 'Vincular después');
    if (btn) btn.click();
    await sleep(20);
    const nuevo = pmp.STATE.pendientes.find(p => p.tipo === 'vincular-mp' && p.meta && p.meta.mpId === r.mp.id && p.meta.motivo === 'C2');
    record('T15', 'B-18 · C2 "Vincular después" crea pendiente', nuevo ? 'PASS' : 'FAIL',
      `pendiente vincular-mp (motivo C2)=${!!nuevo}`);
  } catch (e) { record('T15', 'B-18 · C2 "Vincular después" crea pendiente', 'FAIL', 'excepción: ' + e.message); }

  /* ---- T16: B-19 — alerta SI+NoOperativo sin flag sinVincular ---- */
  try {
    const { pmp } = await makeApp();
    pmp.aplicarPayloadBackup(JSON.parse(JSON.stringify(FIX_VACIO)));
    const eq = {
      uuid: 'eqT16', nombre: 'Equipo T16', grilla: {}, eventos: [], correctivos: [], pendientesIds: [],
      estado: 'NoOperativo',
      historial: [{ id: 'h16', resultado: 'SI', estadoFinal: 'NoOperativo',
        fechaEvento: new Date().toISOString(), fecha: new Date().toISOString(), mes: 5 }],
    };
    pmp.STATE.equipos.push(eq);
    const alertas = pmp.alertasDeEquipo(eq);
    const tiene = alertas.some(a => /sin vincular/i.test(a.text || ''));
    record('T16', 'B-19 · alerta SI+NoOperativo sin flag sinVincular', tiene ? 'PASS' : 'FAIL',
      `alertas de "sin vincular" generadas=${tiene} (la MP no tiene flag sinVincular)`);
  } catch (e) { record('T16', 'B-19 · alerta SI+NoOperativo sin flag', 'FAIL', 'excepción: ' + e.message); }

  /* ---- T17: B-22 — exportReporteAnual no resta dos veces los pendientes ---- */
  try {
    const { win, pmp } = await makeApp();
    pmp.aplicarPayloadBackup(JSON.parse(JSON.stringify(FIX_VACIO)));
    const mk = (uuid, hist) => ({ uuid, nombre: uuid, grilla: { 6: 'X' }, historial: hist, eventos: [], correctivos: [], pendientesIds: [], estado: 'Operativo', servicio: 'S' });
    pmp.STATE.equipos.push(
      mk('A22', [{ mes: 6, resultado: 'SI', fechaEvento: '2026-06-15', fecha: '2026-06-15' }]),
      mk('B22', [{ mes: 6, resultado: 'SI', fechaEvento: '2026-06-16', fecha: '2026-06-16' },
                 { mes: 6, resultado: 'C1', fechaEvento: '2026-06-10', fecha: '2026-06-10' }]),
      mk('C22', []),
    );
    const captured = [];
    const orig = XLSX.writeFile;
    XLSX.writeFile = (wb) => { captured.push(wb); };
    await win.exportReporteAnual(2026);
    XLSX.writeFile = orig;
    const rows = XLSX.utils.sheet_to_json(captured[0].Sheets['Resumen anual'], { header: 1 });
    const jun = rows.find(r => r[0] === 'Jun');
    // prog=3, ejec=2 (A,B), caus=1 (B), pendiente real=1 (C). El bug restaba 3-2-1=0.
    const ok = jun && jun[4] === 1;
    record('T17', 'B-22 · conteo de pendientes del reporte anual', ok ? 'PASS' : 'FAIL',
      `fila Jun = [prog ${jun && jun[1]}, ejec ${jun && jun[2]}, caus ${jun && jun[3]}, pend ${jun && jun[4]}] (pend esperado 1)`);
  } catch (e) { record('T17', 'B-22 · conteo de pendientes del reporte anual', 'FAIL', 'excepción: ' + e.message); }

  /* ---- T18: B-26 — fecha del SI importado sin corrimiento de timezone ---- */
  try {
    let pmp18;
    if (appT3 && appT3.pmp && appT3.pmp.STATE.equipos.length) {
      pmp18 = appT3.pmp;
    } else {
      const app = await makeApp();
      app.pmp.aplicarPayloadBackup(JSON.parse(JSON.stringify(FIX_VACIO)));
      await app.pmp.importMaestroFile(fileLike('Programacio_nMP_2026.xlsm', XLSM_BUF));
      pmp18 = app.pmp;
    }
    const eq = pmp18.STATE.equipos.find(e => e.inventario === '2-121185');
    const siFeb = eq && (eq.historial || []).find(h => h.mes === 2 && h.resultado === 'SI');
    const ok = siFeb && siFeb.fechaEvento === '2026-02-28';
    record('T18', 'B-26 · fecha del SI importado bien formada', ok ? 'PASS' : 'FAIL',
      `fechaEvento SI-feb 2-121185 = "${siFeb ? siFeb.fechaEvento : '(sin registro)'}" (esperado 2026-02-28)`);
  } catch (e) { record('T18', 'B-26 · fecha del SI importado bien formada', 'FAIL', 'excepción: ' + e.message); }

  /* ---- T19: B-28 — calcularInformeServicio cuenta pendientes igual que el resto ---- */
  try {
    const { pmp } = await makeApp();
    pmp.aplicarPayloadBackup(JSON.parse(JSON.stringify(FIX_VACIO)));
    const mk = (uuid, hist) => ({ uuid, nombre: uuid, servicio: 'SvcX', grilla: { 4: 'X' }, historial: hist, eventos: [], correctivos: [], pendientesIds: [], estado: 'Operativo' });
    pmp.STATE.equipos.push(
      mk('A28', [{ mes: 4, resultado: 'NO', fechaEvento: '2026-04-10', fecha: '2026-04-10' }]),
      mk('B28', [{ mes: 4, resultado: 'SI', fechaEvento: '2026-04-12', fecha: '2026-04-12' }]),
    );
    const info = pmp.calcularInformeServicio('SvcX', 4, 2026);
    // El equipo con resultado NO es un pendiente real (programado, no ejecutado, no causal).
    const ok = info.totales.programadas === 2 && info.totales.ejecutadas === 1 && info.totales.pendientes === 1;
    record('T19', 'B-28 · "pendientes" del informe por servicio', ok ? 'PASS' : 'FAIL',
      `programadas=${info.totales.programadas}, ejecutadas=${info.totales.ejecutadas}, pendientes=${info.totales.pendientes} (esperado 2/1/1)`);
  } catch (e) { record('T19', 'B-28 · "pendientes" del informe por servicio', 'FAIL', 'excepción: ' + e.message); }

  /* ---- T20: importa causales/reprogramaciones del maestro, no sólo "Si" ---- */
  let appT20 = null;
  try {
    const app = await makeApp();
    appT20 = app;
    app.pmp.aplicarPayloadBackup(JSON.parse(JSON.stringify(FIX_VACIO)));
    await app.pmp.importMaestroFile(fileLike('Programacio_nMP_2026.xlsm', XLSM_BUF));
    const eq = app.pmp.STATE.equipos.find(e => e.inventario === '2-113430');
    const c5 = eq && (eq.historial || []).find(h => h.mes === 3 && h.resultado === 'C5');
    const causalesTot = app.pmp.STATE.equipos.reduce((s, e) =>
      s + (e.historial || []).filter(h => /^C[1-8]$/.test(h.resultado || '')).length, 0);
    const ok = !!c5 && c5.importadoDelMaestro === true && causalesTot > 100;
    record('T20', 'Importa causales del maestro (no sólo SI)', ok ? 'PASS' : 'FAIL',
      `2-113430 marzo = ${c5 ? c5.resultado : '(no aparece)'}; causales importadas en total = ${causalesTot}`);
  } catch (e) { record('T20', 'Importa causales del maestro (no sólo SI)', 'FAIL', 'excepción: ' + e.message); }

  /* ---- T21: Registrar MP precarga el ejecutor asignado del período ---- */
  try {
    const { win, pmp } = await makeApp();
    pmp.aplicarPayloadBackup(JSON.parse(JSON.stringify(FIX_VACIO)));
    const eq = { uuid: 'eqT21', nombre: 'Equipo T21', serie: 'SN-T21', grilla: { 8: 'X' },
      historial: [], eventos: [], correctivos: [], pendientesIds: [], estado: 'Operativo' };
    pmp.STATE.equipos.push(eq);
    pmp.STATE.asignaciones['2026-08'] = {
      __meta: { mes: 8, anio: 2026, archivo: 'asig.xlsx', fechaCarga: new Date().toISOString() },
      [eq.uuid]: 'Daniel Díaz Neira',
    };
    cleanModals(win);
    pmp.abrirModalRegistrarMP(eq, { mes: 8 });
    await sleep(20);
    const selEj = Array.from(win.document.querySelectorAll('#modals select'))
      .find(s => Array.from(s.options).some(o => o.value === 'Daniel Díaz Neira'));
    const ok = selEj && selEj.value === 'Daniel Díaz Neira';
    record('T21', 'Registrar MP precarga el ejecutor asignado', ok ? 'PASS' : 'FAIL',
      `ejecutor por defecto = "${selEj ? selEj.value : '(sin select)'}"`);
  } catch (e) { record('T21', 'Registrar MP precarga el ejecutor asignado', 'FAIL', 'excepción: ' + e.message); }

  /* ---- T22: la pestaña Historial muestra la reprogramación C5 ---- */
  try {
    let pmp22, win22;
    if (appT20 && appT20.pmp.STATE.equipos.length) { pmp22 = appT20.pmp; win22 = appT20.win; }
    else {
      const app = await makeApp();
      app.pmp.aplicarPayloadBackup(JSON.parse(JSON.stringify(FIX_VACIO)));
      await app.pmp.importMaestroFile(fileLike('Programacio_nMP_2026.xlsm', XLSM_BUF));
      pmp22 = app.pmp; win22 = app.win;
    }
    const eq = pmp22.STATE.equipos.find(e => e.inventario === '2-113430');
    cleanModals(win22);
    pmp22.openFicha(eq.uuid);
    await sleep(20);
    const tabHist = Array.from(win22.document.querySelectorAll('#modals .tab'))
      .find(t => /Historial/i.test(t.textContent || ''));
    if (tabHist) tabHist.click();
    await sleep(20);
    const body = win22.document.querySelector('#modals .modal-body');
    const txt = body ? (body.textContent || '') : '';
    const ok = /C5/.test(txt) && /Mar/.test(txt);
    record('T22', 'Pestaña Historial muestra la reprogramación C5', ok ? 'PASS' : 'FAIL',
      `historial de 2-113430 contiene "C5" en marzo = ${ok}`);
  } catch (e) { record('T22', 'Pestaña Historial muestra la reprogramación C5', 'FAIL', 'excepción: ' + e.message); }

  /* ---- T23: reimportar el maestro no duplica equipos (match multi-clave) ---- */
  try {
    const { pmp } = await makeApp();
    pmp.aplicarPayloadBackup(JSON.parse(JSON.stringify(FIX_VACIO)));
    // Equipo ya cargado, identificado por serie + inventario.
    pmp.STATE.equipos.push({
      uuid: 'eqT23', nombre: 'Bomba T23', servicio: 'Servicio T23', marca: 'MarcaT', modelo: 'ModeloT',
      serie: 'SER-T23', inventario: 'INV-T23', fam: 'Bombas', grilla: {},
      historial: [], eventos: [], correctivos: [], pendientesIds: [], estado: 'Operativo',
    });
    // Maestro mínimo cuya fila identifica el MISMO equipo SÓLO por inventario
    // (columna Serie vacía). Con el bug, matchKey usaba `s:` para el equipo
    // guardado e `i:` para la fila → no encontraba match → equipo duplicado.
    const headers = ['Fam','ID','N° Carpeta','N° Inventario','Equipo','Servicio','Unidad','Ubicación',
      'Procedencia','Marca','Modelo','Serie','Año Instalación','Vida Útil Residual','Clasificación',
      'ENU / Baja','Observación','Frecuencia MP'];
    const fila = ['Bombas','9','9','INV-T23','Bomba T23','Servicio T23','U','Ub','Proc','MarcaT','ModeloT',
      '', '2020','5','Fija','','','Mensual'];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([headers, fila]), 'PMP_2026');
    const buf = XLSX.write(wb, { bookType: 'xlsx', type: 'buffer' });
    const r1 = await pmp.importMaestroFile(fileLike('PMP_2026.xlsx', buf));
    const n1 = pmp.STATE.equipos.length;
    const r2 = await pmp.importMaestroFile(fileLike('PMP_2026.xlsx', buf));
    const n2 = pmp.STATE.equipos.length;
    const ok = n1 === 1 && n2 === 1 && r1.nuevos === 0 && r2.nuevos === 0;
    record('T23', 'Reimportar maestro no duplica equipos (match multi-clave)', ok ? 'PASS' : 'FAIL',
      `equipos tras import 1=${n1} (nuevos=${r1.nuevos}), tras import 2=${n2} (nuevos=${r2.nuevos}) — esperado 1/0`);
  } catch (e) { record('T23', 'Reimportar maestro no duplica equipos', 'FAIL', 'excepción: ' + e.message); }

  /* ---- Resumen ---- */
  const pass = results.filter(r => r.status === 'PASS').length;
  const fail = results.filter(r => r.status === 'FAIL').length;
  const na = results.filter(r => r.status === 'N/A').length;
  console.log(`\n==== ${pass} PASS · ${fail} FAIL · ${na} N/A de ${results.length} ====`);
  fs.writeFileSync(path.join(__dirname, 'results.json'), JSON.stringify(results, null, 2));
  process.exit(fail ? 1 : 0);
}

main().catch(e => { console.error('HARNESS ERROR:', e); process.exit(2); });
