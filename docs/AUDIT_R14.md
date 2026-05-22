# AUDIT_R14 — Auditoría dirigida PMP V3 (R13 → R14)

- **Archivo auditado**: `PMP_V3_R13.html` (`3.0.0-it3`, ~11.717 líneas, single-file).
- **Método**: lectura completa del bloque `<script>` (líneas 1141–11714), revisión del HTML estático y del CSS embebido, contraste contra los fixes declarados en el prompt.
- **Resultado global**: R13 es una base sólida tras 13 rondas de fixes. No se hallaron bugs **críticos** (crash en flujo normal / pérdida de datos en persistencia). Se hallaron **3 altos** (reportes Excel), **6 medios** y **6 bajos**.

---

## A. Hallazgos clasificados

### CRÍTICO

Ninguno. Los flujos calientes (importar maestro, importar asignación, registrar MP, backup/restore, `clearAll`) se revisaron función por función y no presentan crash ni pérdida de datos en uso normal.

### ALTO

#### B-14 — `exportReporteActividad`: `describeEvento` devuelve objeto, se inserta como celda
- **Función / líneas**: `exportReporteActividad`, hoja "Eventos ciclo", líneas ~10484–10491.
- **Bug**: `describeEvento(ev, e)` devuelve **siempre un objeto** `{title, desc, icon, color}` (ver `describeEvento`, línea 2675). El código hace `detalle = describeEvento(ev, e) || ''` y luego `data.push([..., detalle])`. Como el objeto es truthy, el fallback `if (!detalle && ev.payload)` nunca se ejecuta.
- **Reproducción**: restaurar un respaldo con eventos → Reportes → "Actividad del usuario" → exportar con hoja "Eventos" activa. La columna "Detalle" muestra `[object Object]` en cada fila (o, según la versión interna de SheetJS, puede lanzar excepción al escribir una celda sin tipo).
- **Riesgo**: la hoja "Eventos ciclo" del reporte de actividad es inutilizable; posible excepción que aborta toda la exportación. `exportReporteActividad` está expuesta en `window.__pmp`.
- **Fix propuesto**: llamar `describeEvento(ev)` (1 argumento) y construir un string a partir de `.title` + `.desc`. Mantener el fallback a `JSON.stringify(ev.payload)`.

#### B-15 — `exportReporteActividad`: hoja "Exportaciones" lee `x.equipos` (campo inexistente)
- **Función / líneas**: `exportReporteActividad`, hoja "Exportaciones", línea ~10546.
- **Bug**: el código arma la fila con `x.equipos`, pero `registrarExportacion` (línea 8990) guarda el conteo en el campo `conteo`, no `equipos`. `x.equipos` es `undefined` → `|| ''` → celda vacía.
- **Reproducción**: exportar inventario filtrado (genera un registro en `STATE.exportaciones`) → Reportes → "Actividad del usuario" → la hoja "Exportaciones" muestra la columna "Equipos" vacía pese a que el dato existe.
- **Riesgo**: pérdida silenciosa de un dato en un reporte de auditoría/trazabilidad.
- **Fix propuesto**: cambiar `x.equipos` por `x.conteo`.

#### B-16 — `renderCardRespaldos`: texto desactualizado dice "los últimos 7" (B-11 incompleto)
- **Función / líneas**: `renderCardRespaldos`, línea ~11019.
- **Bug**: el párrafo descriptivo dice *"Se conservan los últimos 7 (rotación FIFO)"*, pero B-11 bajó `AUTOBACKUP_MAX` de 7 a 3. El **encabezado de la misma tarjeta** ya muestra `${snaps.length} de ${AUTOBACKUP_MAX}` (→ "de 3"). B-11 corrigió la constante pero olvidó este texto.
- **Reproducción**: Configuración → tarjeta "Respaldos automáticos": el encabezado dice "de 3" y el párrafo dice "los últimos 7".
- **Riesgo**: desinforma al usuario sobre la retención real de respaldos — relevante porque es una feature de seguridad de datos y el usuario va a producción esta semana.
- **Fix propuesto**: reemplazar el `7` literal por `${AUTOBACKUP_MAX}` (convertir el string a template literal). Es el complemento mínimo de un B-11 incompleto, no un rediseño de UI.

### MEDIO

