// PLAM — conexión con Firebase: inicio de sesión, permisos, notificaciones y
// un adaptador que le da a app.js la misma interfaz de datos que usaba la demo.
// La primera persona que configura la app queda como administradora; después
// las administradoras aprueban al resto desde Equipo.
import { initializeApp } from "https://www.gstatic.com/firebasejs/11.0.2/firebase-app.js";
import {
  getAuth, onAuthStateChanged, signInWithEmailAndPassword, createUserWithEmailAndPassword,
  sendPasswordResetEmail, signOut, updateProfile
} from "https://www.gstatic.com/firebasejs/11.0.2/firebase-auth.js";
import {
  initializeFirestore, persistentLocalCache, persistentMultipleTabManager,
  collection, doc, addDoc, setDoc, updateDoc, deleteDoc, getDoc, getDocs, onSnapshot as fsOnSnapshot,
  query, where, orderBy, limit, runTransaction, arrayUnion, writeBatch
} from "https://www.gstatic.com/firebasejs/11.0.2/firebase-firestore.js";
import { getStorage, ref as sRef, uploadBytes, getDownloadURL } from "https://www.gstatic.com/firebasejs/11.0.2/firebase-storage.js";
import { firebaseConfig, vapidKey } from "./firebase-config.js";

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
let fs;
try { fs = initializeFirestore(app, { localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }) }); }
catch (e) { fs = initializeFirestore(app, {}); }
const storage = getStorage(app);

