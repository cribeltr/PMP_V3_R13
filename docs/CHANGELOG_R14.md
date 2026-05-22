# CHANGELOG_R14 — Fixes aplicados (R13 → R14)

Base: `PMP_V3_R13.html` (`3.0.0-it3`). Deliverable: `dist/PMP_V3_R14.html` (`3.0.0-it4`).
Sólo se aplican los hallazgos **altos** de `AUDIT_R14.md`. Los medios y bajos quedan en `BACKLOG_R14.md`.

---

## B-14 — `exportReporteActividad`: `describeEvento` devuelve objeto, no string

- **Severidad**: Alto.
- **Función / líneas**: `exportReporteActividad`, hoja "Eventos ciclo" (~10485).
- **Bug**: `describeEvento()` devuelve siempre un objeto `{title, desc, icon, color}`. El código hacía `detalle = describeEvento(ev, e) || ''` y empujaba ese objeto como celda → `[object Object]` en toda la columna "Detalle" (y riesgo de excepción de SheetJS al escribir una celda sin tipo). El fallback `JSON.stringify(ev.payload)` nunca se activaba porque el objeto es truthy.
- **Antes / después**: antes `detalle` = objeto → celda `[object Object]`. Después `detalle` = `"<title> · <desc>"` (texto); si queda vacío, se mantiene el fallback a `JSON.stringify(payload)`.
- **Archivos/líneas tocadas**: `dist/PMP_V3_R14.html`, bloque `if (typeof describeEvento === 'function')` dentro de `exportReporteActividad` (se reemplazó 1 línea por el armado de texto + comentario `// FIX B-14`).
- **API**: `exportReporteActividad` sigue expuesta en `window.__pmp` con la misma firma.
- **Riesgo de regresión**: nulo. Sólo cambia el contenido de la columna "Detalle" de una hoja de un reporte; el resto de la función intacto.
- **Validación**: `node --check` OK; smoke test T12 (la hoja "Eventos ciclo" deja de contener `[object Object]`).

---

## B-15 — `exportReporteActividad`: hoja "Exportaciones" leía un campo inexistente

- **Severidad**: Alto.
- **Función / líneas**: `exportReporteActividad`, hoja "Exportaciones" (~10553).
- **Bug**: la fila usaba `x.equipos`, pero `registrarExportacion` guarda el conteo de equipos en el campo `conteo`. `x.equipos` es `undefined` → la columna "Equipos" del reporte de actividad salía siempre vacía.
- **Antes / después**: antes columna "Equipos" = `''` siempre. Después = el conteo real de equipos exportados (`x.conteo`).
- **Archivos/líneas tocadas**: `dist/PMP_V3_R14.html`, 1 token (`x.equipos` → `x.conteo`) + comentario `// FIX B-15`.
- **API**: `exportReporteActividad` sin cambios de firma.
- **Riesgo de regresión**: nulo. Sólo se corrige la fuente de un dato ya existente en `STATE.exportaciones`.
- **Validación**: `node --check` OK; smoke test T12 (la hoja "Exportaciones" trae el conteo).

---

## B-16 — `renderCardRespaldos`: texto stale "los últimos 7" (complemento de B-11)

- **Severidad**: Alto (desinforma sobre retención de respaldos — feature de seguridad de datos).
- **Función / líneas**: `renderCardRespaldos` (~11028).
- **Bug**: el párrafo decía *"Se conservan los últimos 7 (rotación FIFO)"*, pero B-11 bajó `AUTOBACKUP_MAX` de 7 a 3. El encabezado de la misma tarjeta ya mostraba "de 3". B-11 corrigió la constante pero no este texto descriptivo.
- **Antes / después**: antes el texto decía `7`; después referencia `${AUTOBACKUP_MAX}` (→ `3`), así que no vuelve a desincronizarse.
- **Archivos/líneas tocadas**: `dist/PMP_V3_R14.html`, el string del `<p>` pasa a template literal con `${AUTOBACKUP_MAX}` + comentario `// FIX B-16`. No es un rediseño de UI: corrige un número factualmente incorrecto, complemento mínimo de un B-11 incompleto (autorizado por la Etapa 1.C del prompt).
- **API**: no aplica (`renderCardRespaldos` no está en `window.__pmp`).
- **Riesgo de regresión**: nulo.
- **Validación**: `node --check` OK; inspección visual de la tarjeta "Respaldos automáticos" en Configuración.

---

## Hallazgos no aplicados

Los hallazgos **medios** (B-17..B-22) y **bajos** (B-23..B-28) no se aplican en R14 por decisión de alcance (sólo críticos/altos). Quedan documentados en `BACKLOG_R14.md` con su fix propuesto. Ninguno es crítico ni bloquea el uso en producción.

---

## Entrega

- `APP_VERSION` bumpeado de `3.0.0-it3` a `3.0.0-it4` (única línea de versión; `SCHEMA_VERSION` se mantiene en `1`).
- Sin cambios en el formato de datos, la API `window.__pmp`, las dependencias runtime, el `<head>`, los textos UI ni la apariencia (salvo el número corregido en B-16).
- Validación final: `node --check` OK sobre los 2 bloques `<script>`; smoke tests `test/smoke_R14.js` 13/13 PASS sobre el artefacto final.
