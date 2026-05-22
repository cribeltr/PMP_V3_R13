# RESUMEN_R14 — Resumen ejecutivo

**PMP V3 · R13 → R14** · Hospital Dr. Hernán Henríquez Aravena (Temuco)
Entregable: `dist/PMP_V3_R14.html` · versión `3.0.0-it4`.

---

## Qué se hizo

Auditoría dirigida del archivo `PMP_V3_R13.html` (~11.700 líneas, single-file) y
endurecimiento mínimo: sólo corrección de bugs reales, sin refactor, sin features
nuevas, sin tocar lo que funciona.

## Cuántos bugs se encontraron

**15 hallazgos** clasificados:

| Severidad | Cantidad | IDs |
|---|---|---|
| Crítico | 0 | — |
| Alto | 3 | B-14, B-15, B-16 |
| Medio | 6 | B-17 … B-22 |
| Bajo | 6 | B-23 … B-28 |

No se hallaron bugs **críticos**: tras 13 rondas de fixes, los flujos calientes
(importar maestro, importar asignación, registrar MP, backup/restore, `clearAll`)
están sólidos. Los hallazgos restantes son de impacto acotado.

## Cuántos se arreglaron

Se aplicaron los **3 altos**, cada uno en su commit, con cambio mínimo:

- **B-14** — El reporte "Actividad del usuario" mostraba `[object Object]` en toda la
  hoja "Eventos ciclo" (`describeEvento` devuelve un objeto, se insertaba sin
  convertir a texto). Ahora muestra el detalle legible.
- **B-15** — El mismo reporte dejaba vacía la columna "Equipos" de la hoja
  "Exportaciones" (leía un campo inexistente `x.equipos` en vez de `x.conteo`).
  Ahora trae el conteo real.
- **B-16** — La tarjeta "Respaldos automáticos" decía "se conservan los últimos 7",
  pero desde el fix B-11 se conservan 3. Texto corregido (referencia la constante,
  no vuelve a desincronizarse).

Los 3 fixes son de **riesgo de regresión nulo**: tocan internals de dos funciones
sin alterar ninguna firma de `window.__pmp`, ni el formato de datos
(`schemaVersion: 1`), ni la apariencia, ni los flujos.

## Qué queda pendiente

Los **12 hallazgos medios y bajos** (B-17 … B-28) quedan en `BACKLOG_R14.md` con su
fix propuesto, para revisión futura del usuario. Los más relevantes:

- **B-17** — `importHistorialFromRegistroMP` infiere el año de los SI importados
  desde la fecha actual en vez del maestro: correcto en 2026, a revisar para otros años.
- **B-18 / B-19** — Vinculación de causales: el "Vincular después" de C2 no deja
  pendiente formal; una MP `SI`+`NoOperativo` con el modal cerrado por Escape no
  genera aviso. El aviso de C2/C3 igual aparece en la ficha; el hueco es de
  trazabilidad fina.

Ninguno bloquea el uso en producción.

## Verificación

`docs/VERIFY_R14.md`: **13 / 13 smoke tests en PASS** (jsdom + xlsx, harness
reproducible `test/smoke_R14.js`). Cubren round-trip JSON sin pérdida (966 equipos),
importación del maestro real (`Programacio_nMP_2026.xlsm`: 966 equipos, 603 SI
importados desde `Registro_MP-2026`), idempotencia de reimportación, `clearAll`,
autobackup, RF-8.2, B-12, modo experto, los 4 exportes Excel (incluida la
verificación de B-14 y B-15) y RF-1. `node --check` OK; carga headless del HTML
con fixture vacío sin errores en consola.

> Nota: el conteo real de equipos del maestro es **966**, no 994 como estimaba el
> prompt. Es el comportamiento de R13 (la hoja `PMP_2026` tiene 966 filas de equipo)
> y coincide con los 966 equipos del respaldo real — consistente, no es un bug.

## Confianza sobre el R14

**Alta.** El R14 es el R13 con 3 correcciones quirúrgicas sobre reportes Excel y un
texto de UI, más una auditoría completa que confirma que no hay bugs críticos
latentes. No se perdió nada de lo aplicado en R13: los fixes B-07…B-13, UI-09…13 y
RF-1…8.2 se verificaron uno por uno y siguen funcionando. El round-trip de datos es
idéntico. El usuario puede abrir el R14, restaurar su respaldo, importar el maestro
y la asignación, y empezar a usarlo con confianza.

**Recomendación operativa**: abrir `dist/PMP_V3_R14.html` una vez en Chrome y en
Firefox antes de producción (la verificación automatizada corre en jsdom headless,
que ejecuta el mismo JavaScript pero no es un navegador real).
