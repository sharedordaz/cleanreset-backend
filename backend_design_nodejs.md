# CleanReset · Diseño del backend (Node.js + TypeScript)

Estado propuesto para la primera versión. Se adapta el diseño original de Java
con Spring Boot a Node.js, TypeScript, Express y PostgreSQL con Prisma. Se
conservan los identificadores UUID, el modelo relacional y los 13 endpoints
del contrato REST. El primer objetivo es guardar un día y ver el mismo resultado
en Inicio, Diario, Estadísticas y Perfil, incluso al volver a iniciar sesión.

**Decisión de arquitectura:** monolito modular, API REST y una base de datos
PostgreSQL. Node.js reduce el cambio de contexto con React Native y agiliza
la implementación; Java/Spring Boot sigue siendo una alternativa igualmente
válida. No se añade JWT: el borrador especifica sesiones opacas revocables.
Este documento es un diseño adaptado, no una implementación ejecutada.

## 1. Punto de partida

El flujo activo es index.tsx → src/App.tsx → src/navigation/elements/tabs.tsx.
El stack de src/navigation/index.tsx está definido aparte. Login, SplashScreens
y PanicButton son pantallas provisionales. Antes de entrar a las pestañas,
App deberá restaurar la sesión o mostrar el acceso. Mantener un solo
NavigationContainer y ofrecer acceso a emergencia incluso sin conexión.

| Código en src/navigation | Estado actual | Integración propuesta |
|---|---|---|
| elements/tabs.tsx y screens/Home.tsx | 30 días por parámetro y registeredToday fijo | Leer GET /stats al abrir y al cambiar de día |
| screens/journal.tsx y elements/mood_selector.tsx | Guardar muestra una alerta con las notas. El selector guarda su propio estado | Controlar ambos valores desde el formulario y usar GET y PUT /daily/{date} |
| elements/dairy-history.tsx | Tres ejemplos de 2023 compartidos por dos pantallas | GET /daily paginado, usar id como clave y updatedAt para la hora de edición |
| elements/homeCalendar.tsx | Cuatro fechas fijas de julio de 2026 | GET /calendar por mes visible |
| screens/days_clean.tsx y elements/graph.jsx | Récord de 100 y siete valores fijos | GET /stats y calendario de lunes a domingo |
| screens/tools.tsx | Cuatro secciones con doce consejos locales | Asignar códigos estables y permitir indicar cuáles se usaron |
| screens/user_screen.tsx | Perfil, plan y métricas simulados, acciones con alertas | GET /me, GET /stats y operaciones de cuenta |
| elements/header.tsx | Campana con alerta | Abrir preferencias de recordatorio local |

No migrar los ejemplos a producción. Mantener colores, iconos, textos motivacionales
y formato es-MX en la app. La configuración declara Expo ~56.0.15 aunque AGENTS.md
remite a https://docs.expo.dev/versions/v55.0.0/ . Verificar compatibilidad
antes de añadir dependencias móviles.

## 2. Estructura propuesta

Un servicio Node.js (rama LTS soportada) y una base PostgreSQL. El diario es
la fuente de verdad para los contadores. Un despliegue permite guardar la
entrada y sus herramientas en la misma transacción.

Stack:
- TypeScript y Express: servidor HTTP y módulos de aplicación.
- Prisma Client + Prisma Migrate: acceso a PostgreSQL, migraciones SQL y
  transacciones.
- Zod: validación de parámetros, consultas, cuerpos y variables de entorno.
- Argon2id para contraseñas; módulo nativo node:crypto para tokens opacos.
- Luxon: fecha local del usuario y zonas IANA. Inyectar un reloj para pruebas.
- Helmet, CORS con orígenes explícitos y límites de peticiones. En redes de
  producción, aplicar los límites de intentos a través de un almacén compartido
  o del proxy, según el despliegue.
