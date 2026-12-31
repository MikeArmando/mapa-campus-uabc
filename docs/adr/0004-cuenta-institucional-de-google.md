# Exigir una cuenta institucional de Google para entrar a Personas

La función Personas acepta solo cuentas institucionales de la UABC, porque las figuras muestran la ubicación exacta de las personas. Las cuentas `@uabc.edu.mx` son de Google. La función Personas usa el inicio de sesión de Google con OpenID Connect y exige que el claim [`hd`](https://developers.google.com/identity/openid-connect/openid-connect), que indica la organización de la cuenta, sea `uabc.edu.mx`. También exige que el correo esté verificado, con el claim `email_verified`.

## Opciones consideradas

- **Cualquier cuenta de Google**: permite el uso a visitantes. Se descartó porque un desconocido podría crear una cuenta y ver a los demás.
- **Sin inicio de sesión**: se descartó porque nadie podría distinguir una conexión de otra ni limitar a quien envíe posiciones falsas.
- **Código de verificación por correo**: funciona con cualquier proveedor. Se descartó porque requiere un servicio de envío de correo.
- **Cuentas propias con contraseña**: se descartaron porque agregan la gestión de credenciales y no prueban la pertenencia a la UABC.

## Consecuencias

- Los visitantes no pueden usar Personas.
- Cualquier persona con cuenta institucional puede usar Personas, no solo los estudiantes.