#### B-17 — `importHistorialFromRegistroMP` usa `STATE.session.anio`, que nunca se setea
- **Función / líneas**: `importHistorialFromRegistroMP`, línea ~3197 (`const anio = (STATE.session && STATE.session.anio) || new Date().getFullYear();`).
- **Bug**: `importMaestroFile` setea `STATE.session` con `archivoCargado`, `fechaCarga` y `sheet`, pero **nunca** `anio`. La fecha heurística de los registros importados cae siempre a `new Date().getFullYear()`.
- **Riesgo**: correcto en 2026 (año en curso = año del maestro). Si se importa un maestro de otro año, los `fechaEvento` de los SI importados quedan con el año equivocado (el campo `mes` sí es correcto).
- **Fix propuesto** (no aplicar en R14, va a backlog): derivar el año del nombre de hoja (`PMP_2026` → 2026), igual que hace `listaPeriodos`.

#### B-18 — `abrirModalVinculacionC2` "Vincular después" no crea pendiente formal
- **Función / líneas**: `abrirModalVinculacionC2`, botón "Vincular después", línea ~5849.
- **Bug**: a diferencia de C3/SI_NO_OP (donde B-12 crea un pendiente `vincular-mp`), el "Vincular después" de C2 sólo muestra un toast. No setea `mp.sinVincular` ni crea pendiente.
- **Atenuante**: el aviso en la ficha **sí** aparece, porque `alertasDeEquipo` marca cualquier C2/C3 con `!correctivoUuid` (no depende de `sinVincular`). Lo que falta es el pendiente rastreable en la vista Pendientes / calendario / reporte de actividad.
- **Fix propuesto** (backlog): replicar el bloque de creación de pendiente de B-12 en el botón de C2. Es una extensión de B-12, no se aplica en R14 para no alterar comportamiento fuera del alcance acordado.

#### B-19 — MP `SI` + `estadoFinal=NoOperativo`: cerrar el modal con Escape deja la alerta silenciada
- **Función / líneas**: `MP.register` (no setea `sinVincular`), `abrirModalVinculacionC3` (modal `critical:false`), `alertasDeEquipo` línea ~2813.
- **Bug**: la regla de alerta SI_NO_OP exige `h.sinVincular === true`. Ese flag sólo se setea si el usuario aprieta "Vincular después". Si cierra el modal con Escape/click en el backdrop, la MP queda sin `correctivoUuid` y sin `sinVincular` → **no genera aviso** en la ficha. (Para C2/C3 la alerta igual aparece porque su regla sólo mira `!correctivoUuid`.)
- **Riesgo**: una MP ejecutada con equipo No Operativo puede quedar sin trazabilidad de vinculación si el modal se descarta accidentalmente.
- **Fix propuesto** (backlog): que la regla SI_NO_OP de `alertasDeEquipo` no dependa de `sinVincular`, o setear `sinVincular=true` por defecto en `MP.register` para el caso SI_NO_OP. Cambia comportamiento → backlog.

#### B-20 — `MP.update`: el comentario dice "reaplica el estado" pero no lo hace
- **Función / líneas**: `MP.update`, línea 1826–1854.
- **Bug**: el JSDoc dice *"Edita una MP existente y reaplica el estado"*, pero el cuerpo sólo hace `Object.assign` sobre el registro y `pushEvento('MP-edicion')`. No toca `e.estado` ni `e.estadoDesde`.
- **Riesgo**: editar retroactivamente un registro de `SI`→`FS` no actualiza el estado actual del equipo. Probablemente **intencional** (no corromper el estado vigente por ediciones retroactivas), pero el comentario induce a error.
- **Fix propuesto** (backlog): corregir el comentario. No tocar la lógica (es un comportamiento deliberado defendible).

#### B-21 — Fuga de `IntersectionObserver` en `VIEWS.inv`
- **Función / líneas**: `VIEWS.inv.render`, línea ~7663 (`const io = new IntersectionObserver(...)`).
- **Bug**: cada render de la vista Inventario crea un `IntersectionObserver` nuevo y nunca llama `io.disconnect()`. Al navegar a otra vista, `root.innerHTML=''` elimina el `sentinel`, pero el observer queda vivo.
- **Riesgo**: fuga menor y acumulativa en sesiones largas con mucha navegación. No afecta correctitud.
- **Fix propuesto** (backlog): `io.disconnect()` al cambiar de vista (requiere un hook de teardown del Router que hoy no existe).

