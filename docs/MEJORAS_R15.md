# MEJORAS_R15 — Edición de equipo, backlog y suite de tests

Continuación posterior al R14. A diferencia del R14 (que sólo corregía bugs),
este entregable **sí agrega funcionalidad**, a pedido explícito del usuario.

- **Base**: `PMP_V3_R14.html` (`3.0.0-it4`, R14 ya entregado).
- **Entregable**: `dist/PMP_V3_R15.html` (`3.0.0-it5`).
- **Verificación**: `test/smoke.js` — **23/23 smoke tests PASS** (`npm test`).
- **Alcance acordado**: Puntos 2, 3 y 4. El Punto 1 (durabilidad / IndexedDB) se
  pospone por decisión del usuario, para encararlo con el sistema ya estable en
  producción.

---

## Punto 2 — Edición de datos del equipo desde la UI

Antes la pestaña **Datos** de la ficha era de solo lectura y la garantía no se
podía declarar desde ningún lado (eran limitaciones conocidas).

- Nueva función `abrirModalEditarEquipo(equipo)` — modal de edición que cubre:
  - **Identificación**: nombre, familia, servicio, unidad, ubicación, procedencia,
    marca, modelo, serie, N° inventario, carpeta, año, vida útil, clasificación,
    frecuencia MP, ENU/baja, observación, responsable de maestro.
  - **Garantía**: checkbox "Equipo en garantía" + proveedor + vigencia. Resuelve
    también la limitación de "declarar garantía desde la edición del equipo".
- Botón **"Editar datos del equipo"** en la pestaña Datos y botón
  **"Declarar garantía" / "Editar garantía"** en la pestaña Garantía.
- Cada campo modificado se asienta en el **log de cambios** (`registrarCambio`),
  así que aparece en la pestaña "Cambios" del equipo y en el reporte de actividad.
- **No toca** estado, grilla, historial, eventos ni ciclos — esos siguen
  gestionándose por sus flujos propios.
- `abrirModalEditarEquipo` se expone en `window.__pmp` (additivo; no rompe la API).

## Punto 3 — Hallazgos del backlog R14 aplicados

Se aplicaron los 11 fixes accionables de `BACKLOG_R14.md` (B-27 no requería código).

| ID | Qué se corrigió |
|---|---|
| **B-17** | `importHistorialFromRegistroMP` deriva el año del nombre de la hoja (`Registro_MP-AAAA` / `PMP_AAAA`) en lugar de `STATE.session.anio` (nunca seteado). Correcto también fuera de 2026. |
| **B-18** | El "Vincular después" de la causal **C2** ahora crea un pendiente formal `vincular-mp` (igual que C3/SI_NO_OP en B-12). Queda rastreable en Pendientes, calendario y reporte de actividad. |
| **B-19** | La alerta de MP `SI`+`NoOperativo` sin vincular ya no depende del flag `sinVincular`: aparece con sólo no tener ciclo asociado. Antes, cerrar el modal con Escape la silenciaba. |
| **B-20** | Comentario de `MP.update` corregido: documenta que **no** reaplica el estado del equipo (decisión deliberada para no pisar el estado vigente en ediciones retroactivas). Sin cambio de lógica. |
| **B-21** | `VIEWS.inv` desconecta el `IntersectionObserver` anterior antes de crear uno nuevo — ya no se acumulan observers entre visitas a Inventario. |
| **B-22** | `exportReporteAnual`: el conteo de "Pendientes" del resumen anual ya no resta dos veces a un equipo con `SI` y causal en el mismo mes (se cuentan los programados que no están ni ejecutados ni causalizados). |
| **B-23** | `printDoc` escapa el `<title>` del iframe de impresión (antes sólo el body se escapaba). |
| **B-24** | Eliminada la variable muerta `tieneRecepNoReparada` en `abrirModalReparacion`. |
| **B-25** | `boot()`: `Router.go(STATE.equipos.length ? 'dash' : 'dash')` → `Router.go('dash')` (el ternario tenía ambas ramas iguales). |
| **B-26** | `importHistorialFromRegistroMP` arma la fecha del SI importado manualmente (`AAAA-MM-DD`) en vez de `new Date(...).toISOString()`, que podía correr la fecha un día según el huso horario. |
| **B-28** | `calcularInformeServicio` cuenta "pendientes" con el mismo criterio que el resto de la app (programada que no es `SI` ni causal), no "programada sin ningún registro". |
| B-27 | Sin acción: el `setInterval` del contador REC es único de por vida de la app y liviano — no es una fuga real. |

## Punto 4 — Suite de tests versionada