- Vitest, Supertest y Testcontainers: pruebas unitarias, HTTP y PostgreSQL real.
- Docker / Docker Compose para desarrollo reproducible.

    backend/
      package.json
      tsconfig.json
      .env.example
      Dockerfile
      compose.yaml
      prisma/
        schema.prisma
        migrations/
      src/
        app.ts                   # Construye Express sin abrir puerto
        server.ts                # Arranque y cierre del servidor
        config/
          env.ts
          prisma.ts
          clock.ts
        modules/
          auth/
            auth.routes.ts
            auth.service.ts
            session.repository.ts
            auth.schemas.ts
            auth.middleware.ts
          account/
            account.routes.ts
            account.service.ts
            user.repository.ts
            account.schemas.ts
          journal/
            daily.routes.ts
            daily.service.ts
            daily.repository.ts
            daily.schemas.ts
          progress/
            progress.routes.ts
            progress.service.ts
            streak-calculator.ts
          tools/
            tools.routes.ts
            tools.repository.ts
          billing/
            entitlement.service.ts
        shared/
          api-error.ts
          error.middleware.ts
          async-handler.ts
          date.ts
      tests/
        unit/
        integration/
      openapi.yaml

Los routers declaran rutas, validan peticiones y delegan al servicio.
El middleware de autenticación resuelve la sesión y agrega únicamente la
identidad autenticada al contexto de la petición. Los servicios contienen
reglas y transacciones; los repositorios filtran siempre por propietario y
aceptan el cliente transaccional cuando corresponda. ProgressService consulta
solo fechas y niveles del diario. AccountService consulta EntitlementService
para exponer el plan. Un middleware central traduce errores a la respuesta del
contrato; nunca devuelve detalles internos, consultas ni trazas.

Configurar errores asíncronos según la versión de Express elegida; mantener
un manejador explícito o envolver promesas si la versión lo requiere.
No duplicar DTOs: inferir tipos de entrada a partir de los esquemas Zod y
mapear explícitamente las respuestas públicas. Nunca retornar una fila de
users o sessions directamente.

### Configuración y arranque

Variables mínimas en .env.example (sin secretos reales):

    DATABASE_URL=postgresql://cleanreset:change-me@localhost:5432/cleanreset
    PORT=3000
    NODE_ENV=development
    SESSION_TTL_SECONDS=604800
    CORS_ORIGINS=http://localhost:8081

El TTL de siete días es un valor inicial propuesto, configurable; no forma
parte de la lógica de rachas. El backend deberá validar las variables al
arrancar y rechazar configuración incompleta o insegura en producción.

Comandos objetivo para los scripts de package.json:

    npm install
    npx prisma generate
    npx prisma migrate dev --name init
    npm run dev
    npm test
    npm run build
    npm start

En producción, ejecutar prisma migrate deploy antes de iniciar la aplicación.
El catálogo inicial de herramientas debe formar parte de una migración
versionada, no depender de ejecutar un script manual después del despliegue.
Los comandos son una guía de implementación; aún no existen estos scripts
ni se han fijado versiones de paquetes en un repositorio.

## 3. Modelo relacional

Convenciones propuestas para PostgreSQL. PK indica clave primaria, FK referencia
otra tabla y ? permite NULL. Los demás campos son obligatorios. Generar UUID
en el servidor. Usar timestamptz para instantes y date para días del diario.
En Prisma, mapear nombres camelCase a tablas/columnas snake_case con @map y
@@map. Usar @db.Uuid, @db.Date, @db.Timestamptz y @db.Time según el campo.
Mantener CHECK y restricciones específicas de PostgreSQL en las migraciones SQL
cuando no puedan declararse directamente en el schema de Prisma. No cambiar
los tipos o restricciones del contrato para acomodar el ORM.

    users
      id uuid PK
      username varchar(40) UNIQUE
      display_name varchar(80)
      email varchar(254) UNIQUE
      password_hash text
      time_zone text
      reminder_time time?
      plan text CHECK IN (free, monthly, annual, lifetime)
      premium_expires_at timestamptz?
      created_at timestamptz
      updated_at timestamptz

    sessions
      id uuid PK
      user_id uuid FK users.id ON DELETE CASCADE
      token_hash text UNIQUE
      created_at timestamptz
      expires_at timestamptz
      revoked_at timestamptz?
      INDEX (user_id)

    daily_entries
      id uuid PK
      user_id uuid FK users.id ON DELETE CASCADE
      entry_date date
      relapse_level text CHECK IN (safe, trigger, warning, relapse)
      journal text
      version bigint DEFAULT 1
      created_at timestamptz
      updated_at timestamptz
      UNIQUE (user_id, entry_date)

    tools
      code text PK
      relapse_level text CHECK IN (safe, trigger, warning, relapse)
      title text
      description text
      icon text
      sort_order integer
      active boolean DEFAULT true

    daily_entry_tools
      entry_id uuid FK daily_entries.id ON DELETE CASCADE
      tool_code text FK tools.code
      PK (entry_id, tool_code)

