# Guía de contribución

Cómo ejecutar el proyecto en local, qué convenciones seguir y cómo llevar un cambio hasta `main`.

---

## Desarrollo local

### Requisitos

- Node.js 22.19 o posterior
- npm 9 o posterior
- Git
- GitHub CLI (`gh`)

### Instalación

```bash
git clone <url-del-repositorio>
cd mapa-campus-uabc
npm install
```

### Ejecutar la aplicación

| Comando            | Qué inicia                                                                                                                 |
| ------------------ | -------------------------------------------------------------------------------------------------------------------------- |
| `npm run dev:all`  | El mapa, en `http://localhost:5173`, y el hub local de Personas, en el puerto 8787                                         |
| `npm run dev:demo` | Lo mismo, con 12 personas simuladas que existen solo en el hub local. Se ven al iniciar sesión, sin compartir la ubicación |
| `npm run dev`      | Solo el mapa                                                                                                               |
| `npm run dev:hub`  | Solo el hub local                                                                                                          |
| `npm run preview`  | El sitio ya compilado                                                                                                      |

Para iniciar sesión en Personas se necesitan `GOOGLE_CLIENT_SECRET` en `.env.development.local`, como indica [`.env.example`](.env.example), y una cuenta institucional de la UABC. Sin esa cuenta no se puede usar Personas, pero sí el resto del mapa.

### Estructura

| Carpeta         | Contenido                                                                            |
| --------------- | ------------------------------------------------------------------------------------ |
| `public/data/`  | [Datos del campus](docs/campus-data.md)                                              |
| `src/geo/`      | Coordenadas, geocerca, techos y posición del sol                                     |
| `src/scene/`    | Escena 3D: suelo, edificios, vehículos, figuras y etiquetas                          |
| `src/services/` | Ubicación, sesión y Personas, con las reglas que comparten el hub local y el Worker  |
| `src/ui/`       | Paneles, fichas y avisos                                                             |
| `server/`       | Hub local de Personas                                                                |
| `cloudflare/`   | Worker y Durable Object de Personas                                                  |
| `tests/`        | Pruebas con el ejecutor de Node. Las de `build/` compilan el sitio y corren al final |
| `e2e/`          | Pruebas en el navegador                                                              |

---

## Idioma

Los documentos y la interfaz están en español. El código, los comentarios, los commits, las ramas, los issues y los pull requests están en inglés.

---

## Convenciones

En los comandos y las plantillas, lo que aparece entre `<...>` es un valor por completar.

### Título

Los issues, los commits y los pull requests usan el mismo formato:

```
<type>(<scope>): <description>
```

- `<description>` va en minúsculas, en imperativo y sin punto final. Completa la frase "If applied, this commit will \_\_\_".
- Un título describe un solo cambio. Si necesita un "and", o una coma que une dos acciones, son dos cambios.

#### Tipos

| Tipo       | Cuándo se usa                                                                             |
| ---------- | ----------------------------------------------------------------------------------------- |
| `feat`     | Función nueva visible para la persona que usa el mapa                                     |
| `fix`      | Corrección de un error                                                                    |
| `chore`    | Mantenimiento sin efecto en el comportamiento, como dependencias, configuración o scripts |
| `docs`     | Cambios solo en la documentación                                                          |
| `refactor` | Cambio de código que no corrige un error ni agrega una función                            |
| `test`     | Pruebas nuevas o corregidas                                                               |
| `style`    | Solo formato, sin cambio de lógica                                                        |
| `perf`     | Mejora de rendimiento                                                                     |
| `ci`       | Configuración de integración continua                                                     |

#### Alcance

El alcance es opcional pero recomendado. Indica la parte del [PRD](docs/PRD.md) a la que pertenece el cambio:

- `map`: requisitos `M-##`.
- `presence`: requisitos `P-##`.
- `deps`: dependencias, sin requisitos del PRD.

Si el cambio no pertenece a una sola parte, el alcance se omite.

#### Cambios incompatibles

Un cambio que rompe la compatibilidad, como uno en los mensajes entre el navegador y el Worker, lleva `!` antes de los dos puntos. El impacto se describe en el pull request.

#### Ejemplos

```
fix(presence): keep the keyboard focus while presence updates
feat(presence)!: rename the snapshot position field
chore(deps): bump vite to 6.0
```

### Cuerpo y referencias

| Elemento     | Cuerpo                                                | Referencias                                                                               |
| ------------ | ----------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| Issue        | El motivo y el contexto que convenga conservar        | Los requisitos del PRD que cubre                                                          |
| Commit       | Ninguno, salvo que el motivo no sea evidente.         | Ninguna                                                                                   |
| Pull request | El motivo del cambio y, si no es evidente, el enfoque | `Refs: <requisito>` por cada requisito que implementa. `Closes #<n>` si resuelve un issue |

