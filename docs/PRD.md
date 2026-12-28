# PRD: Mapa Campus UABC

Este documento define qué debe hacer Mapa Campus UABC, el mapa 3D del Campus Sauzal, y para quién. Las decisiones técnicas están en [`docs/adr/`](./adr/) y los términos en [`GLOSSARY.md`](../GLOSSARY.md).

## Problema

El [README](../README.md#el-problema) describe el problema que resuelve el mapa y a quién afecta.

## Usuarios

- **Principales:** estudiantes de nuevo ingreso y visitantes que buscan un edificio.
- **Secundarios:** el resto de la comunidad de la UABC.

Cualquier persona puede abrir el mapa en su teléfono con un código QR colocado en el campus.

## Objetivos

1. Una persona que no conoce el campus encuentra un edificio por su clave o por el nombre de lo que busca, y llega hasta él.
2. Una persona de la comunidad ve cuántas personas comparten su ubicación y dónde están.

## Criterios de éxito

- En una prueba con 5 personas que no conocen el campus, al menos 4 encuentran en el mapa, en menos de un minuto, el edificio que corresponde a una clave o a un servicio, y llegan a él sin pedir indicaciones.
- En una prueba con 5 personas de la UABC, al menos 4 dicen, sin ayuda, cuántas personas comparten su ubicación y señalan en el mapa dónde está una de ellas.

## Requisitos

### Mapa

El mapa muestra los edificios del campus y ayuda a llegar a ellos. Es público y no requiere iniciar sesión.

| ID   | Requisito                                                                                         | Criterio de aceptación                                                                                                                                                                                                           |
| ---- | ------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| M-1  | El mapa muestra el campus en 3D y permite girar, inclinar y acercar la vista.                     | Las tres acciones funcionan con ratón y con pantalla táctil.                                                                                                                                                                     |
| M-2  | La búsqueda encuentra un edificio por su nombre o su clave.                                       | "e12" y "biblioteca" devuelven el edificio correspondiente.                                                                                                                                                                      |
| M-3  | La búsqueda encuentra un edificio por las facultades y los servicios que contiene.                | El nombre de una facultad devuelve todos sus edificios. El nombre de un servicio devuelve los edificios que lo contienen.                                                                                                        |
| M-4  | Los edificios se filtran por categoría.                                                           | Al elegir una categoría, el mapa resalta solo sus edificios.                                                                                                                                                                     |
| M-5  | La ficha de un edificio muestra su nombre, su categoría, su facultad o instituto y sus servicios. | La ficha de un edificio con todos los datos los muestra. La ficha omite la facultad o el instituto si solo se conocen los servicios. Si faltan los servicios, o todos los datos, indica "Sin información por ahora".             |
| M-6  | Cada edificio tiene un enlace directo.                                                            | El enlace abre el mapa con el edificio seleccionado.                                                                                                                                                                             |
| M-7  | Los ajustes permiten reducir la carga gráfica.                                                    | Al activar el modo ligero, los vehículos, las nubes y los arbustos desaparecen sin recargar la página. Al desactivarlo, vuelven a aparecer.                                                                                      |
| M-8  | El mapa muestra la atribución a OpenStreetMap.                                                    | La atribución es visible en escritorio y en teléfono.                                                                                                                                                                            |
| M-9  | La iluminación refleja la hora real en el campus.                                                 | De día el mapa se ve iluminado y de noche, oscuro, sin importar la zona horaria del dispositivo.                                                                                                                                 |
| M-10 | La ficha de un edificio permite iniciar la navegación hacia él.                                   | Una persona sin sesión iniciada toca "Cómo llegar" en la ficha y acepta el aviso. El panel de la navegación muestra el nombre de ese edificio.                                                                                   |
| M-11 | Antes de usar la ubicación, un aviso explica la navegación y pide aceptarla.                      | El aviso indica que nadie más ve la ubicación. Si la persona ya comparte en Presencia, indica que cualquier persona con cuenta de la UABC puede verla. Sin aceptar, el mapa no pide el permiso de ubicación.                     |
| M-12 | La navegación muestra a la persona su ubicación y el edificio destino.                            | El mapa actualiza la ubicación cuando la persona avanza. El edificio destino queda resaltado y se distingue de los demás. Al centrar la vista en la persona, la vista sigue a la persona hasta que esta mueve la vista.          |
| M-13 | La ubicación y el destino de la navegación no salen del dispositivo.                              | El navegador no guarda ninguno de los dos ni envía el destino a un servidor del proyecto. Solo envía la ubicación si la persona comparte en Presencia.                                                                           |
| M-14 | La persona detiene la navegación cuando quiera.                                                   | Al detenerla, el edificio deja de estar resaltado como destino y la navegación deja de leer la ubicación.                                                                                                                        |
| M-15 | El mapa muestra vehículos decorativos en movimiento, que no representan tráfico real.             | Circulan solo por la carretera principal, la rueda del campus y los accesos que las unen. El modo ligero los oculta.                                                                                                             |
| M-16 | El botón "¿Dónde estoy?" muestra a la persona dónde está en el mapa.                              | Una persona sin sesión iniciada toca el botón y da el permiso de ubicación. Su figura aparece donde la ubica su GPS y la vista se centra en ella. Al tocarlo otra vez, la figura desaparece y el mapa deja de leer la ubicación. |
| M-17 | La ubicación propia no sale del dispositivo.                                                      | Si la persona no comparte en Presencia, el navegador no la envía a un servidor del proyecto. Tampoco la guarda. Si la persona ya comparte en Presencia, el mapa muestra una sola figura e indica que los demás la ven.           |
| M-18 | El mapa explica por qué no puede mostrar la ubicación propia.                                     | Aparece un mensaje distinto si falta el permiso, si la señal es débil y si la persona está fuera del mapa.                                                                                                                       |
| M-19 | En un teléfono, el panel de la navegación se pliega para descubrir el mapa.                       | Con el teléfono en vertical o acostado, tocar el mapa deja una barra con el nombre del destino. Mover o acercar la vista no pliega el panel. Tocar la barra lo abre. En escritorio, el panel siempre está abierto.               |
| M-20 | El panel de la navegación muestra los servicios del edificio destino.                             | Si se conocen los servicios, muestra los mismos que la ficha. Si no se conocen, muestra la facultad o el instituto. Si no hay datos, o solo repiten el nombre del edificio, el panel no muestra nada en su lugar.                |
| M-21 | La ubicación propia sigue encendida al recargar la página.                                        | Con la ubicación propia encendida, al recargar la figura vuelve sin tocar el botón y la vista no se centra en ella. Si la persona la apagó antes, sigue apagada. Al recargar durante la navegación, el destino no vuelve.        |

### Presencia

Presencia muestra a las personas que comparten su ubicación como figuras animadas sobre el mapa. Requiere una cuenta institucional de la UABC.

| ID   | Requisito                                                                                                      | Criterio de aceptación                                                                                                                                                                                                                                                   |
| ---- | -------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| P-1  | Solo las cuentas institucionales de la UABC acceden a Presencia.                                               | Una cuenta institucional entra. Una cuenta personal de Google y un token inválido son rechazados.                                                                                                                                                                        |
| P-2  | Compartir la ubicación es voluntario y está desactivado al inicio.                                             | Sin consentimiento, el navegador no envía ninguna ubicación. Antes de aceptar, la ventana del consentimiento dice que puede verla cualquier persona con cuenta de la UABC y enlaza al aviso integral.                                                                    |
| P-3  | Cada persona que comparte aparece como una figura en la posición que da su GPS.                                | La figura no se desplaza a propósito para ocultar la posición y solo camina cuando la posición cambia. Si la posición está dentro de un edificio, la persona aparece en una tarjeta sobre el edificio. Las personas que están en el mismo edificio comparten la tarjeta. |
| P-4  | La figura propia se distingue de las demás.                                                                    | La figura propia lleva la etiqueta "Tú" y un color de cuerpo que ninguna otra figura usa.                                                                                                                                                                                |
| P-5  | Las figuras son anónimas de forma predeterminada.                                                              | Si la persona no eligió mostrar su nombre, su perfil dice "Cimarrón anónimo". Los demás no reciben su nombre, su correo ni el identificador de su cuenta.                                                                                                                |
| P-6  | Una persona puede elegir que su figura muestre el nombre de su cuenta de Google.                               | Al activar la opción, los demás ven el nombre. La opción está desactivada al inicio y se apaga cada vez que la persona deja de compartir, pero no al recargar la página. La foto y el correo nunca se muestran.                                                          |
| P-7  | Toda persona con sesión iniciada ve a quienes comparten, aunque no comparta su ubicación ni esté en el campus. | Una persona fuera del campus ve las figuras, los nombres mostrados y las notas, y no aparece en el mapa de los demás. Sin sesión iniciada, el servidor no envía ningún dato de Presencia.                                                                                |
| P-8  | El mapa muestra a toda persona con sesión iniciada cuántas personas comparten.                                 | El número coincide con las posiciones vigentes.                                                                                                                                                                                                                          |
| P-9  | La persona deja de compartir cuando quiera.                                                                    | Su figura desaparece para los demás en la siguiente instantánea.                                                                                                                                                                                                         |
| P-10 | La ubicación se comparte solo dentro de la geocerca y con la página visible.                                   | Dentro de la geocerca y con la página visible, el navegador envía la ubicación. Al salir de la geocerca u ocultar la página, el navegador deja de enviar la ubicación.                                                                                                   |
| P-11 | El sistema no guarda un historial de ubicaciones.                                                              | Cada posición nueva reemplaza a la anterior. Una posición sin actualizar caduca a los 45 segundos. El servidor no entrega posiciones reemplazadas ni caducadas.                                                                                                          |
| P-12 | Las figuras cercanas se saludan con la mano.                                                                   | Dos figuras a menos de 8 metros se saludan por intervalos. A 8 metros o más, no se saludan. El saludo es solo una animación: no muestra texto ni envía datos.                                                                                                            |
| P-13 | Quien comparte su ubicación puede escribir una nota.                                                           | El campo para escribir la nota aparece solo mientras la persona comparte. Una burbuja con un icono aparece por intervalos sobre quien tiene una nota. Al tocar a una persona, se abre su perfil con su nota y, si eligió mostrarlo, su nombre.                           |
| P-14 | La nota contiene solo texto, de hasta 80 caracteres. Tocar una dirección web escrita en ella no la abre.       | El servidor acepta una nota de 80 caracteres sin enlaces. Rechaza una de 81 caracteres o con un enlace común, como `https://…`, `www.…` o `ejemplo.com`. Al tocar una nota, no se abre ninguna página.                                                                   |
| P-15 | La nota se borra cuando la persona deja de compartir.                                                          | Los demás dejan de ver la nota en la siguiente instantánea. Si la persona vuelve a compartir, aparece sin nota. Recargar la página no borra la nota.                                                                                                                     |
| P-17 | Toda persona con sesión iniciada puede reportar la nota de otra.                                               | Con reportes de 1 o 2 cuentas, la nota se oculta solo para quienes la reportaron. Con reportes de 3 cuentas distintas, se borra para todos. Los reportes se pierden al cerrarse la conexión del autor, también si recarga la página.                                     |
| P-18 | El aviso de privacidad se puede leer antes de iniciar sesión, sin tapar el botón para entrar.                  | En un teléfono en vertical y en escritorio, el botón para iniciar sesión y el del aviso de privacidad se ven sin desplazar el panel. El segundo muestra el aviso simplificado, que enlaza al integral.                                                                   |
| P-19 | Con más de 125 personas, el mapa muestra grupos en lugar de figuras.                                           | Con 125 personas que comparten, el mapa muestra figuras. Con 126, muestra grupos y los perfiles no se pueden abrir.                                                                                                                                                      |
| P-20 | Compartir la ubicación continúa al recargar la página.                                                         | Al recargar, la figura vuelve con la misma nota y la misma opción de mostrar el nombre, y un mensaje indica que la persona sigue compartiendo. No vuelve si la persona dejó de compartir antes, si abre el mapa en otra pestaña o si su sesión ya no es la misma.        |

## Fuera de alcance

- Trazar la ruta a pie hasta un edificio. Una ruta confiable exige registrar y mantener al día todos los pasos y callejones del campus. Para ubicarse, basta con ver la ubicación propia y el edificio destino.
- Seguimiento de la ubicación en segundo plano.
- Mostrar o estimar a personas que no comparten su ubicación.
- Indicar en qué piso de un edificio está una persona.
- Listas de amigos, conversaciones y perfiles con más datos que el nombre y la nota.
- Mapas interiores de los edificios.
- Aplicación nativa para iOS o Android.

## Relación con la UABC

El mapa es un proyecto independiente. La UABC no lo opera.
