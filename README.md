# PLAM — App interna del equipo

App interna de **Por Los Animales Maldonado** (PLAM) para que las integrantes del equipo se organicen en tiempo real: casos de animales, avisos, agenda de publicaciones, insumos y finanzas.

Este repositorio es el **prototipo funcional**. Hoy funciona como una página publicada dentro de Claude (claude.ai), que le da la base de datos en tiempo real, el inicio de sesión de cada integrante y la subida de fotos. El objetivo siguiente es llevarlo a una **app propia para el celular**, conectada con la web [porlosanimalesmaldonado.org](https://www.porlosanimalesmaldonado.org).

> ⚠️ Este repo no tiene datos reales del equipo (ni casos, ni adoptantes, ni movimientos de dinero). Esos datos están en la base de datos del prototipo y no forman parte del código.

---

## Qué hace la app

| Pestaña | Para qué sirve |
|---|---|
| **Casos** | Listado de todos los animales (los de la web y los nuevos). Ficha con foto, sexo, edad, grupo/camada, zona, quién lo tiene y estado. Registrar adopción (con datos del adoptante) o dar de baja (con motivo obligatorio). Marca "Falta bajar de la web" hasta que alguien lo baja. **Seguimiento**: línea de tiempo con todo lo que se hizo por cada animal. |
| **Avisos** | Tablón del equipo. Avisos normales o urgentes, vinculados a un caso. Notificación dentro de la app cuando llega uno nuevo. |
| **Agenda** | Turnos de publicación en redes cada 1 h 30 (8:00 a 23:00). Cada integrante reserva su horario, sin que dos tomen el mismo. Publicaciones urgentes fuera de horario. "Ya publiqué" / "Liberar". Recordatorio 30 min antes con la app abierta. |
| **Insumos** | Stock en tiempo real (alimento, medicamentos, cuchas…), con foto. Movimientos: entró / se usó / se prestó / volvió, siempre con motivo (donante, para qué animal, a quién se prestó). Aviso de poco stock. |
| **Plata** | Solo para administradoras. Cuentas (bancos, caja chica), pagos e ingresos con comprobante, saldo disponible, gastos del mes por categoría, gasto por animal, link al Drive. |

Cada integrante elige su nombre y todo queda registrado con quién hizo qué y cuándo.

---

## Cómo está hecho

- **Un solo archivo**: `index.html` (HTML + CSS + JavaScript, sin frameworks ni build).
- Diseño pensado primero para el celular.
- Los servicios los da el entorno de Claude a través de `claude.use(...)`:
  - `db`: base de datos de documentos en tiempo real (estilo Firestore: colecciones, documentos, `onSnapshot`, `where`, `orderBy`).
  - `user`: quién es la persona que usa la app y su nivel de permiso.
  - `assets`: subida de fotos y comprobantes.

**Por eso este código no funciona abierto fuera de Claude.** Para la versión definitiva hay que reemplazar esos tres servicios por los equivalentes propios (por ejemplo Firebase, Supabase o la base de datos de la web). El resto de la lógica y las pantallas se puede reutilizar.

---

## Datos que guarda (modelo)

### `casos/{id}` — un animal
| Campo | Descripción |
|---|---|
| `nombre`, `especie`, `sexo`, `etapa` (Cachorro/Joven/Adulto), `grupo` | Datos del animal |
| `zona`, `acargo`, `contacto`, `fecha` (ingreso), `notas` | Situación del animal |
| `estado` | `rescatado`, `veterinaria`, `transito`, `adopcion`, `adoptado`, `baja` |
| `foto` | Id de la foto subida |
| `webId` | Id de la publicación en la web (`/adopta/{webId}`) |
| `adop` | `{nombre, tel, dir, fecha, obs}` del adoptante — **privado, nunca se muestra en la web** |
| `motivo` | Motivo de cierre (adopción o baja) |
| `web` | `pendiente` (falta bajarlo de la web), `bajado`, `no` |
| `hist` | Historial de cambios `[{t, a, txt}]` |
| `u`, `ua` | Última modificación (fecha y quién) |

Los animales que hoy están en la web se importaron con id `web-{webId}` (ej.: `casos/web-283` = Negrita).

### Otras colecciones
| Colección | Contenido |
|---|---|
| `avisos/{id}` | `txt`, `urg` (urgente), `caso` (id vinculado), `t`, `a` (autora) |
| `turnos/{AAAA-MM-DD_HHMM}` | Reserva de publicación: `fecha`, `hora`, `caso`, `txt`, `urg`, `estado` (`reservado`/`publicado`), `a` |
| `insumos/{id}` | `nombre`, `cat`, `lugar`, `unidad`, `cant`, `prest` (prestadas), `min` (aviso de poco stock), `vence`, `foto`, `hist` |
| `eventos/{id}` | Acciones etiquetadas a un animal (ej. insumo entregado): `caso`, `tipo`, `txt`, `t`, `a` |
| `miembros/{idPersona}` | Nombre que eligió cada integrante |
| `fin/main/cuentas/{id}` | Cuentas: `nombre`, `inicial` (saldo inicial), `desde` |
| `fin/main/movs/{id}` | Movimientos de dinero: `tipo` (`pago`/`ingreso`), `monto`, `fecha`, `concepto`, `cat`, `cuenta`, `prov`, `caso`, `comp` (comprobante), `link` (Drive) |

### Permisos
- Todas las integrantes leen y modifican casos, avisos, agenda e insumos.
- `fin/...` (Plata): solo las administradoras pueden leer y escribir.
- `miembros/{id}`: cada persona solo cambia su propio nombre.

---

## Lo que falta para la versión definitiva

1. **Conexión en tiempo real con la web**: que dar de alta, editar, marcar adoptado o dar de baja un animal en la app se refleje solo en la web (vía API con clave de acceso, o compartiendo la misma base de datos). Los datos del adoptante se guardan pero no se publican.
2. **App instalable en el celular** (PWA o app nativa) con **notificaciones push**: recordatorio antes del turno de publicación y avisos urgentes del equipo, aunque la app esté cerrada.
3. **Publicar en Instagram y Facebook** desde la app (por ejemplo con Buffer o la API de Meta), usando la agenda de turnos.
4. Inicio de sesión propio para las integrantes (hoy lo da Claude).

---

## Contacto

PLAM — Por Los Animales Maldonado · [Web](https://www.porlosanimalesmaldonado.org) · [Instagram](https://www.instagram.com/porlosanimales_maldonado/) · [Facebook](https://www.facebook.com/PorLosAnimalesMaldonado)
