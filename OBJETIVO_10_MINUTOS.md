# Objetivo I — Los primeros 10 minutos (`00:00` → `10:00`)

Guía de diseño y balance del primer ciclo completo de partida en **Umbra**. Recoge el ritmo de aparición de enemigos, el escalado del aro de luz según el zoom, el ritual de los ojos, las oleadas con reloj detenido y la estructura base para el futuro evento de la **Luna Sangrienta (10:00)**.

---

## 1. Filosofía del ritmo

Los primeros 10 minutos funcionan como una **escalada en tres exámenes** (`02:30`, `05:00`, `07:30`) antes del clímax final (`10:00`):

- **Introducción limpia:** los tipos de enemigo se desbloquean de forma escalonada (~60–120 s entre familias principales) para que cada fase tenga una identidad legible y no se mezclen todos desde el inicio.
- **Tensión anticipada (Ritual de los Ojos):** 20 segundos antes de cada oleada, la oscuridad se llena de ojos estáticos respecto a la pantalla que avanzan despacio hacia el aro mientras un temblor progresivo avisa de que se acerca un examen.
- **Exámenes con reloj congelado:** cuando comienza cada oleada, **el reloj de partida se detiene** en el minuto exacto (`02:30`, `05:00` o `07:30`). El jugador debe completar una cuota real de bajas para liberar el reloj y avanzar.
- **Atmósfera progresiva:** durante cada oleada el suelo de piedra hueso y la sombra del aro adoptan una **tonalidad carmesí sutil y apagada** (sangre seca), diferenciando claramente la fase sin robar protagonismo a la futura **Luna Sangrienta**.

---

## 2. Línea temporal completa (`00:00` → `10:00`)

| Tiempo | Hito / Evento | Contenido principal |
| :--- | :--- | :--- |
| **`00:00`** | Inicio de partida | Solo **Maraña** (enemigo más pequeño). Lectura limpia, recolección de luz y primeras mutaciones. |
| **`01:15`** | Nuevo arquetipo | Entra **Sombra de Manada** (enjambre coordinado). |
| **`01:30`** | Spawn especial | Puede aparecer **Portador de Esquirlas** (objetivo prioritario que recarga luz y suelta recompensa). |
| **`02:10` – `02:30`** | **Ritual de Ojos I** (20 s) | Hasta **120 ojos** repartidos por toda la oscuridad avanzando despacio en 6 franjas + temblor progresivo. |
| **`02:30`** *(reloj detenido)* | **Oleada I** | El aro devora los ojos y crece de forma irregular hasta su tope. Carmesí sutil (**55%**). Cuota: **380 bajas** (foco en Marañas + Sombra de Manada). |
| **`03:00`** | Nuevo arquetipo | Entra **Incubador / Maraña Madre** (tanque que genera presión sostenida). |
| **`04:00`** | Nuevo arquetipo | Entra **Gusano** (flanqueo rápido). |
| **`04:40` – `05:00`** | **Ritual de Ojos II** (20 s) | Hasta **150 ojos** + temblor progresivo creciente. |
| **`05:00`** *(reloj detenido)* | **Oleada II** | Nuevo **Embistidor** + Manada + Incubadores. Carmesí medio (**78%**). Cuota: **520 bajas**. |
| **`06:00`** | Nuevo arquetipo | Entra **Erizo** (flanco más agresivo). |
| **`07:00`** | Nuevo arquetipo | Entra **Grieta / Red** (control y cierre de salidas). |
| **`07:10` – `07:30`** | **Ritual de Ojos III** (20 s) | Hasta **180 ojos** + temblor progresivo más intenso. |
| **`07:30`** *(reloj detenido)* | **Oleada III** | Nuevo **Espiral** (tanque) + Embistidores + Incubadores + Grieta/Red + Manada. Carmesí profundo (**100%**). Cuota: **680 bajas**. |
| **`07:45`** | Nuevo arquetipo | Entra **Tachón** (control de área). |
| **`08:45`** | Élite final | Entra **Núcleo Rojo** (peligro prioritario de alto valor). |
| **`10:00`** | **Luna Sangrienta** *(pendiente)* | Clímax principal del primer objetivo (por diseñar/implementar con sus mecánicas y detalles propios). |

---

## 3. Calendario de desbloqueo de enemigos

| ID | Enemigo | Rama | Desbloqueo | Rol |
| :---: | :--- | :--- | :---: | :--- |
| `0` | **Maraña** | Enjambre | `00:00` | Unidad base más pequeña; marca el pulso inicial. |
| `7` | **Sombra de Manada** | Enjambre | `01:15` | Acompaña a la Maraña en grupos más densos. |
| `9` | **Portador de Esquirlas** | Élite especial | `01:30` | Spawn especial (sin peso continuo); gran premio de luz y esquirlas. |
| `10` | **Incubador / Maraña Madre** | Baluarte | `03:00` | Primera amenaza pesada; obliga a moverse y priorizar objetivos. |
| `3` | **Gusano** | Flanco | `04:00` | Velocidad y acoso lateral. |
| `8` | **Embistidor** | Flanco | `05:00` | Estrena la Oleada II; presión frontal rápida. |
| `1` | **Erizo** | Flanco | `06:00` | Cierra flancos y castiga quedarse quieto. |
| `5` | **Grieta / Red** | Cerco | `07:00` | Control espacial y reducción de rutas de escape. |
| `2` | **Espiral** | Baluarte | `07:30` | Tanque emblemático de la Oleada III. |
| `4` | **Tachón** | Cerco | `07:45` | Completa la presión de zona en el tramo final. |
| `6` | **Núcleo Rojo** | Élite | `08:45` | Élite culminante previa a las `10:00`. |

