# BACKLOG_R14 — Hallazgos no aplicados (medios y bajos)

Hallazgos de `AUDIT_R14.md` clasificados **medio** o **bajo**. **No se aplicaron en R14**
por decisión de alcance (R14 sólo corrige críticos/altos). Quedan documentados para
revisión futura del usuario. Ninguno bloquea el uso en producción.

---

## Medios

### B-17 — `importHistorialFromRegistroMP` usa `STATE.session.anio`, nunca seteado
- **Dónde**: `importHistorialFromRegistroMP` (~línea 3197).
- **Problema**: `importMaestroFile` setea `STATE.session.sheet` pero no `STATE.session.anio`; la fecha heurística de los SI importados cae a `new Date().getFullYear()`. Correcto mientras el año en curso coincida con el del maestro (2026); incorrecto al importar un maestro de otro año (el campo `mes` sí queda bien).
- **Fix propuesto (mínimo)**: derivar el año del nombre de la hoja `PMP_AAAA` (igual que `listaPeriodos`) y pasarlo a `importHistorialFromRegistroMP`, o setear `STATE.session.anio` en `importMaestroFile`.
- **Riesgo de no arreglarlo**: bajo en 2026; relevante a partir de 2027 o al cargar históricos.

### B-18 — `abrirModalVinculacionC2` "Vincular después" no crea pendiente formal
- **Dónde**: `abrirModalVinculacionC2`, botón "Vincular después" (~línea 5849).
- **Problema**: a diferencia de C3/SI_NO_OP (B-12), C2 no crea un pendiente `vincular-mp` ni setea `sinVincular`. El aviso igual aparece en la ficha vía `alertasDeEquipo` (regla C2/C3 = `!correctivoUuid`), pero la causal C2 sin vincular no queda como pendiente rastreable en la vista Pendientes, el calendario ni el reporte de actividad.
- **Fix propuesto**: replicar el bloque de creación de pendiente de B-12 (C3) en el botón de C2.
- **Por qué no se aplicó**: extiende el alcance de B-12 (que el prompt acotó a C3/SI_NO_OP). Cambia comportamiento → fuera del alcance de R14.

### B-19 — MP `SI`+`estadoFinal=NoOperativo`: cerrar el modal con Escape silencia la alerta
- **Dónde**: `MP.register`, `abrirModalVinculacionC3` (modal `critical:false`), `alertasDeEquipo` (~línea 2813).
- **Problema**: la regla de alerta SI_NO_OP exige `h.sinVincular===true`, flag que sólo se setea con "Vincular después". Si el usuario cierra el modal con Escape o clic en el backdrop, la MP queda sin `correctivoUuid` y sin `sinVincular` → no genera aviso en la ficha. (Para C2/C3 la alerta igual aparece porque su regla sólo mira `!correctivoUuid`.)
- **Fix propuesto**: que la regla SI_NO_OP no dependa de `sinVincular` (usar sólo `!correctivoUuid` + `estadoFinal==='NoOperativo'`), o setear `sinVincular=true` por defecto en `MP.register` para el caso SI_NO_OP.
- **Por qué no se aplicó**: cambia el comportamiento de un flujo central; conviene validarlo con el usuario.

### B-20 — `MP.update`: el comentario dice "reaplica el estado" pero no lo hace
- **Dónde**: `MP.update` (líneas 1826–1854).
- **Problema**: el JSDoc afirma que reaplica el estado del equipo; el cuerpo no toca `e.estado`/`e.estadoDesde`. Editar retroactivamente un registro `SI`→`FS` no actualiza el estado actual.
- **Fix propuesto**: corregir el comentario (la lógica probablemente es deliberada: no corromper el estado vigente por ediciones retroactivas).
- **Por qué no se aplicó**: es un cambio de comentario; conviene confirmar con el usuario si el comportamiento esperado es reaplicar o no.

