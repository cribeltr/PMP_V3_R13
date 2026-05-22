# VERIFY_R14 — Verificación con fixtures (Etapa 3)

- **Artefacto verificado**: `dist/PMP_V3_R14.html` (con B-14, B-15, B-16 aplicados).
- **Entorno**: Node 22 + `jsdom` + `xlsx` + `jszip`. Harness: `test/smoke_R14.js` (reproducible con `node test/smoke_R14.js`).
- **Método**: se carga el HTML en jsdom (`runScripts:'dangerously'`, `url:http://localhost/`), corre `boot()`, y se opera vía `window.__pmp` y los fixtures reales.
- **Resultado**: **13 / 13 PASS · 0 FAIL · 0 N/A.**

| Test | Resultado | Evidencia |
|---|---|---|
| **T1** Round-trip JSON | ✅ PASS | `aplicarPayloadBackup(respaldo real)` → `STATE.equipos.length === 966`. Round-trip estable: las 10 slices de datos (`equipos`, `pendientes`, `asignaciones`, `contactos`, `tecnicosOficiales`, `diffIgnorados`, `cambios`, `exportaciones`, `alertasEstado`, `conciliaciones`) son idénticas tras aplicar→construir→aplicar→construir. Sin errores de boot. (Sólo difieren `exportedAt` y `appVersion`, por diseño.) |
| **T2** Empty state · 10 vistas | ✅ PASS | Con `fixture_respaldo_vacio.json` y modo experto ON, las 6 vistas core + 4 avanzadas (`dash, inv, pmp, entregas, reportes, config, ciclos, tareas, agenda, actividad`) renderizan su empty state sin crash ni error en el bus. |
| **T3** Importación maestro (fixture vacío) | ✅ PASS | `importMaestroFile(Programacio_nMP_2026.xlsm)` → **966 equipos** importados desde `PMP_2026`; **603 registros SI** importados desde `Registro_MP-2026` (≥500 ✔, B-13 activo). Equipo `2-121185`: historial con SI en febrero, `ejecutor:"(sin asignar)"`, `importadoDelMaestro:true` ✔. **Nota**: el prompt estimaba 994 equipos; el conteo real de R13 es **966** (la hoja `PMP_2026` tiene 966 filas de equipo con nombre/serie/inventario; las filas en blanco/sin identificador se descartan). 966 coincide con los 966 equipos únicos del respaldo real — comportamiento consistente, no es un bug. |
| **T4** Reimportación maestro (idempotencia B-13) | ✅ PASS | Importar el maestro 2 veces: total de historial estable en **603 → 603**. No se duplican registros. |
| **T5** Maestro sobre respaldo real | ✅ PASS | Restaurar respaldo (966) + importar maestro → `STATE.equipos.length` se mantiene en **966** (no se duplican equipos, B-08). Equipo `2-121185` queda con historial. |
| **T6** Asignación mensual completa ejecutores | ✅ PASS | Tras T3, se importa una asignación de febrero 2026 con responsable "Daniel Díaz Neira" para `2-121185`. El SI de febrero de ese equipo pasa de `"(sin asignar)"` a **"Daniel Díaz Neira"** (`completarEjecutoresImportados`). |
| **T7** clearAll | ✅ PASS | Tras el reseteo del handler de Configuración, las **11/11** slices del STATE quedan vacías (B-10). |
| **T8** AUTOBACKUP | ✅ PASS | Tras 5 autobackups consecutivos, `listarAutobackups().length === 3` (`AUTOBACKUP_MAX`, B-11). |
| **T9** MP en mes sin programación (RF-8.2) | ✅ PASS | Registrar MP=SI en un mes sin marca en la grilla: aparece el banner amarillo "Sin programación" y, al intentar guardar sin confirmar, el guardado se bloquea con el error "Confirmá la fecha…" — el historial del equipo queda vacío. |
| **T10** Vincular después (B-12) | ✅ PASS | Registrar MP=C3 → modal de vinculación → "Vincular después" crea un pendiente formal `tipo:'vincular-mp'` con `meta.mpId` en `STATE.pendientes` (0 → 1). |
| **T11** Modo experto | ✅ PASS | `navItemsVisibles()` devuelve 10 ítems con modo experto ON y 6 con OFF. La preferencia persiste en `localStorage['pmp.v3.modoExperto']` (`'1'`/`'0'`). |
| **T12** Exportes Excel | ✅ PASS | `exportReporteGeneral`, `exportMPPendientes`, `exportReporteAnual`, `exportReporteActividad` generan 4 workbooks con hojas, sin crash. **B-14 verificado**: la hoja "Eventos ciclo" del reporte de actividad NO contiene `[object Object]`. **B-15 verificado**: la hoja "Exportaciones" trae el conteo de equipos (42 en el registro de prueba). |
| **T13** Bloqueo "Fuera de servicio" en estadoFinal (RF-1) | ✅ PASS | El selector de estado final de MP=SI ofrece sólo `['', 'Operativo', 'NoOperativo']` — "Fuera de servicio" no está. |

## GATE 2 — verificación de sintaxis y carga

- `node --check` sobre los 2 bloques `<script>` inline extraídos de `dist/PMP_V3_R14.html`: **OK**.
- Carga headless del HTML con el fixture vacío (T2): boot sin errores en consola; las 10 vistas renderizan limpio.

## GATE 3 — resultado

**T1–T13 en PASS.** Gate verde. No fue necesario volver a Etapa 2.

## Notas y limitaciones de la verificación

- Las pruebas corren en jsdom (DOM headless), no en Chrome/Firefox reales. jsdom ejecuta el mismo JavaScript; las diferencias quedan en APIs de presentación (impresión, descarga de archivos), que se *stubbearon* en el harness. Se recomienda al usuario abrir `dist/PMP_V3_R14.html` una vez en su navegador antes de producción.
- T3: el conteo real de equipos del maestro es **966**, no 994. Es el comportamiento de R13 (no cambió en R14); se documenta la discrepancia con la estimación del prompt.
- T7: el botón "Borrar todos los datos" abre `confirmarConPalabra` (modal con escritura). El harness ejercita el reseteo de las 11 slices que ese handler ejecuta (equivalente funcional de `clearAll`/B-10), sin simular el tipeo del modal.