- `package.json` con `npm test` → corre `test/smoke.js` (jsdom + xlsx + jszip,
  devDependencies con versión fija).
- El harness pasó de 13 a **23 smoke tests**: T14 (edición de equipo),
  T15 (B-18), T16 (B-19), T17 (B-22), T18 (B-26), T19 (B-28), T20 (import de
  causales), T21 (ejecutor por defecto), T22 (Historial muestra la causal), T23 (no duplica al reimportar).
  Los 13 originales (T1–T13) siguen verdes.
- Reproducible: `npm install && npm test`.

---

## Ajustes posteriores — Historial MP y registro de MP

A pedido del usuario, sobre la misma entrega R15:

### Bug — el Historial no traía las reprogramaciones del maestro
La hoja `Registro_MP-AAAA` registra en la columna R (Realizado) no sólo `Si`,
sino también causales de reprogramación (C1-C8), `No` y `Baja`.
`importHistorialFromRegistroMP` sólo importaba los `Si` — p. ej. el equipo
`2-113430`, con una reprogramación **C5 en marzo**, no la mostraba.

- Nuevo helper `normResultadoRegistroMP` que mapea la celda R a un resultado de
  `RESULTADOS_MP` (`Si/SI`→SI, `No`→NO, `Baja`→BAJA, `C1`-`C8`→causal) y descarta
  el ruido (números sueltos, celdas vacías).
- Se importan **todos** los resultados reconocidos, no sólo SI. Sobre el maestro
  real se cargan 296 causales que antes se perdían.
- Idempotencia ampliada: no se duplica si ya hay un registro importado, uno con
  el mismo resultado, o un SI manual para ese mes.

### Rediseño de la pestaña Historial MP
- Organizada por **mes**, con la columna **Programado** (marca de la grilla
  anual) al lado del **Resultado**.
- Chip **"maestro"** en los registros importados del Excel.
- Encabezado de resumen del año: registros, ejecutadas, causalizadas, meses sin
  registrar, registros del maestro.
- **Filas para los meses programados (X/R) sin registro**: los huecos quedan
  visibles ("sin registrar") en lugar de simplemente no aparecer; al hacer clic
  abren el registro de MP de ese mes.

### Registrar MP precarga el ejecutor asignado
Al abrir "Registrar MP" para un alta nueva, si el equipo tiene un responsable en
la asignación mensual del período, el campo **Ejecutor** aparece precargado con
ese técnico. En ediciones de un registro existente se respeta el ejecutor ya
guardado.

### Bug — al reimportar el maestro se agregaban equipos duplicados
`importMaestroFile` emparejaba cada fila del maestro con el inventario actual
usando **una sola clave** (`matchKey`): serie si existía, si no inventario, si
no una clave compuesta. Si un equipo se había guardado indexado por **serie**
pero la fila del maestro lo identificaba por **inventario** (p. ej. la columna
Serie venía vacía en esa carga), las claves caían en espacios distintos
(`s:` vs `i:`), no se encontraba el match y se creaba un **equipo duplicado**.

- Nuevo helper `matchKeysEquipo` que devuelve **todas** las claves de un equipo
  (serie, inventario y compuesta).
- `importMaestroFile` indexa cada equipo previo bajo todas sus claves y empareja
  la fila por cualquiera de ellas (el primer equipo no emparejado aún gana).
- Se conserva el comportamiento de B-08 (claves compartidas → buckets con
  `shift()`) y de B-07 (clave compuesta para equipos sin serie ni inventario).

## Punto 1 — Durabilidad de datos (pospuesto)

Por decisión del usuario, la mejora de durabilidad (migración a IndexedDB o
respaldo automático a archivo) **no** se incluye en R15. Se encara más adelante,
con el sistema ya corriendo establemente en producción. Mientras tanto siguen
vigentes los respaldos automáticos (3, rotación FIFO) y el respaldo manual.

---

## Resultado de verificación

```
23 PASS · 0 FAIL · 0 N/A de 23
```

`node --check` OK sobre los 2 bloques `<script>`. Carga headless del HTML sin
errores en consola. Los smoke tests cubren round-trip JSON, importación del
maestro, B-13, idempotencia, `clearAll`, autobackup, RF-8.2, B-12, modo experto,
exportes Excel, RF-1, **edición de equipo**, los **fixes B-18/B-19/B-22/B-26/B-28**,
la **importación de causales del maestro**, el **ejecutor por defecto** y el
**rediseño del Historial**.

Se recomienda abrir `dist/PMP_V3_R15.html` una vez en Chrome y Firefox antes de
producción (la verificación automatizada corre en jsdom headless).