### B-21 — Fuga de `IntersectionObserver` en `VIEWS.inv`
- **Dónde**: `VIEWS.inv.render` (~línea 7663).
- **Problema**: cada render de Inventario crea un `IntersectionObserver` que nunca se `disconnect()`. Acumulativo en sesiones largas con mucha navegación. No afecta correctitud.
- **Fix propuesto**: `io.disconnect()` al abandonar la vista — requiere un hook de teardown en `Router.go` que hoy no existe.
- **Por qué no se aplicó**: el fix mínimo correcto implica tocar el `Router` (estructura). Impacto real bajo.

### B-22 — `exportReporteAnual`: doble resta en el conteo de pendientes
- **Dónde**: `exportReporteAnual` (~línea 3998).
- **Problema**: `pend = Math.max(0, prog − ejec − caus)`. Un equipo con `SI` y una causal en el mismo mes cuenta en `ejec` y en `caus` → se resta dos veces; `Math.max` evita negativos pero el conteo de "Pendientes" puede quedar subestimado.
- **Fix propuesto**: contar como pendientes los `prog` que no estén ni en el set de ejecutados ni en el de causalizados (patrón `mpPendientesLista` de `VIEWS.entregas`).
- **Por qué no se aplicó**: impacto bajo (sólo el resumen anual, sólo meses con equipos re-registrados). Va a backlog por prudencia.

---

## Bajos

### B-23 — `printDoc`: el `<title>` del iframe de impresión no se escapa
- **Dónde**: `printDoc` (~línea 4136).
- **Problema**: el body de impresión usa `escapeHtml`; el `<title>${title}</title>` no. Un nombre de equipo con `</title>` rompería el head del iframe. Datos del maestro interno → riesgo bajo.
- **Fix propuesto**: envolver `title` con `escapeHtml` en `printDoc`.

### B-24 — `abrirModalReparacion` → `prioridad()`: variable muerta `tieneRecepNoReparada`
- **Dónde**: ~línea 6163. Expresión enrevesada calculada y nunca usada. Inocuo.
- **Fix propuesto**: eliminar la línea muerta (limpieza opcional).

### B-25 — `boot()`: ternario sin efecto
- **Dónde**: línea 11631 — `Router.go(STATE.equipos.length ? 'dash' : 'dash')`. Ambas ramas devuelven `'dash'`.
- **Fix propuesto**: simplificar a `Router.go('dash')`. Cosmético.

### B-26 — `importHistorialFromRegistroMP`: la fecha puede correrse 1 día por timezone
- **Dónde**: ~línea 3237 — `new Date(anio, mes, 0).toISOString()`. En timezones UTC+, la medianoche local del último día del mes cae el día anterior en UTC. El campo `mes` se guarda explícito, así que sólo afecta el `fecha`/`fechaEvento` mostrado, no la imputación de mes ni el cumplimiento.
- **Fix propuesto**: construir el ISO con `Date.UTC` o formatear la fecha manualmente.

### B-27 — `setInterval` del contador REC en `boot()` nunca se limpia
- **Dónde**: línea 11621. Intervalo único de por vida de la app, liviano (sólo actúa con `REC.isActive()`). No es una fuga real; se documenta para constancia.
- **Fix propuesto**: ninguno necesario. Documentado.

### B-28 — `calcularInformeServicio`: definición de "pendientes" distinta al resto de la app
- **Dónde**: ~línea 4361. Define `pendientes` como programadas **sin ningún registro** del mes; el resto de la app usa `programadas − ejecutadas − causalizadas`. Un equipo con un registro `NO` cuenta como no-pendiente en el informe pero como pendiente en Dashboard/PMP/Entregas. Inconsistencia de criterio, no de datos.
- **Fix propuesto**: unificar el criterio de "pendiente" en todas las vistas/reportes. Conviene definirlo con el usuario antes de tocar.

---

## Observación sobre la "Limitación conocida" #3 del prompt

El prompt lista como limitación: *"Vinculación C2 'crear ciclo con envío ya hecho' está rota: `abrirModalVinculacionC2` busca `c.envio` singular pero el modelo v34 usa `c.envios` arreglo."*

La auditoría confirma que **ese bug ya está corregido en R13** por FIX B-01: `abrirModalVinculacionC2` (líneas 5773–5897) usa consistentemente `c.envios[]`. La limitación #3 describe un estado anterior a B-01 y está desactualizada. No requiere acción en R14.
