# Doctrinas de Umbra

Documento de diseño para organizar la identidad temática, las categorías de mutaciones, las pasivas de sinergia y la hoja de ruta de expansión del juego. Complementa a [`REGLAS.md`](./REGLAS.md).

---

## 1. Visión Temática (Gótico Ritualista)

- **Atmósfera:** horror oscuro, gótico y **ritualista chino y japonés** — sellos de cinabrio, talismanes *ofuda* / *fu*, tinta *sumi-e*, incienso funerario, cuerdas *shimenawa*, puertas *torii* / santuarios olvidados y biología abisal (alejado de la fantasía elemental genérica de *fuego / agua / viento*).
- **Paleta base:** papel hueso/blanco roto, piedra neutra y tinta/vacío absoluto de alto contraste (ver `REGLAS.md` y `ESTILO_VISUAL.md`).
- **Acento cromático reservado (Rojo Sangre / Cinabrio):** `#861A1E` / `#480F12` reservado de forma muy selectiva para sellos rituales, momentos de impacto, sacrificio, élites y mutaciones de la Doctrina de Sangre — evitando saturar la pantalla para que conserve su fuerza visual.

---

## 2. Las 4 Doctrinas Centrales

Se fija **4 Doctrinas** como base definitiva para mantener identidad clara, evitar diluir el mazo de cartas y permitir builds con sinergias consistentes:

| Doctrina | Identidad temática | Rol mecánico principal | Señal visual |
| --- | --- | --- | --- |
| **Sangre** | Sacrificio, vitalidad corrupta, plagas, rituales carmesí | Robo de luz, explosiones en cadena, daño por bajas, riesgo/recompensa | Acentos de rojo sangre `#861A1E` muy puntuales, salpicaduras |
| **Hueso** | Anatomía física, marfil, espinas, carne abisal | Daño físico cercano/frontal, perforación, tamaño, empuje, velocidad | Blanco hueso `#FAF7F4` y siluetas de tinta densa |
| **Vacío** | Oscuridad, silencio, ecos, gravedad, ojos | Control de masas, ralentización, vórtices, clones, zona de luz | Tinta pura `#040405`, bordes 1-bit y recortes de oscuridad |
| **Tormenta** | Herejía eléctrica, arcos del vacío, descargas celestes | Cadenas, impactos dirigidos, cadencia, daño concentrado y anti-jefe | Trazos quebrados rígidos, destellos breves de alto contraste |

---

## 3. Clasificación de las 13 Mutaciones Actuales

> **Estado actual:** 11 activas + 2 pasivas (la mutación *Zarcillos látigo* fue eliminada).  
> **Nota:** Esta asignación sirve de base para etiquetar las cartas y diseñar pasivas/sinergias por Doctrina.

### Doctrina de Sangre
- **Parásitos buscadores** (`seeker_larvae`) — *Activa*: las bajas sueltan larvas que estallan en cadena.
- **Espasmo sombrío** (`frenzy_spasm`) — *Pasiva*: al recibir golpe estallas en gotas radiales.

### Doctrina de Hueso
- **Lenguas abisales** (`abyssal_tongues`) — *Activa*: captura y devora enemigos a distancia.
- **Patas de aguja** (`spindle_legs`) — *Pasiva*: velocidad y patas largas que perforan al caminar.
- **Órbita cortante** (`saw_orbit`) — *Activa*: masas orbitales que arrastran hordas.
- **Erupción de costillas** (`rib_eruption`) — *Activa*: filas de púas óseas que atraviesan olas.
- **Fauces abisales** (`abyss_maw`) — *Activa*: mordida frontal desgarrada de gran empuje.

### Doctrina de Vacío
- **Pulso de sombra** (`shadow_pulse`) — *Activa*: anillo rítmico que empuja y barre hordas.
- **Agujero de tinta** (`ink_vortex`) — *Activa*: vórtice que atrae y aplasta enemigos.
- **Ojo centinela** (`sentinel_eye`) — *Activa*: ojos flotantes que fijan y perforan amenazas.
- **Eco gemelo** (`twin_echo`) — *Activa*: sombras que repiten tus disparos.

### Doctrina de Tormenta
- **Rayo negro** (`chain_bolt`) — *Activa*: salta en cadena al impactar con el básico.
- **Descarga neural** (`neural_strike`) — *Activa*: arcos del vacío que caen en cadencia sobre grupos densos *(ajustada: cooldown 4.6→2.6s, hasta 5 arcos escalonados cada ~0.30–0.38s)*.

---

## 4. Pasivas y Reliquias por Doctrina (Por Diseñar)

La idea principal es añadir **pasivas específicas de Doctrina** (e ítems/reliquias futuras) para que elegir una rama tenga recompensa estratégica real:

- **Ejemplos de pasivas por Doctrina:**
  - **Sangre:** mayor recuperación de luz por racha de bajas, +daño de explosión, sacrificio (menos luz máxima a cambio de mucho daño).
  - **Hueso:** mayor alcance/tamaño de ataques físicos, +perforación, +empuje.
  - **Vacío:** menor cooldown de habilidades de Vacío, mayor duración de vórtices/efectos de control, +radio del aro de luz.
  - **Tormenta:** menor cooldown de Tormenta, +alcance de saltos/arcos, +probabilidad de descarga extra o crítico.
- **Pasivas universales** (que mezclan Doctrinas): cadencia general, velocidad de movimiento, imán/alcance de luz.

---

## 5. Sistema de Cartas y Decisiones Pendientes

- **Implementado:** selección ponderada en `src/game/mutations.ts`:
  - Prioriza mejorar mutaciones ya equipadas (`×2.2` en niveles 1–3, `×1.55` en nivel 4).
  - Empuja ligeramente a las pasivas (`×1.65` mientras falten por llenar) y limita a máximo 1 pasiva por tirada cuando hay activas disponibles.
  - Asegura al menos 1 activa en los primeros niveles.
  - Reduce temporalmente el peso (`×0.45`) de las cartas ignoradas en la subida anterior.
- **Pendiente de definir:**
  - **Rareza** (común / rara / profana) una vez que exista un mazo más grande de cartas.
  - **Sinergias / Fusiones** entre Doctrinas (ej. *Sangre + Tormenta*, *Vacío + Hueso*).
  - **Representación visual** de cada Doctrina en las cartas (`InkBlotCard`) — símbolo/sello pequeño en la esquina o marca discreta.

---

## 6. Hoja de Ruta (Paso a Paso)

1. ~~Ajustar Descarga neural (cooldown + cadencia escalonada)~~ ✅
2. **Etiquetar las 13 mutaciones con su Doctrina** y sumar el primer lote de **pasivas por Doctrina** (equilibrando el ratio actual de 11 activas vs 2 pasivas).
3. **Sistema de rareza** (cuando el mazo ya tenga suficiente variedad).
4. **Nuevos enemigos con roles distintos** (tirador, drenador de luz, enemigo que se divide, blindado) integrados por capítulos de reloj en `enemyRegistry.ts`.
5. **Nuevos ataques y fases del jefe** para escalar el combate largo.
6. **Posibles fusiones entre Doctrinas** y uso puntual del acento rojo sangre en hitos ritualistas.