- Correspondencia Prisma: User, Session, DailyEntry, Tool y DailyEntryTool.
  DailyEntry usa una clave única compuesta (userId, entryDate);
  DailyEntryTool, una clave primaria compuesta (entryId, toolCode).
  Declarar las relaciones y sus acciones de borrado explícitamente.
- Prisma representa DATE y TIME mediante objetos Date: convertirlos en la
  frontera del repositorio usando UTC exclusivamente para serializar sus
  partes de calendario/hora, sin transformar el día a la zona del servidor.
  La API conserva YYYY-MM-DD y HH:mm; la zona del perfil determina únicamente
  cuál día es hoy. Validar estrictamente fechas reales y horas.
- Mantener version como BigInt en base, convertirlo a número JSON seguro
  al emitir respuestas y a BigInt al consultar/actualizar. Validar entero
  no negativo y seguro de JavaScript en Zod; no serializar BigInt directamente.
- Normalizar correo y username antes de buscar o insertar. Quitar espacios
  exteriores y convertir a minúsculas. Mostrar @ solo en la interfaz.
- La unicidad por usuario y fecha permite que dos cuentas registren el mismo
  día. Su índice también sirve para el historial y el calendario de una cuenta.
- La relación diaria representa used_tools como conjunto. Desactivar un código
  conserva el historial. Aceptar códigos retirados solo si ya estaban en la fila
  editada. Abrir un consejo no implica haberlo usado.
- Plan inicial free con vencimiento nulo. Para monthly y annual exigir fecha y
  calcular isPremium con premium_expires_at > clock.instant(). En el instante de
  vencimiento ya expiró. Lifetime concede acceso sin vencimiento. Solo una
  compra verificada podrá modificar estos campos. No aceptar cambios desde /me.

## 4. Contrato REST

Rutas relativas a /api/v1. JSON en camelCase. Fechas YYYY-MM-DD, horas HH:mm
e instantes UTC ISO 8601. Solo registro y acceso son públicos. El resto exige
Authorization: Bearer <token>. La cuenta siempre se deduce de la sesión.

| Método y ruta | Entrada | Resultado |
|---|---|---|
| POST /register | username, displayName, email, password, timeZone | 201 con token y expiresAt |
| POST /login | email, password | 200 con token y expiresAt |
| POST /logout | Sesión actual | 204, revoca el token |
| GET /me | — | 200 con id, username, displayName, email, createdAt, timeZone, reminderTime, plan, isPremium, premiumExpiresAt |
| PATCH /me | Subconjunto de displayName, username, timeZone, reminderTime | 200 con perfil actualizado. Hora nula desactiva aviso |
| PUT /me/password | currentPassword, newPassword | 204, revoca todas las sesiones |
| DELETE /me | Contraseña actual en el cuerpo y confirmación en la app | 204 tras borrar cuenta y datos asociados |
| GET /daily/{date} | Día local | 200 con entrada o 404 si está pendiente |
| PUT /daily/{date} | Entrada completa y versión conocida | 201 al crear o 200 al editar, devuelve entrada |
| GET /daily | before exclusivo opcional, limit de 1 a 50, por defecto 20 | 200 con items de más reciente a más antiguo y nextBefore |
| GET /calendar | from y to inclusivos, máximo 42 días | 200 con days ordenados por fecha, solo date y relapseLevel |
| GET /stats | — | 200 con resumen de toda la cuenta al día local |
| GET /tools | level opcional | 200 con items activos por sortOrder, con code, relapseLevel, title, description e icon |

