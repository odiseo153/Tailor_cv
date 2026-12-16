# Tailor CV

Tailor CV es una plataforma web para crear, optimizar y exportar curriculums con ayuda de IA, tomando como contexto una oferta laboral real y tu perfil profesional.

![Home Tailor CV](images/home.png)

## Que es Tailor CV

El objetivo de Tailor CV es reducir el tiempo entre "encontrar una vacante" y "postular con un CV adaptado".

La aplicacion combina:
- Perfil profesional persistente (datos personales, experiencia, educacion, skills y redes).
- Generacion de CV asistida por IA con seleccion de modelo/proveedor.
- Analisis de CV con recomendaciones accionables.
- Busqueda de empleo integrada mediante backend seguro (`/api/job-search`).

## Que puedes hacer en Tailor CV

### 1. Generar un CV personalizado con IA

En `/generar-cv` puedes:
- Cargar la oferta laboral como texto, PDF o imagen.
- Elegir proveedor/modelo de IA (OpenAI o DeepSeek, con fallback entre ambos).
- Adjuntar una plantilla PDF personalizada.
- Anadir contexto adicional (carrera, informacion extra).
- Ver vista previa multipagina A4.
- Editar manualmente el contenido generado antes de exportar.
- Exportar a PDF desde el backend (`/api/pdf-export`).

![Resultado del generador](images/generador_cv_resultado.png)
![Proceso de generacion](images/vista_generador_cv_loading.png)

### 2. Analizar tu CV y recibir mejoras

En la misma seccion (`/generar-cv`, pestana de analisis) puedes subir tu CV y obtener:
- Puntuacion general.
- Evaluacion de estructura y calidad.
- Recomendaciones de mejora.
- Sugerencias orientadas a puesto e industria.

![Analisis de CV](images/analisis.png)
![Resultados de analisis](images/analisis_result.png)

### 3. Gestionar tu perfil profesional

En `/profile` tienes un panel para:
- Informacion personal.
- Experiencia laboral.
- Educacion.
- Habilidades.
- Redes sociales.
- Preferencias de CV.

Esta informacion alimenta la generacion automatica del CV.

### 4. Buscar vacantes desde Tailor CV

En `/buscar-trabajo` puedes:
- Buscar por termino y ubicacion.
- Filtrar por sitios permitidos.
- Paginar resultados.
- Ir al enlace original de cada vacante.

El cliente nunca expone la API externa: la busqueda pasa por `/api/job-search` con validacion y saneamiento.

![Buscar trabajo](images/buscar_trabajo.png)

### Postular en lote (`/buscar-trabajo` y `/postulaciones`)

1. **Buscar** ofertas con Ever Jobs: remoto, antigüedad, nivel y palabras a excluir en el título. Cada resultado muestra si sigue activo y si parece legítimo. Las fuentes que ignoran el término de búsqueda se filtran.
2. **Guardar y evaluar** las seleccionadas: un modelo barato puntúa el encaje (0-100) con tu perfil, lista fortalezas y brechas concretas y sugiere si vale la pena una carta.
3. **Seleccionar** en `/postulaciones` las que quieres, decidir la carta oferta por oferta (switch) y elegir una plantilla para el lote.
4. **Generar** en segundo plano el CV, y la carta donde su switch esté activo.
5. **Revisar** cada CV, también en segundo plano: cobertura de palabras clave de la oferta, términos que el CV muestra y tu perfil no, y cifras, certificaciones o años que no aparecen en tu perfil. La revisión con IA (un panel que puntúa y propone correcciones) es opcional.
6. **Seguir** cada postulación: abrir la oferta, verificar el enlace, editar CV y carta (se revisan de nuevo al guardar), descargar el PDF, estado y notas.

El trabajo en segundo plano lo hace un worker dentro del propio servidor Next.js (`src/instrumentation.ts`), con la cola en la tabla `Task` de PostgreSQL: no hace falta Redis ni otro proceso.

## Arquitectura funcional

- Frontend: Next.js App Router + React + TypeScript + Tailwind.
- Backend: Route Handlers en `src/app/api/*`.
- Auth: NextAuth (credenciales + Google + LinkedIn).
- Base de datos: PostgreSQL con Prisma ORM.
- IA: enrutador con fallback entre multiples proveedores (`/api/ai`).
- Emails: Resend (`/api/email`).
- Archivos/plantillas: manejo en `public/templates` via `/api/templates`.

