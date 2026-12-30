# Reglas del Proyecto

Documento maestro de arquitectura, rendimiento, estética y convenciones. Toda nueva característica o sistema debe cumplir estas reglas sin excepción.

---

## 1. Plataforma y Alcance Exclusivo (Solo Celular)

- El juego está diseñado **únicamente para dispositivos móviles (pantalla táctil)**.
- **Prohibido** agregar código de escritorio: sin listeners de teclado (`keydown`/`keyup`), sin lógica de *hover*, sin rueda de ratón, sin barras laterales ni layouts pensados para monitor.
- Todas las entradas se gestionan con **Pointer Events** (`pointerdown`, `pointermove`, `pointerup`, `pointercancel`) y `touch-action: none` + `setPointerCapture`.
- El viewport usa `100dvh` / `100vw`, `overflow: hidden`, `user-select: none` y respeta zonas seguras (`env(safe-area-inset-*)`).
- La orientación y escala se adaptan dinámicamente al redimensionar o rotar la pantalla sin recargar ni recrear el motor.

---

## 2. Motor y Renderizado (PixiJS v8 + Atlas de Texturas en GPU)

- Motor único: **PixiJS v8** (`Application` con `init()` asíncrono) — **todo el apartado gráfico debe estar integrado de forma nativa en el grafo de escena de PixiJS** para escalar a hordas y proyectiles masivos sin saturar la CPU.
- **Sin shaders personalizados pesados ni filtros de postprocesado** (`BlurFilter`, `GlowFilter`, `DropShadowFilter`, `ColorMatrixFilter`, etc.).
- **Uso obligatorio de Atlas de Texturas (*Texture Atlases*) para entidades masivas:**
  - Enemigos, proyectiles, orbes, partículas masivas y cualquier elemento repetido **NO se dibujan línea a línea ni píxel a píxel en CPU cada frame**.
  - Al iniciar el juego se hornea una sola vez un **atlas en memoria** (`CanvasSource` con `scaleMode: 'nearest'`), incluyendo los cuadros de animación/ebullición (*boil*) y estados (normal, comestible, destello de daño), cortado en regiones `Texture` (`frame: new Rectangle(...)`) que comparten la misma textura base en GPU para agrupar *draw calls* (*sprite batching*).
  - Cada entidad reutiliza un `Sprite` preasignado de una piscina en un `Container` de PixiJS, actualizando solo `position`, `rotation`, `texture` y `visible`.
- **Recorte duro del aro de luz en GPU:** la capa masiva (`hordeLayer`) se recorta contra el aro de luz usando una máscara de PixiJS (`mask` circular pre-dibujada en `Graphics`, solo movida y escalada por frame, sin `.clear()`).
- **Buffer de píxeles acotado para elementos únicos:** solo el suelo/aro de luz/manchas y la criatura procedural metaball (con sus patas IK, zarcillos Verlet y lenguas) utilizan `Uint32Array` sobre `ImageData` (`CanvasSource` con `scaleMode: 'nearest'`). La criatura usa un sub-buffer compacto centrado en ella para minimizar la subida a GPU.
- La escala de píxel se mantiene limpia para conservar bordes duros y nítidos de *pixel art* real.
- El `antialias` del renderer permanece en `false`.
- El `resolution` del renderer se limita (`Math.min(window.devicePixelRatio || 1, 2)`) para no saturar GPUs móviles.
- Cuando la pestaña o app pierde visibilidad (`visibilitychange`), el bucle pausa la simulación para ahorrar batería y evitar saltos de `dt`.

---

## 3. Rendimiento y Gestión de Memoria (Cero GC en Tiempo Real)

- **Prohibido crear y destruir objetos dentro del bucle de actualización/render (`update` / `render`).**
  - Sin `new` por frame.
  - Sin `.map()`, `.filter()`, `.forEach()`, `.slice()`, *spread* (`{...a}`, `[...b]`) ni closures temporales dentro del tick.
  - Sin reconstruir `Graphics` (`.clear()` + redibujado) en cada frame; pre-dibujar geometría estática y moverla solo con `position`, `scale` y `visible`.
  - Sin crear ni destruir `Sprite` o `Texture` durante la partida; todas las piscinas visuales y físicas se preasignan al arrancar.