const $ = s => document.querySelector(s);
const esc = v => String(v ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
let yo = null;
let started = false;
const NOTIF_DEF = { recordatorio: true, liberado: true, urgentes: true, seguimientos: true, web: true, colab: true, avisos: false };

/* ---------------- Adaptador de datos (misma forma que la demo) ---------------- */
const mapErr = e => {
  const c = e && e.code || "";
  if (/permission-denied/.test(c)) return { code: "invalid_argument", message: e.message };
  if (/resource-exhausted/.test(c)) return { code: "quota_exceeded", message: e.message };
  return { code: "unavailable", message: e && e.message };
};
const wrapDS = d => ({ id: d.id, exists: d.exists(), data: () => d.data(), metadata: d.metadata });
const wrapQS = s => ({
  docs: s.docs.map(wrapDS), size: s.size, empty: s.empty, metadata: s.metadata,
  docChanges: () => s.docChanges().map(c => ({ type: c.type, doc: wrapDS(c.doc), oldIndex: c.oldIndex, newIndex: c.newIndex }))
});
const guard = p => p.catch(e => { throw mapErr(e); });
function Q(ref, cons = []) {
  return {
    where: (f, op, v) => Q(ref, [...cons, where(f, op, v)]),
    orderBy: (f, d) => Q(ref, [...cons, orderBy(f, d || "asc")]),
    limit: n => Q(ref, [...cons, limit(n)]),
    get: () => guard(getDocs(query(ref, ...cons))).then(wrapQS),
    onSnapshot: (next, err) => fsOnSnapshot(query(ref, ...cons), s => next(wrapQS(s)), e => err && err(mapErr(e)))
  };
}
function C(ref) {
  return Object.assign(Q(ref), {
    path: ref.path,
    doc: id => D(id ? doc(ref, id) : doc(ref)),
    add: data => guard(addDoc(ref, data)).then(r => D(r))
  });
}
function D(r) {
  return {
    id: r.id, path: r.path,
    get: () => guard(getDoc(r)).then(wrapDS),
    set: d => guard(setDoc(r, d)),
    update: d => guard(updateDoc(r, d)),
    delete: () => guard(deleteDoc(r)),
    acquire: async () => ({ acquired: true }),
    onSnapshot: (next, err) => fsOnSnapshot(r, s => next(wrapDS(s)), e => err && err(mapErr(e))),
    collection: p => C(collection(r, p))
  };
}
const dbApi = {
  doc: p => D(doc(fs, p)),
  collection: p => C(collection(fs, p)),
  // Crea el documento solo si no existe (para que dos personas no reserven el mismo horario).
  createIfAbsent: (p, data) => guard(runTransaction(fs, async tx => {
    const r = doc(fs, p); const s = await tx.get(r);
    if (s.exists()) return false; tx.set(r, data); return true;
  }))
};
const isAdmin = () => !!(yo && yo.activo && yo.rol === "admin");
const userApi = {
  id: async () => auth.currentUser && auth.currentUser.uid,
  me: async () => ({ id: auth.currentUser.uid }),
  can: async () => !!(yo && yo.activo),
  canEdit: async () => isAdmin(),
  isOwner: async () => isAdmin(),
  profiles: async () => ({})
};
const assetsApi = {
  upload: async blob => {
    const ext = (blob.type || "").includes("pdf") ? "pdf" : (blob.type || "").includes("png") ? "png" : "jpg";
    const r = sRef(storage, `fotos/${Date.now()}-${Math.random().toString(36).slice(2, 10)}.${ext}`);
    await uploadBytes(r, blob, { contentType: blob.type || "image/jpeg" });
    const url = await getDownloadURL(r);
    return { id: url, url, contentType: blob.type };
  }
};

/* ---------------- Pantallas de acceso ---------------- */
function authScreen(html) { const a = $("#auth"); a.innerHTML = html; a.hidden = false; document.body.classList.add("locked"); }
function hideAuth() { $("#auth").hidden = true; document.body.classList.remove("locked"); }
function msg(t, bad) { const m = $("#authMsg"); if (m) { m.textContent = t; m.style.color = bad ? "var(--red)" : ""; } }
const ERR = {
  "auth/invalid-credential": "Mail o contraseña incorrectos.",
  "auth/wrong-password": "Contraseña incorrecta.",
  "auth/user-not-found": "No hay una cuenta con ese mail.",
  "auth/email-already-in-use": "Ya hay una cuenta con ese mail. Probá entrar.",
  "auth/weak-password": "La contraseña tiene que tener al menos 6 caracteres.",
  "auth/invalid-email": "Ese mail no parece válido.",
  "auth/too-many-requests": "Demasiados intentos. Esperá un rato y probá de nuevo.",
  "auth/network-request-failed": "Sin conexión. Revisá internet y probá de nuevo."
};
const errTxt = e => ERR[e && e.code] || "No se pudo. Probá de nuevo.";
const LOGO = '<svg class="logo" viewBox="0 0 48 48" aria-hidden="true"><circle cx="24" cy="24" r="24" fill="#ffc23d"/><g fill="#4b1d5e"><ellipse cx="24" cy="30" rx="9" ry="7.5"/><ellipse cx="14" cy="21" rx="3.6" ry="4.6"/><ellipse cx="20" cy="14.5" rx="3.6" ry="4.8"/><ellipse cx="28" cy="14.5" rx="3.6" ry="4.8"/><ellipse cx="34" cy="21" rx="3.6" ry="4.6"/></g></svg>';

function showLogin(mode = "entrar") {
  const reg = mode === "registro";
  authScreen(`<div class="authbox">${LOGO}
    <h1>PLAM</h1><p class="note">App del equipo de Por Los Animales Maldonado</p>
    <form class="f" id="fAuth">
      ${reg ? '<label>Tu nombre (como te conocen en el equipo)<input name="n" required maxlength="40" autocomplete="nickname"></label>' : ""}
      <label>Mail<input name="e" type="email" required autocomplete="email"></label>
      <label>Contraseña<input name="p" type="password" required minlength="6" autocomplete="${reg ? "new-password" : "current-password"}"></label>
      <button class="btn" type="submit">${reg ? "Crear mi cuenta" : "Entrar"}</button>
    </form>
    <p id="authMsg" class="note" role="status"></p>
    <div class="acts">${reg ? '<button class="btn ghost" data-auth="entrar">Ya tengo cuenta</button>' : '<button class="btn ghost" data-auth="registro">Soy nueva: crear cuenta</button><button class="btn ghost" data-auth="reset">Olvidé mi contraseña</button>'}</div>
  </div>`);
  $("#fAuth").onsubmit = async ev => {
    ev.preventDefault(); const E = ev.target.elements, b = ev.target.querySelector("button"); b.disabled = true; msg("");
    try {
      if (reg) {
        sessionStorage.setItem("plam-nombre", E.n.value.trim());
        const c = await createUserWithEmailAndPassword(auth, E.e.value.trim(), E.p.value);
        await updateProfile(c.user, { displayName: E.n.value.trim() });
      } else await signInWithEmailAndPassword(auth, E.e.value.trim(), E.p.value);
    } catch (e) { msg(errTxt(e), true); b.disabled = false; }
  };
}
document.addEventListener("click", async ev => {
  const t = ev.target.closest("[data-auth]"); if (!t) return;
  const a = t.dataset.auth;
  if (a === "entrar" || a === "registro") showLogin(a);
  else if (a === "reset") {
    authScreen(`<div class="authbox"><h1>Recuperar contraseña</h1><form class="f" id="fReset"><label>Tu mail<input name="e" type="email" required></label><button class="btn" type="submit">Mandarme el link</button></form><p id="authMsg" class="note"></p><div class="acts"><button class="btn ghost" data-auth="entrar">Volver</button></div></div>`);
    $("#fReset").onsubmit = async ev2 => { ev2.preventDefault(); try { await sendPasswordResetEmail(auth, ev2.target.elements.e.value.trim()); msg("Listo: revisá tu mail (y la carpeta de spam)."); } catch (er) { msg(errTxt(er), true); } };
  }
  else if (a === "salir") { await signOut(auth); location.hash = ""; location.reload(); }
  else if (a === "primera") {
    // Primera configuración: esta persona queda como administradora.
    const u = auth.currentUser, b = writeBatch(fs);
    b.set(doc(fs, "config", "setup"), { owner: u.uid, t: Date.now() });
    b.set(doc(fs, "miembros", u.uid), perfil(u, true));
    try { await b.commit(); boot(u); } catch (e) { msg("No se pudo: puede que la app ya esté configurada. Pedile acceso a una administradora.", true); }
  }
});
function perfil(u, admin) {
  return { nombre: sessionStorage.getItem("plam-nombre") || u.displayName || (u.email || "").split("@")[0],
    email: (u.email || "").toLowerCase(), activo: !!admin, rol: admin ? "admin" : "integrante", t: Date.now(), notif: NOTIF_DEF };
}

let unsubYo = null;
async function boot(u) {
  if (!u) { showLogin(); return; }
  const r = doc(fs, "miembros", u.uid);
  let s = null; try { s = await getDoc(r); } catch (e) {}
  if (!s || !s.exists()) {
    let configurada = true;
    try { configurada = (await getDoc(doc(fs, "config", "setup"))).exists(); } catch (e) {}
    if (!configurada) {
      authScreen(`<div class="authbox">${LOGO}<h1>Configuración inicial</h1>
        <p>Sos la primera persona en entrar a la app de PLAM. Vas a quedar como <strong>administradora</strong>: vas a aprobar a las demás integrantes y manejar Contabilidad.</p>
        <div class="acts"><button class="btn" data-auth="primera">Soy la administradora, empezar</button><button class="btn ghost" data-auth="salir">Salir</button></div><p id="authMsg" class="note"></p></div>`);
      return;
    }
    try { await setDoc(r, perfil(u, false)); }
    catch (e) { authScreen(`<div class="authbox"><h1>No se pudo crear tu perfil</h1><p class="note">${esc(e.message)}</p><div class="acts"><button class="btn ghost" data-auth="salir">Salir</button></div></div>`); return; }
  }
  if (unsubYo) unsubYo();
  unsubYo = fsOnSnapshot(r, snap => {
    yo = snap.exists() ? snap.data() : null;
    if (yo && yo.activo) { hideAuth(); start(); }
    else if (!started) authScreen(`<div class="authbox">${LOGO}<h1>¡Hola, ${esc((yo && yo.nombre) || "")}!</h1>
      <p>Tu cuenta quedó creada. Falta que una administradora de PLAM te apruebe; apenas lo haga, la app se abre sola.</p>
      <div class="acts"><button class="btn ghost" data-auth="salir">Salir</button></div></div>`);
    else location.reload();
  });
}
onAuthStateChanged(auth, u => boot(u));

function start() {
  if (started) return; started = true;
  window.claude = { use: async n => n === "db" ? dbApi : n === "user" ? userApi : n === "assets" ? assetsApi : null };
  window.PLAM = { menu: abrirMenu, admin: isAdmin };
  const s = document.createElement("script"); s.src = "js/app.js?v=" + (window.PLAM_V || 1); document.body.appendChild(s);
  prepararMensajes();
}

/* ---------------- Menú: perfil, notificaciones, equipo, instalar ---------------- */
const NOTIF = [
  ["recordatorio", "⏰ 30 minutos antes de mi publicación", "Con botones para confirmar o liberar el horario"],
  ["liberado", "🔓 Cuando se libera un horario de la agenda", "Para tomarlo con un toque"],
  ["urgentes", "🚨 Avisos urgentes del equipo", ""],
  ["seguimientos", "📅 Seguimientos que tocan hoy", "Un resumen por la mañana"],
  ["colab", "💚 Comprobantes de colaboraciones para verificar", "Solo para administradoras"],
  ["web", "🔄 Animales que salieron de la web", "Para confirmar si se adoptaron"],
  ["avisos", "💬 Todos los avisos del equipo", "Incluye los que no son urgentes"]
];
function modal(html) { const m = $("#menu"); m.innerHTML = `<div class="panel">${html}</div>`; m.classList.add("on"); }
document.addEventListener("click", e => { if (e.target.id === "menu" || e.target.closest("[data-m='cerrar']")) $("#menu").classList.remove("on"); });
const notifOn = (n, k) => k in (n || {}) ? !!n[k] : NOTIF_DEF[k];

function abrirMenu() {
  const n = yo && yo.notif || {};
  const perm = typeof Notification === "undefined" ? "no" : Notification.permission;
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent), instalada = matchMedia("(display-mode: standalone)").matches || navigator.standalone;
  modal(`<div class="head"><h2>${esc(yo.nombre)}</h2><button class="close" data-m="cerrar" aria-label="Cerrar">✕</button></div>
    <p class="note">${esc(yo.email)} · ${yo.rol === "admin" ? "Administradora" : "Integrante"}</p>
    <form class="f" id="fYo"><label>Mi nombre en PLAM<input name="n" maxlength="40" value="${esc(yo.nombre)}"></label><button class="btn ghost" type="submit">Guardar nombre</button></form>
    <h2 class="sec">🔔 Notificaciones</h2>
    ${perm === "granted" ? '<p class="note">✅ Activadas en este dispositivo.</p>'
      : ios && !instalada ? '<p class="note">En iPhone, primero instalá la app: tocá <strong>Compartir</strong> (el cuadrado con la flecha) → <strong>Agregar a inicio</strong>, y abrila desde el ícono. Ahí vas a poder activar las notificaciones.</p>'
      : perm === "denied" ? '<p class="note" style="color:var(--red)">Las bloqueaste en este navegador. Para activarlas: configuración del navegador → Notificaciones → permitir este sitio.</p>'
      : perm === "no" ? '<p class="note">Este navegador no permite notificaciones.</p>'
      : '<button class="btn sun" data-m="push">Activar notificaciones en este celular</button>'}
    <div class="f" style="margin-top:10px">${NOTIF.filter(([k]) => k !== "colab" || isAdmin()).map(([k, t, d]) => `<label class="tog" style="align-items:flex-start"><input type="checkbox" data-notif="${k}" ${notifOn(n, k) ? "checked" : ""}><span>${t}${d ? `<br><span class="note" style="margin:0">${d}</span>` : ""}</span></label>`).join("")}</div>
    ${!instalada ? `<h2 class="sec">📲 Instalar la app</h2><p class="note">${ios ? "En iPhone: Compartir → Agregar a inicio." : "Dejá PLAM como app en tu celular."}</p>${!ios ? '<button class="btn ghost" data-m="instalar">Instalar PLAM</button>' : ""}` : ""}
    ${isAdmin() ? '<h2 class="sec">👥 Equipo</h2><button class="btn ghost" data-m="equipo">Aprobar integrantes y permisos</button>' : ""}
    <div class="acts"><button class="btn ghost" data-auth="salir">Cerrar sesión</button></div>`);
  $("#fYo").onsubmit = async ev => { ev.preventDefault(); const v = ev.target.elements.n.value.trim().slice(0, 40); if (v) await updateDoc(doc(fs, "miembros", auth.currentUser.uid), { nombre: v }); toastF("Nombre guardado"); };
}
document.addEventListener("change", async e => {
  const k = e.target.dataset.notif; if (!k) return;
  await updateDoc(doc(fs, "miembros", auth.currentUser.uid), { ["notif." + k]: e.target.checked });
  toastF("Guardado");
});
document.addEventListener("click", async e => {
  const t = e.target.closest("[data-m]"); if (!t) return;
  const a = t.dataset.m;
  if (a === "push") { await activarPush(); abrirMenu(); }
  else if (a === "instalar") { if (deferredInstall) { deferredInstall.prompt(); deferredInstall = null; } else toastF("Abrí el menú del navegador (⋮) → Instalar app / Agregar a pantalla de inicio"); }
  else if (a === "equipo") abrirEquipo();
  else if (a === "rol" || a === "act") {
    const r = doc(fs, "miembros", t.dataset.uid);
    try { await updateDoc(r, a === "act" ? { activo: t.dataset.v === "1" } : { rol: t.dataset.v }); toastF("Listo"); }
    catch (er) { toastF("No se pudo guardar"); }
  }
});
let unsubEq = null;
function abrirEquipo() {
  if (unsubEq) unsubEq();
  unsubEq = fsOnSnapshot(collection(fs, "miembros"), s => {
    if (!$("#menu").classList.contains("on")) { unsubEq(); unsubEq = null; return; }
    const l = s.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => (a.activo - b.activo) || String(a.nombre).localeCompare(String(b.nombre)));
    modal(`<div class="head"><h2>👥 Equipo</h2><button class="close" data-m="cerrar" aria-label="Cerrar">✕</button></div>
      <p class="note">Las nuevas aparecen arriba como pendientes. Las <strong>administradoras</strong> manejan Contabilidad, verifican colaboraciones y aprueban integrantes.</p>
      <div class="list">${l.map(m => `<div class="item" style="grid-template-columns:minmax(0,1fr)"><div><strong>${esc(m.nombre)}</strong> ${m.activo ? "" : '<span class="pill" style="background:var(--red)">Pendiente</span>'} ${m.rol === "admin" ? '<span class="pill" style="background:#7a3d96">Administradora</span>' : ""}<br><span class="note">${esc(m.email)}</span>
        ${m.id === auth.currentUser.uid ? '<p class="note">(Sos vos)</p>' : `<div class="acts" style="margin:6px 0 0">${m.activo ? `<button class="btn ghost" data-m="act" data-v="0" data-uid="${esc(m.id)}">Quitar acceso</button>` : `<button class="btn okb" data-m="act" data-v="1" data-uid="${esc(m.id)}">Aprobar</button>`}
        ${m.rol === "admin" ? `<button class="btn ghost" data-m="rol" data-v="integrante" data-uid="${esc(m.id)}">Pasar a integrante</button>` : `<button class="btn ghost" data-m="rol" data-v="admin" data-uid="${esc(m.id)}">Hacer administradora</button>`}</div>`}</div></div>`).join("")}</div>`);
  });
}
let tF; function toastF(t) { const e = $("#toast"); e.textContent = t; e.style.display = "block"; clearTimeout(tF); tF = setTimeout(() => e.style.display = "none", 2600); }
let deferredInstall = null;
addEventListener("beforeinstallprompt", e => { e.preventDefault(); deferredInstall = e; });

