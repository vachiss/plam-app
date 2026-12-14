// Funciones automáticas de PLAM (corren en Firebase, sin que nadie tenga la app abierta):
//  - Notificaciones de avisos, horarios liberados y comprobantes nuevos.
//  - Recordatorio 30 minutos antes de cada publicación agendada.
//  - Resumen diario de seguimientos que tocan.
//  - Revisión de la web de PLAM cada hora (animales nuevos, que salieron, fotos).
const { onDocumentCreated, onDocumentDeleted } = require("firebase-functions/v2/firestore");
const { onSchedule } = require("firebase-functions/v2/scheduler");
const { onRequest } = require("firebase-functions/v2/https");
const { setGlobalOptions } = require("firebase-functions/v2");
const logger = require("firebase-functions/logger");
const admin = require("firebase-admin");

admin.initializeApp();
const db = admin.firestore();
const TZ = "America/Montevideo";
const REGION = "southamerica-east1";
setGlobalOptions({ region: REGION, maxInstances: 2, memory: "256MiB" });

const WEB = "https://www.porlosanimalesmaldonado.org";
const NOTIF_DEF = { recordatorio: true, liberado: true, urgentes: true, seguimientos: true, web: true, colab: true, avisos: false };

/* ---------------- utilidades ---------------- */
function ahora() {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-CA", {
    timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23"
  }).formatToParts(new Date()).map(x => [x.type, x.value]));
  return { fecha: `${p.year}-${p.month}-${p.day}`, min: (+p.hour) * 60 + (+p.minute), hora: `${p.hour}:${p.minute}` };
}
const mins = h => { const [a, b] = String(h).split(":").map(Number); return a * 60 + b; };
const fdate = s => { const [y, m, d] = String(s || "").split("-"); return d ? `${+d}/${+m}` : s; };
const money = n => "$ " + Math.round(+n || 0).toLocaleString("es-UY");
const quiere = (m, k) => (m.notif && k in m.notif) ? !!m.notif[k] : NOTIF_DEF[k];

async function miembrosActivos() {
  const s = await db.collection("miembros").where("activo", "==", true).get();
  return s.docs.map(d => ({ id: d.id, ...d.data() }));
}

// Manda una notificación (solo datos; el service worker la muestra) a una lista de personas.
async function enviar(uids, n) {
  uids = [...new Set(uids)].filter(Boolean);
  if (!uids.length) return 0;
  const porToken = [];
  for (const uid of uids) {
    const s = await db.doc(`miembros/${uid}/privado/push`).get();
    for (const t of (s.exists && s.data().tokens) || []) porToken.push({ uid, t });
  }
  if (!porToken.length) return 0;
  const data = {
    title: String(n.title || "PLAM").slice(0, 120),
    body: String(n.body || "").slice(0, 400),
    hash: n.hash || "",
    tag: n.tag || "",
    actions: JSON.stringify(n.actions || []),
    acts: JSON.stringify(n.acts || {})
  };
  let ok = 0;
  for (let i = 0; i < porToken.length; i += 500) {
    const lote = porToken.slice(i, i + 500);
    const r = await admin.messaging().sendEachForMulticast({
      tokens: lote.map(x => x.t), data,
      webpush: { headers: { Urgency: "high", TTL: String(n.ttl || 3600) } }
    });
    ok += r.successCount;
    // Borra los tokens que ya no sirven (app desinstalada, permiso quitado…)
    await Promise.all(r.responses.map(async (res, j) => {
      const code = res.error && res.error.code || "";
      if (/registration-token-not-registered|invalid-registration-token|invalid-argument/.test(code)) {
        await db.doc(`miembros/${lote[j].uid}/privado/push`).update({ tokens: admin.firestore.FieldValue.arrayRemove(lote[j].t) }).catch(() => {});
      }
    }));
  }
  return ok;
}