- **Estructuras planas preasignadas:** vectores, campos escalares (metaballs), cadenas Verlet, nodos IK y partículas usan `Float32Array`, `Int32Array` y `Uint32Array` inicializados una sola vez al arrancar.
- **Piscinas de objetos (`ObjectPool`) y `Sprite`s reciclables:** partículas de tinta, huellas en el suelo, enemigos y proyectiles se reutilizan desde piscinas de tamaño fijo mediante índices reciclados e indicador `active`.
- **Cuadrícula espacial fija para colisiones:** las colisiones proyectil–enemigo y la separación entre vecinos usan la cuadrícula espacial O(1) en lugar de recorridos O(N×M).
- **Cálculo acotado (*bounding boxes*):** al evaluar metaballs o cápsulas en el campo escalar, solo se iteran los píxeles dentro del radio efectivo de influencia de cada primitiva, nunca el buffer completo por cada nodo.
- **Delta time controlado:** `dt` siempre se limita (`Math.min(rawDt, 0.05)`) para impedir explosiones físicas tras pausas o tirones.

---

## 4. Dirección Estética (Blanco y Negro de Alto Contraste)

- **Paleta estricta (sin saturación agresiva ni colores neón):**
  - Oscuridad profunda / vacío: `#060607`
  - Masa viva / tinta pura (criatura): `#040405`
  - Luz / suelo hueso (blanco roto que no quema la vista): `#D8D2C6`
  - Detalle mínimo de suelo (grano / grietas dispersas): `#C1BBB0`
  - Sombra de huella / residuo sutil: `#A9A297`
- **Luz de corte duro:** el aro de luz **no usa degradados suaves**. Es un recorte circular pixelado nítido contra la oscuridad total, con una ligera deformación orgánica y un borde de punteado discreto (*dither* de 1 bit) en el límite exterior.
- **Lectura clara:** dentro del aro el suelo hueso hace resaltar al instante la silueta negra de la criatura; los ojos/núcleo en blanco roto comunican dirección, estado y personalidad sin añadir ruido visual.

---

## 5. Arquitectura del Personaje Procedural

El personaje es una única entidad viva y orgánica de alta calidad visual y fluidez táctil:

1. **Cuerpo metaball (campo escalar `Float32Array`):** núcleo principal con respiración y *squash-and-stretch*, abdomen trasero con retraso elástico, lóbulos orbitantes que se fusionan y separan, y gotas satélite que se desprenden al acelerar o girar brusco.
2. **8 patas procedurales con cinemática inversa (IK de 2 huesos):** puntos de apoyo anclados en el mundo real, ciclo de paso alternado que impide levantar patas adyacentes a la vez, proyección adelantada según la velocidad y unión fluida al cuerpo en el mismo campo metaball.
3. **3 zarcillos traseros Verlet:** cadenas de nodos integradas en `Float32Array` con inercia, oscilación orgánica y afinado hasta puntas de 1 píxel.
4. **Ojos expresivos reactivos:** ojo principal en hueso que sigue la dirección de movimiento con parpadeo orgánico y contracción al correr, acompañado de dos micro-ojos que se abren lentamente en reposo.
5. **Respuesta táctil:** inercia suave, aceleración inmediata al tocar, cámara con ligero adelanto (*look-ahead*) dentro del aro de luz y retroalimentación de peso mediante huellas y gotas recicladas desde sus piscinas.

---

## 6. Estructura de Código y Mantenimiento

- `src/game/constants.ts` — Paleta, tamaños de buffer, físicas y límites de piscinas.
- `src/game/pool.ts` — Utilidades de piscinas preasignadas sin basura de memoria (sin asignaciones por tick).
- `src/game/atlas.ts` — Generación única del atlas pixel-art (`CanvasSource` `nearest`) con texturas compartidas para enemigos, proyectiles y presas en GPU.
- `src/game/touchInput.ts` — Control táctil flotante de un pulgar (Pointer Events puros).
- `src/game/creature.ts` — Física del personaje (metaballs, IK de patas, zarcillos Verlet, ojos, piscinas de huellas y gotas).
- `src/game/renderer.ts` — Motor PixiJS v8: capa de suelo/aro, capa masiva en GPU con máscara y piscinas de `Sprite` del atlas, y capa compacta para la criatura procedural.
- `src/game/engine.ts` — Ciclo principal, pausa por visibilidad, redimensionado y limpieza de recursos.
- `src/App.tsx` — Contenedor móvil mínimo de pantalla completa que monta el motor y un aviso efímero de primer toque.

Toda nueva mecánica (enemigos, ondas de luz, proyectiles, mejoras) debe construirse como módulos desacoplados dentro de `src/game/` respetando este mismo patrón de **atlas compartido en PixiJS + datos planos + piscinas + cero GC en el tick**.