## Stack tecnico

- `next@15.3.8`
- `react@18`
- `typescript@5`
- `prisma@6`
- `next-auth@4`
- `zod`
- `zustand`
- `framer-motion`
- `i18next` (ES, EN, FR, ZH)

## Estructura principal del proyecto

```text
src/
  app/
    api/                  # Route Handlers (IA, auth, perfil, jobs, etc.)
    generar-cv/           # Generador + analisis de CV
    buscar-trabajo/       # Buscador de vacantes
    profile/              # Panel de perfil
    components/           # UI de dominio
  lib/
    ever-jobs/            # Cliente, schemas y mappers de busqueda laboral
    puppeteer-pdf/        # Exportacion PDF del HTML generado
  stores/                 # Estado global (Zustand)
prisma/
  schema.prisma
  migrations/
public/
  locales/
  templates/
images/                   # Capturas para documentacion
```

## Instalacion y ejecucion local

### Requisitos

- Node.js 18+
- PostgreSQL
- Al menos una API key de proveedor IA

### Pasos

```bash
# 1) Instalar dependencias
npm install

# 2) Configurar variables
cp .env.example .env

# 3) Migrar base de datos
npx prisma migrate dev

# 4) (Opcional) seed de datos
npm run seed

# 5) Ejecutar en desarrollo
npm run dev
```

Todo junto en local (contenedor Postgres `tailorcv-dev-db`, Ever Jobs en `../jobs` y Next): `npm run dev:local`. Usa el `DATABASE_URL` de `.env.local` y se niega a arrancar si no apunta a `localhost`.

Para una base PostgreSQL alojada, aplica las migraciones con `npx prisma migrate deploy`.
Prisma Migrate crea o cambia tablas; no copia registros desde otra base de datos.

## Despliegue con Docker (VPS)

TailorCV y Ever Jobs corren como dos stacks de Docker Compose en el mismo servidor, unidos por la red `jobs`. La base de datos PostgreSQL es externa (`DATABASE_URL`).

```bash
# 0) Una sola vez: red compartida
docker network create jobs

# 1) Ever Jobs (repositorio jobs): API solo accesible desde la red y 127.0.0.1
cd jobs
docker compose -f docker-compose.yml -f docker-compose.shared-network.yml up -d --build

# 2) TailorCV: variables de produccion en .env (DATABASE_URL, NEXTAUTH_URL publica,
#    NEXTAUTH_SECRET, DEEPSEEK_API_KEY, ...). EVER_JOBS_API_URL vacio en Docker.
cd ../Tailor_cv
docker compose --profile migrate run --rm migrate   # migraciones (en cada despliegue)
docker compose up -d --build
```

- La app escucha en `APP_PORT` (3000); ponla detras de un proxy HTTPS (Nginx, Caddy o el del panel) y usa esa URL en `NEXTAUTH_URL`.
- El worker de postulaciones corre dentro del contenedor de la app; `PIPELINE_WORKER=off` lo apaga si hay varias instancias.
- Las imagenes subidas viven en los volumenes `uploads_*`; se conservan entre despliegues.
- Para exigir clave en Ever Jobs: `ENABLE_API_KEY_AUTH=true` y `API_KEYS=<clave>` en su `.env`, y la misma clave en `EVER_JOBS_API_KEY` de TailorCV.
- Actualizar: `git pull`, migraciones y `docker compose up -d --build` en cada repositorio.

## Variables de entorno

### Base de datos y auth

```env
DATABASE_URL="postgresql://..."
NEXTAUTH_SECRET="..."
APP_URL="http://localhost:3000"
```

### OAuth (social login)

```env
GOOGLE_CLIENT_ID="..."
GOOGLE_CLIENT_SECRET="..."
LINKEDIN_CLIENT_ID="..."
LINKEDIN_CLIENT_SECRET="..."
```

### Proveedores IA

```env
DEEPSEEK_API_KEY="..."
OPENAI_API_KEY="..."
```

### Jobs + email + PDF