nextBefore es la última fecha entregada si quedan filas, o null al terminar.
En calendario se permiten meses con días futuros. Solo devolver días registrados.
En el historial, cada elemento tiene la misma forma que GET /daily/{date}.

### Ejemplo de guardado

PUT /api/v1/daily/2026-12-30

~~~json
{
  "relapseLevel": "warning",
  "journal": "Salí a caminar.",
  "usedTools": ["breathing"],
  "version": 0
}
~~~

Respuesta 201

~~~json
{
  "id": "d945f536-e7bd-4151-b41e-950fe78696de",
  "date": "2026-12-30",
  "relapseLevel": "warning",
  "journal": "Salí a caminar.",
  "usedTools": ["breathing"],
  "version": 1,
  "createdAt": "2026-12-30T18:00:00Z",
  "updatedAt": "2026-12-30T18:00:00Z"
}
~~~

1. Validar día no futuro según users.time_zone, nivel explícito, texto de
   hasta 10 000 caracteres (admite cadena vacía) y códigos distintos válidos.
   Sembrar breathing para «Técnicas de respiración» en la migración SQL
   del catálogo.
2. Versión 0 solicita creación. Al editar, condicionar el UPDATE por usuario,
   fecha y versión, incrementándola en uno. Reemplazar las asociaciones en la
   misma transacción. Conservar id y createdAt. En Prisma utilizar
   updateMany con filtro por userId, entryDate y version; exigir count === 1,
   incrementar version atómicamente y actualizar updatedAt. Para versión 0,
   usar create (no upsert), de modo que una fila existente nunca sea
   sobrescrita por accidente. Leer las asociaciones dentro de la misma
   transacción para admitir códigos retirados únicamente si ya existían.
3. Si otra escritura ganó, releer tras revertir el intento. Si el contenido
   coincide, devolver 200 sin incrementar la versión. Si difiere, devolver
   409 ENTRY_CONFLICT. En Prisma detectar el fallo de la restricción única
   aplicable a (userId, entryDate), o un updateMany de cero filas, fuera de
   la transacción fallida. Reconsultar por propietario y fecha y comparar
   journal, relapseLevel y el conjunto ordenado de usedTools (no version
   ni instantes). Si coincide, devolver la fila actual con 200. No tratar
   todas las excepciones de base de datos como conflictos; otros fallos se
   manejan por separado. Conservar el borrador y ofrecer comparar con GET
   antes de reenviar. Nunca sobrescribir notas al pulsar «He recaído».
4. Al confirmar, actualizar el formulario con la versión devuelta y refrescar
   historial, calendario y estadísticas. Sin red, conservar el texto en memoria
   y mostrar que sigue pendiente. No incluir las notas en alertas.

Errores comunes con formato {"code":"INVALID_LEVEL","field":"relapseLevel"}.
Usar 400 para datos inválidos, 401 para sesión ausente, vencida o credenciales
incorrectas, 404 ENTRY_NOT_FOUND para un día vacío, 409 para conflictos y
429 para exceso de intentos. Un error de red no equivale a un diario vacío.
Mapear los fallos de unicidad de email/username a 409 con códigos estables.
Los errores de Zod se convierten al formato del contrato. No devolver errores
de Prisma sin filtrar. Para errores inesperados devolver 500 genérico.

### Implementación de rutas y middleware

Todas las rutas del cuadro anterior se montan bajo /api/v1. Aplicar un límite
de tamaño al JSON (por ejemplo 128 KiB), incluyendo el cuerpo de DELETE /me.
Solo POST /register y POST /login omiten authMiddleware. Configurar CORS
para los orígenes web necesarios; los clientes nativos envían Bearer sin
cookies. Usar HTTPS en producción y no incluir tokens en URLs.

