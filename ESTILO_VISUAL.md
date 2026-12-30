# Estilo Visual de Umbra — Tinta Sumi-e y Pincel Seco

Referencia oficial de dirección de arte para menús, fondos, contenedores de interfaz y futuras ilustraciones de **Umbra**. Complementa a [`REGLAS.md`](./REGLAS.md) y [`DOCTRINAS.md`](./DOCTRINAS.md).

---

## 1. Imagen de Referencia Aprobada

- **Archivo local:** `/assets/aistudio/552833794_1798466599375715_8c2024d0.jpg`
- **Por qué funciona:** se siente 100% física, orgánica e imperfecta (cerdas reales, papel de algodón prensado en frío, salpicaduras crudas y negro tinta profundo). Rompe por completo el look plástico/digital de IA y conecta de forma directa con la tinta viva y el suelo hueso de la partida.

---

## 2. Prompt Maestro Original (Guardado Íntegro)

```text
Vertical 9:16 minimalist sumi-e black ink wash and dry-brush illustration on rough cold-press paper. A towering ambiguous abyssal shadow silhouette resembling an ancient weathered shrine archway emerging from pale cold bone-white fog, surrounded by total pitch black void. Visible coarse bristle strokes, imperfect jagged ink splatters, uneven organic edges, raw analog paper grain. Completely sharp and crisp throughout, no blur, no soft airbrushed gradients, no 3D render look, strictly black and muted bone white monochrome. Large calm dark breathing room around the center and bottom for UI text. No characters, no faces, no text, no logos.
```

---

## 3. ADN del Estilo (Qué Conservar Siempre)

- **Técnica:** tinta china (*sumi-e*) + pincel seco (*dry-brush*) sobre papel rugoso prensado en frío (*rough cold-press paper*).
- **Textura:** grano analógico real, trazos ásperos con cerdas visibles, salpicaduras irregulares y bordes rotos/orgánicos.
- **Imaginario cultural:** oscuro, gótico y **ritualista chino y japonés** — arquitectura de santuario y tumbas (*torii* fracturados, faroles de papel sin rostro, arcos antiguos de piedra), talismanes caligráficos (*ofuda* / *fu*), sellos lacrados de cinabrio (*hanko*), cuerdas trenzadas (*shimenawa*), incienso, cuentas de oración (*juzu*), abanicos/sombrillas rotas y papel *shikigami*.
- **Paleta:** estrictamente negro tinta/vacío y blanco hueso apagado (más un acento rarísimo de rojo sangre/cinabrio `#861A1E` solo para sellos, hitos de la Doctrina de *Sangre*, élites o jefes).
- **Contraste:** nítido y crudo en toda la imagen; **sin desenfoque digital**, **sin degradados tipo aerógrafo** y **sin brillo 3D**.
- **Composición:** amplias zonas limpias de negro profundo o papel hueso para que la tipografía y los botones respiren.

> **Nota sobre arquitectura y símbolos:** mantener siempre la estética **oscura, gótica y ritualista oriental (china y japonesa)** en sujetos, marcos y efectos (p. ej. *"ancient weathered torii shrine archway"*, *"tattered paper ofuda talisman"*, *"cracked cinnabar ritual seal"*, *"black ink censer releasing bone-white smoke"*, *"broken temple lantern"*). Evitar fantasía medieval occidental genérica o neón cyberpunk.

---

## 4. Prompt Negativo Recomendado

```text
blur, bokeh, depth of field, out of focus, text, logo, watermark, frame, border, colorful, orange, purple, neon, glowing eyes, 3d render, octane, unreal engine, glossy, plastic, hyperdetailed filigree, symmetrical mandala, anime, human face, flowers, soft airbrush
```

---

## 5. Aplicación Propuesta en UI y Contenedores

- **Menú principal:** fondo a pantalla completa en este estilo, con tipografía gótica/geométrica centrada en vertical. Si la parte superior es clara (papel hueso), el título puede ir en **tinta negra** sobre papel claro, o bien en blanco hueso sobre una zona superior oscurecida.
- **Menús de pausa / ajustes / derrota:** paneles con **bordes rasgados de pincel seco** (en lugar de rectángulos digitales lisos), fondo mate oscuro o papel hueso envejecido y separadores con trazos finos irregulares.
- **Cartas de mutación (`InkBlotCard`):** reforzar los marcos con trazo de pincel seco y reservar un pequeño sello en tinta o rojo sangre para identificar su **Doctrina**.
- **Rendimiento móvil:** implementar bordes/texturas mediante imágenes pequeñas reutilizables o máscaras ligeras en caché CSS/SVG, nunca con filtros pesados en tiempo real durante la partida.

---

## 6. Plantilla Reutilizable para Nuevos Assets

```text
[ASPECT RATIO] minimalist sumi-e black ink wash and dry-brush illustration on rough cold-press paper. [SUJETO / OBJETO / MARCO] emerging from pale cold bone-white fog, surrounded by total pitch black void. Visible coarse bristle strokes, imperfect jagged ink splatters, uneven organic edges, raw analog paper grain. Completely sharp and crisp throughout, no blur, no soft airbrushed gradients, no 3D render look, strictly black and muted bone white monochrome. Large calm breathing room for UI text. No characters, no faces, no text, no logos.
```
