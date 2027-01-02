# Mapa Campus UABC

Encontrar un edificio en el Campus Sauzal de la Universidad Autónoma de Baja California (UABC), en Ensenada, es difícil para quien no lo conoce. La mayoría de los edificios no tiene un nombre, sino una clave, como E12.

Este mapa 3D interactivo ayuda a encontrar el edificio que se necesita y a llegar a él. La persona lo busca por su clave, su facultad o sus servicios, y el mapa le muestra su ubicación y resalta su destino. La búsqueda y la navegación funcionan en el navegador del teléfono o de la computadora, sin instalar nada ni crear una cuenta.

**[Abrir el mapa →](https://mapa.campusuabc.workers.dev/)**

---

## Vista general

![Vista general del campus en 3D, con sus edificios, calles y mar, y personas simuladas](docs/images/campus-overview.png)

![Vista general del campus de noche, con las ventanas y los faroles encendidos, y personas simuladas](docs/images/campus-night.png)

---

## Edificios y navegación

| Ficha de un edificio                                                                                                                                 | Navegación                                                                                                                                                                                                                |
| ---------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| ![Edificio E40 (DIB) seleccionado, con una ficha que muestra su categoría, sus servicios y el botón "Cómo llegar"](docs/images/building-details.png) | ![Mapa del campus con el edificio E40 (DIB) resaltado en azul como destino, la figura de la persona que navega y un panel para ver el destino, terminar la navegación o buscar otro edificio](docs/images/directions.png) |

---

## Personas en el mapa

![Mapa del campus con el panel de Personas, la figura de la persona que comparte su ubicación con su nombre, personas simuladas y nubes que indican quién tiene una nota](docs/images/presence.png)

---

## En el teléfono

<img src="docs/images/mobile.png" width="360" alt="Mapa del campus en la pantalla de un teléfono, con la figura de la persona que comparte su ubicación, personas simuladas, el botón &quot;¿Dónde estoy?&quot;, el del menú de opciones y un panel con la búsqueda y los accesos directos">

---

## El problema

El campus es extenso y reúne decenas de edificios, con aulas, laboratorios, oficinas y servicios de distintas facultades. Por eso no siempre es fácil identificar el edificio que se busca ni llegar a él. El problema afecta a dos públicos:

- **Visitantes:** suelen conocer el trámite o el servicio que buscan, pero no el edificio que lo ofrece. Las indicaciones que reciben en el campus suelen limitarse a una clave y una dirección aproximada. Como hay varios edificios en la misma zona, pueden necesitar pedir indicaciones más de una vez.
- **Estudiantes de nuevo ingreso:** no siempre conocen la clave del edificio al que deben ir y, aunque la conozcan, pueden no saber dónde se encuentra.

---

## Funciones

### Modelo 3D del campus

El mapa representa en 3D los 48 edificios del campus, con su contorno y ubicación. Se puede girar, inclinar y acercar, y su iluminación sigue la hora local. La vista general muestra cómo se distribuyen los edificios, los caminos peatonales y las calles, y qué hay alrededor de cada edificio. Así, una persona puede ubicarse aunque no conozca el campus.

### Búsqueda de edificios

La búsqueda localiza un edificio por su clave, nombre, facultad, instituto o servicio, y lo muestra en el mapa. La ficha del edificio reúne esos datos y ofrece un enlace directo para compartirlo. Los edificios también se filtran por categoría, como aulas, laboratorios o administración.

### Navegación hasta el edificio

El mapa resalta el edificio destino y muestra la ubicación de la persona, que se actualiza durante el recorrido. Así, la persona ve hacia dónde avanzar y distingue su destino de los demás edificios.

### Ubicación propia

El botón "¿Dónde estoy?" muestra la ubicación de la persona en el mapa. Así, la persona puede orientarse en el campus al ver qué edificios tiene cerca.

### Personas

Quien inicia sesión con una cuenta institucional de la UABC puede compartir su ubicación y aparecer en el mapa como una figura animada, con una nota si lo desea. Compartir es voluntario.

---

## Documentación

| Documento                                                | Contenido                                                                                                                                    |
| -------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| [`CONTRIBUTING.md`](CONTRIBUTING.md)                     | **Guía de contribución:** desarrollo local, pruebas, convenciones, flujo de trabajo y publicación del sitio.                                 |
| [`GLOSSARY.md`](GLOSSARY.md)                             | **Glosario:** términos del proyecto.                                                                                                         |
| [`docs/PRD.md`](docs/PRD.md)                             | **Requisitos del producto:** usuarios, alcance y requisitos con sus criterios de aceptación.                                                 |
| [`docs/adr/`](docs/adr/)                                 | **Decisiones de arquitectura:** cada decisión técnica con las opciones consideradas y sus consecuencias.                                     |
| [`docs/campus-data.md`](docs/campus-data.md)             | **Datos del campus:** edición y esquema de `campus.geojson`.                                                                                 |
| [`docs/platform-settings.md`](docs/platform-settings.md) | **Configuración de las plataformas:** ajustes de GitHub, Cloudflare y Google, con su efecto y su motivo, y cómo cerrar el acceso a Personas. |

---

## Tecnologías

| Tecnología                | Uso                                                         |
| ------------------------- | ----------------------------------------------------------- |
| TypeScript                | Lenguaje del proyecto                                       |
| Three.js                  | Escena 3D del campus                                        |
| Tailwind CSS              | Estilos de la interfaz                                      |
| Vite                      | Servidor de desarrollo y compilación del sitio              |
| GeoJSON                   | Datos de los edificios, los caminos peatonales y las calles |
| Cloudflare Workers        | Publicación del sitio y hub de Personas                     |
| Durable Objects           | Posiciones de la función Personas                           |
| Google con OpenID Connect | Inicio de sesión en Personas                                |

---

## Atribución

Los datos cartográficos derivan de OpenStreetMap (© OpenStreetMap contributors).
