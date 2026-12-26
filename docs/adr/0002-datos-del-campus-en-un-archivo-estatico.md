# Servir los datos del campus desde un archivo estático

OpenStreetMap contiene las huellas de los edificios, pero sus datos del campus están incompletos, por ejemplo en los nombres. El proyecto mantiene su propio archivo, [`public/data/campus.geojson`](../../public/data/campus.geojson), derivado de OpenStreetMap y corregido a mano. La aplicación carga ese archivo y no consulta OpenStreetMap.

## Opciones consideradas

- **Consultar Overpass en cada carga**: mantiene los datos al día con OpenStreetMap. Se descartó porque el mapa dependería de servidores públicos que pueden estar saturados, y porque las correcciones manuales no tendrían dónde guardarse.

## Consecuencias

- Los cambios de OpenStreetMap no llegan al mapa hasta que alguien edita el archivo.
- [`export.geojson`](../../export.geojson) conserva la exportación original. Las pruebas la usan para detectar edificios desplazados y calles cortadas.
