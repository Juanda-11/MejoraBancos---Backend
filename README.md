# MejoraBancos - Backend

API en NestJS: usuarios, cuentas, movimientos, presupuestos, captura de notificaciones y análisis con Gemini.

## Iniciar

```bash
npm install
npm run dev
```

Escucha en `http://localhost:3000`. Sin `DATABASE_URL` usa una base local en `.data/`.
La configuración opcional está en `.env.example` (cópialo a `.env`; nunca subas ese archivo).

## Pruebas

```bash
npm test
```

## Rutas

| Ruta | Uso |
|---|---|
| `POST /auth/register`, `POST /auth/login` | Sesión |
| `POST /auth/capture-token` | Clave que solo permite enviar notificaciones |
| `POST /capture` | Recibe una notificación (encabezado `x-capture-token`) |
| `GET /summary` | Saldos, totales del mes y presupuestos |
| `PUT /accounts` | Agregar banco o corregir saldo |
| `GET`, `POST /transactions`, `PATCH`, `DELETE /transactions/:id` | Movimientos |
| `PUT /budgets` | Límite mensual por categoría |
| `POST /insights` | Análisis con Gemini (requiere `GEMINI_API_KEY`) |

## Antes de publicar

- Las reglas de lectura (`src/capture/parser.ts`) se probaron solo con mensajes inventados.
- Falta límite de intentos en el inicio de sesión y en las rutas públicas.
- Falta recuperar contraseña, verificar correo y borrar la cuenta.
- Falta migraciones de base de datos, HTTPS y despliegue.

## Publicar en Vercel

Sin probar todavía. En las variables del proyecto define:

- `DATABASE_URL`: PostgreSQL externo (Neon, Supabase…). La base local embebida no sirve en Vercel.
- `JWT_SECRET`: 32 o más caracteres aleatorios.
- `CORS_ORIGINS`: dirección de la web, por ejemplo `https://tu-app.vercel.app`.
- `GEMINI_API_KEY` (opcional).

Con `NODE_ENV=production` el servidor se niega a iniciar sin las dos primeras.