```env
EVER_JOBS_API_URL="https://..."
EVER_JOBS_API_KEY="..."
EVER_JOBS_DEFAULT_COUNTRY="USA"
EVER_JOBS_DEFAULT_PAGE_SIZE="10"
EVER_JOBS_TIMEOUT_MS="45000"
EVER_JOBS_ALLOWED_SITES="google,indeed,remoteok,remotive,arbeitnow,weworkremotely,jobicy,himalayas,themuse"
RESEND_API_KEY="re_..."
CHROME_PATH="" # opcional, para exportacion PDF en servidores especificos
```

## Scripts disponibles

```bash
npm run dev      # Desarrollo
npm run dev:local # Base local + Ever Jobs + Next
npm run build    # Prisma generate + build de Next
npm run start    # Produccion
npm run lint     # Lint
npm run seed     # Seed base
```

## Endpoints clave

- `POST /api/ai`: generacion y fallback de IA.
- `GET /api/ai-models`: listado dinamico de modelos por proveedor.
- `POST /api/job-search`: busqueda de empleo segura via backend.
- `GET|POST|DELETE /api/templates`: gestion de plantillas PDF.
- `POST /api/pdf-export`: exportacion de HTML a PDF.
- `POST /api/email`: envio de feedback por correo.
- `GET|POST /api/job-postings`: ofertas guardadas; guardar resultados de busqueda y encolar su evaluacion.
- `GET|PATCH|DELETE /api/job-postings/:id`: una oferta con sus CV; estado, notas, carta si/no.
- `POST /api/job-postings/evaluate`, `POST /api/job-postings/generate`: encolar evaluacion o generacion en lote.
- `PATCH /api/job-postings/:id/cvs/:cvId`: guardar CV o carta editados (se revisan de nuevo).
- `POST /api/job-postings/:id/verify`: comprobar si el enlace sigue abierto (API oficial del ATS si la hay, si no la pagina; protegido contra SSRF).
- `POST /api/job-postings/import`: guardar una oferta desde su enlace. Greenhouse, Lever, Ashby, SmartRecruiters, Workable y Recruitee se leen de su API publica; otras paginas, de sus datos JSON-LD o su texto.
- `POST /api/job-postings/:id/letter`: encolar solo la carta de presentacion para el ultimo CV de la oferta, si se genero sin ella.
- `POST /api/job-postings/:id/improve`: bucle de calidad sobre el ultimo CV: corrige lo que senalan las comprobaciones y la revision con IA, vuelve a revisar (hasta 2 rondas) y guarda una version nueva solo si puntua mejor sin anadir datos no respaldados.
- `POST /api/job-postings/:id/interview`: encolar la preparacion de entrevista (8-12 preguntas con tu evidencia y las brechas a reconocer).
- `GET /api/insights`: estadisticas del proceso y habilidades que mas bloquean tus ofertas (sin IA). `POST /api/insights/plan`: plan de aprendizaje con IA para las 5 primeras.
- `GET /api/account/export`: descargar todos tus datos en JSON. `DELETE /api/account`: borrar la cuenta y todo lo vinculado (pide la contrasena).
- `GET|PUT /api/pipeline-settings`: activar la revision con IA.

## Modelo de datos (Prisma)

Entidades principales:
- `User`
- `WorkExperience`
- `Education`
- `Skill`
- `SocialLink`
- `CvPreferences`
- `cv_histories` (con `jobPostingId`, `coverLetterHtml`, `checks`), `cv_templates`, `UserFavoriteTemplate`
- `JobPosting` (oferta guardada, encaje, estado de la postulacion) y `Task` (cola del worker)

Relacion central: `User` conecta perfil, preferencias de CV e historial de CVs.

Todas las rutas de `/api` (salvo login y registro) exigen sesion y solo dan acceso a los datos del usuario que la tiene (`src/lib/api-auth.ts`). Las que gastan IA o envian correo tienen ademas un limite por usuario (`src/lib/rate-limit.ts`).

## Estado actual del proyecto

Tailor CV ya funciona como producto completo para:
- Crear CVs orientados a vacantes.
- Analizar CVs existentes.
- Gestionar perfil profesional.
- Buscar ofertas laborales.

Si quieres, el siguiente paso puede ser separar este README en:
- README para usuarios finales.
- README tecnico para desarrolladores.