#### B-22 — `exportReporteAnual`: doble resta en el conteo de pendientes
- **Función / líneas**: `exportReporteAnual`, línea ~3998 (`pend = Math.max(0, prog.length - ejec.length - caus.length)`).
- **Bug**: `ejec` y `caus` se filtran independientemente sobre `prog`. Un equipo con un `SI` **y** una causal en el mismo mes cuenta en ambos → se resta dos veces. `Math.max(0,…)` evita negativos pero el conteo de pendientes puede quedar subestimado.
- **Riesgo**: cifra de "Pendientes" del resumen anual levemente inexacta en meses con equipos re-registrados. Bajo impacto.
- **Fix propuesto** (backlog): contar como pendientes los `prog` que no estén ni en el set de ejecutados ni en el de causalizados (igual que hace `VIEWS.entregas` con `mpPendientesLista`).

### BAJO

#### B-23 — `printDoc`: el `<title>` del iframe de impresión no se escapa
- **Líneas**: `printDoc`, línea 4136. El body usa `escapeHtml` en todos lados; el `<title>${title}</title>` no.
- **Riesgo**: el `title` incluye nombres de equipo provenientes del Excel maestro (semi-confiable, interno). Un nombre con `</title>` podría romper el head del iframe. Riesgo bajo. Backlog.

#### B-24 — `abrirModalReparacion` → `prioridad()`: variable muerta `tieneRecepNoReparada`
- **Líneas**: ~6163. Expresión enrevesada calculada y nunca usada. Inocuo. Backlog (limpieza opcional).

#### B-25 — `boot()`: ternario sin efecto `Router.go(STATE.equipos.length ? 'dash' : 'dash')`
- **Línea**: 11631. Ambas ramas devuelven `'dash'`. Cosmético. Backlog.

#### B-26 — `importHistorialFromRegistroMP`: `new Date(anio, mes, 0).toISOString()` puede correr la fecha 1 día
- **Línea**: ~3237. En timezones UTC+, la medianoche local del último día del mes cae el día anterior en UTC. El campo `mes` se guarda explícito, así que sólo afecta el `fecha`/`fechaEvento` mostrado, no la imputación de mes ni el cumplimiento. Backlog.

#### B-27 — `setInterval` del contador REC en `boot()` nunca se limpia
- **Línea**: 11621. Intervalo único de por vida de la app, liviano (sólo actúa si `REC.isActive()`). No es una fuga real; se documenta para constancia. No requiere fix.

#### B-28 — `calcularInformeServicio`: definición de "pendientes" distinta al resto de la app
- **Líneas**: ~4361. Define `pendientes` como programadas **sin ningún registro** del mes; el resto de la app usa `programadas − ejecutadas − causalizadas`. Un equipo con un registro `NO` cuenta como no-pendiente en el informe pero como pendiente en Dashboard/PMP/Entregas. Inconsistencia de criterio, no de datos. Backlog.

---

## B. Patrones buscados activamente