El cuerpo no repite lo que ya muestra el diff.

### Issues

- Un `feat` o un `fix` requiere un issue. En los demás tipos es opcional.
- Un issue `feat` cubre un flujo que una persona completa de principio a fin. No se divide por capas, como interfaz y servidor.
- Si el flujo no cabe en un pull request razonable, se divide en sub-issues antes de empezar. Cada sub-issue tiene su propio pull request.
- Los criterios de aceptación están en el PRD y no se copian al issue.

### Ramas

```
<prefix>/<description-in-kebab-case>
```

El prefijo es el tipo del pull request, excepto `feat`, que usa `feature/`. Por ejemplo: `feature/building-navigation`.

---

## Documentos

Cada dato tiene un solo lugar. Los demás documentos lo enlazan. El [README](README.md#documentación) dice qué contiene cada uno.

| Documento                                                | Cuándo se actualiza                                                 |
| -------------------------------------------------------- | ------------------------------------------------------------------- |
| [`docs/PRD.md`](docs/PRD.md)                             | Antes de programar un cambio de requisitos                          |
| [`docs/adr/`](docs/adr/)                                 | Al tomar una decisión difícil de revertir y con alternativas reales |
| [`GLOSSARY.md`](GLOSSARY.md)                             | Al definir un término                                               |
| [`docs/campus-data.md`](docs/campus-data.md)             | Al cambiar una propiedad                                            |
| [`docs/platform-settings.md`](docs/platform-settings.md) | Al cambiar un ajuste                                                |

El identificador de un requisito no se reutiliza ni se renumera.

Los [dos avisos de privacidad](#antes-de-fusionar) describen cada función por lo que hace, sin los nombres de funciones, botones o secciones de la interfaz. Los datos, las finalidades, quién los ve, cuánto duran y cómo revocar el consentimiento se escriben con precisión.

Desde la v1.0.0, una decisión que cambia se registra en un ADR nuevo, y el anterior solo se marca como reemplazado.

---

## Flujo de trabajo

Este flujo requiere el repositorio en GitHub, con la [configuración de `main`](docs/platform-settings.md#reglas-de-la-rama-main) aplicada. `<title>` sigue el [formato del título](#título), `<branch>` sigue el [formato de las ramas](#ramas) y `<n>` es el número del issue.

1. **Busca o crea el [issue](#issues).**

   ```bash
   gh issue create --title "<title>" --body "<why and context>"
   ```

2. **Crea la rama** desde la versión más reciente de `main`.

   - **Con un issue:** el comando crea la rama en GitHub desde el `main` remoto y la vincula al issue. No necesitas actualizar tu `main` local.

     ```bash
     gh issue develop <n> --name <branch> --checkout
     ```

   - **Sin un issue:** la rama se crea desde tu `main` local, así que primero lo actualizas.

     ```bash
     git switch main
     git pull origin main
     git switch -c <branch>
     ```

3. **Haz los commits.** Antes de cada uno, revisa los cambios. Si escribes una prueba, sigue las [reglas de las pruebas](#reglas-de-las-pruebas).

   ```bash
   git add <files>
   git commit -m "<title>"
   ```

4. **Sube la rama.** `-u` solo hace falta la primera vez.

   ```bash
   git push -u origin <branch>
   ```

5. **Abre el pull request.** Antes, ejecuta las [comprobaciones](#comprobaciones). Si no implementa un requisito, omite `Refs`. Si no hay un issue, omite `Closes`.

   ```bash
   gh pr create --title "<title>" --body "<why>

   Refs: <requirement>
   Closes #<n>"
   ```

6. **Revisa el pull request** con la lista de [Antes de fusionar](#antes-de-fusionar).

7. **Fusiona con squash.**

   ```bash
   gh pr merge --squash
   ```

8. **Actualiza tu `main` local y borra la rama.** Después del squash, Git no reconoce la rama como fusionada, así que hace falta `-D`.

   ```bash
   git switch main
   git pull origin main
   git branch -D <branch>
   ```

9. **Si ya corresponde lanzar una versión**, sigue los pasos de [Versiones](#versiones). La fusión no publica el sitio.

---

## Antes de fusionar

Esta lista se aplica a cada pull request.

- [ ] Cada requisito de `Refs` cumple su criterio de aceptación del PRD.
- [ ] Las [comprobaciones](#comprobaciones) pasan, y ninguna prueba se omitió ni se desactivó para que pasen.
- [ ] Las pruebas nuevas o modificadas siguen las [reglas de las pruebas](#reglas-de-las-pruebas).
- [ ] El pull request contiene solo los cambios de su título.
- [ ] El PRD, los ADR y los demás documentos coinciden con el cambio.
- [ ] No hay secretos en el código, y cada variable de entorno nueva está en `.env.example`.
- [ ] Si el cambio agrega un dato personal, o modifica cómo se usa, se guarda o se comparte, lo reflejan los dos avisos de privacidad: el integral ([`privacidad.html`](privacidad.html)) y el de la app ([`privacyNotice.ts`](src/ui/privacyNotice.ts)). Si cambia el texto del integral, también se actualiza su fecha. La redacción de ambos sigue la [regla de los avisos](#documentos).

### Comprobaciones

Antes de abrir un pull request, ejecuta estas comprobaciones. GitHub Actions las repite en cada uno:

| Comando                        | Comprueba                                                                   |
| ------------------------------ | --------------------------------------------------------------------------- |
| `npm run lint`                 | Errores comunes y límites de importación con Oxlint                         |
| `npm run format:check`         | Formato con Prettier. `npm run format` lo corrige                           |
| `npm test`                     | Pruebas del mapa, los datos, los servicios, el hub local y el Worker        |
| `npm run test:e2e`             | Pruebas en un navegador con Playwright                                      |
| `npm run build -- --mode test` | Tipos y compilación del sitio, sin exigir los datos del aviso de privacidad |

La primera vez que uses `npm run test:e2e`, instala el navegador con `npx playwright install chromium`. Para comprobar solo los tipos, usa `npm run typecheck`.

### Reglas de las pruebas

- Cada prueba comprueba un comportamiento a través de una interfaz pública. No revisa el estado interno.
- El valor esperado viene de una fuente independiente: el PRD, un ADR, el esquema de datos o una referencia externa. No sale del código.
- Solo se simula lo que está fuera del proyecto: el navegador, el entorno de Cloudflare, la red y el reloj.
- Una prueba nueva debe fallar antes de pasar. Si el comportamiento ya existe, se altera el código para verla fallar y luego se restaura.
- La corrección de un error incluye una prueba que lo reproduce. Si no es posible, el pull request lo indica.
- Probar en una interfaz que las pruebas aún no usan se acuerda antes de escribir la prueba.
- Los nombres de las pruebas describen el comportamiento y usan los términos de [`GLOSSARY.md`](GLOSSARY.md).

---

## Versiones

Las versiones siguen el [versionado semántico](https://semver.org/lang/es/) (`mayor.menor.parche`). El registro oficial es el tag de Git, como `v1.0.0`, y el campo `version` de `package.json` coincide con el último. Los cambios se describen en el Release de GitHub, no en un `CHANGELOG.md`.

El número de versión cambia solo al lanzar una versión, no con cada cambio que se fusiona en `main`.

Cambiar la versión implica lanzarla. Ambas cosas se hacen cuando los cambios acumulados son suficientes para un lanzamiento público. Si se corrigió un error crítico, se hacen pronto, sin esperar más cambios.

La primera versión es la v1.0.0. Después, el número depende del cambio más importante desde la versión anterior:

| Cambio                                       | Número que sube | Ejemplo           |
| -------------------------------------------- | --------------- | ----------------- |
| [Incompatible](#cambios-incompatibles) (`!`) | Mayor           | `1.1.0` → `2.0.0` |
| `feat`                                       | Menor           | `1.0.0` → `1.1.0` |
| `fix` o `perf`                               | Parche          | `1.0.0` → `1.0.1` |

Si solo hay cambios de los demás tipos, no hace falta lanzar una versión.

### Lanzar una versión

`<version>` es el número sin la `v`, como `1.0.0`.

1. **Actualiza la versión en una rama.** El último comando no crea un commit ni un tag.

   ```bash
   git switch main
   git pull origin main
   git switch -c chore/release-<version>
   npm version <version> --no-git-tag-version
   ```

2. **Fusiona el cambio** con el [flujo de trabajo](#flujo-de-trabajo). El título es `chore: release v<version>`.

3. **Crea el tag** en el commit fusionado de `main` y súbelo.

   ```bash
   git switch main
   git pull origin main
   git tag -a v<version> -m "v<version>"
   git push origin v<version>
   ```

4. **Publica el sitio** desde ese commit, porque `wrangler deploy` publica lo que haya en `dist/`, sin importar la rama. La primera vez, crea `.env.production.local` como indica [`.env.example`](.env.example) e inicia sesión en Cloudflare con `npx wrangler login`.

   ```bash
   npm install
   npm run build
   npx wrangler deploy
   ```

   Comprueba en el [sitio público](https://mapa.campusuabc.workers.dev/) que el mapa abra y que la función Personas acepte una cuenta de la UABC y rechace una personal. Si algo falla, abre un issue `fix`.

5. **Crea el Release.**

   ```bash
   gh release create v<version> --verify-tag --generate-notes
   ```
