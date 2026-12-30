# Guía de Rendimiento para Enemigos, Minijefes y Jefes

Documento operativo basado en mediciones reales de **Umbra** en móvil de gama media-baja (**Mali-G52 MC2**, producción en Vercel). Todo nuevo enemigo, élite, minijefe o coloso debe cumplir estas pautas antes de integrarse.

---

## 1. Presupuesto Objetivo (60 FPS en Mali-G52 MC2)

- **Frame total:** `<= 16.67 ms` (`p95 <= 16.7 ms` en partidas sostenidas de 2–5 min).
- **CPU Update:** `<= 2.5 ms` en horda densa (200+ enemigos).
- **JS Render:** `<= 3.0 ms`.
- **WebGL (`app.renderer.render`):** `<= 5.5 ms` en calma/oleada normal; `<= 8.0 ms` con jefe y aros temporales simultáneos.
- **Draw calls:** `<= 12` en horda normal, `<= 16` con jefe/minijefe y efectos activos.
- **Subidas a GPU (`upl`):** `<= 0.5 ms` en promedio, sin picos de subida en caliente cuando aparece un jefe.
- **Tirones:** `0` frames `> 100 ms` durante combate activo (evitar compilaciones de shaders o decodificaciones de imagen en mitad de la partida).

---

## 2. Reglas para Enemigos Comunes y Élites

1. **Un solo atlas compartido (1 batch GPU):**
   - Todo enemigo común debe dibujarse con **1 `Sprite`** preasignado desde `GameAtlas`.
   - Excepciones multisegmento (como el **Gusano**, 3 sprites por entidad) deben usar una piscina fija separada (`wormExtraSprites`) con *culling* obligatorio y cuota baja en recetas de oleada.
2. **Cero geometría extra por enemigo:**
   - Evitar dibujar líneas de telegrafía, destellos orbitantes o `rect`/`circle` por enemigo dentro de `fxGfx` en cada frame. Si un enemigo requiere aviso visual, usar **vibración/escala/textura del atlas** (como el Embistidor actual).
3. **Lógica mínima y plana (Cero GC):**
   - Guardar estados en `Float32Array`/`Uint8Array` preasignados en `EnemyPool`.
   - No usar `.map()`, `.filter()`, `new` ni closures dentro de `update()`.
   - En enemigos especiales no hostiles (como el **Portador**), usar un camino temprano (`continue`) que evite separación, persecución y cálculos trigonométricos innecesarios.
4. **Eventos al morir seguros (colas fijas):**
   - Todo efecto al morir (división de **Maraña Madre**, explosión de **Núcleo Rojo**, recompensa de **Portador**) debe encolarse mediante métodos de `EnemyPool` (`queueMotherSplit`, `queueCoreBlast`) para que funcione **tanto si muere por daño como si es devorado con la lengua**.
   - Si un enemigo genera crías en el punto de muerte, asignarles inmunidad breve (`spawnInvuln`) para que el mismo rayo, pulso o explosión no las elimine instantáneamente.
5. **Cuadrícula espacial:**
   - Mantener `SPATIAL_GRID_DIM` suficiente para cubrir el radio visible en los niveles altos de zoom (actualmente `44 × 24` = `±528` unidades).

---

## 3. Reglas para Minijefes

1. **Cero filtros GPU personalizados por defecto:**
   - Representar estados (daño, furia, carga, oscuridad) mediante **tinte (`tint`), opacidad (`alpha`), escala o frames del atlas**, nunca acoplando `Filter`s que fuercen texturas intermedias (*RenderTargets*).
2. **Geometría y piscinas acotadas:**
   - Preasignar `Graphics`, `Sprite`s, rayos y proyectiles al arrancar; prohibido crear/destruir nodos durante el combate.
   - Limitar las primitivas vectoriales por frame; si un ataque supera ~120 triángulos dinámicos o varios trazos simultáneos, pasar su cuerpo a textura pre-horneada.
3. **Separación visual limpia:**
   - Mantener sombra y cuerpo dentro de la capa existente (`mbBodyLayer`) sin añadir máscaras stencil extra por minijefe.
4. **Warm-up obligatorio:**
   - Si usa texturas o sonidos exclusivos, precargarlos y decodificarlos en `preloadGameAssets()`, nunca en el frame exacto del spawn.

---

## 4. Reglas para Jefes (Colosos)

1. **No usar filtros de pantalla completa permanentes:**
   - Los flashes de negativo o destello blanco (`DisfigurePostFilter`) se acoplan **solo** mientras duran (`invert > 0.004 || whiteout > 0.004`). Preferir un rectángulo plano superpuesto si solo se necesita destello.
2. **Cuidar el costo de `BossLightFilter` y capas de sombra:**
   - Cualquier filtro sobre el contenedor del jefe fuerza un *RenderTarget* extra y es la principal causa de saltos de `gl 5 ms → 12 ms` (`dc 12 → 17`) cuando cruza el aro.
   - Si se añade un nuevo coloso, probar primero **sin filtro** usando sombreado/alpha directo por distancia al centro del aro. Si el filtro es imprescindible para la identidad visual, mantener `resolution <= 0.75` y **desactivarlo cuando esté lejos o fuera de pantalla**.
3. **Mallas y texturas estables:**
   - Reutilizar los mismos `MeshGeometry` y buffers `Float32Array`; actualizar solo `aPosition` cuando el jefe sea visible.
   - Prohibido reconstruir `CanvasSource` o llamar `putImageData` en cada frame para partes del jefe.
4. **Oleadas + Jefe coordinados:**
   - Evitar coincidir en el mismo frame la muerte masiva de oleada, el spawn del jefe y un flash en negativo; escalonar las transiciones para evitar picos combinados en CPU/GPU.

---

## 5. Checklist Antes de Aprobar una Nueva Entidad

1. **Prueba real en producción (Vercel / móvil físico), nunca solo en iframe de preview:**
   - El entorno de preview puede introducir `20+ ms` de espera artificial en `Espera GPU/VSync`.
2. **Abrir el `Profiler` durante al menos 2 minutos** (incluyendo el momento exacto de aparición y muerte):
   - `Frame p95 <= 16.7 ms` en horda normal.
   - Sin picos `> 50 ms` ni `upl > 5 ms` en el spawn.
   - `DrawCalls` totales dentro del presupuesto.
3. **Aislamiento A/B si hay caída:**
   - Usar el botón **Barrido** con la entidad ya visible en pantalla (esperar a que la escena esté estable antes de empezar el barrido para no mezclar cambios de fase).
4. **Verificación de código:**
   - Cero `new`, `.map()`, `.filter()`, `forEach` o `Graphics` recreados dentro de `update`/`render`.
   - Encolado de muerte compatible con **daño directo, área y lengua depredadora**.
   - Todos los temporizadores y contadores (`targetCount`, `spawnInvuln`, colas pendientes) limpiados en `reset()`.
