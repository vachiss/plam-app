# PLAM — App del equipo

App instalable de **Por Los Animales Maldonado** (PLAM) para que el equipo se organice en tiempo real: casos de animales, avisos, agenda de publicaciones, seguimientos de adoptados, colaboraciones (comprobantes de donaciones), insumos y finanzas.

Dirección de la app: **https://plam-5712f.web.app**

> Este repositorio es público y **no contiene datos del equipo**: casos, adoptantes, comprobantes y movimientos de dinero viven en la base de datos de Firebase, protegida por las reglas de `firestore.rules`.

## Cómo está armada

| Carpeta / archivo | Qué es |
|---|---|
| `public/` | La app web instalable (PWA): `index.html`, `js/app.js` (pantallas y lógica), `js/fb.js` (inicio de sesión, permisos, notificaciones y conexión con Firebase), `firebase-messaging-sw.js` (notificaciones con la app cerrada), `manifest.webmanifest` e íconos. |
| `functions/` | Funciones automáticas: notificaciones de avisos urgentes, horarios liberados y comprobantes nuevos; recordatorio 30 minutos antes de cada publicación; resumen diario de seguimientos; revisión de la web de PLAM cada hora (animales nuevos, que salieron y fotos). |
| `firestore.rules`, `storage.rules` | Quién puede ver y modificar qué. |
| `.github/workflows/publicar.yml` | Cada cambio en `main` se publica solo en Firebase. Necesita el secreto `FIREBASE_SERVICE_ACCOUNT`. |

## Permisos

- Cada integrante crea su cuenta con mail y contraseña y queda **pendiente** hasta que una administradora la aprueba (menú 👤 → Equipo).
- La primera persona que configura la app queda como administradora.
- **Administradoras:** aprueban integrantes, ven y manejan la Plata y verifican colaboraciones.
- **Integrantes:** todo lo demás (casos, avisos, agenda, seguimientos, subir comprobantes, insumos).

## Notificaciones

Cada integrante elige en 👤 → Notificaciones qué quiere recibir: recordatorio 30 minutos antes de su publicación (con botones para confirmar o liberar), horarios liberados (con botón para tomarlo), avisos urgentes, seguimientos del día, comprobantes para verificar (administradoras), animales que salieron de la web y todos los avisos. En iPhone hay que instalar la app (Compartir → Agregar a inicio) para recibirlas.
