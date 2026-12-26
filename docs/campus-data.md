# Datos del campus

Este documento explica cómo editar los datos del mapa y qué significa cada propiedad.

El mapa carga las geometrías desde [`public/data/campus.geojson`](../public/data/campus.geojson) en coordenadas geográficas **WGS84 (`[lon, lat]`)**.

## Herramientas para editar

- **[geojson.io](https://geojson.io/)** (en el navegador):
  1. Arrastra `public/data/campus.geojson` al editor sobre imagen satelital.
  2. Ajusta los vértices de los polígonos o agrega edificios nuevos. Conserva las [propiedades requeridas](#esquema-de-propiedades).
  3. Descarga el archivo actualizado y reemplaza `public/data/campus.geojson`.
- **[QGIS](https://qgis.org/)** (en la computadora, con capas satelitales XYZ):
  1. Abre `public/data/campus.geojson` en sistema de referencia `EPSG:4326` (WGS84).
  2. Para alinear los contornos del campus, carga una capa base satelital o de OpenStreetMap.
  3. Edita la tabla de atributos.
  4. Exporta el archivo como GeoJSON (`EPSG:4326`).
- **[JOSM](https://josm.openstreetmap.de/)** (para contribuir también mejoras a OpenStreetMap):
  1. Descarga el área del Campus Sauzal (`31.8651, -116.6672`).
  2. Corrige las geometrías y las etiquetas en OpenStreetMap.
  3. Exporta las huellas y adáptalas al [esquema del proyecto](#esquema-de-propiedades).

## Esquema de propiedades

Propiedades de cada edificio (`Polygon`). Un patio abierto se dibuja como un anillo interior del polígono:

| Propiedad     | Tipo      | Requerida | Descripción                                                                                     |
| ------------- | --------- | --------- | ----------------------------------------------------------------------------------------------- |
| `id`          | `string`  | Sí        | Identificador único y estable (se usa en `?building=<id>`)                                      |
| `name`        | `string`  | Sí        | Nombre mostrado en la ficha y el buscador; es la clave (ej. `E12`) si el edificio no tiene otro |
| `shortName`   | `string`  | No        | Siglas o nombre corto (ej. `Biblioteca`, `Enología`). Se omite si es igual a `name`             |
| `category`    | `string`  | Sí        | `aulas`, `laboratorios`, `administracion`, `biblioteca`, `cafeteria`, `deportivo` u `otro`      |
| `faculty`     | `string`  | No        | Facultad a la que pertenece. Se omite si no pertenece a ninguna o si no está confirmada         |
| `institute`   | `string`  | No        | Instituto al que pertenece, en lugar de `faculty`                                               |
| `services`    | `string`  | No        | Servicios y espacios que contiene, separados por comas; se muestra tal cual                     |
| `levels`      | `integer` | Sí        | Número de niveles; define las filas de ventanas y no se muestra en la interfaz                  |
| `height`      | `number`  | Sí        | Altura total en metros; define el volumen del edificio y no se muestra en la interfaz           |
| `isContext`   | `boolean` | No        | `true` si es un [edificio de contexto](../GLOSSARY.md#mapa); no se puede buscar ni seleccionar  |
| `description` | `string`  | No        | Descripción breve para la ficha del edificio                                                    |

Los contornos de E23 y E24 son aproximados, porque se tomaron del croquis del campus. La altura de E24 es una estimación.

Las capas de entorno usan `kind`: `campus_boundary`, `road`, `path`, `green`, `pitch`, `parking` o `water`. En las vías (`road` y `path`), `width` es el ancho en metros y `roadClass` va de 0 (camino peatonal) a 3 (carretera). Una vía sobre un puente lleva `bridge: "yes"`, y el mapa la dibuja por encima de las que cruza. Dos vías se conectan solo si comparten un vértice con las mismas coordenadas.

> **Importante:** Si se modifica el polígono `campus_boundary` en `public/data/campus.geojson`, también hay que actualizar `CAMPUS_BOUNDARY_RING` en [`src/geo/georef.ts`](../src/geo/georef.ts) para que la geocerca coincida en el navegador y en el servidor. `npm test` comprueba que ambos polígonos sean iguales. El polígono no debe incluir viviendas.