| Patrón | Resultado |
|---|---|
| `new Map(arr.map(e => [key, e]))` con pérdida de cardinalidad | **Sin hallazgos nuevos.** `importMaestroFile` ya usa `Map<key, Equipo[]>` con `shift()` (B-08). `importAsignacionMensual` usa `bySerie`/`byInv` con guardia `has()` (B-09). `eqByUuid` en `exportReporteActividad` indexa por uuid único (deduplicado). |
| Mutaciones de `STATE.x` sin `persist('x')` | Sin pérdidas en flujos de datos. Caso señalado: B-18 (C2 "Vincular después" no persiste pendiente — pero porque no lo crea, no porque olvide persistir). |
| `try { } catch {}` silenciosos | Los `catch {}` revisados son intencionales (lookups de DOM, `localStorage`, `JSON.parse` de prefs). `importMaestroFile`/`importAsignacionMensual`/`aplicarPayloadBackup` propagan errores reales al `bus`. El `catch` de `importHistorialFromRegistroMP` dentro de `importMaestroFile` loguea a consola — aceptable (no debe abortar el import del maestro). |
| Mutaciones de equipos sin `registrarCambio()` para campos `DIFF_CAMPOS` | `mergeEquipoInPlace` + `importMaestroFile` registran cambios. `abrirModalGrillaCelda` registra cambios de grilla. No hay edición de datos de equipo desde la UI (limitación conocida). Sin hallazgos. |
| Race conditions en async (`XLSX.read` + `persist` + render) | `importMaestroFile`/`importAsignacionMensual` son `async` y se `await`-ean en sus handlers. No disparan `persist` concurrentes. Sin hallazgos. |
| `new Date()` / `getMonth()` hardcodeado donde debería ser parámetro | UI-11/UI-12 ya parametrizaron los exports. `importHistorialFromRegistroMP` usa `getFullYear()` por el bug B-17. `VIEWS.dash` usa el mes actual deliberadamente (es un dashboard "hoy"). |
| Fechas `new Date(null/0/undefined)` que se cuelan como válidas | Los filtros por año comparan `.getFullYear() === anio`; `new Date(0)` da 1970 y queda **excluido** (comportamiento seguro). Sin hallazgos de "epoch que pasa el filtro". |
| Acceso a `e.grilla?.[m]` con tipos mixtos | `rowToEquipo` y `normalizeEquipoFromLegacy` construyen `grilla` con claves 1–12; el acceso por número se coacciona a string consistente. Round-trip JSON estable. Sin hallazgos. |
| Funciones que retornan en error sin emitir al bus | Los modales envuelven en `try/catch` → `bus.emit('error', e)`. Sin hallazgos relevantes. |
| Modales con listeners colgados | `UI.modal`/`UI.drawer`/`UI.popover` remueven sus `keydown`/`mousedown` al cerrar. Sin hallazgos. |
| Validaciones de input faltantes | Registrar MP valida fecha/ejecutor/estadoFinal/confirmación (RF-1/RF-8.2). Ciclos validan folio/responsable/empresa. Importación valida cabeceras. Sin hallazgos críticos. |
| Funciones `window.__pmp` que crashean con args por defecto | Ver sección D. Las funciones de datos toleran args por defecto razonables o lanzan `Error` limpio. |
| Funciones que prometen idempotencia y no la cumplen | `importHistorialFromRegistroMP` (idempotente vía `importadoDelMaestro`/`resultado SI`), `completarEjecutoresImportados`, `migrar*`, `revisarEquiposVencidos`, `cerrarPendienteVinculacionMP`: todas idempotentes. Sin hallazgos. |
| Doble emisión de eventos en el bus → doble render | `persist` emite `state:change`; los handlers son ligeros (chips/badges). No se detectó doble render. |
| Fugas de `setInterval`/`setTimeout` | B-21 (IntersectionObserver), B-27 (setInterval REC, benigno). Los `setTimeout` de modales/toasts se autolimpian. |
| `localStorage.setItem` sin guardia de espacio | Las slices del STATE pasan por `persist`→`STORAGE.write` (con guardia y emisión de error). Las preferencias de UI (`pmp.v3.ui.*`, `modoExperto`, autobackups) usan `setItem` directo en `try/catch` — aceptable (datos chicos; el guardia real es para el STATE). |
| Migraciones que corren más de una vez por sesión | `migrateFromLegacy`/`migrarPendientesV33`/`migrarCiclosV34` corren una vez en `boot`; son idempotentes. `getContacto` migra personas en lectura de forma idempotente. Sin hallazgos. |

---

## C. Verificación de fixes existentes