Validar rutas, consultas y cuerpos de manera estricta, rechazar campos
protegidos como userId, plan e isPremium y no aceptar fechas del futuro al
guardar. Limitar paginación a 50 y el calendario a 42 días inclusivos. Para
el historial, pedir limit + 1 filas con filtro entryDate < before, orden
descendente; si hay una fila adicional, emitir nextBefore igual a la última
fecha entregada. Cada consulta está acotada por el userId autenticado.

## 5. Progreso y reglas de producto propuestas

| Valor API y selector | Clave actual de Herramientas | Color | Gráfica |
|---|---|---|---|
| safe | safe | Verde | 1 |
| trigger | approaching_trigger | Amarillo | 2 |
| warning | approaching_relapse | Naranja | 3 |
| relapse | relapse | Rojo | 4 |

Usar un mapa compartido en el cliente. Un día ausente deja un hueco.
graph.jsx deberá admitir ausencias antes de limitar los valores a 1–4.
La escala describe el nivel elegido por la persona, sin estimar intensidad.

GET /api/v1/stats para una primera entrada como la del ejemplo

~~~json
{
  "today": "2026-12-30",
  "registeredToday": true,
  "todayLevel": "warning",
  "cleanDays": 1,
  "recordDays": 1,
  "entriesLogged": 1
}
~~~

- Calcular hoy con un reloj inyectable y Luxon en la zona IANA del perfil, por ejemplo
  America/Mexico_City. Conservar entry_date al viajar. Al cambiar de zona,
  excluir del cálculo de rachas las fechas posteriores al nuevo día local.
- registeredToday indica existencia de la fila, incluso con texto vacío.
  Sin entrada hoy, todayLevel es null. entriesLogged cuenta todas las filas.
- Propuesta por confirmar con producto: contar días consecutivos registrados
  en verde, amarillo o naranja. Si hoy está pendiente, contar hasta ayer.
  Rojo corta la racha. Un hueco anterior también interrumpe la continuidad,
  pero se muestra como falta de información. Evitar el mensaje de recaída
  cuando cleanDays sea cero y todayLevel sea distinto de relapse.
- Para el récord, recorrer fechas ascendentes. Reiniciar el acumulado ante
  un salto de fecha o rojo, sumar cada día válido y conservar el máximo.
  Recalcular tras ediciones pasadas. Sin registros, ambos contadores valen 0.

### Implementación del cálculo en TypeScript

streak-calculator.ts será una función pura: recibe today (YYYY-MM-DD) y las
filas {date, relapseLevel} de la cuenta; devuelve cleanDays y recordDays.
No recibe instancias de Express ni consulta la base. Comparar días calendario
con operaciones de fecha, nunca restando milisegundos (hay cambios de horario).
ProgressService obtiene today a partir del reloj y la zona de users,
consulta las filas limitadas a today para los contadores y determina
entriesLogged con un conteo independiente de todas las entradas. Calcular
todayLevel y registeredToday mediante la presencia de la fecha exacta.
Si hoy no tiene fila, iniciar el cálculo de la racha actual en ayer; si el
día de inicio no existe o está en rojo, vale 0. La regla de rachas conserva
la propuesta del documento inicial: todavía requiere confirmación de producto.

## 6. Privacidad y operación

- Usar HTTPS, middleware de Express y Argon2id para contraseñas. Guardar
  solo el hash de contraseña, con parámetros calibrados para el servidor
  (no implementar criptografía propia). Limitar intentos de acceso y registro
  por cuenta/IP, devolver errores de credenciales genéricos y configurar
  trust proxy según la infraestructura real.
