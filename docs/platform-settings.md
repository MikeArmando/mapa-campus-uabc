# Configuración de las plataformas

Ajustes de las plataformas que alojan el proyecto, con el efecto y el motivo de cada uno.

---

## Reglas de la rama `main`

Se configuran en el repositorio de GitHub, en Settings → Rules → Rulesets.

| Ajuste                                           | Valor    | Efecto                                                                                | Motivo                                                                                     |
| ------------------------------------------------ | -------- | ------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| Require a pull request before merging            | Activado | GitHub rechaza un `git push` directo a `main`. Todo cambio entra con un pull request. | Sin esta regla, un push directo evita las demás.                                           |
| Required approvals                               | 0        | El pull request se fusiona sin la aprobación de otra persona.                         | Con una sola persona, nadie más puede aprobar. Exigir una aprobación bloquearía la fusión. |
| Require status checks to pass                    | `checks` | GitHub bloquea la fusión hasta que pasa el job `checks` de GitHub Actions.            | Las comprobaciones no dependen de ejecutarlas a mano.                                      |
| Require branches to be up to date before merging | Activado | La rama debe contener el último commit de `main` para fusionarse.                     | Dos pull requests que pasan por separado pueden romper `main` al juntarse.                 |
| Allowed merge methods                            | Squash   | Los commits de la rama se unen en uno solo en `main`.                                 | El historial de `main` tiene un commit por cambio.                                         |
| Bypass list                                      | Vacía    | Nadie puede saltarse las reglas, ni la persona dueña del repositorio.                 | Con una excepción, las reglas dejan de proteger `main`.                                    |

---

## Ajustes generales del repositorio

Se configuran en GitHub, en Settings → General.

| Ajuste                                        | Valor                              | Efecto                                                               | Motivo                                                                        |
| --------------------------------------------- | ---------------------------------- | -------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| Automatically delete head branches            | Activado                           | GitHub borra la rama remota al fusionar su pull request.             | Evita acumular ramas ya fusionadas.                                           |
| Default commit message (Allow squash merging) | Pull request title and description | El commit de `main` usa el título y la descripción del pull request. | El motivo del cambio queda en `git log`, sin la lista de commits intermedios. |

---

## Cloudflare Workers

| Ajuste                         | Valor                                                              | Efecto                                                                                         | Motivo                                                                                              |
| ------------------------------ | ------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| Subdominio de la cuenta        | `campusuabc`                                                       | Cada Worker se publica en `https://<worker>.campusuabc.workers.dev`.                           | No depende de un campus, porque el mapa podría incluir otros.                                       |
| Worker                         | `mapa`                                                             | El mapa y el servidor de Personas se publican juntos en `https://mapa.campusuabc.workers.dev`. | Comparten origen, como explica el [ADR 0006](./adr/0006-inicio-de-sesion-en-el-servidor.md).        |
| Conexión con Git               | Ninguna                                                            | Cada versión se publica a mano con `npx wrangler deploy`.                                      | El sitio cambia al [lanzar una versión](../CONTRIBUTING.md#lanzar-una-versión), no con cada fusión. |
| Secreto `GOOGLE_CLIENT_SECRET` | El client secret del [cliente de Google](#cliente-oauth-de-google) | El Worker lo usa para completar el inicio de sesión.                                           | Es un secreto, así que no se agrega al repositorio.                                                 |
| Secreto `SESSION_SECRET`       | Una clave generada con `openssl rand -base64 32`                   | Firma las cookies de sesión. Cambiarla invalida todas las cookies.                             | Es un secreto, así que no se agrega al repositorio.                                                 |

Cada secreto se guarda con `npx wrangler secret put <nombre>`, que pide el valor. Si falta uno, el Worker rechaza todos los inicios de sesión.

Los demás ajustes del Worker están en [`wrangler.toml`](../wrangler.toml).

### Cerrar el acceso a Personas

Si hay un abuso, borra la clave que firma las sesiones:

```bash
npx wrangler secret delete SESSION_SECRET
```

El Worker rechaza los inicios de sesión y las conexiones nuevas, y el mapa sigue disponible. Quien ya está conectado puede seguir en Personas hasta que caduca su sesión. Para abrir el acceso otra vez, guarda una clave nueva.

---

## Cliente OAuth de Google

Se configura en Google Cloud Console. La función Personas lo usa para el [inicio de sesión con Google](./adr/0006-inicio-de-sesion-en-el-servidor.md).

| Ajuste                                | Valor                                                                                       | Efecto                                                                                | Motivo                                                                                                                              |
| ------------------------------------- | ------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| Tipo de cliente                       | Aplicación web                                                                              | Google entrega un código, y el Worker lo canjea por el ID token con el client secret. | El navegador no recibe el ID token ni el correo.                                                                                    |
| URI de redireccionamiento autorizados | `http://localhost:5173/auth/callback` y `https://mapa.campusuabc.workers.dev/auth/callback` | Google regresa a la persona solo a estas direcciones.                                 | Son la del desarrollo local y la del sitio público. El puerto de Vite es fijo porque Google rechaza las direcciones no registradas. |
| Orígenes autorizados de JavaScript    | Ninguno                                                                                     | Ninguna página puede pedir un inicio de sesión a Google desde el navegador.           | El inicio de sesión ocurre en el Worker.                                                                                            |