| Fix | Estado | Observaciones |
|---|---|---|
| **B-07** `matchKey` | ✅ Correcto | Clave compuesta `n:nombre\|servicio\|marca\|modelo` cuando no hay serie/inventario (línea 3500). |
| **B-08** `importMaestroFile` | ✅ Correcto | `Map<key, Equipo[]>` con `shift()`; `dedupEquiposByUuid` en `loadState` y `aplicarPayloadBackup`; persist tras dedup. |
| **B-09** `importAsignacionMensual` | ✅ Correcto | Detecta duplicados de serie/inventario y los reporta en `asign.__meta.duplicadosInventario`. |
| **B-10** `clearAll` | ✅ Correcto | Resetea las 11 slices (equipos, pendientes, asignaciones, contactos, session, tecnicosOficiales, diffIgnorados, cambios, exportaciones, alertasEstado, conciliaciones). |
| **B-11** `AUTOBACKUP_MAX`/`STORAGE_LIMITE` | ⚠️ Incompleto | Constantes y cleanup correctos. **Hueco: texto stale "los últimos 7" en `renderCardRespaldos`** → ver B-16. |
| **B-12** vinculación / `cerrarPendienteVinculacionMP` | ⚠️ Parcial | Funciona para C3/SI_NO_OP; `cerrarPendienteVinculacionMP` se llama en los 5 puntos. **Hueco: el "Vincular después" de C2 no crea pendiente** → ver B-18 (fuera del alcance original de B-12, documentado). |
| **B-13** `importHistorialFromRegistroMP` etc. | ⚠️ Funciona, con hueco | Lee `Registro_MP-AAAA`, importa los `Si`, idempotente, `ejecutor='(sin asignar)'`, `completarEjecutoresImportados` desde la asignación. **Hueco: `STATE.session.anio` nunca se setea** → ver B-17 (inocuo en 2026). |
| **UI-09** `listaPeriodos` | ✅ Correcto | Devuelve los 12 meses del año base + períodos con asignación. |
| **UI-10** shim `console.*` | ✅ Correcto | IIFE al arranque (líneas 1149–1158). |
| **UI-11** `exportMPPendientes(periodo)` | ✅ Correcto | Selector de mes + soporte "todos" (RF-3). |
| **UI-12** `exportReporteGeneral(periodo)` | ✅ Correcto | Selector de mes + delega a `exportReporteAnual` si `{todos:true}`. |
| **UI-13** `<colgroup>` Inventario | ✅ Correcto | `colgroup` + `data-col` en th/td; anchos por tipo/clave. |
| **RF-1** Modal Registrar MP | ✅ Correcto | `estadoFinal` sin default, placeholder, validación; "Fuera de servicio" removida del selector. |
| **RF-2** reglas de alerta | ✅ Correcto | `calcularAlertas`: regla 2a (`mp-mes-pendiente`, día>15) y 2b (`mp-atrasada` por frecuencia 2/4/7/13). Regla genérica eliminada. |
| **RF-3** "todos los meses" / `exportReporteAnual` | ✅ Correcto | `askPeriodoModal` con `permitirTodos`; `exportReporteAnual` genera 6 hojas. |
| **RF-4** `exportReporteActividad` | ⚠️ Funciona, con bugs | Modal de rango + 8 hojas. **Bugs internos: B-14 (hoja Eventos) y B-15 (hoja Exportaciones).** |
| **RF-8 / RF-8.2** banner amarillo | ✅ Correcto | Banner inline, botón "Confirmar fecha", `snap.fechaConfirmada`, reset al cambiar fecha/mes, validación inline al guardar. |
| Modo experto | ✅ Correcto | `CORE_VIEWS`, `modoExperto`/`setModoExperto`, `navItemsVisibles`, toggle al pie del sidebar. |
| `dedupEquiposByUuid` en `loadState`/`aplicarPayloadBackup` | ✅ Correcto | Con persist automático si hubo dedup. |

---

## D. Mapeo de la API `window.__pmp`

Todas las keys del objeto `window.__pmp` (líneas 11666–11712) existen en el código. Verificación de invocación con argumentos por defecto razonables:

**Módulos / objetos** (`STATE`, `EQ`, `MP`, `CICLO`, `PENDIENTE`, `UI`, `Theme`, `Router`, `VIEWS`, `bus`, `UI_PEND`, `UI_INV`, `INV_COLUMNAS`, `INV_COLUMNAS_DEFAULT`, `ESTADOS_PENDIENTE`, `ESTADO_PENDIENTE_LABEL`, `ESTADOS_NO_OPERATIVOS`, `CORE_VIEWS`): presentes, son estructuras de datos / namespaces.

**Funciones de datos sin crash con args por defecto**: `periodoActual()`, `periodoLabel()`, `loadState()`, `persist()`, `construirPayloadBackup()`, `listarAutobackups()`, `capacidadStorage()`, `autobackupAlArrancar()`, `calcularAlertas()`, `alertasActivas()`, `alertasConfig()`, `navItemsVisibles()`, `modoExperto()`, `invColumnasVisibles()`, `invGetPresets()`, `invListarVistas()`, `empresasSTUsadas()`, `revisarEquiposVencidos()`, `actualizarBadgesPendientes()`, `actualizarCampanaAlertas()`, `migrarPendientesV33([])`, `migrarCiclosV34([])`, `exportReporteAnual()` (cae al año actual), `exportReporteActividad()` (opts por defecto).