---

## 4. El Ritual de los Ojos (20 s previos a cada oleada)

1. **Anclaje estático a la oscuridad:** los ojos viven en coordenadas polares relativas a la cámara para seguir al jugador de forma fija en el vacío, sin quedarse atrás ni ser comidos accidentalmente al caminar.
2. **Aparición escalonada y dispersa:** se distribuyen de forma homogénea en la oscuridad (`120` → `150` → `180` ojos) usando una piscina fija de `240` elementos sin asignaciones en tiempo real.
3. **Acercamiento lento en 6 franjas:** cada ojo empieza a cerrarse en un instante distinto según su semilla y se detiene en una de las 6 franjas concéntricas cercanas al borde para no apelotonarse en un único anillo.
4. **Temblor progresivo:** durante los 20 segundos el temblor de cámara sube progresivamente (compensando el zoom para sentirse igual en todos los niveles) y suma vibración fina en los últimos ~8 segundos.
5. **Calma final:** en los últimos ~4.4 segundos (`progreso > 0.78`) se reduce suavemente el spawn de enemigos para que el ritual sea el foco visual antes del estallido.
6. **Absorción y expansión irregular:** al alcanzar el minuto exacto, el aro traga el 100% de los ojos con estelas hacia dentro, pausa momentáneamente la contracción de luz, empuja a los enemigos cercanos hacia fuera y crece con lóbulos irregulares hasta su **radio máximo real según el zoom**.

---

## 5. Oleadas (`02:30`, `05:00`, `07:30`) y cierre

Durante cada oleada:
- **Reloj detenido:** el contador central se fija exactamente en `02:30`, `05:00` o `07:30`, late en un tono carmesí apagado y la física, las mutaciones y los spawns siguen activos con normalidad.
- **Barra de bajas:** bajo el reloj aparece una barra minimalista de `2 px` en carmesí que se vacía únicamente con **bajas reales de enemigos** (las presas no cuentan).
- **Cuotas actuales:** `380` (Oleada I) → `520` (Oleada II) → `680` (Oleada III).
- **Ojos por quietud desactivados:** el evento antiguo de acumulación de ojos al quedarse quieto permanece desactivado por el momento; solo aparece el Ritual de Ojos programado de 20 s antes de cada oleada.
- **Atmósfera carmesí sutil:** el suelo piedra y la sombra interior del aro se tiñen gradualmente hacia sangre seca (`55%` → `78%` → `100%`), manteniendo alto contraste con los enemigos de tinta pura `#040405`.
- **Recompensa al completar la cuota:**
  1. **Temblor fuerte** de cámara (`1.35` compensado por zoom).
  2. **Doble parpadeo largo en negativo** (`0.72 s`).
  3. **Muerte animada de todos los enemigos restantes** con sus charcos de tinta.
  4. **Bono de esquirlas** (`10` / `15` / `20`) con guardado progresivo.
  5. **Liberación del reloj** y desvanecimiento suave del carmesí de vuelta al blanco hueso/piedra.

---

## 6. Aro de luz y escalado por porcentaje de zoom

El radio máximo del aro ya **no usa un tope fijo** que se encoge al alejar la cámara. Se calcula como un **porcentaje real del lado corto de la pantalla** según el nivel de zoom (1 nivel nuevo cada 5 mutaciones):

| Nivel de zoom | Mutaciones | Zoom (`cameraZoom`) | % máx. de pantalla | Radio máx. lógico aprox. |
| :---: | :---: | :---: | :---: | :---: |
| **0** *(inicio)* | `0 – 3` | `0.580` | **62%** | `141` |
| **1** | `4 – 8` | `0.507` | **65%** | `169` |
| **2** | `9 – 13` | `0.444` | **68%** | `202` |
| **3** | `14 – 18` | `0.388` | **71%** | `241` |
| **4** | `19 – 23` | `0.340` | **74%** | `287` |
| **5** | `24 – 28` | `0.297` | **77%** | `342` |
| **6** *(máx.)* | `29+` | `0.260` | **80%** | `406` |

- Con **trascendencia**, se añade un **`+6%`** adicional de cobertura (con tope en **`86%`** de la pantalla).
- El radio inicial del aro permanece en `98` (~43% de pantalla en nivel 0), dejando un margen amplio y visible al tragar los ojos.

---

## 7. Próximo paso — Luna Sangrienta (`10:00`)

Espacio reservado para los detalles específicos del clímax de los 10 minutos cuando se decida implementarlo:
- Evento propio de entrada y transformación del escenario.
- Condición de victoria / cierre del primer objetivo y posible transición a modo infinito.
- Recompensas, música y paleta carmesí definitiva diferenciada de las oleadas previas.

---

## 8. Referencias rápidas de ajuste

Si necesitas ajustar el balance más adelante, estos son los parámetros principales:
- **Horarios, cuotas y ojos de oleada:** `WAVE_TIMES`, `WAVE_KILL_TARGETS`, `WAVE_RITUAL_LEAD_SEC`, `WAVE_EYE_TARGETS` en `src/game/director.ts`.
- **Porcentaje del aro por zoom y cámara:** `RING_MAX_SCREEN_PCT_START`, `RING_MAX_SCREEN_PCT_END`, `CAMERA_ZOOM_START`, `ZOOM_OUT_PER_TIER`, `MAX_ZOOM_TIER`, `CAMERA_ZOOM_MIN` en `src/game/constants.ts`.
- **Orden y tiempos de enemigos:** `ENEMY_ARCHETYPES` en `src/game/enemyRegistry.ts`.
- **Intensidad del carmesí y temblor:** `waveAtmosphere` en `src/game/engine.ts` y `src/game/renderer.ts`.