- Crear tokens opacos con randomBytes(32).toString('base64url'), guardar
  únicamente SHA-256 del token y devolver el original al cliente una sola
  vez junto con expiresAt. AuthMiddleware busca por token_hash y exige
  revoked_at nulo y expires_at posterior al reloj actual. POST /logout
  revoca la sesión actual; PUT /me/password cambia el hash y revoca todas
  las sesiones de esa cuenta dentro de una transacción. DELETE /me exige
  verificar la contraseña y se apoya en las claves foráneas en cascada.
  Al vencer, pedir inicio de sesión. No utilizar JWT ni refresh token en
  esta primera versión.
- En móvil guardar el token en almacenamiento seguro del sistema. Para web
  mantenerlo en memoria inicialmente. Al salir, limpiar sesión, notas y cachés
  de la cuenta. Respuestas privadas con Cache-Control: no-store.
- Excluir credenciales, tokens, correos, notas y niveles de los registros de
  aplicación y trazas. Cifrar base y copias de seguridad en reposo. Inyectar
  secretos desde el entorno del servidor. La app solo necesita la URL pública.
- Antes de producción definir retención de respaldos y comprobar que una
  restauración respete las eliminaciones. Informar por separado cómo cancelar
  una suscripción externa al borrar la cuenta.

## 7. Orden de implementación y pruebas de aceptación

1. Crear el servicio, migraciones, contrato OpenAPI y sesiones. Probar con
   dos cuentas y PostgreSQL real mediante Testcontainers para Node.js y Supertest. Ambas pueden usar
   la misma fecha sin ver ni modificar datos ajenos. Un token revocado falla.
2. Conectar Diario e historial. Probar doble envío, dos ediciones concurrentes,
   herramientas inválidas y reversión completa si falla una asociación.
   Verificar que al cerrar y abrir la app se recupere la entrada guardada.
3. Conectar Inicio, Estadísticas y Perfil a un resumen compartido. Con reloj
   inyectado (pruebas unitarias de Vitest), registrar lunes verde, martes
   naranja y dejar miércoles pendiente.
   El miércoles la racha y el récord valen 2. El jueves sin registro la racha
   vale 0 y el récord 2. Completar el miércoles en amarillo eleva ambos a 3.
   Probar también medianoche local y cambio de mes.
4. Completar cuenta y herramientas. Verificar que borrar la cuenta elimine
   sesiones, entradas y relaciones sin eliminar el catálogo ni datos de otra
   cuenta. Probar plan gratuito, expiración exacta y acceso vitalicio.

### Ampliaciones del documento de producto

- Reflexión inicial y semanal. Separar preguntas y respuestas del diario,
  con unicidad por cuenta, pregunta y semana local. Definir primero si se
  requiere sincronizar las respuestas entre dispositivos.
- Emergencia. Incluir consejos naranja en la instalación. Tras confirmación,
  abrir el diario del día con relapse seleccionado y conservar el resto.
- Recordatorio. Programarlo localmente al cambiar hora o zona, con texto
  discreto. La preferencia se sincroniza mediante /me.
- Pagos. Elegir proveedor antes de implementar compra, renovación y reembolso.
  Registrar eventos verificados con clave única por proveedor e identificador
  de evento. Ocultar próximo cobro y terminación de tarjeta si el proveedor
  no los entrega. No guardar números completos ni códigos de seguridad.
- Dejar predicción, misiones y múltiples hábitos para otra fase. Si se admiten
  varios hábitos, migrar la unicidad a (user_id, habit_id, entry_date) y
  calcular las rachas por hábito.

## 8. Alcance de implementación inicial

Primera entrega: infraestructura local, migraciones de users/sessions,
registro/acceso/cierre de sesión, pruebas de aislamiento por cuenta y
OpenAPI. Segunda entrega: diario, catálogo y asociaciones atómicas; tercera:
calendario, estadísticas y operaciones de cuenta. Se conserva el contrato
REST completo, sin introducir pagos, microservicios o servicios adicionales
hasta que sean necesarios. La compatibilidad del frontend y la política
de rachas se verifican al disponer de los archivos de React Native.

No se ha modificado el frontend ni se ha generado un backend ejecutable.
Este documento reemplaza conceptualmente la arquitectura Java del borrador
y sirve como especificación para implementarla.