**Funciones que requieren argumento (lanzan `Error` limpio o asumen un equipo válido)**: `aplicarPayloadBackup(data)` → lanza `Error` claro si `data` es inválido; `importMaestroFile(file)`/`importAsignacionMensual(file)` → requieren `File`; `MP.register/update`, `CICLO.*`, `PENDIENTE.*` → validan y lanzan `Error` con mensaje; `responsableDelPeriodo(equipo)`, `abrirModalRegistrarMP(equipo)`, `renderCicloEventos(equipo, ciclo)`, `openFicha(uuid)` (maneja "no encontrado"). Ninguna firma cambia en R14.

**Sin funciones huérfanas peligrosas**: las funciones expuestas se usan desde la UI o el harness de pruebas. No se elimina ninguna.

**Conclusión**: los 3 fixes de R14 (B-14, B-15, B-16) tocan internals de `exportReporteActividad` y `renderCardRespaldos` **sin alterar ninguna firma** de la API pública.

---

## E. Smoke tests programáticos (a ejecutar en Etapa 3)

Entorno: Node + `jsdom` + `xlsx` + `jszip` (instalados). Se carga `dist/PMP_V3_R14.html` en jsdom, se espera `boot()` y se opera vía `window.__pmp`.

- **T1 — Round-trip JSON**: `aplicarPayloadBackup` del respaldo real → `construirPayloadBackup` → comparar (ignorando `exportedAt`). Verificar `STATE.equipos.length === 966`.
- **T2 — Empty state**: cargar `fixture_respaldo_vacio.json`, navegar las 6 vistas core + 4 avanzadas (modo experto on). Ninguna debe lanzar.
- **T3 — Importación maestro**: `importMaestroFile(Programacio_nMP_2026.xlsm)` sobre fixture vacío. Verificar equipos importados desde `PMP_2026`, ≥500 SI desde `Registro_MP-2026`, y el equipo `2-121185` con SI en febrero (`ejecutor:"(sin asignar)"`, `importadoDelMaestro:true`).
- **T4 — Reimportación (idempotencia B-13)**: importar el maestro 2 veces; el conteo de historial debe quedar estable.
- **T5 — Maestro sobre respaldo real**: restaurar respaldo (966) + importar maestro; verificar que `2-121185` tiene historial y que no se duplican equipos.
- **T6 — Asignación y completar ejecutores**: tras T3, simular asignación de febrero con "Daniel Díaz Neira" para `2-121185`; verificar que el SI de febrero queda con ese ejecutor.
- **T7 — clearAll**: `__pmp` → `clearAll`; verificar las 11 slices vacías (B-10).
- **T8 — AUTOBACKUP**: 5 autobackups consecutivos; verificar `≤ AUTOBACKUP_MAX (3)` (B-11).
- **T9 — MP en mes sin programación**: verificar banner amarillo y bloqueo hasta confirmar (RF-8.2).
- **T10 — Vincular después**: MP=C3 → "Vincular después" → pendiente formal en `STATE.pendientes` (B-12).
- **T11 — Modo experto**: toggle on/off; verificar `navItemsVisibles()` y persistencia.
- **T12 — Exportes Excel**: reporte general, MP pendientes, actividad, anual; ninguno debe crashear; cada uno produce un workbook con las hojas esperadas. **Verificar específicamente que la hoja "Eventos ciclo" del reporte de actividad no contenga `[object Object]` (B-14) y que "Exportaciones" traiga el conteo (B-15).**
- **T13 — Bloqueo "Fuera de servicio"**: el selector de estado final de MP=SI no ofrece "Fuera de servicio" (RF-1).

---

## Resumen de severidad

| Severidad | IDs | Acción en R14 |
|---|---|---|
| Crítico | — | — |
| Alto | B-14, B-15, B-16 | **Se corrigen en Etapa 2** |
| Medio | B-17, B-18, B-19, B-20, B-21, B-22 | A `BACKLOG_R14.md` |
| Bajo | B-23, B-24, B-25, B-26, B-27, B-28 | A `BACKLOG_R14.md` |

Total: **15 hallazgos** clasificados. R13 llega a R14 sin bugs críticos; los 3 altos son correcciones mínimas y de riesgo nulo sobre reportes Excel / texto de UI.
