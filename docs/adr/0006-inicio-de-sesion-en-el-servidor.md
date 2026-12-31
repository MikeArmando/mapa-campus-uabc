# Iniciar sesión en el servidor

La función Personas comprueba con Google que la cuenta es institucional, como exige el [ADR 0004](./0004-cuenta-institucional-de-google.md). Google entrega los datos de la cuenta en un ID token, que incluye el correo.

El inicio de sesión ocurre en el Worker, con el [flujo de código de autorización](https://developers.google.com/identity/openid-connect/openid-connect). El Worker recibe el ID token directamente de Google, lo verifica y lo descarta junto con el correo. Después crea una sesión propia en una cookie firmada. El navegador no recibe el ID token ni el correo, así que un código malicioso en la página no puede leerlos.

De la cuenta, la sesión solo conserva `sub`, que distingue a cada persona, y `given_name`, el nombre que la persona puede elegir mostrar. Los demás datos se descartan. El correo no se escribe en registros ni se envía al hub.

## Opciones consideradas

- **En el navegador, con el botón de Google**: requiere menos código y ningún secreto. Se descartó porque el ID token incluye el correo, y un código malicioso en la página podría leerlo y usarlo para enviar spam. Guardar el token solo en memoria no lo evita.
- **En el servidor, sin pedir el correo**: evitaría que el correo llegue al Worker. Se descartó porque Google no entrega `hd` sin el permiso `email`. Se comprobó el 24 de diciembre de 2026 con una cuenta institucional: con `openid profile`, `hd` no llegó en el ID token, aunque se pidió con el parámetro `claims`, ni en UserInfo. Con `openid email profile`, la misma cuenta recibió `hd` y `email_verified`.
- **En un servidor de Vercel**: ofrece la misma protección. Se descartó porque sus funciones [cierran las conexiones WebSocket al llegar a su duración máxima](https://vercel.com/docs/functions/websockets), de 5 minutos en el plan gratuito, y necesitan un almacén externo para compartir las posiciones. El Durable Object del [ADR 0003](./0003-hub-de-presencia-en-un-durable-object.md) no tiene esas limitaciones.
- **Con las sesiones en una base de datos**: permite anular una sesión antes de que caduque. Se descartó porque guardaría datos de las cuentas.

## Consecuencias

- El Worker también verifica la firma, el emisor, el Client ID, la vigencia y el `nonce` del ID token, y el origen de cada conexión.
- Un solo Worker sirve el mapa, el inicio de sesión y Personas. Así, la cookie pertenece a un solo origen.
- El Worker usa Hono para las rutas y las [cookies firmadas](https://hono.dev/docs/helpers/cookie).
- La cookie usa el prefijo `__Host-` y los atributos `HttpOnly`, `Secure` y `SameSite=Strict`. El código de la página no puede leerla.
- La sesión dura una hora. Al caducar, el hub cierra la conexión y la persona debe iniciar sesión otra vez. Cerrar sesión borra la cookie del navegador, pero una copia robada sirve hasta que caduca.
- El hub local debe aceptar la misma cookie que el Worker.
- El correo pasa por la memoria del Worker durante el inicio de sesión. Alguien que controle el Worker o su cuenta de Cloudflare podría leerlo.
- Un código malicioso en la página puede actuar como la persona mientras la página está abierta. La Content-Security-Policy reduce ese riesgo, pero no lo elimina.
- El inicio de sesión en el servidor no evita el spam si alguien obtiene o adivina el correo por otro medio.