/* ---------------- avisos del equipo ---------------- */
const TITULOS = { urgentes: "🚨 Urgente", seguimiento: "📅 Seguimiento", web: "🔄 Cambios en la web", aviso: "💬 Aviso del equipo" };
exports.alCrearAviso = onDocumentCreated("avisos/{id}", async ev => {
  const d = ev.data && ev.data.data(); if (!d) return;
  const tipo = d.tipo || (d.urg ? "urgentes" : "aviso");
  if (tipo === "liberado") return; // lo avisa alLiberarTurno, con botón para tomarlo
  const cat = tipo === "urgentes" ? "urgentes" : tipo === "web" ? "web" : null;
  const ms = await miembrosActivos();
  const dest = ms.filter(m => m.id !== d.a && ((cat && quiere(m, cat)) || quiere(m, "avisos"))).map(m => m.id);
  const autora = (ms.find(m => m.id === d.a) || {}).nombre || d.aName || "";
  await enviar(dest, {
    title: TITULOS[tipo] || TITULOS.aviso + (autora ? " · " + autora : ""),
    body: d.txt, hash: d.caso ? `caso=${d.caso}` : "tab=avisos", tag: "aviso-" + ev.params.id
  });
});

/* ---------------- horario liberado ---------------- */
exports.alLiberarTurno = onDocumentDeleted("turnos/{id}", async ev => {
  const r = ev.data && ev.data.data(); if (!r) return;
  const a = ahora();
  if (r.estado === "publicado") return;
  if (r.fecha < a.fecha || (r.fecha === a.fecha && mins(r.hora) <= a.min)) return; // ya pasó
  const ms = await miembrosActivos();
  const dest = ms.filter(m => m.id !== r.a && quiere(m, "liberado")).map(m => m.id);
  const cuando = r.fecha === a.fecha ? "hoy" : fdate(r.fecha);
  await enviar(dest, {
    title: `🔓 Se liberó el horario de las ${r.hora}`,
    body: `${cuando === "hoy" ? "Hoy" : "El " + cuando} a las ${r.hora} quedó libre para publicar. ¿Lo querés?`,
    hash: `tomar=${ev.params.id}`, tag: "lib-" + ev.params.id,
    actions: [{ action: "tomar", title: "Reservarlo" }], acts: { tomar: `tomar=${ev.params.id}` },
    ttl: 3 * 3600
  });
});

/* ---------------- recordatorio 30 minutos antes ---------------- */
exports.recordatorios = onSchedule({ schedule: "every 5 minutes", timeZone: TZ }, async () => {
  const a = ahora();
  const s = await db.collection("turnos").where("fecha", "==", a.fecha).get();
  for (const d of s.docs) {
    const r = d.data();
    if (r.estado !== "reservado" || r.recordado) continue;
    const falta = mins(r.hora) - a.min;
    if (falta < 0 || falta > 35) continue;
    const m = await db.doc(`miembros/${r.a}`).get();
    if (m.exists && quiere(m.data(), "recordatorio")) {
      let que = r.txt || "";
      if (r.caso) { const c = await db.doc(`casos/${r.caso}`).get(); if (c.exists) que = (c.data().nombre || "") + (que ? " — " + que : ""); }
      await enviar([r.a], {
        title: `⏰ Tu publicación es a las ${r.hora}`,
        body: `${que ? que + ". " : ""}Si no llegás, liberá el horario para que lo tome otra.`,
        hash: "tab=agenda", tag: "rec-" + d.id,
        actions: [{ action: "ok", title: "Sí, llego" }, { action: "liberar", title: "No llego: liberar" }],
        acts: { ok: "", liberar: `liberar=${d.id}` }, ttl: 2 * 3600
      });
    }
    await d.ref.update({ recordado: true });
  }
});

/* ---------------- seguimientos del día ---------------- */
exports.seguimientosDelDia = onSchedule({ schedule: "5 9 * * *", timeZone: TZ }, async () => {
  const a = ahora();
  const s = await db.collection("casos").where("estado", "==", "adoptado").get();
  const tocan = s.docs.map(d => d.data()).filter(c => c.proxSeg && c.proxSeg <= a.fecha);
  if (!tocan.length) return;
  const nombres = tocan.slice(0, 6).map(c => c.nombre).join(", ") + (tocan.length > 6 ? "…" : "");
  const ms = await miembrosActivos();
  await enviar(ms.filter(m => quiere(m, "seguimientos")).map(m => m.id), {
    title: `📅 Hoy ${tocan.length === 1 ? "toca 1 seguimiento" : `tocan ${tocan.length} seguimientos`}`,
    body: nombres, hash: "tab=seguim", tag: "seg-" + a.fecha, ttl: 12 * 3600
  });
});

