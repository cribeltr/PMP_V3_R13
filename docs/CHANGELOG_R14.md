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
