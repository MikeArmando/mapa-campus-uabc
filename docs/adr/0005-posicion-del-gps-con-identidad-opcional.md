# Mostrar la posición del GPS con identidad opcional

La función Personas muestra a cada persona en la posición que da su GPS, sin desplazarla ni agruparla por zona para ocultarla. Las figuras son anónimas y cada persona puede elegir que la suya muestre el nombre de su cuenta de Google. Toda persona con sesión iniciada ve a quienes comparten, aunque no comparta su ubicación ni esté en el campus. El GPS de un teléfono ya es impreciso: su error típico es de [4.9 m a cielo abierto](https://archive.gps.gov/systems/gps/performance/accuracy/) y aumenta cerca de edificios y árboles.

## Opciones consideradas

- **Posición aproximada por zona**: dificulta seguir a una persona. Se descartó porque agrega una función y aleja la figura del lugar real.
- **Figuras siempre anónimas**: reduce el riesgo de acoso. Se descartó porque impide que una persona elija mostrarse.
- **Mostrar a los demás solo a quien comparte**: quien mira también queda a la vista. Se descartó porque impide consultar el mapa desde fuera del campus, y porque no detiene a quien falsifica su GPS.

## Consecuencias

- El anonimato es limitado. Con pocas personas en el campus, alguien puede reconocer a otra por el lugar donde está o seguir su figura.
- Cualquier cuenta de la UABC puede ver a quienes comparten sin que ellos lo sepan. La única barrera es la cuenta institucional que exige el [ADR 0004](./0004-cuenta-institucional-de-google.md).
- El aviso de privacidad debe explicar ambos límites y no puede prometer anonimato total.
- Las coordenadas se redondean a 5 decimales, cerca de 1 m. El redondeo descarta dígitos sin valor práctico y no oculta la posición.
