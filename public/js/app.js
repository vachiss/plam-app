// PLAM — lógica de la app (casos, avisos, agenda, seguimientos, colaboraciones, insumos y plata).
// Usa window.claude (db, user, assets), que en esta versión provee js/fb.js sobre Firebase.
{
const $=s=>document.querySelector(s);
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const WEB='https://www.porlosanimalesmaldonado.org';
const EST=[
 {k:'rescatado',l:'Recién rescatado',c:'#c2361b'},{k:'veterinaria',l:'En veterinaria',c:'#b5651d'},
 {k:'transito',l:'En tránsito',c:'#2d6cb5'},{k:'adopcion',l:'En adopción',c:'#7a3d96'},
 {k:'adoptado',l:'Adoptado',c:'#227a4a'},{k:'baja',l:'Dado de baja',c:'#6b6170'}];
const OPEN=['rescatado','veterinaria','transito','adopcion'];
const ICAT=['Alimento','Medicamentos','Antiparasitarios','Higiene y limpieza','Cuchas y camas','Accesorios','Otros'];
const MOVT={in:'Entró',back:'Volvió (devolución)',out:'Se usó',lend:'Se prestó'};
const PCAT=['Veterinaria','Castraciones','Medicamentos','Alimento','Traslados','Insumos','Comisiones bancarias','Otros gastos'];
const ICATS=['Donación','Donación 3Impacto','Evento o rifa','Cuota de socia','Otros ingresos'];
const est=k=>EST.find(e=>e.k===k)||EST[0];
const PAW='<svg viewBox="0 0 48 48" aria-hidden="true"><ellipse cx="24" cy="30" rx="9" ry="7.5"/><ellipse cx="14" cy="21" rx="3.6" ry="4.6"/><ellipse cx="20" cy="14.5" rx="3.6" ry="4.8"/><ellipse cx="28" cy="14.5" rx="3.6" ry="4.8"/><ellipse cx="34" cy="21" rx="3.6" ry="4.6"/></svg>';
let db=null,user=null,assets=null,me=null,canWrite=true,canEdit=false;
let casos=[],avisos=[],insumos=[],cuentas=[],movs=[],fin={};
let turnos=[],dia='',pendCaso='';
let filtro='abiertos',q='',ifiltro='todos',iq='',tab='casos',mes='',names={},firstAv=true,unseen=0,openId=null;

const setStatus=(t,k)=>{$('#status').textContent=t;$('#dot').className='dot '+(k||'')};
let tt;const toast=t=>{const e=$('#toast');e.textContent=t;e.style.display='block';clearTimeout(tt);tt=setTimeout(()=>e.style.display='none',2800)};
const pad=n=>String(n).padStart(2,'0');
const today=()=>{const d=new Date();return d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate())};
mes=today().slice(0,7);
const fdate=s=>{if(!s)return'';const[y,m,d]=String(s).split('-');return d?`${+d}/${+m}/${y}`:s};
const money=n=>'$ '+Math.round(+n||0).toLocaleString('es-UY');
const ago=t=>{if(!t)return'';const m=Math.round((Date.now()-t)/60000);if(m<1)return'recién';if(m<60)return'hace '+m+' min';const h=Math.round(m/60);if(h<24)return'hace '+h+' h';const d=new Date(t);return d.toLocaleDateString('es-UY',{day:'numeric',month:'short'})+' '+d.toLocaleTimeString('es-UY',{hour:'2-digit',minute:'2-digit'})};
let miembros={};
const nm=id=>(id&&miembros[id]&&miembros[id].nombre)||(id&&names[id])||'';
const who=(id,fb)=>id&&id===me?(nm(id)?nm(id)+' (vos)':'Vos'):nm(id)||fb||'Una integrante';
const okSeg=id=>id&&/^[\w.~:@+-]{1,200}$/.test(id)&&id!=='.'&&id!=='..';
function formNombre(first){
  sheet(`<div class="head"><h2>${first?'¡Hola! ¿Cómo te llamamos?':'Tu nombre en PLAM'}</h2>${first?'':'<button class="close" data-act="cerrar" type="button" aria-label="Cerrar">✕</button>'}</div>
  <p class="note">Así te van a ver las demás en los casos, avisos, la agenda y los insumos.</p>
  <form class="f" id="fNombre"><label>Nombre<input name="n" required maxlength="40" value="${esc(nm(me))}" placeholder="Ej.: Ana"></label>
  <button class="btn" type="submit">Guardar</button></form>`,'form');
}
function renderYo(){const b=$('#yo');if(!b)return;b.hidden=!me;b.textContent='👤 '+(nm(me)||'Mi perfil')}
const okId=id=>id&&/^[\w.~:-]+$/.test(id);
const src=id=>/^https:\/\//.test(String(id||''))?String(id):(okId(id)?'/_blob/'+id:'');
const img=(id,cls)=>src(id)?`<img class="${cls}" src="${esc(src(id))}" alt="">`:`<div class="${cls}">${PAW}</div>`;
const webUrl=w=>{w=String(w||'').trim();if(!w)return'';if(/^https:\/\//.test(w))return w;if(/^[\w-]+$/.test(w))return WEB+'/adopta/'+w;return''};
const opts=(arr,cur)=>arr.map(x=>`<option ${x===cur?'selected':''}>${esc(x)}</option>`).join('');

async function resolveNames(){
  if(!user)return;const ids=new Set();
  [...casos,...insumos].forEach(c=>{[c.ua,c.ca].forEach(i=>i&&ids.add(i));(c.hist||[]).forEach(h=>h.a&&ids.add(h.a))});
  [...avisos,...movs,...turnos,...evs,...segs,...colabs].forEach(a=>a.a&&ids.add(a.a));
  const need=[...ids].filter(i=>!(i in names));if(!need.length)return;
  try{const ps=await user.profiles(need);need.forEach(i=>names[i]=(ps&&ps[i]&&ps[i].name)||'');render()}catch(e){}
}
function err(e){
  if(e&&e.code==='invalid_argument'&&canWrite){canWrite=false;render();toast('Tu acceso es solo de lectura');return}
  if(e&&e.code==='quota_exceeded'){toast('Se llenó el espacio de la base: avisale a una administradora');return}
  toast('No se pudo guardar. Probá de nuevo.')
}

/* ---------- CASOS ---------- */
const pendWeb=c=>c.web==='pendiente';
const fuera=c=>!!c.fueraWeb&&OPEN.includes(c.estado);
function renderChips(){
  const c={abiertos:0,todos:casos.length,web:0};EST.forEach(e=>c[e.k]=0);
  casos.forEach(x=>{c[x.estado]=(c[x.estado]||0)+1;if(OPEN.includes(x.estado))c.abiertos++;if(pendWeb(x))c.web++;if(fuera(x))c.fuera=(c.fuera||0)+1});
  const o=[['abiertos','Activos'],...(c.fuera?[['fuera','Salieron de la web']]:[]),...(c.web?[['web','Bajar de la web']]:[]),...EST.map(e=>[e.k,e.l]),['todos','Todos']];
  $('#chips').innerHTML=o.map(([k,l])=>`<button class="chip ${k==='web'?'alert':''}" data-f="${k}" aria-pressed="${filtro===k}">${esc(l)}<b>${c[k]||0}</b></button>`).join('');
}
function renderList(){
  const s=q.trim().toLowerCase();
  let r=casos.filter(c=>filtro==='todos'||(filtro==='abiertos'?OPEN.includes(c.estado):filtro==='web'?pendWeb(c):filtro==='fuera'?fuera(c):c.estado===filtro));
  if(s)r=r.filter(c=>[c.nombre,c.zona,c.acargo,c.especie,c.grupo,c.sexo,c.etapa,c.notas,c.adop&&c.adop.nombre].join(' ').toLowerCase().includes(s));
  r.sort((a,b)=>(fuera(b)-fuera(a))||(pendWeb(b)-pendWeb(a))||((b.u||0)-(a.u||0)));
  $('#list').innerHTML=r.length?r.map(c=>{const e=est(c.estado);return`<button class="case" data-act="ver" data-id="${esc(c.id)}">
    ${img(c.foto,'ph')}
    <div><h3>${esc(c.nombre||'Sin nombre')}${c.ejemplo?'<span class="tag">ejemplo</span>':''}</h3>
    <div class="meta">${esc([c.especie,c.sexo,c.etapa,c.grupo,c.zona].filter(Boolean).join(' · '))}${c.acargo?' · con '+esc(c.acargo):''}</div>
    <span class="pill" style="background:${e.c}">${esc(e.l)}</span>${pendWeb(c)?'<span class="warnpill">Falta bajar de la web</span>':''}${fuera(c)?'<span class="warnpill">Salió de la web: ¿qué pasó?</span>':''}
    <div class="upd">${esc(ago(c.u))} · ${esc(who(c.ua,c.uaName))}</div></div></button>`}).join('')
    :`<p class="empty">${casos.length?'No hay casos con ese filtro.':'Todavía no hay casos. Cargá el primero con “+ Caso”.'}</p>`;
}
function verCaso(id){
  const c=casos.find(x=>x.id===id);if(!c){closeSheet();return}openId=id;const e=est(c.estado),open=OPEN.includes(c.estado),wu=webUrl(c.webId);
  const f=[['Especie',c.especie],['Sexo',c.sexo],['Edad',c.etapa],['Grupo / camada',c.grupo],['Zona',c.zona],['A cargo de',c.acargo],['Contacto',c.contacto],['Ingresó',fdate(c.fecha)],['Motivo de cierre',c.motivo]].filter(x=>x[1]);
  const ad=c.adop;
  sheet(`<div class="head"><h2>${esc(c.nombre||'Sin nombre')}</h2><button class="close" data-act="cerrar" aria-label="Cerrar">✕</button></div>
  <span class="pill" style="background:${e.c}">${esc(e.l)}</span>
  ${c.foto?img(c.foto,'hero'):''}
  <dl class="facts">${f.map(([k,v])=>`<dt>${k}</dt><dd>${esc(v)}</dd>`).join('')}${wu?`<dt>En la web</dt><dd><a href="${esc(wu)}" target="_blank" rel="noopener">Ver publicación ↗</a></dd>`:''}</dl>
  ${ad?`<div class="box done"><strong>Adoptante</strong><dl class="facts" style="margin:0">${[['Nombre',ad.nombre],['Teléfono',ad.tel],['Mail',ad.mail],['Dirección',ad.dir],['Fecha',fdate(ad.fecha)],['Seguimiento a cargo de',ad.seg],['Observaciones',ad.obs]].filter(x=>x[1]).map(([k,v])=>`<dt>${k}</dt><dd>${esc(v)}</dd>`).join('')}</dl></div>`:''}
  ${fuera(c)?`<div class="box"><strong>Ya no está en la web${c.fueraT?' (desde el '+esc(fdate(c.fueraT))+')':''}</strong><span class="note" style="margin:0">Alguien lo bajó de la web. Registrá qué pasó para que quede en la app.</span>${canWrite?'<div class="acts" style="margin:0"><button class="btn okb" data-act="baja" data-m="adoptado">Se adoptó 🎉</button><button class="btn danger" data-act="baja" data-m="">Dar de baja</button><button class="btn ghost" data-act="sigue">Sigue en adopción</button></div>':''}</div>`:''}
  ${pendWeb(c)?`<div class="box"><strong>Falta bajarlo de la web</strong><span class="note" style="margin:0">Cuando alguien lo baje de la web, marcalo acá así todas lo ven.</span>${canWrite?'<div class="acts" style="margin:0"><button class="btn okb" data-act="webok">Ya lo bajé de la web</button><button class="btn ghost" data-act="webno">No estaba publicado</button></div>':''}</div>`:''}
  ${c.web==='bajado'?`<p class="note">✓ Bajado de la web por ${esc(who(c.webA,c.webName))}, ${esc(ago(c.webT))}.</p>`:''}
  ${c.notas?`<p style="white-space:pre-wrap">${esc(c.notas)}</p>`:''}
  ${canWrite?`<div class="acts">${open?`<label class="f" style="flex:1 1 100%"><span>Cambiar estado</span><select data-act="estado">${EST.filter(x=>OPEN.includes(x.k)).map(x=>`<option value="${x.k}" ${x.k===c.estado?'selected':''}>${x.l}</option>`).join('')}</select></label>
   <button class="btn okb" data-act="baja" data-m="adoptado">Se adoptó 🎉</button><button class="btn danger" data-act="baja" data-m="">Dar de baja</button>`:`<button class="btn ghost" data-act="reabrir">Reabrir caso</button>`}
   <button class="btn ghost" data-act="editar">Editar ficha</button></div>`:''}
  ${canWrite?`<div class="acts" style="margin-top:0"><button class="btn ghost" data-act="cAviso">💬 Aviso</button><button class="btn ghost" data-act="cAgenda">📅 Agendar publicación</button><button class="btn ghost" data-act="cIns">📦 Entregar insumo</button>${canEdit?'<button class="btn ghost" data-act="cGasto">💲 Cargar gasto</button>':''}</div>`:''}
  ${seguimiento(c)}`,'ver');
  watchEv(id);
}
function seguimiento(c){
  const it=[];
  (c.hist||[]).forEach(h=>it.push({t:h.t,i:'📝',txt:h.txt,a:h.a,an:h.aName}));
  avisos.filter(a=>a.caso===c.id).forEach(a=>it.push({t:a.t,i:a.urg?'🚨':'💬',txt:'Aviso: '+a.txt,a:a.a,an:a.aName}));
  turnos.filter(x=>x.caso===c.id).forEach(x=>it.push({t:x.t,i:'📅',txt:`Publicación agendada ${fdate(x.fecha)} ${x.hora}${x.txt?' — '+x.txt:''}${turnoPub(x)?' ✓ publicada':''}`,a:x.a,an:x.aName}));
  evs.filter(e=>e.caso===c.id).forEach(e=>it.push({t:e.t,i:'📦',txt:e.txt,a:e.a,an:e.aName}));
  colabs.filter(x=>x.caso===c.id).forEach(x=>it.push({t:x.t,i:'💚',txt:`Colaboración ${money(x.monto)}${x.donante?' de '+x.donante:''} (${(CEST[x.estado||'pendiente']||{}).l||''})`,a:x.a,an:x.aName}));
  segs.filter(x=>x.caso===c.id).forEach(x=>it.push({t:x.t,i:STIP[x.tipo]?STIP[x.tipo].i:'📝',txt:'Seguimiento ('+fdate(x.fecha)+'): '+x.txt,a:x.a,an:x.aName}));
  const mv=canEdit?movs.filter(m=>m.caso===c.id):[];
  mv.forEach(m=>it.push({t:m.t,i:'💲',txt:`${m.tipo==='pago'?'Pago':'Ingreso'} ${money(m.monto)} — ${m.concepto||m.cat}${m.prov?' ('+m.prov+')':''}`,a:m.a,an:m.aName}));
  it.sort((a,b)=>(b.t||0)-(a.t||0));
  const gasto=mv.filter(m=>m.tipo==='pago').reduce((s,m)=>s+(+m.monto||0),0);
  return`<div class="hist"><div class="head"><strong style="font-size:17px">Seguimiento de ${esc(c.nombre||'este caso')}</strong><span class="when">${it.length} movimiento(s)</span></div>
   ${canEdit&&gasto?`<p class="note" style="margin:6px 0">Gastado en este caso: <strong>${money(gasto)}</strong></p>`:''}
   <ul style="list-style:none;padding:0">${it.map(x=>`<li style="display:grid;grid-template-columns:26px minmax(0,1fr);gap:6px;padding:6px 0;border-bottom:1px solid var(--line)"><span>${x.i}</span><span>${esc(x.txt)}<br><span class="when">${esc(who(x.a,x.an))} · ${esc(ago(x.t))}</span></span></li>`).join('')||'<li>Todavía no hay movimientos.</li>'}</ul></div>`;
}
let evs=[],evUnsub=null,evCaso=null,openCaso='';
function watchEv(id){
  if(!db||evCaso===id)return;if(evUnsub)evUnsub();evCaso=id;evs=[];
  evUnsub=db.collection('eventos').where('caso','==',id).onSnapshot(s=>{evs=s.docs.map(d=>({id:d.id,...d.data()}));resolveNames();if(openId===id&&$('#panel').dataset.view==='ver')verCaso(id)},e=>{});
}
function formCaso(c){
  c=c||{};openId=c.id||null;
  sheet(`<div class="head"><h2>${c.id?'Editar ficha':'Nuevo caso'}</h2><button class="close" data-act="cerrar" type="button" aria-label="Cerrar">✕</button></div>
  <form class="f" id="fCaso" data-id="${esc(c.id||'')}">
   <label>Nombre<input name="nombre" required value="${esc(c.nombre)}" placeholder="Ej.: Lola"></label>
   <div class="two"><label>Sexo<select name="sexo"><option value="">Sin dato</option>${opts(['Hembra','Macho'],c.sexo)}</select></label>
   <label>Edad<select name="etapa"><option value="">Sin dato</option>${opts(['Cachorro','Joven','Adulto'],c.etapa)}</select></label></div>
   <label>Grupo o camada<input name="grupo" value="${esc(c.grupo)}" placeholder="Ej.: Las del parque"></label>
   <div class="two"><label>Especie<select name="especie"><option value="">Sin dato</option>${opts(['Perro','Gato','Otro'],c.especie)}</select></label>
   <label>Estado<select name="estado">${EST.filter(x=>OPEN.includes(x.k)).map(x=>`<option value="${x.k}" ${c.estado===x.k?'selected':''}>${x.l}</option>`).join('')}</select></label></div>
   <div class="two"><label>Zona<input name="zona" value="${esc(c.zona)}" placeholder="Barrio o localidad"></label>
   <label>Fecha de ingreso<input name="fecha" type="date" value="${esc(c.fecha)}"></label></div>
   <div class="two"><label>A cargo de<input name="acargo" value="${esc(c.acargo)}" placeholder="Integrante u hogar de tránsito"></label>
   <label>Contacto<input name="contacto" value="${esc(c.contacto)}" placeholder="Teléfono del tránsito o vete"></label></div>
   <label>Link o número en la web<input name="webId" value="${esc(c.webId)}" placeholder="Ej.: ${WEB}/adopta/123"></label>
   <label>Notas (salud, carácter, qué necesita)<textarea name="notas">${esc(c.notas)}</textarea></label>
   ${assets?`<label>Foto<input type="file" name="foto" accept="image/*"></label>`:'<p class="note">Las fotos se suben con permiso de colaboradora.</p>'}
   <button class="btn" type="submit">Guardar</button></form>`,'form');
}
function bajaForm(m){
  const c=casos.find(x=>x.id===openId)||{};const ad=m==='adoptado';
  sheet(`<div class="head"><h2>${ad?'Registrar adopción':'Dar de baja'}</h2><button class="close" data-act="cerrar" aria-label="Cerrar">✕</button></div>
  <p class="note">${esc(c.nombre||'')} · Al confirmar, se avisa al equipo y queda marcado para bajarlo de la web.</p>
  <form class="f" id="fBaja"><label>Motivo<select name="m">${ad?'<option value="adoptado">Adoptado 🎉</option>':''}<option>Volvió con su familia</option><option>Falleció</option><option>Derivado a otra organización</option><option>Otro motivo</option>${ad?'':'<option value="adoptado">Adoptado 🎉</option>'}</select></label>
  <div id="adopt" class="f" ${ad?'':'hidden'}>
   <div class="two"><label>Nombre del adoptante<input name="an" placeholder="Nombre y apellido"></label>
   <label>Teléfono<input name="at" type="tel" placeholder="09X XXX XXX"></label></div>
   <div class="two"><label>Mail<input name="am" type="email" placeholder="Opcional"></label>
   <label>¿Quién hace el seguimiento?<input name="as" value="${esc(nm(me))}"></label></div>
   <label>Primer seguimiento<input name="ap" type="date" value="${addDays(today(),30)}"></label>
   <div class="two"><label>Dirección<input name="ad" placeholder="Opcional"></label>
   <label>Fecha de adopción<input name="af" type="date" value="${today()}"></label></div>
   <label>Observaciones<textarea name="ao" placeholder="Seguimiento, compromiso de castración…"></textarea></label></div>
  <label id="det" ${ad?'hidden':''}>Detalle (obligatorio)<textarea name="d" placeholder="Qué pasó…"></textarea></label>
  <button class="btn ${ad?'okb':'danger'}" type="submit">Confirmar</button></form>`,'form');
}

/* ---------- AVISOS ---------- */
function renderFeed(){
  const sel=$('#avCaso'),cur=sel.value;
  sel.innerHTML='<option value="">Sin caso vinculado (aviso general)</option>'+[...casos].sort((x,y)=>(OPEN.includes(y.estado)-OPEN.includes(x.estado))||String(x.nombre).localeCompare(String(y.nombre))).map(c=>`<option value="${esc(c.id)}">${esc(c.nombre||'Sin nombre')}${OPEN.includes(c.estado)?'':' ('+esc(est(c.estado).l.toLowerCase())+')'}</option>`).join('');sel.value=cur;
  $('#feed').innerHTML=avisos.length?avisos.map(a=>{const c=a.caso&&casos.find(x=>x.id===a.caso);
   return`<article class="aviso ${a.urg?'urg':''}">${canWrite?`<button class="x" data-act="delav" data-id="${esc(a.id)}">Borrar</button>`:''}
   <span class="who">${esc(who(a.a,a.aName))}</span> <span class="when">· ${esc(ago(a.t))}</span>${a.urg?' <span class="pill" style="background:var(--red)">Urgente</span>':''}${a.ejemplo?'<span class="tag">ejemplo</span>':''}
   <p>${esc(a.txt)}</p>${c?`<button class="ref" data-act="ver" data-id="${esc(c.id)}">🐾 ${esc(c.nombre||'Caso')}</button>`:''}</article>`}).join('')
   :'<p class="empty">Sin avisos todavía.</p>';
  $('#compose').hidden=!canWrite;
}
async function postAviso(txt,urg,caso,tipo){await db.collection('avisos').add({txt,urg:!!urg,caso:caso||'',t:Date.now(),a:me,tipo:tipo||(urg?'urgentes':'aviso')})}

/* ---------- AGENDA DE PUBLICACIONES ---------- */
const HORAS=['08:00','09:30','11:00','12:30','14:00','15:30','17:00','18:30','20:00','21:30','23:00'];
const addDays=(s,n)=>{const[y,m,d]=s.split('-').map(Number),x=new Date(y,m-1,d+n);return x.getFullYear()+'-'+pad(x.getMonth()+1)+'-'+pad(x.getDate())};
const nowHM=()=>{const d=new Date();return pad(d.getHours())+':'+pad(d.getMinutes())};
const mins=h=>{const[a,b]=String(h).split(':').map(Number);return a*60+b};
const turnoId=(f,h)=>f+'_'+h.replace(':','');
const turnoPub=r=>r.estado!=='nopub'&&(r.estado==='publicado'||r.fecha<today()||(r.fecha===today()&&mins(r.hora)<mins(nowHM())));
const npPill=r=>r.estado==='nopub'?' <span class="pill" style="background:var(--red)">No se publicó</span>':'';
const npBtn=r=>!canWrite?'':r.estado==='nopub'?`<button class="btn ghost" data-act="sipub" data-id="${esc(r.id)}">Sí se publicó</button>`:r.estado!=='publicado'?`<button class="btn ghost" data-act="nopub" data-id="${esc(r.id)}">No lo publiqué</button>`:'';
function diaLabel(s,i){if(i===0)return'Hoy';if(i===1)return'Mañana';const[y,m,d]=s.split('-').map(Number);return new Date(y,m-1,d).toLocaleDateString('es-UY',{weekday:'short',day:'numeric'})}
function renderAgenda(){
  const t0=today();if(dia!=='hist'&&(!dia||dia<t0))dia=addDays(t0,1);
  const dias=[...Array(7)].map((_,i)=>addDays(t0,i));
  const pas=turnos.filter(x=>x.fecha<t0);
  $('#dias').innerHTML=`<button class="chip" data-dia="hist" aria-pressed="${dia==='hist'}">🕘 Anteriores<b>${pas.length}</b></button>`+dias.map((d,i)=>{const n=turnos.filter(x=>x.fecha===d).length;return`<button class="chip" data-dia="${d}" aria-pressed="${d===dia}">${esc(diaLabel(d,i))}<b>${n}/${HORAS.length}</b></button>`}).join('');
  if(dia==='hist'){
    const byD={};pas.forEach(x=>(byD[x.fecha]=byD[x.fecha]||[]).push(x));
    const ds=Object.keys(byD).sort().reverse();
    $('#slots').innerHTML=ds.length?ds.map(d=>`<h2 class="sec" style="margin-top:8px">${esc(new Date(d+'T12:00').toLocaleDateString('es-UY',{weekday:'long',day:'numeric',month:'long'}))}</h2>`+byD[d].sort((a,b)=>a.hora.localeCompare(b.hora)).map(r=>{const c=r.caso&&casos.find(x=>x.id===r.caso),pub=turnoPub(r);
      return`<div class="slot ${pub?'done':'past'} ${r.urg?'urg':''}"><span class="hr">${esc(r.hora)}</span><div><strong>${esc(who(r.a,r.aName))}</strong> ${pub?'<span class="pill" style="background:var(--ok)">Publicado</span>':''}${npPill(r)}${r.urg?' <span class="pill" style="background:var(--red)">Urgente</span>':''}
      <div class="meta" style="margin:2px 0 0">${c?`<button class="ref" style="margin:0" data-act="ver" data-id="${esc(c.id)}">🐾 ${esc(c.nombre||'Caso')}</button> `:''}${esc(r.txt||'')}</div></div><span class="sa">${npBtn(r)}</span></div>`}).join('')).join('')
      :'<p class="empty">Todavía no hay publicaciones anteriores. Acá vas a ver todo lo que se fue publicando, día por día.</p>';
    $('#btnUrg').hidden=!canWrite;return;
  }
  const del=turnos.filter(x=>x.fecha===dia);
  const horas=[...new Set([...HORAS,...del.map(x=>x.hora)])].sort();
  const pasado=h=>dia<t0||(dia===t0&&mins(h)<mins(nowHM()));
  $('#slots').innerHTML=horas.map(h=>{
    const r=del.find(x=>x.hora===h);
    if(!r)return`<div class="slot free ${pasado(h)?'past':''}"><span class="hr">${h}</span><span class="meta" style="margin:0">Libre</span><span class="sa">${canWrite&&!pasado(h)?`<button class="btn ghost" data-act="reservar" data-h="${h}">Reservar</button>`:''}</span></div>`;
    const c=r.caso&&casos.find(x=>x.id===r.caso),mio=r.a&&r.a===me,pub=turnoPub(r);
    return`<div class="slot ${r.urg?'urg':''} ${mio?'mine':''} ${pub?'done':''}"><span class="hr">${h}</span>
     <div><strong>${esc(who(r.a,r.aName))}</strong>${r.urg?' <span class="pill" style="background:var(--red)">Urgente</span>':''}${pub?' <span class="pill" style="background:var(--ok)">Publicado</span>':''}${npPill(r)}${r.ejemplo?'<span class="tag">ejemplo</span>':''}
     <div class="meta" style="margin:2px 0 0">${c?`<button class="ref" style="margin:0" data-act="ver" data-id="${esc(c.id)}">🐾 ${esc(c.nombre||'Caso')}</button> `:''}${esc(r.txt||'')}</div></div>
     <span class="sa">${canWrite&&!pub?`<button class="btn okb" data-act="publicado" data-id="${esc(r.id)}">Ya publiqué</button><button class="btn ghost" data-act="liberar" data-id="${esc(r.id)}">Liberar</button>`:''}${pasado(h)?npBtn(r):''}</span></div>`}).join('');
  $('#btnUrg').hidden=!canWrite;
}
const remKey=r=>'plam-rem-'+r.id;
const remSeen=r=>{try{return localStorage.getItem(remKey(r))==='1'}catch(e){return remShown.has(r.id)}};
const remMark=r=>{remShown.add(r.id);try{localStorage.setItem(remKey(r),'1')}catch(e){}};
const remShown=new Set();
let notifOk=false;try{notifOk=typeof Notification!=='undefined'&&Notification.permission==='granted'}catch(e){}
function checkRem(){
  if(!me)return;const t0=today(),n=mins(nowHM());
  const prox=turnos.filter(r=>r.a===me&&r.fecha===t0&&r.estado!=='publicado'&&mins(r.hora)-n<=30&&mins(r.hora)-n>=-10);
  const r=prox.find(x=>!remSeen(x));const b=$('#rem');
  if(!r){if(!prox.length)b.hidden=true;return}
  const c=r.caso&&casos.find(x=>x.id===r.caso),falta=mins(r.hora)-n;
  b.dataset.id=r.id;
  $('#remTxt').textContent=`🔔 ${falta>0?'En '+falta+' min':'Ahora'} te toca publicar${c?' a '+(c.nombre||''):''} (${r.hora}). ¿Llegás?`;
  b.hidden=false;
  if(notifOk&&!remShown.has(r.id)){try{new Notification('PLAM: te toca publicar a las '+r.hora,{body:c?(c.nombre||''):(r.txt||'')})}catch(e){}}
  remShown.add(r.id);
}
function formTurno(h,urg){
  const casosOpen=casos.filter(c=>OPEN.includes(c.estado));
  sheet(`<div class="head"><h2>${urg?'Publicación urgente':'Reservar '+h}</h2><button class="close" data-act="cerrar" type="button" aria-label="Cerrar">✕</button></div>
  <p class="note">${esc(diaLabel(dia,dia===today()?0:dia===addDays(today(),1)?1:2))}${urg?' · Se avisa a todas con un aviso urgente.':''}</p>
  <form class="f" id="fTurno" data-h="${h||''}" data-urg="${urg?1:''}">
   ${urg?`<div class="two"><label>Día<input name="dia" type="date" required value="${dia<today()?today():dia}" min="${today()}"></label><label>Hora<input name="hora" type="time" required value="${h||''}"></label></div>`:''}
   <label>¿Qué caso vas a publicar?<select name="caso"><option value="">Otra publicación (contala abajo)</option>${casosOpen.map(c=>`<option value="${esc(c.id)}" ${c.id===pendCaso?'selected':''}>${esc(c.nombre||'Sin nombre')}</option>`).join('')}</select></label>
   <label>Detalle<input name="txt" placeholder="Ej.: pedido de tránsito, colecta, evento…"></label>
   <button class="btn ${urg?'danger':''}" type="submit">${urg?'Cargar urgente y avisar':'Reservar horario'}</button></form>`,'form');
}
async function reservar(f,h,data){
  const ok=await db.createIfAbsent('turnos/'+turnoId(f,h),{fecha:f,hora:h,...data,a:me,t:Date.now(),estado:'reservado'});
  if(!ok){toast('Ese horario ya está reservado');return false}
  return true;
}

/* ---------- SEGUIMIENTOS (adoptados) ---------- */
const STIP={sinresp:{l:'Le escribí y no respondió',i:'📵'},resp:{l:'Respondió, todo bien',i:'✅'},castr:{l:'Confirmó la castración',i:'✂️'},visita:{l:'Visita o fotos del animal',i:'🏠'},alerta:{l:'Problema o preocupación',i:'⚠️'},otro:{l:'Otro',i:'📝'}};
const CASTR={pendiente:'Castración pendiente',castrado:'Castrado/a',nocorr:'No corresponde'};
let segs=[],sfiltro='todos',sq='',syncE=null;
function renderSync(){const p=$('#syncInfo');if(!syncE||!syncE.t){p.hidden=true;return}const min=Math.round((Date.now()-syncE.t)/60000),h=new Date().getHours(),viejo=min>150&&h>=9&&h<=23;p.hidden=false;p.style.color=viejo||syncE.ok===false?'var(--red)':'';p.textContent=(viejo?'⚠️ ':'🔄 ')+'Última revisión de la web: '+ago(syncE.t)+(syncE.total!=null?' · '+syncE.total+' animales en adopción':'')+(syncE.ok===false?' · no se pudo leer completa':'')+(viejo?' · la revisión automática está atrasada, avisale a una administradora':'')}
const diasDesde=f=>{if(!f)return null;const[y,m,d]=String(f).split('-').map(Number);if(!d)return null;return Math.round((new Date(new Date().getFullYear(),new Date().getMonth(),new Date().getDate())-new Date(y,m-1,d))/864e5)};
const segsDe=id=>segs.filter(x=>x.caso===id).sort((a,b)=>String(b.fecha).localeCompare(String(a.fecha))||(b.t||0)-(a.t||0));
function segInfo(c){
  const l=segsDe(c.id),ult=l[0],castr=c.castr||(l.some(x=>x.tipo==='castr')?'castrado':'pendiente');
  const ref=ult?ult.fecha:(c.adop&&c.adop.fecha);const dias=diasDesde(ref);
  const sinResp=!!ult&&ult.tipo==='sinresp';
  const prox=c.proxSeg||'',toca=!!prox&&prox<=today();
  return{l,ult,castr,dias,sinResp,prox,toca,atras:dias!==null&&dias>30&&!prox,alerta:(ult&&ult.tipo==='alerta')||sinResp||toca||(dias!==null&&dias>30&&!prox)};
}
const waLink=t=>{let d=String(t||'').replace(/\D/g,'');if(!d)return'';if(d.startsWith('598'))return'https://wa.me/'+d;if(d.startsWith('0'))d=d.slice(1);return d.length>=8?'https://wa.me/598'+d:''};
function renderSeg(){
  const ad=casos.filter(c=>c.estado==='adoptado').map(c=>({c,i:segInfo(c)}));
  const n={todos:ad.length,toca:ad.filter(x=>x.i.toca).length,castr:ad.filter(x=>x.i.castr==='pendiente').length,sinresp:ad.filter(x=>x.i.sinResp).length,atras:ad.filter(x=>x.i.atras).length,ok:ad.filter(x=>!x.i.alerta).length};
  const o=[['todos','Todos'],['toca','Toca seguimiento'],['castr','Castración pendiente'],['sinresp','Sin respuesta'],['atras','Sin contacto +30 días'],['ok','Al día']];
  $('#schips').innerHTML=o.map(([k,l])=>`<button class="chip ${k!=='todos'&&k!=='ok'&&n[k]?'alert':''}" data-sf="${k}" aria-pressed="${sfiltro===k}">${esc(l)}<b>${n[k]||0}</b></button>`).join('');
  const s=sq.trim().toLowerCase();
  let r=ad.filter(({i})=>sfiltro==='todos'||(sfiltro==='toca'?i.toca:sfiltro==='castr'?i.castr==='pendiente':sfiltro==='sinresp'?i.sinResp:sfiltro==='atras'?i.atras:!i.alerta));
  if(s)r=r.filter(({c})=>[c.nombre,c.grupo,c.adop&&c.adop.nombre,c.adop&&c.adop.tel].join(' ').toLowerCase().includes(s));
  r.sort((a,b)=>(b.i.toca-a.i.toca)||(b.i.alerta-a.i.alerta)||String(a.i.prox||'9').localeCompare(String(b.i.prox||'9'))||((b.i.dias??-1)-(a.i.dias??-1)));
  $('#slist').innerHTML=r.length?r.map(({c,i})=>`<button class="seg-card ${i.alerta?'alert':''}" data-act="verSeg" data-id="${esc(c.id)}">
   ${img(c.foto,'ph')}
   <div><h3>${esc(c.nombre||'Sin nombre')}</h3>
   <div class="meta" style="margin:2px 0 0">Adoptante: ${esc((c.adop&&c.adop.nombre)||'sin dato')}${c.adop&&c.adop.fecha?' · desde '+esc(fdate(c.adop.fecha)):''}${c.adop&&c.adop.seg?' · seguimiento: '+esc(c.adop.seg):''}</div>
   <div class="upd" style="margin-top:4px">${i.ult?`${STIP[i.ult.tipo]?STIP[i.ult.tipo].i:'📝'} Último seguimiento: ${esc(fdate(i.ult.fecha))} — ${esc(who(i.ult.a,i.ult.aName))}`:'Todavía sin seguimientos'}</div>
   <div class="flags">${i.prox?(i.toca?`<span class="flag r">📅 Toca seguimiento (${esc(fdate(i.prox))})</span>`:`<span class="flag">📅 Próximo: ${esc(fdate(i.prox))}</span>`):''}${i.castr==='pendiente'?'<span class="flag r">✂️ Castración pendiente</span>':i.castr==='castrado'?'<span class="flag g">✂️ Castrado/a</span>':''}${i.sinResp?'<span class="flag r">📵 No respondió</span>':''}${i.atras?`<span class="flag r">⏰ ${i.dias} días sin contacto</span>`:i.dias!==null?`<span class="flag">${i.dias===0?'Contacto hoy':'Hace '+i.dias+' días'}</span>`:''}</div></div></button>`).join('')
   :`<p class="empty">${ad.length?'No hay adoptados con ese filtro.':'Todavía no hay animales adoptados. Cuando registren una adopción en Casos, aparece acá.'}</p>`;
}
function verSeg(id){
  const c=casos.find(x=>x.id===id);if(!c){closeSheet();return}openId=id;const i=segInfo(c),ad=c.adop||{},wa=waLink(ad.tel);
  sheet(`<div class="head"><h2>Seguimiento de ${esc(c.nombre||'')}</h2><button class="close" data-act="cerrar" aria-label="Cerrar">✕</button></div>
  <div class="box done" style="margin-top:4px"><strong>Adoptante</strong><dl class="facts" style="margin:0">${[['Nombre',ad.nombre],['Teléfono',ad.tel],['Mail',ad.mail],['Dirección',ad.dir],['Adoptó el',fdate(ad.fecha)],['Seguimiento a cargo de',ad.seg],['Observaciones',ad.obs]].filter(x=>x[1]).map(([k,v])=>`<dt>${k}</dt><dd>${esc(v)}</dd>`).join('')||'<dt>Sin datos</dt><dd></dd>'}</dl>
   ${wa?`<div class="acts" style="margin:0"><a class="btn okb" href="${esc(wa)}" target="_blank" rel="noopener">Escribir por WhatsApp ↗</a></div>`:''}</div>
  <label class="f" style="margin-bottom:10px"><span><strong>Próximo seguimiento</strong>${i.toca?' <span class="flag r">ya toca</span>':''}</span><input type="date" data-act="proxSeg" value="${esc(i.prox)}" ${canWrite?'':'disabled'}></label>
  <label class="f"><span><strong>Castración</strong></span><select data-act="castr" ${canWrite?'':'disabled'}>${Object.entries(CASTR).map(([k,l])=>`<option value="${k}" ${k===i.castr?'selected':''}>${l}</option>`).join('')}</select></label>
  ${canWrite?`<h2 class="sec">Registrar seguimiento</h2>
  <form class="f" id="fSeg">
   <div class="two"><label>¿Qué pasó?<select name="tipo">${Object.entries(STIP).map(([k,v])=>`<option value="${k}">${v.i} ${v.l}</option>`).join('')}</select></label>
   <label>Fecha<input name="fecha" type="date" required value="${today()}" max="${today()}"></label></div>
   <label>Detalle (obligatorio)<textarea name="txt" required placeholder="Ej.: Le escribí para saber si castró y no me respondió"></textarea></label>
   ${assets?'<label>Capturas de pantalla o fotos<input type="file" name="fotos" accept="image/*" multiple></label>':''}
   <label>Próximo seguimiento<input name="prox" type="date" value="${addDays(today(),30)}"></label>
   <label class="tog"><input type="checkbox" name="avisar"> Avisar a todas en Avisos</label>
   <button class="btn" type="submit">Guardar seguimiento</button></form>`:''}
  <div class="hist"><strong style="font-size:17px">Historial de seguimientos</strong>
   <ul style="list-style:none;padding:0">${i.l.map(x=>`<li style="padding:8px 0;border-bottom:1px solid var(--line)">
    <strong>${STIP[x.tipo]?STIP[x.tipo].i+' '+esc(STIP[x.tipo].l):'📝'}</strong> <span class="when">· ${esc(fdate(x.fecha))}</span>
    <div style="white-space:pre-wrap">${esc(x.txt)}</div>
    ${(x.fotos||[]).filter(f=>src(f)).length?`<div class="shots">${x.fotos.filter(f=>src(f)).map(f=>`<a href="${esc(src(f))}" target="_blank" rel="noopener"><img src="${esc(src(f))}" alt="Captura"></a>`).join('')}</div>`:''}
    <span class="when">${esc(who(x.a,x.aName))}, ${esc(ago(x.t))}</span>${canWrite?` <button class="x" style="float:none" data-act="delSeg" data-id="${esc(x.id)}">Borrar</button>`:''}</li>`).join('')||'<li>Todavía no hay seguimientos. Cargá el primero arriba.</li>'}</ul></div>
  <div class="acts"><button class="btn ghost" data-act="ver" data-id="${esc(c.id)}">Ver ficha completa del caso</button></div>`,'verSeg');
}

/* ---------- COLABORACIONES (comprobantes de donaciones) ---------- */
const MEDIOS=['Transferencia bancaria','Mercado Pago','Abitab / Redpagos','Depósito','Efectivo','Otro'];
const CEST={pendiente:{l:'Por verificar',c:'#b5651d'},verificado:{l:'Verificado 👍',c:'#227a4a'},noaparece:{l:'No aparece en la cuenta',c:'#c2361b'}};
let colabs=[],cfiltro='pendiente',cq='',destinos=[];
const destNom=id=>(destinos.find(d=>d.id===id)||{}).nombre||'';
function renderColab(){
  const n={todas:colabs.length};Object.keys(CEST).forEach(k=>n[k]=colabs.filter(x=>(x.estado||'pendiente')===k).length);
  const pend=colabs.filter(x=>(x.estado||'pendiente')==='pendiente'),mesV=colabs.filter(x=>x.estado==='verificado'&&String(x.fecha).slice(0,7)===today().slice(0,7));
  $('#csum').innerHTML=`<div class="kpis"><div class="kpi">Por verificar<b style="color:#b5651d">${pend.length} comprobante${pend.length===1?'':'s'}</b></div><div class="kpi">Verificado este mes<b style="color:var(--ok)">${money(mesV.reduce((s,x)=>s+(+x.monto||0),0))}</b></div></div>`;
  $('#cchips').innerHTML=[['pendiente','Por verificar'],...destinos.map(d=>['d:'+d.id,'Por verificar en '+d.nombre]),['verificado','Verificadas'],['noaparece','No aparecen'],['todas','Todas']].map(([k,l])=>{const c=k.startsWith('d:')?pend.filter(x=>x.destino===k.slice(2)).length:n[k];return`<button class="chip ${k==='pendiente'&&c?'alert':''}" data-cf="${esc(k)}" aria-pressed="${cfiltro===k}">${esc(l)}<b>${c||0}</b></button>`}).join('')+(canEdit?'<button class="chip" data-act="destinos">⚙️ Cuentas</button>':'');
  const s=cq.trim().toLowerCase();
  let r=colabs.filter(x=>cfiltro==='todas'||(cfiltro.startsWith('d:')?x.destino===cfiltro.slice(2)&&(x.estado||'pendiente')==='pendiente':(x.estado||'pendiente')===cfiltro));
  if(s)r=r.filter(x=>[x.donante,x.medio,x.nota,x.monto,who(x.a,x.aName)].join(' ').toLowerCase().includes(s));
  r.sort((a,b)=>String(b.fecha).localeCompare(String(a.fecha))||(b.t||0)-(a.t||0));
  $('#clist').innerHTML=r.length?r.map(x=>{const e=CEST[x.estado||'pendiente'],c=x.caso&&casos.find(k=>k.id===x.caso);return`<button class="case" data-act="verColab" data-id="${esc(x.id)}">
    ${img((x.fotos||[])[0],'ph')}
    <div><h3>${x.monto?money(x.monto):'Comprobante'}${x.destino?' → '+esc(destNom(x.destino)):''}</h3><div class="meta">${esc(x.donante||'Donante sin nombre')} · ${esc(fdate(x.fecha))}${x.medio?' · '+esc(x.medio):''}${c?' · para '+esc(c.nombre||''):''}</div>
    <span class="pill" style="background:${e.c}">${esc(e.l)}</span>
    <div class="upd">Subió ${esc(who(x.a,x.aName))}, ${esc(ago(x.t))}${x.estado==='verificado'?' · verificó '+esc(who(x.vA,x.vName)):''}</div></div></button>`}).join('')
    :`<p class="empty">${colabs.length?'No hay colaboraciones con ese filtro.':'Todavía no hay comprobantes. Tocá “+ Comprobante” para subir el primero.'}</p>`;
  $('#btnColab').hidden=!canWrite;
}
function formColab(){
  sheet(`<div class="head"><h2>Nuevo comprobante</h2><button class="close" data-act="cerrar" type="button" aria-label="Cerrar">✕</button></div>
  <form class="f" id="fColab">
   ${assets?'<label>Comprobante (foto o captura) — obligatorio<input type="file" name="fotos" accept="image/*,application/pdf" multiple required></label>':'<p class="note">Para subir comprobantes necesitás permiso de colaboradora.</p>'}
   <fieldset style="border:0;padding:0;margin:0"><legend style="font-weight:600;font-size:14px;margin-bottom:6px">¿A qué cuenta llegó? — obligatorio</legend>
    ${destinos.length?`<div class="seg">${destinos.map((d,i)=>`<label><input type="radio" name="destino" value="${esc(d.id)}" required ${i===0?'':''}> ${esc(d.nombre)}</label>`).join('')}</div>`:'<p class="note">Todavía no hay cuentas de destino cargadas. Pedile a una administradora que las agregue.</p>'}</fieldset>
   <details><summary style="cursor:pointer;font-weight:600;min-height:44px;display:flex;align-items:center">Más datos (opcional)</summary>
    <div class="f" style="margin-top:8px">
     <div class="two"><label>Monto ($)<input name="monto" type="number" min="0" step="any" inputmode="decimal"></label>
     <label>Fecha del pago<input name="fecha" type="date" value="${today()}" max="${today()}"></label></div>
     <label>¿Quién donó?<input name="donante" placeholder="Nombre o usuario de Instagram"></label>
     ${casoSel('','¿Para algún animal en particular?')}
     <label>Nota<textarea name="nota" placeholder="Ej.: donó para la castración de Tita"></textarea></label>
    </div></details>
   <button class="btn" type="submit">Subir comprobante</button></form>`,'form');
}
function verColab(id){
  const x=colabs.find(k=>k.id===id);if(!x){closeSheet();return}openId=id;const e=CEST[x.estado||'pendiente'],c=x.caso&&casos.find(k=>k.id===x.caso),pend=(x.estado||'pendiente')==='pendiente';
  sheet(`<div class="head"><h2>${x.monto?money(x.monto):'Comprobante'}</h2><button class="close" data-act="cerrar" aria-label="Cerrar">✕</button></div>
  <span class="pill" style="background:${e.c}">${esc(e.l)}</span>
  ${(x.fotos||[]).filter(f=>src(f)).length?`<div class="shots">${x.fotos.filter(f=>src(f)).map(f=>`<a href="${esc(src(f))}" target="_blank" rel="noopener" style="width:110px;height:110px"><img src="${esc(src(f))}" alt="Comprobante"></a>`).join('')}</div><p class="note">Tocá el comprobante para verlo grande.</p>`:''}
  <dl class="facts">${[['Llegó a',destNom(x.destino)],['Donante',x.donante],['Fecha del pago',fdate(x.fecha)],['Medio',x.medio],['Para',c&&c.nombre],['Nota',x.nota],['Subió',who(x.a,x.aName)+', '+ago(x.t)],['Verificó',x.vA||x.vName?who(x.vA,x.vName)+', '+ago(x.vT):''],['Comentario',x.vNota]].filter(k=>k[1]).map(([k,v])=>`<dt>${k}</dt><dd>${esc(v)}</dd>`).join('')}</dl>
  ${canEdit&&pend?`<h2 class="sec">¿Está en la cuenta?</h2>
   <form class="f" id="fVerif">
    <div class="two"><label>Monto ($)<input name="monto" type="number" min="0" step="any" inputmode="decimal" value="${esc(x.monto||'')}" required></label>
    <label>Donante<input name="donante" value="${esc(x.donante||'')}"></label></div>
    ${cuentas.length?`<label>¿En qué cuenta entró?<select name="cuenta">${cuentas.map(k=>`<option value="${esc(k.id)}">${esc(k.nombre)}</option>`).join('')}</select></label>
    <label class="tog"><input type="checkbox" name="ingreso" checked> Registrarlo también como ingreso en Plata</label>`:'<p class="note">Si cargás las cuentas en Plata, al verificar se puede registrar el ingreso solo.</p>'}
    <div class="acts" style="margin:0"><button class="btn okb" type="submit">👍 Verificado</button><button class="btn danger" type="button" data-act="noAparece">No aparece en la cuenta</button></div></form>`:''}
  ${canEdit&&!pend?'<div class="acts"><button class="btn ghost" data-act="colabPend">Volver a “por verificar”</button></div>':''}
  ${pend&&(x.a===me||canEdit)?'<div class="acts"><button class="btn ghost" data-act="delColab">Borrar comprobante</button></div>':''}`,'verColab');
}

/* ---------- INSUMOS ---------- */
const low=i=>(+i.min||0)>0&&(+i.cant||0)<=(+i.min||0);
function renderIns(){
  const n={todos:insumos.length,poco:insumos.filter(low).length};ICAT.forEach(k=>n[k]=insumos.filter(i=>i.cat===k).length);
  const o=[['todos','Todos'],['poco','Poco stock'],...ICAT.filter(k=>n[k]).map(k=>[k,k])];
  $('#ichips').innerHTML=o.map(([k,l])=>`<button class="chip ${k==='poco'&&n.poco?'alert':''}" data-if="${esc(k)}" aria-pressed="${ifiltro===k}">${esc(l)}<b>${n[k]||0}</b></button>`).join('');
  const s=iq.trim().toLowerCase();
  let r=insumos.filter(i=>ifiltro==='todos'||(ifiltro==='poco'?low(i):i.cat===ifiltro));
  if(s)r=r.filter(i=>[i.nombre,i.cat,i.lugar,i.notas].join(' ').toLowerCase().includes(s));
  r.sort((a,b)=>(low(b)-low(a))||String(a.nombre).localeCompare(String(b.nombre)));
  $('#ilist').innerHTML=r.length?r.map(i=>`<div class="item ${low(i)?'low':''}">
   <button class="nm" data-act="verIns" data-id="${esc(i.id)}" aria-label="Ver ${esc(i.nombre)}" style="padding:0">${img(i.foto,'iph')}</button>
   <button class="nm" data-act="verIns" data-id="${esc(i.id)}"><h3>${esc(i.nombre)}${i.ejemplo?'<span class="tag">ejemplo</span>':''}</h3>
   <div class="meta" style="margin:0">${esc([i.cat,i.lugar].filter(Boolean).join(' · '))}${(+i.prest||0)>0?' · '+esc(+i.prest)+' prestada(s)':''}${low(i)?' · <strong style="color:var(--red)">Reponer</strong>':''}</div></button>
   <div class="stepper">${canWrite?`<button data-act="menos" data-id="${esc(i.id)}" aria-label="Usar uno">−</button>`:''}
   <div class="qty">${esc(+i.cant||0)}<small>${esc(i.unidad||'u.')}</small></div>
   ${canWrite?`<button data-act="mas" data-id="${esc(i.id)}" aria-label="Sumar uno">+</button>`:''}</div></div>`).join('')
   :`<p class="empty">${insumos.length?'No hay insumos con ese filtro.':'Todavía no hay insumos. Cargá lo que tienen en la veterinaria con “+ Insumo”.'}</p>`;
  $('#btnIns').hidden=!canWrite;
}
async function moverIns(id,delta,txt,pd){
  const i=insumos.find(x=>x.id===id);if(!i)return false;const now=Date.now();
  const r=n=>Math.max(0,Math.round(n*100)/100);
  const cant=r((+i.cant||0)+delta),prest=r((+i.prest||0)+(pd||0));
  const hist=[{t:now,a:me,txt},...(i.hist||[])].slice(0,40);
  try{await db.collection('insumos').doc(id).update({cant,prest,hist,u:now,ua:me});return true}catch(e){err(e);return false}
}
const dLab=k=>({in:'¿De quién es la donación? (obligatorio)',back:'¿Quién lo devolvió? (obligatorio)'}[k]||'¿En qué se usó o a quién? (obligatorio)');
const casoSel=(cur,lab)=>`<label>${lab||'¿Para qué animal? (opcional)'}<select name="caso"><option value="">Ninguno en particular</option>${[...casos].sort((a,b)=>(OPEN.includes(b.estado)-OPEN.includes(a.estado))||String(a.nombre).localeCompare(String(b.nombre))).map(c=>`<option value="${esc(c.id)}" ${c.id===cur?'selected':''}>${esc(c.nombre||'Sin nombre')}${OPEN.includes(c.estado)?'':' ('+esc(est(c.estado).l.toLowerCase())+')'}</option>`).join('')}</select></label>`;
function movForm(i,t,n0){
  const u=esc(i.unidad||'u.');
  return`<form class="f" id="fMov"><div class="seg">${Object.entries(MOVT).map(([k,l])=>`<label><input type="radio" name="t" value="${k}" ${k===t?'checked':''}> ${l}</label>`).join('')}</div>
   <div class="two"><label>Cantidad (${u})<input name="n" type="number" min="0" step="any" required inputmode="decimal" value="${t==='out'||n0?1:''}"></label>
   <label><span id="dlab">${dLab(t)}</span><input name="d" placeholder="Donante, caso, hogar de tránsito…"></label></div>
   ${casoSel(openCaso)}
   <button class="btn" type="submit">Registrar movimiento</button></form>`;
}
function verIns(id){
  const i=insumos.find(x=>x.id===id);if(!i){closeSheet();return}openId=id;
  sheet(`<div class="head"><h2>${esc(i.nombre)}</h2><button class="close" data-act="cerrar" aria-label="Cerrar">✕</button></div>
  ${i.foto?img(i.foto,'hero'):''}
  <dl class="facts"><dt>Hay</dt><dd>${esc(+i.cant||0)} ${esc(i.unidad||'u.')}${low(i)?' — <span style="color:var(--red)">reponer</span>':''}</dd>${(+i.prest||0)>0?`<dt>Prestadas</dt><dd>${esc(+i.prest)} ${esc(i.unidad||'u.')} (ver a quién en movimientos)</dd>`:''}${[['Categoría',i.cat],['Dónde está',i.lugar],['Aviso de poco stock',i.min?('con '+i.min+' o menos'):''],['Vence',fdate(i.vence)],['Notas',i.notas]].filter(x=>x[1]).map(([k,v])=>`<dt>${k}</dt><dd>${esc(v)}</dd>`).join('')}</dl>
  ${canWrite?`${movForm(i,'in')}
   <div class="acts"><button class="btn ghost" data-act="editIns">Editar</button><button class="btn danger" data-act="delIns">Eliminar insumo</button></div>`:''}
  <div class="hist"><strong>Movimientos</strong><ul>${(i.hist||[]).map(h=>`<li>${esc(h.txt)} — <span class="when">${esc(who(h.a,h.aName))}, ${esc(ago(h.t))}</span></li>`).join('')||'<li>Sin movimientos.</li>'}</ul></div>`,'verIns');
}
function formIns(i){
  i=i||{};openId=i.id||null;
  sheet(`<div class="head"><h2>${i.id?'Editar insumo':'Nuevo insumo'}</h2><button class="close" data-act="cerrar" type="button" aria-label="Cerrar">✕</button></div>
  <form class="f" id="fIns" data-id="${esc(i.id||'')}">
   <label>Qué es<input name="nombre" required value="${esc(i.nombre)}" placeholder="Ej.: Ración cachorro 15 kg"></label>
   <div class="two"><label>Categoría<select name="cat">${opts(ICAT,i.cat)}</select></label>
   <label>Dónde está<input name="lugar" value="${esc(i.lugar)}" placeholder="Veterinaria o casa"></label></div>
   <div class="two">${i.id?'':'<label>Cantidad que hay<input name="cant" type="number" min="0" step="any" value="0" inputmode="decimal"></label><label>¿De quién es la donación?<input name="don" placeholder="Obligatorio si hay cantidad"></label>'}
   <label>Unidad<input name="unidad" value="${esc(i.unidad||'unidades')}" placeholder="bolsas, cajas, comprimidos…"></label></div>
   <div class="two"><label>Avisar cuando queden<input name="min" type="number" min="0" step="any" value="${esc(i.min??'')}" placeholder="Ej.: 2"></label>
   <label>Vencimiento<input name="vence" type="date" value="${esc(i.vence)}"></label></div>
   <label>Notas<textarea name="notas">${esc(i.notas)}</textarea></label>
   ${assets?`<label>Foto${i.foto?' (ya tiene una; elegí otra para cambiarla)':''}<input type="file" name="foto" accept="image/*"></label>`:'<p class="note">Las fotos se suben con permiso de colaboradora.</p>'}
   <button class="btn" type="submit">Guardar</button></form>`,'form');
}

/* ---------- PLATA (solo administrativas) ---------- */
function saldo(c){return (+c.inicial||0)+movs.filter(m=>m.cuenta===c.id).reduce((s,m)=>s+(m.tipo==='ingreso'?1:-1)*(+m.monto||0),0)}
function renderPlata(){
  if(!canEdit){$('#plata').innerHTML='<p class="empty">Contabilidad es solo para las administradoras.</p>';return}
  const tot=cuentas.reduce((s,c)=>s+saldo(c),0);
  const mm=movs.filter(m=>String(m.fecha).slice(0,7)===mes);
  const ing=mm.filter(m=>m.tipo==='ingreso').reduce((s,m)=>s+(+m.monto||0),0),gas=mm.filter(m=>m.tipo==='pago').reduce((s,m)=>s+(+m.monto||0),0);
  const byCat={};mm.filter(m=>m.tipo==='pago').forEach(m=>byCat[m.cat]=(byCat[m.cat]||0)+(+m.monto||0));
  const cats=Object.entries(byCat).sort((a,b)=>b[1]-a[1]),mx=cats.length?cats[0][1]:1;
  const meses=[...new Set([today().slice(0,7),...movs.map(m=>String(m.fecha).slice(0,7))])].filter(Boolean).sort().reverse();
  const cn=id=>(cuentas.find(c=>c.id===id)||{}).nombre||'Sin cuenta';
  const drive=/^https:\/\//.test(fin.drive||'')?fin.drive:'';
  $('#plata').innerHTML=`<div class="money"><div class="lab">Dinero disponible</div><div class="big">${money(tot)}</div>
   <div class="accts">${cuentas.map(c=>`<div class="acct"><span>${esc(c.nombre)}${c.ejemplo?' <span class="tag" style="color:#fff">ejemplo</span>':''}</span><span>${money(saldo(c))}</span></div>`).join('')||'<div class="acct"><span>Cargá una cuenta para empezar</span><span></span></div>'}</div></div>
  <div class="acts" style="margin-top:0"><button class="btn sun" data-act="nuevoMov" data-t="pago">+ Pago</button><button class="btn okb" data-act="nuevoMov" data-t="ingreso">+ Ingreso</button><button class="btn ghost" data-act="cuentas">Cuentas</button>
   ${drive?`<a class="btn ghost" href="${esc(drive)}" target="_blank" rel="noopener">Abrir Drive ↗</a>`:''}<button class="btn ghost" data-act="drive">${drive?'Cambiar Drive':'Vincular Drive'}</button></div>
  <div class="crow" style="margin-bottom:10px"><label class="f" style="flex:1"><span class="note" style="margin:0">Mes</span><select id="mes" style="min-height:44px;border:1px solid var(--line);background:var(--card);border-radius:12px;padding:8px">${meses.map(m=>{const[y,mo]=m.split('-');return`<option value="${m}" ${m===mes?'selected':''}>${new Date(+y,+mo-1,1).toLocaleDateString('es-UY',{month:'long',year:'numeric'})}</option>`}).join('')}</select></label></div>
  <div class="kpis"><div class="kpi">Entró<b style="color:var(--ok)">${money(ing)}</b></div><div class="kpi">Se pagó<b style="color:var(--red)">${money(gas)}</b></div></div>
  ${cats.length?`<div class="bars"><strong>En qué se gastó</strong>${cats.map(([k,v])=>`<div class="brow"><span>${esc(k)}</span><i style="width:${Math.max(3,v/mx*100)}%"></i><span class="num">${money(v)}</span></div>`).join('')}</div>`:''}
  <h2 class="sec">Movimientos del mes</h2>
  ${mm.length?mm.sort((a,b)=>String(b.fecha).localeCompare(String(a.fecha))||(b.t||0)-(a.t||0)).map(m=>`<button class="mov" data-act="verMov" data-id="${esc(m.id)}">
   <span><strong>${esc(m.concepto||m.cat)}</strong>${m.ejemplo?'<span class="tag">ejemplo</span>':''}<br><span class="when">${esc(fdate(m.fecha))} · ${esc(m.cat)}${m.prov?' · '+esc(m.prov):''} · ${esc(cn(m.cuenta))}${m.comp?' · 📎':''}</span></span>
   <span class="amt ${m.tipo==='ingreso'?'in':'out'}">${m.tipo==='ingreso'?'+':'−'} ${money(m.monto)}</span></button>`).join(''):'<p class="empty">Sin movimientos este mes.</p>'}`;
}
function formMov(t,m){
  m=m||{};t=m.tipo||t;openId=m.id||null;
  if(!cuentas.length){toast('Primero cargá una cuenta (banco o caja)');formCuentas();return}
  sheet(`<div class="head"><h2>${m.id?'Editar':t==='pago'?'Nuevo pago':'Nuevo ingreso'}</h2><button class="close" data-act="cerrar" type="button" aria-label="Cerrar">✕</button></div>
  <form class="f" id="fMovF" data-id="${esc(m.id||'')}" data-t="${t}">
   <div class="two"><label>Monto ($)<input name="monto" type="number" min="0" step="any" required inputmode="decimal" value="${esc(m.monto??'')}"></label>
   <label>Fecha<input name="fecha" type="date" required value="${esc(m.fecha||today())}"></label></div>
   <label>Concepto<input name="concepto" value="${esc(m.concepto)}" placeholder="${t==='pago'?'Ej.: Castración de Lola':'Ej.: Donación de Ana'}"></label>
   <div class="two"><label>Categoría<select name="cat">${opts(t==='pago'?PCAT:ICATS,m.cat)}</select></label>
   <label>Cuenta<select name="cuenta">${cuentas.map(c=>`<option value="${esc(c.id)}" ${c.id===m.cuenta?'selected':''}>${esc(c.nombre)}</option>`).join('')}</select></label></div>
   <label>${t==='pago'?'Veterinaria o proveedor':'Quién donó o de dónde'}<input name="prov" value="${esc(m.prov)}"></label>
   ${casoSel(m.caso||(!m.id?openCaso:''))}
   ${assets?`<label>Comprobante (foto o PDF)${m.comp?' — ya tiene uno':''}<input type="file" name="comp" accept="image/*,application/pdf"></label>`:''}
   <label>Link al comprobante en Drive (opcional)<input name="link" type="url" value="${esc(m.link)}" placeholder="https://drive.google.com/…"></label>
   <button class="btn" type="submit">Guardar</button></form>`,'form');
}
function verMov(id){
  const m=movs.find(x=>x.id===id);if(!m)return;openId=id;const c=cuentas.find(x=>x.id===m.cuenta);
  sheet(`<div class="head"><h2>${m.tipo==='ingreso'?'+':'−'} ${money(m.monto)}</h2><button class="close" data-act="cerrar" aria-label="Cerrar">✕</button></div>
  <dl class="facts">${[['Concepto',m.concepto],['Fecha',fdate(m.fecha)],['Categoría',m.cat],[m.tipo==='pago'?'Proveedor':'Origen',m.prov],['Cuenta',c&&c.nombre],['Cargado por',who(m.a,m.aName)+', '+ago(m.t)]].filter(x=>x[1]).map(([k,v])=>`<dt>${k}</dt><dd>${esc(v)}</dd>`).join('')}</dl>
  <div class="acts">${src(m.comp)?`<a class="btn ghost" href="${esc(src(m.comp))}" target="_blank" rel="noopener">Ver comprobante 📎</a>`:''}${/^https:\/\//.test(m.link||'')?`<a class="btn ghost" href="${esc(m.link)}" target="_blank" rel="noopener">Ver en Drive ↗</a>`:''}
  <button class="btn ghost" data-act="editMov">Editar</button><button class="btn danger" data-act="delMov">Borrar</button></div>`,'verMov');
}
function formCuentas(){
  sheet(`<div class="head"><h2>Cuentas</h2><button class="close" data-act="cerrar" type="button" aria-label="Cerrar">✕</button></div>
  <p class="note">El saldo de cada cuenta = saldo inicial + ingresos − pagos cargados desde esa fecha. Cuando llegue el estado de cuenta del banco, comparalo con este número.</p>
  ${cuentas.map(c=>`<div class="acct" style="border-color:var(--line);padding:8px 0"><span>${esc(c.nombre)}<br><span class="when">Inicial ${money(c.inicial)} al ${esc(fdate(c.desde))}</span></span><span class="num">${money(saldo(c))}</span></div>`).join('')}
  <h2 class="sec">Agregar cuenta</h2>
  <form class="f" id="fCta"><label>Nombre<input name="nombre" required placeholder="Ej.: BROU caja de ahorro, Caja chica, Mercado Pago"></label>
   <div class="two"><label>Saldo inicial ($)<input name="inicial" type="number" step="any" required inputmode="decimal"></label>
   <label>A la fecha<input name="desde" type="date" value="${today()}"></label></div>
   <button class="btn" type="submit">Agregar cuenta</button></form>`,'form');
}

/* ---------- comunes ---------- */
function render(){
  renderChips();renderList();renderFeed();renderAgenda();renderSeg();renderColab();renderIns();renderPlata();$('#btnNuevo').hidden=!canWrite;$('#tabPlata').hidden=!canEdit;
  if(openId&&$('#sheet').classList.contains('on')){const v=$('#panel').dataset.view;if(v==='ver')verCaso(openId);else if(v==='verIns')verIns(openId);else if(v==='verSeg')verSeg(openId);else if(v==='verColab')verColab(openId)}
}
function sheet(html,view){const p=$('#panel'),keep=p.dataset.view===view&&p.dataset.oid===String(openId)&&$('#sheet').classList.contains('on')?p.scrollTop:0;p.innerHTML=html;p.dataset.view=view;p.dataset.oid=String(openId);p.scrollTop=keep;$('#sheet').classList.add('on');document.body.style.overflow='hidden'}
function closeSheet(){$('#sheet').classList.remove('on');document.body.style.overflow='';openId=null;openCaso='';if(evUnsub){evUnsub();evUnsub=null}evCaso=null}
async function shrink(file){
  const b=await createImageBitmap(file),s=Math.min(1,1400/Math.max(b.width,b.height)),cv=document.createElement('canvas');
  cv.width=Math.round(b.width*s);cv.height=Math.round(b.height*s);cv.getContext('2d').drawImage(b,0,0,cv.width,cv.height);
  return new Promise(r=>cv.toBlob(r,'image/jpeg',.82));
}
async function upload(file){if(!file||!assets)return'';const blob=/^image\//.test(file.type)?await shrink(file):file;const r=await assets.upload(blob);return r.id}
async function saveCaso(id,data,txt){
  const prev=id&&casos.find(x=>x.id===id),now=Date.now();
  const hist=[{t:now,a:me,txt},...((prev&&prev.hist)||[])].slice(0,30);
  try{
    if(prev)await db.collection('casos').doc(id).update({...data,hist,u:now,ua:me});
    else await db.collection('casos').add({...data,hist,c:now,ca:me,u:now,ua:me});
    return true;
  }catch(e){err(e);return false}
}
function showTab(t){tab=t;document.querySelectorAll('[data-tab]').forEach(b=>b.setAttribute('aria-selected',b.dataset.tab===tab));if(tab==='agenda')renderAgenda();['casos','avisos','agenda','seguim','colab','insumos','plata'].forEach(k=>$('#v-'+k).hidden=k!==tab);if(tab==='avisos'){unseen=0;$('#badge').hidden=true}window.scrollTo(0,0)}
const finCol=n=>db.collection('fin/main/'+n);

document.addEventListener('click',async ev=>{
  if(ev.target.id==='sheet'){closeSheet();return}
  const t=ev.target.closest('[data-act],[data-f],[data-if],[data-sf],[data-cf],[data-tab],[data-dia]');if(!t)return;
  if(t.dataset.sf){sfiltro=t.dataset.sf;renderSeg();return}
  if(t.dataset.cf){cfiltro=t.dataset.cf;renderColab();return}
  if(t.dataset.dia){dia=t.dataset.dia;renderAgenda();return}
  if(t.dataset.f){filtro=t.dataset.f;renderChips();renderList();return}
  if(t.dataset.if){ifiltro=t.dataset.if;renderIns();return}
  if(t.dataset.tab){showTab(t.dataset.tab);return}
  const a=t.dataset.act,id=t.dataset.id;
  if(a==='cerrar')closeSheet();
  else if(a==='ver')verCaso(id);
  else if(a==='nuevo')formCaso();
  else if(a==='editar')formCaso(casos.find(x=>x.id===openId));
  else if(a==='baja')bajaForm(t.dataset.m);
  else if(a==='reabrir'){const cid=openId;if(await saveCaso(cid,{estado:'adopcion',motivo:''},'Reabrió el caso')){toast('Caso reabierto');verCaso(cid)}}
  else if(a==='webok'||a==='webno'){const cid=openId;t.disabled=true;if(await saveCaso(cid,{web:a==='webok'?'bajado':'no',webA:me,webT:Date.now()},a==='webok'?'Lo bajó de la web':'Marcó que no estaba en la web')){toast('Listo, ya figura para todas');verCaso(cid)}}
  else if(a==='delav'){t.disabled=true;try{await db.collection('avisos').doc(id).delete()}catch(e){err(e);t.disabled=false}}
  else if(a==='yo')window.PLAM.menu();
  else if(a==='verSeg')verSeg(id);
  else if(a==='nuevaColab')formColab();
  else if(a==='destinos')sheet(`<div class="head"><h2>Cuentas de destino</h2><button class="close" data-act="cerrar" type="button" aria-label="Cerrar">✕</button></div>
   <p class="note">Son las opciones que eligen las chicas al subir un comprobante. Cuando tengan la cuenta de PLAM, dejá solo esa.</p>
   <div class="list">${destinos.map(d=>`<div class="item" style="grid-template-columns:minmax(0,1fr) auto"><strong>${esc(d.nombre)}</strong><button class="btn ghost" data-act="delDest" data-id="${esc(d.id)}">Quitar</button></div>`).join('')||'<p class="note">Todavía no hay ninguna.</p>'}</div>
   <form class="f" id="fDest" style="margin-top:12px"><label>Nueva cuenta<input name="n" required placeholder="Ej.: BROU de PLAM"></label><button class="btn" type="submit">Agregar</button></form>`,'form');
  else if(a==='delDest'){const l=destinos.filter(d=>d.id!==id);await db.doc('ajustes/colab').set({destinos:l});destinos=l;toast('Cuenta quitada');$('[data-act="destinos"]').click()}
  else if(a==='verColab')verColab(id);
  else if(a==='noAparece'){const cid=openId,nota=(($('#fVerif')||{}).elements||{});sheet(`<div class="head"><h2>No aparece en la cuenta</h2><button class="close" data-act="cerrar" type="button" aria-label="Cerrar">✕</button></div><form class="f" id="fNoAp"><label>Comentario para el equipo<textarea name="n" required placeholder="Ej.: revisé el BROU hasta el 14/12 y no figura"></textarea></label><button class="btn danger" type="submit">Marcar como no aparece</button></form>`,'form');openId=cid}
  else if(a==='colabPend'){try{await db.collection('colab').doc(openId).update({estado:'pendiente',vA:'',vT:0,vNota:''});toast('Volvió a “por verificar”')}catch(e){err(e)}}
  else if(a==='delColab'){if(t.dataset.ok){try{await db.collection('colab').doc(openId).delete();closeSheet();toast('Comprobante borrado')}catch(e){err(e)}}else{t.dataset.ok='1';t.textContent='¿Seguro? Tocá de nuevo'}}
  else if(a==='sigue'){const cid=openId;if(await saveCaso(cid,{fueraWeb:false},'Confirmó que sigue en adopción')){toast('Listo');verCaso(cid)}}
  else if(a==='delSeg'){if(t.dataset.ok){try{await db.collection('seguimientos').doc(id).delete();toast('Seguimiento borrado')}catch(e){err(e)}}else{t.dataset.ok='1';t.textContent='¿Seguro? Tocá de nuevo'}}
  else if(a==='remOk'){const r=turnos.find(x=>x.id===$('#rem').dataset.id);if(r)remMark(r);$('#rem').hidden=true;toast('¡Dale! Cuando publiques, tocá “Ya publiqué”')}
  else if(a==='remLib'){const id=$('#rem').dataset.id,r=turnos.find(x=>x.id===id);if(!r)return;try{await db.collection('turnos').doc(id).delete();remMark(r);$('#rem').hidden=true;
    try{await postAviso(`🔓 Se liberó el horario de las ${r.hora} de hoy. ¿Alguien lo quiere tomar?`,false,'','liberado')}catch(e){}toast('Horario liberado y avisado al equipo')}catch(e){err(e)}}
  else if(a==='notif'){try{const p=await Notification.requestPermission();notifOk=p==='granted';toast(notifOk?'Avisos activados mientras la app esté abierta':'Tu navegador no permitió los avisos; igual te aparece el cartel amarillo')}catch(e){toast('Acá no se pueden activar; igual te aparece el cartel amarillo')}$('#notifBar').hidden=true}
  else if(a==='cAviso'){const cid=openId;closeSheet();showTab('avisos');$('#avCaso').value=cid;$('#avTxt').focus()}
  else if(a==='cAgenda'){const cid=openId;closeSheet();if(!dia||dia<today())dia=addDays(today(),1);showTab('agenda');toast('Elegí un horario libre');pendCaso=cid}
  else if(a==='cIns'){openCaso=openId;const c=casos.find(x=>x.id===openCaso)||{};sheet(`<div class="head"><h2>Entregar insumo a ${esc(c.nombre||'')}</h2><button class="close" data-act="cerrar" type="button" aria-label="Cerrar">✕</button></div><div class="list">${insumos.filter(i=>(+i.cant||0)>0).map(i=>`<button class="mov" data-act="cInsSel" data-id="${esc(i.id)}"><span><strong>${esc(i.nombre)}</strong><br><span class="when">${esc(i.cat||'')}</span></span><span class="num">${esc(+i.cant||0)} ${esc(i.unidad||'')}</span></button>`).join('')||'<p class="empty">No hay insumos con stock.</p>'}</div>`,'form')}
  else if(a==='cInsSel'){const i=insumos.find(x=>x.id===id);if(!i)return;openId=id;sheet(`<div class="head"><h2>${esc(i.nombre)}</h2><button class="close" data-act="cerrar" type="button" aria-label="Cerrar">✕</button></div><p class="note">Hay ${esc(+i.cant||0)} ${esc(i.unidad||'u.')}.</p>${movForm(i,'out')}`,'form')}
  else if(a==='cGasto'){openCaso=openId;formMov('pago')}
  else if(a==='reservar')formTurno(t.dataset.h,false);
  else if(a==='urgente'){if(dia==='hist'){dia=today();renderAgenda()}formTurno(dia===today()?nowHM():'',true)}
  else if(a==='publicado'){t.disabled=true;try{await db.collection('turnos').doc(id).update({estado:'publicado',pt:Date.now()});toast('¡Bien! Marcado como publicado')}catch(e){err(e);t.disabled=false}}
  else if(a==='nopub'||a==='sipub'){t.disabled=true;try{await db.collection('turnos').doc(id).update(a==='nopub'?{estado:'nopub',nT:Date.now(),nA:me}:{estado:'publicado',pt:Date.now()});toast(a==='nopub'?'Anotado: no se publicó':'Marcado como publicado')}catch(e){err(e);t.disabled=false}}
  else if(a==='liberar'){if(t.dataset.ok){const r=turnos.find(x=>x.id===id);try{await db.collection('turnos').doc(id).delete();
    if(r){try{await postAviso(`🔓 Se liberó el horario de las ${r.hora} del ${r.fecha===today()?'día de hoy':fdate(r.fecha)}. ¿Alguien lo quiere tomar?`,false,'','liberado')}catch(e){}}
    toast('Horario liberado y avisado al equipo')}catch(e){err(e)}}else{t.dataset.ok='1';t.textContent='¿Seguro? Tocá de nuevo'}}
  else if(a==='nuevoIns')formIns();
  else if(a==='verIns')verIns(id);
  else if(a==='editIns')formIns(insumos.find(x=>x.id===openId));
  else if(a==='delIns'){if(t.dataset.ok){try{await db.collection('insumos').doc(openId).delete();closeSheet();toast('Insumo eliminado')}catch(e){err(e)}}else{t.dataset.ok='1';t.textContent='Tocá de nuevo para confirmar'}}
  else if(a==='mas'){const i=insumos.find(x=>x.id===id);if(!i)return;openId=id;sheet(`<div class="head"><h2>Sumar: ${esc(i.nombre)}</h2><button class="close" data-act="cerrar" type="button" aria-label="Cerrar">✕</button></div><p class="note">Hay ${esc(+i.cant||0)} ${esc(i.unidad||'u.')}. Contanos de quién es la donación.</p>${movForm(i,'in',1)}`,'form')}
  else if(a==='menos'){const i=insumos.find(x=>x.id===id);if(!i)return;openId=id;sheet(`<div class="head"><h2>Sacar: ${esc(i.nombre)}</h2><button class="close" data-act="cerrar" type="button" aria-label="Cerrar">✕</button></div><p class="note">Hay ${esc(+i.cant||0)} ${esc(i.unidad||'u.')}. Contanos en qué se usó o a quién se prestó.</p>${movForm(i,'out')}`,'form')}
  else if(a==='nuevoMov')formMov(t.dataset.t);
  else if(a==='verMov')verMov(id);
  else if(a==='editMov')formMov(null,movs.find(x=>x.id===openId));
  else if(a==='delMov'){if(t.dataset.ok){try{await finCol('movs').doc(openId).delete();closeSheet();toast('Movimiento borrado')}catch(e){err(e)}}else{t.dataset.ok='1';t.textContent='Tocá de nuevo para borrar'}}
  else if(a==='cuentas')formCuentas();
  else if(a==='drive')sheet(`<div class="head"><h2>Carpeta de Drive</h2><button class="close" data-act="cerrar" type="button" aria-label="Cerrar">✕</button></div>
   <form class="f" id="fDrive"><label>Link de la carpeta de administración<input name="u" type="url" value="${esc(fin.drive)}" placeholder="https://drive.google.com/drive/folders/…"></label><button class="btn" type="submit">Guardar</button></form>`,'form');
});
document.addEventListener('change',async ev=>{
  const t=ev.target;
  if(t.id==='mes'){mes=t.value;renderPlata();return}
  if(t.dataset.act==='proxSeg'){const cid=openId;if(await saveCaso(cid,{proxSeg:t.value},t.value?'Próximo seguimiento: '+fdate(t.value):'Sin próximo seguimiento'))toast('Fecha guardada');return}
  if(t.dataset.act==='castr'){const cid=openId;if(await saveCaso(cid,{castr:t.value},'Castración: '+CASTR[t.value]))toast('Castración actualizada');return}
  if(t.name==='t'&&t.closest('#fMov')){$('#dlab').textContent=dLab(t.value);return}
  if(t.name==='m'&&t.closest('#fBaja')){const ad=t.value==='adoptado';$('#adopt').hidden=!ad;$('#det').hidden=ad;return}
  if(t.dataset.act!=='estado')return;const cid=openId;
  if(await saveCaso(cid,{estado:t.value},'Cambió el estado a “'+est(t.value).l+'”'))toast('Estado actualizado para todas')
});
document.addEventListener('submit',async ev=>{
  ev.preventDefault();const f=ev.target,btn=f.querySelector('[type=submit]'),E=f.elements,v=k=>(E[k]&&E[k].value||'').trim().slice(0,2000);
  if(btn)btn.disabled=true;
  try{
  if(f.id==='fCaso'){
    const d=Object.fromEntries(['nombre','sexo','etapa','grupo','especie','estado','zona','fecha','acargo','contacto','webId','notas'].map(k=>[k,v(k)]));
    const file=E.foto&&E.foto.files[0];
    if(file){btn.textContent='Subiendo foto…';try{d.foto=await upload(file)}catch(e){toast('No se pudo subir la foto')}}
    const id=f.dataset.id;
    if(await saveCaso(id,d,id?'Editó la ficha':'Cargó el caso')){toast(id?'Ficha actualizada':'Caso creado y compartido');closeSheet()}
  }else if(f.id==='fBaja'){
    const m=v('m'),id=openId,c=casos.find(x=>x.id===id)||{},ad=m==='adoptado';
    let data,txt;
    if(ad){
      if(!v('an')||!v('at')){toast('Falta el nombre y el teléfono del adoptante');return}
      data={estado:'adoptado',motivo:'Adoptado',adop:{nombre:v('an'),tel:v('at'),mail:v('am'),seg:v('as'),dir:v('ad'),fecha:v('af'),obs:v('ao')},proxSeg:v('ap'),web:c.fueraWeb?'bajado':'pendiente',fueraWeb:false};
      txt='Registró la adopción: '+v('an');
    }else{if(!v('d')){toast('Contá qué pasó: es obligatorio para dar de baja');E.d.focus();return}
      data={estado:'baja',motivo:m+(v('d')?' — '+v('d'):''),web:c.fueraWeb?'bajado':'pendiente',fueraWeb:false};txt='Dio de baja: '+data.motivo}
    if(await saveCaso(id,data,txt)){
      const fw=c.fueraWeb?'':' Falta bajarlo/a de la web.';try{await postAviso(ad?`🎉 ${c.nombre||'Un caso'} fue adoptado/a.${fw}`:`${c.nombre||'Un caso'} se dio de baja (${data.motivo}).${fw}`,false,id)}catch(e){}
      toast('Listo: se avisó al equipo');verCaso(id)}
  }else if(f.id==='compose'){
    const txt=$('#avTxt').value.trim().slice(0,2000);if(!txt)return;
    await postAviso(txt,$('#avUrg').checked,$('#avCaso').value);
    $('#avTxt').value='';$('#avUrg').checked=false;$('#avCaso').value='';toast('Aviso enviado al equipo');
  }else if(f.id==='fColab'){
    const files=E.fotos?[...E.fotos.files].slice(0,4):[];if(!files.length){toast('Subí la foto o captura del comprobante');return}
    const destino=(E.destino&&E.destino.value)||'';if(destinos.length&&!destino){toast('Elegí a qué cuenta llegó');return}
    const monto=Math.abs(+v('monto')||0);
    const fotos=[];for(let k=0;k<files.length;k++){btn.textContent=`Subiendo ${k+1} de ${files.length}…`;try{fotos.push(await upload(files[k]))}catch(e){toast('No se pudo subir un archivo')}}
    if(!fotos.length){toast('No se pudo subir el comprobante. Probá de nuevo.');return}
    await db.collection('colab').add({monto,fecha:v('fecha')||today(),donante:v('donante'),destino,caso:v('caso'),nota:v('nota'),fotos,estado:'pendiente',t:Date.now(),a:me});
    cfiltro='pendiente';toast('Comprobante subido 💚');closeSheet();renderColab();
  }else if(f.id==='fDest'){
    const n=v('n').slice(0,60);if(!n)return;const l=[...destinos,{id:'d'+Date.now().toString(36),nombre:n}];
    await db.doc('ajustes/colab').set({destinos:l});destinos=l;toast('Cuenta agregada');$('[data-act="destinos"]').click();
  }else if(f.id==='fVerif'){
    const cid=openId,x0=colabs.find(k=>k.id===cid);if(!x0)return;let movId='';
    const x={...x0,monto:Math.abs(+v('monto')||0)||x0.monto,donante:v('donante')||x0.donante};
    if(E.ingreso&&E.ingreso.checked&&E.cuenta){const r=await finCol('movs').add({tipo:'ingreso',monto:+x.monto||0,fecha:x.fecha||today(),concepto:'Colaboración'+(x.donante?' de '+x.donante:''),cat:'Donación',cuenta:v('cuenta'),prov:x.donante||'',caso:x.caso||'',comp:(x.fotos||[])[0]||'',link:'',a:me,t:Date.now(),colab:cid});movId=r.id}
    await db.collection('colab').doc(cid).update({estado:'verificado',vA:me,vT:Date.now(),movId,monto:+x.monto||0,donante:x.donante||''});
    toast(movId?'Verificado 👍 y registrado en Plata':'Verificado 👍');verColab(cid);
  }else if(f.id==='fNoAp'){
    const cid=openId;await db.collection('colab').doc(cid).update({estado:'noaparece',vA:me,vT:Date.now(),vNota:v('n')});toast('Marcado: no aparece');verColab(cid);
  }else if(f.id==='fSeg'){
    const tipo=v('tipo'),txt=v('txt'),fecha=v('fecha'),cid=openId,c=casos.find(x=>x.id===cid)||{};
    if(!txt){toast('Contá qué pasó: es obligatorio');E.txt.focus();return}
    const fotos=[];const files=E.fotos?[...E.fotos.files].slice(0,6):[];
    for(let k=0;k<files.length;k++){btn.textContent=`Subiendo ${k+1} de ${files.length}…`;try{fotos.push(await upload(files[k]))}catch(e){toast('No se pudo subir una de las fotos')}}
    await db.collection('seguimientos').add({caso:cid,tipo,txt,fecha,fotos,t:Date.now(),a:me});
    {const px=v('prox');if(px!==(c.proxSeg||''))await saveCaso(cid,{proxSeg:px},px?'Próximo seguimiento: '+fdate(px):'Sin próximo seguimiento');}
    if(tipo==='castr'&&c.castr!=='castrado')await saveCaso(cid,{castr:'castrado'},'Castración confirmada en seguimiento');
    if(E.avisar.checked){try{await postAviso(`${STIP[tipo].i} Seguimiento de ${c.nombre||'un adoptado'}: ${txt}`,tipo==='alerta',cid,tipo==='alerta'?'urgentes':'seguimiento')}catch(e){}}
    toast('Seguimiento guardado');btn.textContent='Guardar seguimiento';verSeg(cid);
  }else if(f.id==='fNombre'){
    const n=v('n').slice(0,40);if(!n)return;
    await db.collection('miembros').doc(me).update({nombre:n});toast('¡Gracias, '+n+'!');closeSheet();
  }else if(f.id==='fTurno'){
    const caso=v('caso'),txt=v('txt'),c=caso&&casos.find(x=>x.id===caso);
    if(!caso&&!txt){toast('Elegí un caso o contá qué vas a publicar');return}
    const urg=!!f.dataset.urg,fe=urg?v('dia'):dia,h=urg?v('hora'):f.dataset.h;
    if(!fe||!/^\d\d:\d\d$/.test(h)){toast('Elegí día y hora');return}
    if(!(await reservar(fe,h,{caso,txt,urg})))return;pendCaso='';
    if(urg){
      const cerca=turnos.filter(x=>x.fecha===fe&&x.hora!==h&&Math.abs(mins(x.hora)-mins(h))<90).map(x=>x.hora+' ('+who(x.a,x.aName)+')');
      try{await postAviso(`🚨 Publicación urgente ${fe===today()?'hoy':fdate(fe)} a las ${h}: ${c?c.nombre:''}${c&&txt?' — ':''}${txt}${cerca.length?'\nOjo, queda cerca de: '+cerca.join(', ')+'. ¿Pueden correr su horario?':''}`,true,caso,'urgentes')}catch(e){}
      dia=fe;toast('Urgente cargado y avisado');
      closeSheet();renderAgenda();
    }else{toast('Horario reservado ✅');closeSheet();renderAgenda()}
  }else if(f.id==='fIns'){
    const d={nombre:v('nombre'),cat:v('cat'),lugar:v('lugar'),unidad:v('unidad')||'unidades',min:+v('min')||0,vence:v('vence'),notas:v('notas')};
    const file=E.foto&&E.foto.files[0];
    if(file){btn.textContent='Subiendo foto…';try{d.foto=await upload(file)}catch(e){toast('No se pudo subir la foto')}}
    const id=f.dataset.id,now=Date.now();
    if(id){const i=insumos.find(x=>x.id===id);await db.collection('insumos').doc(id).update({...d,hist:[{t:now,a:me,txt:'Editó el insumo'},...(i.hist||[])].slice(0,40),u:now,ua:me});toast('Insumo actualizado');verIns(id)}
    else{const cant=Math.max(0,+v('cant')||0),don=v('don');if(cant>0&&!don){toast('Contá de quién es la donación');E.don.focus();return}
      await db.collection('insumos').add({...d,cant,hist:[{t:now,a:me,txt:`Lo cargó con ${cant} ${d.unidad}`+(don?' — '+don:'')}],u:now,ua:me});toast('Insumo cargado');closeSheet()}
  }else if(f.id==='fMov'){
    const n=Math.abs(+v('n')||0);if(!n){toast('Poné la cantidad');return}
    const i=insumos.find(x=>x.id===openId),k=E.t.value,u=(i&&i.unidad)||'u.',d=v('d');
    if(!d){toast(k==='in'?'Contá de quién es la donación':k==='back'?'Contá quién lo devolvió':'Contá en qué se usó o a quién se prestó');E.d.focus();return}
    if((k==='out'||k==='lend')&&n>(+i.cant||0)){toast(`Solo hay ${+i.cant||0} ${u} en stock`);return}
    if(k==='back'&&n>(+i.prest||0)){toast(`Figuran ${+i.prest||0} ${u} prestadas`);return}
    const delta={in:n,back:n,out:-n,lend:-n}[k],pd={lend:n,back:-n}[k]||0,cid=v('caso'),cc=cid&&casos.find(x=>x.id===cid);
    const txt={in:`Entraron ${n} ${u}`,back:`Devolvieron ${n} ${u}`,out:`Se usaron ${n} ${u}`,lend:`Se prestaron ${n} ${u}`}[k]+(d?' — '+d:'')+(cc?' · para '+(cc.nombre||'caso'):'');
    if(await moverIns(openId,delta,txt,pd)){
      if(cc){try{await db.collection('eventos').add({caso:cid,tipo:'insumo',t:Date.now(),a:me,txt:`${({in:'Entraron',back:'Devolvieron',out:'Se usaron',lend:'Se prestaron'})[k]} ${n} ${u} de “${i.nombre}”${d?' — '+d:''}`})}catch(e){}}
      toast('Stock actualizado');verIns(openId)}
  }else if(f.id==='fMovF'){
    const d={tipo:f.dataset.t,monto:Math.abs(+v('monto')||0),fecha:v('fecha'),concepto:v('concepto'),cat:v('cat'),cuenta:v('cuenta'),prov:v('prov'),caso:v('caso'),link:/^https:\/\//.test(v('link'))?v('link'):''};
    const file=E.comp&&E.comp.files[0];
    if(file){btn.textContent='Subiendo comprobante…';try{d.comp=await upload(file)}catch(e){toast('No se pudo subir el comprobante')}}
    const id=f.dataset.id;
    if(id)await finCol('movs').doc(id).update(d);else await finCol('movs').add({...d,a:me,t:Date.now()});
    mes=d.fecha.slice(0,7);toast(d.tipo==='pago'?'Pago registrado':'Ingreso registrado');closeSheet();renderPlata();
  }else if(f.id==='fCta'){
    await finCol('cuentas').add({nombre:v('nombre'),inicial:+v('inicial')||0,desde:v('desde'),a:me,t:Date.now()});toast('Cuenta agregada');formCuentas();
  }else if(f.id==='fDrive'){
    const u=v('u');if(u&&!/^https:\/\//.test(u)){toast('Pegá un link que empiece con https://');return}
    await db.doc('fin/main').set({...fin,drive:u});toast('Drive vinculado');closeSheet();
  }}catch(e){err(e)}finally{if(btn&&btn.isConnected){btn.disabled=false;if(/Subiendo/.test(btn.textContent))btn.textContent='Guardar'}}
});
$('#q').addEventListener('input',e=>{q=e.target.value;renderList()});
$('#iq').addEventListener('input',e=>{iq=e.target.value;renderIns()});
$('#sq').addEventListener('input',e=>{sq=e.target.value;renderSeg()});
$('#cq').addEventListener('input',e=>{cq=e.target.value;renderColab()});
document.addEventListener('keydown',e=>{if(e.key==='Escape')closeSheet()});

(async()=>{
  const timer=setTimeout(()=>setStatus('Sin conexión todavía','warn'),10000);
  if(!window.claude||!window.claude.use){clearTimeout(timer);setStatus('Vista previa sin datos','warn');$('#list').innerHTML='<p class="empty">Cargando…</p>';return}
  [db,user,assets]=await Promise.all([claude.use('db'),claude.use('user'),claude.use('assets')]);
  if(!db){clearTimeout(timer);setStatus('Sin acceso a los datos','warn');$('#list').innerHTML='<p class="empty">Iniciá sesión con tu cuenta para ver los casos del equipo.</p>';return}
  if(user){try{me=await user.id()}catch(e){}try{canWrite=(await user.can('data.write'))!==false}catch(e){}try{canEdit=!!(await user.canEdit())}catch(e){}}
  render();
  const ruta=()=>{const h=decodeURIComponent(location.hash.slice(1));if(!h)return;const[k,v]=h.split('=');
    if(k==='tab'&&v)showTab(v);
    else if(k==='tomar'&&v){const[f,hh]=v.split('_');dia=f;showTab('agenda');setTimeout(()=>{if(!turnos.find(x=>x.id===v))formTurno(hh.slice(0,2)+':'+hh.slice(2),false);else toast('Ese horario ya lo tomó otra integrante')},1500)}
    else if(k==='liberar'&&v){showTab('agenda');setTimeout(()=>{const r=turnos.find(x=>x.id===v);if(!r){toast('Ese turno ya no está reservado');return}dia=r.fecha;renderAgenda();sheet(`<div class="head"><h2>¿Liberar tu horario de las ${esc(r.hora)}?</h2><button class="close" data-act="cerrar" type="button" aria-label="Cerrar">✕</button></div><p class="note">Se avisa al equipo para que otra lo pueda tomar.</p><div class="acts"><button class="btn danger" data-act="liberar" data-id="${esc(r.id)}" data-ok="1">Sí, liberar</button><button class="btn ghost" data-act="cerrar">No, voy a llegar</button></div>`,'form')},1500)}
    else if(k==='colab'&&v){showTab('colab');setTimeout(()=>verColab(v),1500)}
    else if(k==='caso'&&v){setTimeout(()=>verCaso(v),1500)}
    history.replaceState(null,'',location.pathname)};
  ruta();addEventListener('hashchange',ruta);
  navigator.serviceWorker&&navigator.serviceWorker.addEventListener('message',e=>{if(e.data&&e.data.hash){location.hash=e.data.hash}});
  db.collection('casos').onSnapshot(s=>{casos=s.docs.map(d=>({id:d.id,...d.data()}));if(!s.metadata.fromCache){clearTimeout(timer);setStatus('En vivo','ok')}render();resolveNames()},
    e=>{clearTimeout(timer);setStatus('Desconectado','warn')});
  db.collection('avisos').orderBy('t','desc').limit(150).onSnapshot(s=>{
    avisos=s.docs.map(d=>({id:d.id,...d.data()}));
    if(!firstAv)s.docChanges().forEach(ch=>{const d=ch.doc.data();if(ch.type==='added'&&d.a!==me){toast((d.urg?'🚨 ':'')+'Nuevo aviso: '+String(d.txt).slice(0,60));if(tab!=='avisos'){unseen++;const b=$('#badge');b.textContent=unseen;b.hidden=false}}});
    if(!s.metadata.fromCache)firstAv=false;renderFeed();resolveNames()},e=>{});
  let firstM=true;
  db.collection('miembros').onSnapshot(s=>{miembros={};s.docs.forEach(d=>miembros[d.id]=d.data());renderYo();render();
    if(firstM&&!s.metadata.fromCache){firstM=false}},e=>{});
  db.collection('turnos').where('fecha','>=',addDays(today(),-90)).onSnapshot(s=>{turnos=s.docs.map(d=>({id:d.id,...d.data()}));renderAgenda();resolveNames();checkRem()},e=>{});
  setInterval(()=>{checkRem();renderSync();if(tab==='agenda')renderAgenda()},30000);
  try{if(typeof Notification!=='undefined'&&Notification.permission==='default')$('#notifBar').hidden=false}catch(e){}
  db.doc('sync/estado').onSnapshot(s=>{syncE=s.exists?s.data():null;renderSync()},e=>{});
  db.doc('ajustes/colab').onSnapshot(s=>{destinos=(s.exists&&s.data().destinos)||[];renderColab()},e=>{});
  db.collection('colab').orderBy('t','desc').limit(400).onSnapshot(s=>{colabs=s.docs.map(d=>({id:d.id,...d.data()}));renderColab();resolveNames();if(openId&&$('#sheet').classList.contains('on')&&$('#panel').dataset.view==='verColab')verColab(openId)},e=>{});
  db.collection('seguimientos').onSnapshot(s=>{segs=s.docs.map(d=>({id:d.id,...d.data()}));renderSeg();resolveNames();if(openId&&$('#sheet').classList.contains('on')&&$('#panel').dataset.view==='verSeg')verSeg(openId)},e=>{});
  db.collection('insumos').onSnapshot(s=>{insumos=s.docs.map(d=>({id:d.id,...d.data()}));renderIns();resolveNames()},e=>{});
  if(canEdit){
    finCol('cuentas').onSnapshot(s=>{cuentas=s.docs.map(d=>({id:d.id,...d.data()}));renderPlata()},e=>{});
    finCol('movs').orderBy('fecha','desc').limit(1000).onSnapshot(s=>{movs=s.docs.map(d=>({id:d.id,...d.data()}));renderPlata();resolveNames()},e=>{});
    db.doc('fin/main').onSnapshot(s=>{fin=s.exists?s.data():{};renderPlata()},e=>{});
  }
})();
}