/* ---------------- comprobante nuevo ---------------- */
exports.alCrearColab = onDocumentCreated("colab/{id}", async ev => {
  const d = ev.data && ev.data.data(); if (!d) return;
  const ms = await miembrosActivos();
  const dest = ms.filter(m => m.rol === "admin" && m.id !== d.a && quiere(m, "colab")).map(m => m.id);
  const quien = (ms.find(m => m.id === d.a) || {}).nombre || "";
  await enviar(dest, {
    title: d.monto ? `💚 Comprobante para verificar: ${money(d.monto)}` : "💚 Nuevo comprobante para verificar",
    body: `${d.donante || "Comprobante nuevo"}${quien ? " · subió " + quien : ""}`,
    hash: `colab=${ev.params.id}`, tag: "colab-" + ev.params.id
  });
});

/* ---------------- revisión de la web ---------------- */
const sinComentarios = h => h.replace(/<!--[\s\S]*?-->/g, "");
const texto = h => sinComentarios(h).replace(/<script[\s\S]*?<\/script>/gi, " ").replace(/<style[\s\S]*?<\/style>/gi, " ")
  .replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&#x27;|&#39;/g, "'").replace(/&quot;/g, '"').replace(/\s+/g, " ").trim();
async function bajar(url) {
  const r = await fetch(url, { headers: { "User-Agent": "PLAM-app/1.0 (sincronizacion interna)" }, redirect: "follow" });
  if (!r.ok) { const e = new Error("HTTP " + r.status); e.status = r.status; throw e; }
  return r.text();
}
function idsDe(html) {
  const ids = new Set();
  for (const m of sinComentarios(html).matchAll(/href="\/adopta\/([A-Za-z0-9_-]+)"/g)) ids.add(m[1]);
  return [...ids];
}
async function leerListado() {
  const h1 = await bajar(`${WEB}/adopta?pagina=1`);
  const t = texto(h1).match(/de\s+(\d+)\s+resultados/i);
  const total = t ? +t[1] : null;
  const ids = new Set(idsDe(h1));
  for (let p = 2; p <= 30 && (total == null || ids.size < total); p++) {
    const nuevos = idsDe(await bajar(`${WEB}/adopta?pagina=${p}`));
    const antes = ids.size; nuevos.forEach(i => ids.add(i));
    if (ids.size === antes) break;
  }
  return { total, ids: [...ids] };
}
function meta(html, prop) {
  const m = html.match(new RegExp(`<meta[^>]+(?:property|name)="${prop}"[^>]+content="([^"]*)"`, "i"))
    || html.match(new RegExp(`<meta[^>]+content="([^"]*)"[^>]+(?:property|name)="${prop}"`, "i"));
  return m ? m[1].replace(/&amp;/g, "&") : "";
}
async function leerFicha(id) {
  let html;
  try { html = await bajar(`${WEB}/adopta/${encodeURIComponent(id)}`); }
  catch (e) { return { existe: e.status !== 404 ? null : false }; }
  const tx = texto(html);
  let nombre = meta(html, "og:title") || (html.match(/<title>([^<]*)<\/title>/i) || [])[1] || "";
  nombre = nombre.split(/\s[|–-]\s/)[0].trim();
  let foto = meta(html, "og:image");
  if (foto && foto.startsWith("/")) foto = WEB + foto;
  const estado = ((tx.match(/Estado:\s*(.+?)(?=\s+(?:Situaci[oó]n|Sexo|G[eé]nero|Edad|Tama[nñ]o|Raza|Etapa|Especie|Castrad)|$)/i) || [])[1] || "").slice(0, 80);
  const sexo = (tx.match(/\b(Hembra|Macho)\b/i) || [])[1] || "";
  const etapa = (tx.match(/\b(Cachorro|Joven|Adulto)\b/i) || [])[1] || "";
  const cap = s => s ? s[0].toUpperCase() + s.slice(1).toLowerCase() : "";
  return { existe: true, nombre, foto: /^https:\/\//.test(foto) ? foto : "", estado, sexo: cap(sexo), etapa: cap(etapa) };
}
const ABIERTOS = ["rescatado", "veterinaria", "transito", "adopcion"];

async function sincronizar({ escribir }) {
  const a = ahora(), now = Date.now(), H = "Sincronización con la web";
  const { total, ids } = await leerListado();
  const ok = total != null && ids.length === total;
  const enWeb = new Set(ids);
  const casosS = await db.collection("casos").get();
  const casos = casosS.docs.map(d => ({ ref: d.ref, id: d.id, ...d.data() }));
  const porWebId = new Map(casos.filter(c => c.webId).map(c => [String(c.webId), c]));
  const res = { total, leidos: ids.length, ok, nuevos: [], salieron: [], volvieron: [], fotos: 0 };
  const hist = (c, txt) => [{ t: now, aName: H, txt }, ...(c.hist || [])].slice(0, 30);

  for (const id of ids) {
    if (porWebId.has(id)) continue;
    const f = await leerFicha(id);
    const doc = { nombre: f.nombre || id, sexo: f.sexo || "", etapa: f.etapa || "", grupo: "", especie: "", estado: "adopcion",
      webId: id, origen: "web", foto: f.foto || "", u: now, uaName: H, hist: [{ t: now, aName: H, txt: "Apareció en la web de PLAM y se cargó solo" }] };
    res.nuevos.push(doc.nombre);
    if (escribir) await db.doc(`casos/web-${id}`).set(doc, { merge: true });
  }
  if (ok) {
    for (const c of casos) {
      if (!c.webId || !ABIERTOS.includes(c.estado)) continue;
      const esta = enWeb.has(String(c.webId));
      if (!esta && !c.fueraWeb) {
        const f = await leerFicha(c.webId);
        if (f.existe === null) continue; // no se pudo leer: no marcar
        if (f.existe && /disponible/i.test(f.estado)) continue; // sigue disponible aunque no esté en el listado
        res.salieron.push(c.nombre);
        if (escribir) await c.ref.update({ fueraWeb: true, fueraT: a.fecha, u: now, uaName: H,
          hist: hist(c, "Ya no aparece en la web" + (f.existe && f.estado ? ` — su página dice: Estado: ${f.estado}` : "") + ". Confirmar si fue adoptado o dado de baja") });
      } else if (esta && c.fueraWeb) {
        res.volvieron.push(c.nombre);
        if (escribir) await c.ref.update({ fueraWeb: false, u: now, uaName: H, hist: hist(c, "Volvió a aparecer en la web") });
      }
    }
  }
  // Fotos: completa de a poco las que faltan (también de adoptados con página todavía publicada).
  const sinFoto = casos.filter(c => c.webId && !/^https:\/\//.test(c.foto || "")).slice(0, 15);
  for (const c of sinFoto) {
    const f = await leerFicha(c.webId);
    if (f.foto) { res.fotos++; if (escribir) await c.ref.update({ foto: f.foto }); }
  }
  if (escribir) {
    if (res.nuevos.length || res.salieron.length || res.volvieron.length) {
      const partes = [];
      if (res.nuevos.length) partes.push(`entr${res.nuevos.length > 1 ? "aron" : "ó"} ${res.nuevos.join(", ")}`);
      if (res.salieron.length) partes.push(`salier${res.salieron.length > 1 ? "on" : "ó"} de la web ${res.salieron.join(", ")} — entren a Casos › Salieron de la web y registren si se adoptó o se dio de baja`);
      if (res.volvieron.length) partes.push(`volvi${res.volvieron.length > 1 ? "eron" : "ó"} a la web ${res.volvieron.join(", ")}`);
      await db.doc(`avisos/sync-${a.fecha}-${a.hora.slice(0, 2)}`).set({ txt: "🔄 Sincronización con la web: " + partes.join("; "), urg: false, caso: "", t: now, aName: H, tipo: "web" });
    }
    await db.doc("sync/estado").set({ t: now, total, ok, nuevos: res.nuevos.length, salieron: res.salieron.length, fotos: res.fotos, por: "Revisión automática" });
  }
  return res;
}

exports.sincronizarWeb = onSchedule({ schedule: "0 7-23 * * *", timeZone: TZ, timeoutSeconds: 300 }, async () => {
  try { logger.info("sync", await sincronizar({ escribir: true })); }
  catch (e) { logger.error("sync falló", e); await db.doc("sync/estado").set({ t: Date.now(), ok: false, error: String(e.message || e), por: "Revisión automática" }, { merge: true }); }
});

// Vista previa sin escribir nada (para revisar que la lectura de la web funciona). No muestra datos privados.
exports.vistaPreviaWeb = onRequest({ invoker: "public", timeoutSeconds: 120 }, async (req, res) => {
  try {
    const l = await leerListado();
    const muestra = l.ids[0] ? await leerFicha(l.ids[0]) : null;
    res.json({ total: l.total, leidos: l.ids.length, coincide: l.total === l.ids.length, ids: l.ids, muestra });
  } catch (e) { res.status(500).json({ error: String(e.message || e) }); }
});