/* ---------------- Notificaciones push ---------------- */
let messaging = null;
async function prepararMensajes() {
  try {
    const m = await import("https://www.gstatic.com/firebasejs/11.0.2/firebase-messaging.js");
    if (!(await m.isSupported())) return;
    messaging = m.getMessaging(app);
    m.onMessage(messaging, p => { const d = p.data || {}; toastF((d.title ? d.title + ": " : "") + (d.body || "")); });
    if (typeof Notification !== "undefined" && Notification.permission === "granted") guardarToken(m);
  } catch (e) {}
}
async function guardarToken(m) {
  try {
    const reg = await navigator.serviceWorker.register("/firebase-messaging-sw.js");
    const token = await m.getToken(messaging, { vapidKey, serviceWorkerRegistration: reg });
    if (token) await setDoc(doc(fs, "miembros", auth.currentUser.uid, "privado", "push"), { tokens: arrayUnion(token), t: Date.now() }, { merge: true });
    return !!token;
  } catch (e) { return false; }
}
async function activarPush() {
  try {
    const p = await Notification.requestPermission();
    if (p !== "granted") { toastF("No se activaron las notificaciones"); return; }
    const m = await import("https://www.gstatic.com/firebasejs/11.0.2/firebase-messaging.js");
    if (!messaging) messaging = m.getMessaging(app);
    toastF((await guardarToken(m)) ? "¡Notificaciones activadas! 🔔" : "No se pudieron activar. Probá de nuevo.");
  } catch (e) { toastF("No se pudieron activar en este navegador"); }
}
