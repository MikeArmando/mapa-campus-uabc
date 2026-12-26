# Representar el campus como un diorama con Three.js

El mapa requiere un estilo de caricatura: sombreado por bandas, contornos de tinta y figuras propias. El campus es un área finita, por lo que no necesita un motor de mapas del mundo. El proyecto usa Three.js directamente y dibuja el campus como un diorama.

## Opciones consideradas

- **MapLibre GL JS con `fill-extrusion`**: ofrece un mapa con teselas y edificios con altura. Se descartó porque el sombreado por bandas, los contornos y las figuras requerirían capas personalizadas.
- **CesiumJS con Photorealistic 3D Tiles de Google**: ofrece un aspecto fotorrealista. Se descartó porque no es el estilo buscado y requiere una cuenta de facturación.

## Consecuencias

- El proyecto implementa la proyección de coordenadas, la cámara y las etiquetas. La proyección está en [`src/geo/georef.ts`](../../src/geo/georef.ts).
- Los contornos duplican la geometría de cada edificio. Los contornos y las sombras están siempre activos. El modo ligero reduce su resolución.
