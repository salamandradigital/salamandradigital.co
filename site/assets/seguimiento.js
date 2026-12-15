// Herramienta "Seguimiento de clientes" (/recursos/plantilla-seguimiento-clientes)
// 1. Acceso: el visitante deja nombre y correo; se envían a enviar-seguimiento.php (mismo sitio).
// 2. Los clientes que registra se guardan SOLO en su navegador (localStorage). No salen de su equipo
//    salvo que él mismo descargue el Excel o la copia de seguridad.
(function () {
  'use strict';
  var CAL = 'https://api.leadconnectorhq.com/widget/bookings/evaluacion-salamandradigital';
  var ENDPOINT = '../enviar-seguimiento.php';
  var K_ACCESO = 'sd_seg_acceso', K_DATOS = 'sd_seg_clientes', K_CFG = 'sd_seg_cfg';

  // ---------- Mensajes y reglas del calendario ----------
  var MSG = {
    1: { t: 'Primera respuesta', x: 'Hola, [nombre]. Gracias por escribir. Con gusto te ayudo con [necesidad].\n\nPara darte una respuesta precisa, ¿me cuentas [una pregunta concreta: para cuándo lo necesitas / cuántas personas son / qué has intentado]?' },
    2: { t: 'Confirmar que llegó la propuesta', x: 'Hola, [nombre]. Te escribo para confirmar que te llegó la propuesta de [necesidad].\n\nSi quieres, la revisamos juntos en 15 minutos y resuelvo cualquier duda. ¿Te sirve [día] a las [hora]?' },
    3: { t: 'Retomar sin presionar', x: 'Hola, [nombre]. Retomo lo que hablamos sobre [necesidad].\n\n¿Sigue siendo una prioridad para ti en este momento, o prefieres que lo retomemos más adelante?' },
    4: { t: 'Cuando dice "lo voy a pensar"', x: 'Claro, [nombre], tómate el tiempo que necesites.\n\nPara ayudarte a decidir: ¿qué es lo que más te hace dudar, el precio, el momento o si esto es lo que realmente necesitas?' },
    5: { t: 'Resumen después de la cita', x: '[nombre], gracias por el tiempo de hoy. Te resumo lo que hablamos:\n\n- Lo que necesitas: [necesidad]\n- Lo que te propongo: [solución]\n- Siguiente paso: [qué pasa ahora y cuándo]\n\n¿Me confirmas si quedó claro o si quieres ajustar algo?' },
    6: { t: 'Cierre amable', x: 'Hola, [nombre]. No quiero llenarte de mensajes, así que este es el último por ahora.\n\nSi más adelante quieres retomar [necesidad], aquí estoy. Te deseo lo mejor con [su proyecto o negocio].' },
    7: { t: 'Reactivación', x: 'Hola, [nombre]. Hace un tiempo hablamos sobre [necesidad]. Me acordé de ti porque [algo útil: una novedad, un cambio, un recurso].\n\n¿Cómo va eso hoy?' },
    8: { t: 'Agradecer y pedir reseña', x: '[nombre], gracias por confiar en mí para [necesidad]. ¿Cómo te sentiste con el resultado?\n\nSi te sirvió, me ayudaría mucho una reseña corta aquí: [enlace]. Y si algo se puede mejorar, también quiero saberlo.' }
  };
  var ESTADOS = {
    nuevo: 'Nuevo', seguimiento: 'En seguimiento', propuesta: 'Propuesta enviada', piensa: 'Lo está pensando',
    cita: 'Cita agendada', ganado: 'Ganado', perdido: 'Perdido', pausa: 'En pausa', cerrado: 'Cerrado'
  };
  var ABIERTOS = ['nuevo', 'seguimiento', 'propuesta', 'piensa', 'cita'];
  // Punto de partida al registrar (o al decir "respondió"): estado, mensaje que toca y en cuántos días
  var INICIO = {
    nuevo: { e: 'nuevo', m: 1, d: 0, l: 'Me acaba de escribir' },
    propuesta: { e: 'propuesta', m: 2, d: 1, l: 'Le envié precio o propuesta' },
    piensa: { e: 'piensa', m: 4, d: 0, l: 'Me dijo "lo voy a pensar"' },
    cita: { e: 'cita', m: 5, d: 0, l: 'Tuvimos cita o llamada' },
    silencio: { e: 'seguimiento', m: 3, d: 3, l: 'Le escribí y no ha respondido' },
    sigue: { e: 'seguimiento', m: 3, d: 3, l: 'Seguimos conversando' },
    ganado: { e: 'ganado', m: 8, d: 7, l: 'Ya me compró' },
    perdido: { e: 'perdido', m: 7, d: 90, l: 'No le interesa por ahora' }
  };
  // Después de enviar el mensaje m, sin respuesta: qué sigue
  var DESPUES = {
    1: { e: 'seguimiento', m: 3, d: 3 }, 2: { e: 'propuesta', m: 3, d: 3 }, 3: { e: 'seguimiento', m: 6, d: 7 },
    4: { e: 'piensa', m: 3, d: 3 }, 5: { e: 'seguimiento', m: 3, d: 3 }, 6: { e: 'pausa', m: 7, d: 60 },
    7: { e: 'cerrado', m: 0, d: 0 }, 8: { e: 'ganado', m: 0, d: 0 }
  };
  var MOTIVOS = ['Precio', 'No era el momento', 'Eligió a otro', 'No era lo que necesitaba', 'Dejó de responder', 'Otro'];
  var CANALES = ['WhatsApp', 'Instagram', 'Correo', 'Llamada', 'Presencial', 'Otro'];

  // ---------- Utilidades ----------
  function $(id) { return document.getElementById(id); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function hoy() { var d = new Date(); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function aFecha(s) { var p = s.split('-'); return new Date(+p[0], +p[1] - 1, +p[2]); }
  function sumar(s, n) { var d = aFecha(s); d.setDate(d.getDate() + n); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function dias(s) { return Math.round((aFecha(s) - aFecha(hoy())) / 86400000); }
  var MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
  function corta(s) { var d = aFecha(s); return d.getDate() + ' ' + MESES[d.getMonth()]; }
  function dmy(s) { var p = (s || '').split('-'); return p.length === 3 ? p[2] + '/' + p[1] + '/' + p[0] : ''; }
  function cuando(s) {
    var n = dias(s);
    if (n === 0) return 'Hoy';
    if (n === 1) return 'Mañana';
    if (n === -1) return 'Venció ayer';
    if (n < 0) return 'Venció hace ' + (-n) + ' días';
    return 'En ' + n + ' días · ' + corta(s);
  }
  function guardar(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } }
  function leer(k, def) { try { var v = JSON.parse(localStorage.getItem(k)); return v == null ? def : v; } catch (e) { return def; } }
  function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }
  function primerNombre(n) { return (n || '').trim().split(/\s+/)[0] || '[nombre]'; }
  function telWa(t) {
    var d = (t || '').replace(/\D/g, '');
    if (d.length === 10 && d.charAt(0) === '3') d = '57' + d; // celular de Colombia sin indicativo
    return d.length >= 8 ? d : '';
  }

  // ---------- Estado ----------
  var clientes = [], cfg = {}, vista = 'hoy', abierto = null, panel = null;

  function persistir() {
    if (!guardar(K_DATOS, clientes)) aviso('Tu navegador no deja guardar datos (¿modo incógnito?). Descarga el Excel antes de cerrar.');
  }
  function aviso(t) { var el = $('segAviso'); if (!el) return; el.textContent = t; el.hidden = !t; }

  function aplicar(c, regla, fechaBase, fechaManual) {
    c.estado = regla.e; c.paso = regla.m;
    c.fecha = regla.m ? (fechaManual || sumar(fechaBase || hoy(), regla.d)) : '';
  }
  function texto(m, c) {
    var nec = (c.necesita || '').trim();
    var t = MSG[m].x.replace(/\[nombre\]/g, primerNombre(c.nombre));
    if (nec) t = t.replace(/\[necesidad\]/g, nec);
    if (cfg.resena) t = t.replace(/\[enlace\]/g, cfg.resena);
    return t;
  }

  // ---------- Acceso ----------
  function iniciarAcceso() {
    var f = $('segAcceso');
    if (leer(K_ACCESO, false)) { abrirHerramienta(false); return; }
    $('segPuerta').hidden = false;
    f.addEventListener('submit', function (ev) {
      ev.preventDefault();
      var err = $('segErr'); err.textContent = '';
      function falla(t, el) {
        err.textContent = t;
        if (el) { el.setAttribute('aria-invalid', 'true'); el.focus({ preventScroll: true }); }
        err.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
      Array.prototype.forEach.call(f.querySelectorAll('[aria-invalid]'), function (x) { x.removeAttribute('aria-invalid'); });
      var d = {
        nombre: $('anombre').value.trim(), correo: $('acorreo').value.trim(), negocio: $('anegocio').value.trim(),
        whatsapp: $('awhatsapp').value.trim(), autoriza: $('aconsent').checked, sitio_web: $('aweb').value
      };
      if (!d.nombre) { falla('Escribe tu nombre.', $('anombre')); return; }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(d.correo)) { falla('Revisa tu correo: así no podemos enviarte el acceso.', $('acorreo')); return; }
      if (!d.autoriza) { falla('Falta marcar la casilla de autorización de datos, justo arriba del botón.', $('aconsent')); return; }
      var b = $('segEntrar'); b.disabled = true; b.textContent = 'Abriendo…';
      fetch(ENDPOINT, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(d) })
        .then(function (r) { if (r.status === 429) throw new Error('lim'); if (!r.ok) throw new Error('srv'); return r.json(); })
        .then(function () {
          guardar(K_ACCESO, { f: hoy(), n: primerNombre(d.nombre) });
          if (!cfg.negocio && d.negocio) { cfg.negocio = d.negocio; guardar(K_CFG, cfg); }
          abrirHerramienta(true);
        })
        .catch(function (e) {
          b.disabled = false; b.textContent = 'Abrir la herramienta';
          falla(e.message === 'lim'
            ? 'Recibimos varios intentos seguidos. Espera unos minutos y vuelve a intentarlo.'
            : 'No pudimos registrar tus datos. Revisa tu conexión e inténtalo de nuevo, o escríbenos a contacto@salamandradigital.co.');
        });
    });
  }

  function abrirHerramienta(recien) {
    $('segPuerta').hidden = true;
    $('segApp').hidden = false;
    clientes = leer(K_DATOS, []);
    if (!Array.isArray(clientes)) clientes = [];
    cfg = leer(K_CFG, {}) || {};
    $('cfgResena').value = cfg.resena || '';
    iniciarApp();
    pintar();
    if (recien) {
      $('segBienvenida').hidden = false;
      $('segApp').scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }

  // ---------- Herramienta ----------
  function iniciarApp() {
    var f = $('segNuevo');
    $('nfecha').value = hoy();
    $('nfecha').max = hoy();
    f.addEventListener('submit', function (ev) {
      ev.preventDefault();
      var nombre = $('nnombre').value.trim();
      if (!nombre) { $('nnombre').focus(); return; }
      var regla = INICIO[$('nmomento').value] || INICIO.nuevo;
      var base = $('nfecha').value || hoy();
      var c = {
        id: uid(), nombre: nombre, tel: $('ntel').value.trim(), canal: $('ncanal').value, necesita: $('nnecesita').value.trim(),
        resp: $('nresp').value.trim(), creado: base, ultimo: 0, ultimoFecha: '', motivo: '', notas: '', hist: [{ f: hoy(), t: 'Registrado: ' + regla.l }]
      };
      aplicar(c, regla, base);
      // Si la fecha calculada ya pasó, que aparezca hoy en vez de "vencido" desde el primer día
      if (c.fecha && dias(c.fecha) < 0) c.fecha = hoy();
      clientes.unshift(c); persistir();
      f.reset(); $('nfecha').value = hoy();
      $('segFormNuevo').open = false;
      vista = c.fecha && dias(c.fecha) <= 0 ? 'hoy' : 'proximos';
      abierto = c.id; panel = null;
      pintar();
      var card = document.querySelector('[data-id="' + c.id + '"]');
      if (card) card.scrollIntoView({ behavior: 'smooth', block: 'center' });
    });

    $('segTabs').addEventListener('click', function (ev) {
      var b = ev.target.closest('[data-vista]'); if (!b) return;
      vista = b.getAttribute('data-vista'); abierto = null; panel = null; pintar();
    });
    $('segLista').addEventListener('click', accion);
    $('segLista').addEventListener('change', function (ev) {
      if (ev.target.name === 'rmomento') {
        var card = ev.target.closest('[data-id]'); var r = INICIO[ev.target.value];
        var fe = card.querySelector('[name=rfecha]'), mo = card.querySelector('.seg__motivo');
        if (fe) fe.value = r && r.m ? sumar(hoy(), r.d) : '';
        if (fe) fe.closest('label').hidden = !(r && r.m);
        if (mo) mo.hidden = ev.target.value !== 'perdido';
      }
    });
    $('cfgResena').addEventListener('change', function () { cfg.resena = this.value.trim(); guardar(K_CFG, cfg); pintar(); });
    $('btnExcel').addEventListener('click', descargarExcel);
    $('btnCopia').addEventListener('click', descargarCopia);
    $('inCopia').addEventListener('change', restaurarCopia);
    $('btnEjemplo').addEventListener('click', cargarEjemplo);
    $('btnBorrarEj').addEventListener('click', function () {
      clientes = clientes.filter(function (c) { return !c.ej; }); persistir(); pintar();
    });
  }

  function accion(ev) {
    var b = ev.target.closest('[data-a]'); if (!b) return;
    var card = b.closest('[data-id]'); var id = card.getAttribute('data-id');
    var c = clientes.filter(function (x) { return x.id === id; })[0]; if (!c) return;
    var a = b.getAttribute('data-a');
    if (a === 'abrir') { abierto = abierto === id && !panel ? null : id; panel = null; pintar(); return; }
    if (a === 'copiar') {
      var ta = card.querySelector('textarea[name=texto]');
      copiar(ta.value, b); return;
    }
    if (a === 'wa') {
      var t = card.querySelector('textarea[name=texto]').value;
      window.open('https://wa.me/' + telWa(c.tel) + '?text=' + encodeURIComponent(t), '_blank', 'noopener');
      return;
    }
    if (a === 'enviado') {
      var m = c.paso, r = DESPUES[m];
      c.ultimo = m; c.ultimoFecha = hoy();
      c.hist.push({ f: hoy(), t: 'Enviado mensaje ' + m + ': ' + MSG[m].t });
      if (c.estado === 'perdido' && m === 7) r = { e: 'cerrado', m: 0, d: 0 };
      aplicar(c, r, hoy());
      persistir(); abierto = id; panel = null; pintar(); return;
    }
    if (a === 'respondio' || a === 'editar' || a === 'historial') { panel = panel === a ? null : a; abierto = id; pintar(); return; }
    if (a === 'guardarResp') {
      var sel = card.querySelector('[name=rmomento]').value, regla = INICIO[sel];
      if (!regla) return;
      var fm = card.querySelector('[name=rfecha]').value;
      aplicar(c, regla, hoy(), regla.m ? (fm || null) : null);
      if (sel === 'perdido') c.motivo = card.querySelector('[name=rmotivo]').value;
      c.hist.push({ f: hoy(), t: 'Respondió · ' + regla.l + (sel === 'perdido' && c.motivo ? ' (' + c.motivo + ')' : '') });
      persistir(); panel = null; pintar(); return;
    }
    if (a === 'guardarEd') {
      c.nombre = card.querySelector('[name=enombre]').value.trim() || c.nombre;
      c.tel = card.querySelector('[name=etel]').value.trim();
      c.canal = card.querySelector('[name=ecanal]').value;
      c.necesita = card.querySelector('[name=enecesita]').value.trim();
      c.resp = card.querySelector('[name=eresp]').value.trim();
      c.notas = card.querySelector('[name=enotas]').value.trim();
      var nf = card.querySelector('[name=efecha]'); if (nf && nf.value && c.paso) c.fecha = nf.value;
      persistir(); panel = null; pintar(); return;
    }
    if (a === 'reabrir') { aplicar(c, INICIO.sigue, hoy()); c.fecha = hoy(); c.hist.push({ f: hoy(), t: 'Reabierto' }); persistir(); pintar(); return; }
    if (a === 'borrar') {
      if (b.getAttribute('data-ok') !== '1') { b.setAttribute('data-ok', '1'); b.textContent = '¿Seguro? Toca otra vez para borrar'; return; }
      clientes = clientes.filter(function (x) { return x.id !== id; }); persistir(); abierto = null; panel = null; pintar(); return;
    }
    if (a === 'cerrarPanel') { panel = null; pintar(); }
  }

  function copiar(t, b) {
    var ok = function () { var o = b.textContent; b.textContent = 'Copiado'; setTimeout(function () { b.textContent = o; }, 1600); };
    if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(t).then(ok, function () { viejo(); });
    else viejo();
    function viejo() { var ta = b.closest('[data-id]').querySelector('textarea[name=texto]'); ta.select(); try { document.execCommand('copy'); ok(); } catch (e) {} }
  }

  // ---------- Pintar ----------
  function grupos() {
    var g = { hoy: [], proximos: [], todos: [], cerrados: [] };
    clientes.forEach(function (c) {
      var activo = c.paso > 0, enCurso = ABIERTOS.indexOf(c.estado) >= 0;
      if (activo && dias(c.fecha) <= 0) g.hoy.push(c);
      else if (activo && enCurso) g.proximos.push(c);
      else g.cerrados.push(c);
      g.todos.push(c);
    });
    var porFecha = function (a, b) { return a.fecha < b.fecha ? -1 : a.fecha > b.fecha ? 1 : 0; };
    g.hoy.sort(porFecha); g.proximos.sort(porFecha);
    return g;
  }

  function pintar() {
    var g = grupos();
    var abiertos = clientes.filter(function (c) { return ABIERTOS.indexOf(c.estado) >= 0; }).length;
    var vencidos = g.hoy.filter(function (c) { return dias(c.fecha) < 0; }).length;
    var ganados = clientes.filter(function (c) { return c.estado === 'ganado'; }).length;
    $('kAbiertos').textContent = abiertos;
    $('kHoy').textContent = g.hoy.length;
    $('kVencidos').textContent = vencidos;
    $('kVencidos').className = vencidos ? 's-bad' : '';
    $('kGanados').textContent = ganados;

    Array.prototype.forEach.call(document.querySelectorAll('#segTabs [data-vista]'), function (b) {
      var v = b.getAttribute('data-vista'), n = g[v].length;
      b.setAttribute('aria-selected', v === vista ? 'true' : 'false');
      b.querySelector('span').textContent = n;
    });

    var lista = g[vista], html = '';
    if (!clientes.length) {
      html = '<div class="seg__vacio"><p><strong>Todavía no tienes clientes registrados.</strong></p><p>Empieza por las personas que te escribieron esta semana y no han comprado. Con 3 o 4 ya ves cómo funciona.</p></div>';
    } else if (!lista.length) {
      html = '<div class="seg__vacio"><p>' + ({
        hoy: '<strong>Hoy no te toca escribirle a nadie.</strong> Revisa "Próximos" para ver qué viene.',
        proximos: 'No hay seguimientos programados.',
        cerrados: 'Aún no has cerrado ningún seguimiento.',
        todos: ''
      })[vista] + '</p></div>';
    } else {
      html = lista.map(tarjeta).join('');
    }
    $('segLista').innerHTML = html;

    var hayEj = clientes.some(function (c) { return c.ej; });
    $('btnEjemplo').hidden = clientes.length > 0;
    $('btnBorrarEj').hidden = !hayEj;
    $('segExport').hidden = clientes.length === 0;

    var cta = $('segCta');
    cta.hidden = !(vencidos >= 5 || abiertos >= 25);
    if (!cta.hidden) {
      $('segCtaTxt').textContent = vencidos >= 5
        ? 'Tienes ' + vencidos + ' seguimientos vencidos. Cuando se acumulan así, el problema ya no son los mensajes: es que el seguimiento depende de que tú tengas tiempo.'
        : 'Llevas ' + abiertos + ' clientes en seguimiento al mismo tiempo. A este volumen, una herramienta en el navegador se queda corta: necesitas un sistema que te avise, responda y registre por ti.';
    }
  }

  function tarjeta(c) {
    var activo = c.paso > 0, abiertoYa = abierto === c.id;
    var n = activo ? dias(c.fecha) : 0;
    var cls = !activo ? '' : n < 0 ? ' seg__card--vencido' : n === 0 ? ' seg__card--hoy' : '';
    var h = '<article class="seg__card' + cls + '" data-id="' + esc(c.id) + '">';
    h += '<button type="button" class="seg__head" data-a="abrir" aria-expanded="' + abiertoYa + '">';
    h += '<span class="seg__quien"><strong>' + esc(c.nombre) + '</strong>' + (c.ej ? ' <em class="seg__ej">ejemplo</em>' : '') +
      '<small>' + esc([c.necesita, c.canal, c.resp ? 'Resp.: ' + c.resp : ''].filter(Boolean).join(' · ')) + '</small></span>';
    h += '<span class="seg__meta"><span class="seg__estado seg__estado--' + c.estado + '">' + ESTADOS[c.estado] + '</span>';
    if (activo) h += '<span class="seg__cuando' + (n < 0 ? ' s-bad' : '') + '">' + cuando(c.fecha) + '</span>';
    h += '</span></button>';
    if (activo) h += '<p class="seg__toca">Toca: <b>Mensaje ' + c.paso + '</b> · ' + MSG[c.paso].t + '</p>';
    else h += '<p class="seg__toca">' + (c.estado === 'ganado' ? 'Venta cerrada. Seguimiento terminado.' : 'Sin seguimientos pendientes' + (c.motivo ? ' · Motivo: ' + esc(c.motivo) : '') + '.') + '</p>';

    if (abiertoYa) {
      h += '<div class="seg__body">';
      if (activo && !panel) {
        h += '<label class="seg__msglbl">Mensaje listo para enviar<small>Cambia lo que quede entre [corchetes] antes de enviarlo.</small>' +
          '<textarea name="texto" rows="7">' + esc(texto(c.paso, c)) + '</textarea></label>';
        h += '<div class="seg__acciones">';
        if (telWa(c.tel)) h += '<button type="button" class="btn btn--small" data-a="wa">Abrir en WhatsApp</button>';
        h += '<button type="button" class="btn btn--small ' + (telWa(c.tel) ? 'btn--ghost' : '') + '" data-a="copiar">Copiar mensaje</button>';
        h += '</div><div class="seg__acciones seg__acciones--sec">';
        h += '<button type="button" class="seg__btn seg__btn--ok" data-a="enviado">Ya lo envié</button>';
        h += '<button type="button" class="seg__btn" data-a="respondio">Respondió</button>';
        h += '<button type="button" class="seg__btn" data-a="editar">Editar</button>';
        h += '<button type="button" class="seg__btn" data-a="historial">Historial</button>';
        h += '</div>';
      } else if (!activo && !panel) {
        h += '<div class="seg__acciones seg__acciones--sec"><button type="button" class="seg__btn" data-a="reabrir">Volver a hacer seguimiento</button>' +
          '<button type="button" class="seg__btn" data-a="editar">Editar</button><button type="button" class="seg__btn" data-a="historial">Historial</button></div>';
      }
      if (panel === 'respondio') {
        var opts = ['propuesta', 'piensa', 'cita', 'sigue', 'ganado', 'perdido'];
        h += '<div class="seg__panel"><p class="seg__ptit">¿Qué te respondió?</p>' +
          '<label>Ahora está en<select name="rmomento">' + opts.map(function (k) { return '<option value="' + k + '">' + INICIO[k].l + '</option>'; }).join('') + '</select></label>' +
          '<label>Próximo seguimiento<input type="date" name="rfecha" value="' + sumar(hoy(), INICIO.propuesta.d) + '"></label>' +
          '<label class="seg__motivo" hidden>Motivo<select name="rmotivo">' + MOTIVOS.map(function (m) { return '<option>' + m + '</option>'; }).join('') + '</select>' +
          '<small>Le volveremos a sugerir un mensaje de reactivación en 90 días.</small></label>' +
          '<div class="seg__acciones"><button type="button" class="btn btn--small" data-a="guardarResp">Guardar</button><button type="button" class="seg__btn" data-a="cerrarPanel">Cancelar</button></div></div>';
      }
      if (panel === 'editar') {
        h += '<div class="seg__panel seg__grid">' +
          '<label>Nombre<input type="text" name="enombre" maxlength="80" value="' + esc(c.nombre) + '"></label>' +
          '<label>WhatsApp<input type="tel" name="etel" maxlength="30" value="' + esc(c.tel) + '"></label>' +
          '<label>Canal<select name="ecanal">' + CANALES.map(function (k) { return '<option' + (k === c.canal ? ' selected' : '') + '>' + k + '</option>'; }).join('') + '</select></label>' +
          '<label>Qué necesita<input type="text" name="enecesita" maxlength="120" value="' + esc(c.necesita) + '"></label>' +
          '<label>Responsable<input type="text" name="eresp" maxlength="60" value="' + esc(c.resp) + '"></label>' +
          (c.paso ? '<label>Próximo seguimiento<input type="date" name="efecha" value="' + esc(c.fecha) + '"></label>' : '') +
          '<label class="seg__full">Notas<textarea name="enotas" rows="3" maxlength="1000">' + esc(c.notas) + '</textarea></label>' +
          '<div class="seg__acciones seg__full"><button type="button" class="btn btn--small" data-a="guardarEd">Guardar cambios</button><button type="button" class="seg__btn" data-a="cerrarPanel">Cancelar</button>' +
          '<button type="button" class="seg__btn seg__btn--borrar" data-a="borrar">Borrar cliente</button></div></div>';
      }
      if (panel === 'historial') {
        h += '<div class="seg__panel"><p class="seg__ptit">Historial</p><ol class="seg__hist">' +
          c.hist.slice().reverse().map(function (x) { return '<li><span>' + corta(x.f) + '</span>' + esc(x.t) + '</li>'; }).join('') +
          '</ol>' + (c.notas ? '<p class="seg__notas">' + esc(c.notas) + '</p>' : '') +
          '<div class="seg__acciones"><button type="button" class="seg__btn" data-a="cerrarPanel">Volver</button></div></div>';
      }
      h += '</div>';
    }
    return h + '</article>';
  }

  // ---------- Ejemplo ----------
  function cargarEjemplo() {
    var base = [
      { nombre: 'Andrea Gómez', tel: '', canal: 'Instagram', necesita: 'limpieza facial', k: 'propuesta', f: -1 },
      { nombre: 'Carlos Ruiz', tel: '', canal: 'WhatsApp', necesita: 'la asesoría contable', k: 'silencio', f: -5 },
      { nombre: 'Marta Peña', tel: '', canal: 'WhatsApp', necesita: 'el paquete de 4 sesiones', k: 'piensa', f: 0 },
      { nombre: 'Luis Herrera', tel: '', canal: 'Correo', necesita: 'el diseño del local', k: 'cita', f: 2 }
    ];
    base.forEach(function (b) {
      var c = { id: uid(), ej: true, nombre: b.nombre, tel: b.tel, canal: b.canal, necesita: b.necesita, resp: '', creado: sumar(hoy(), Math.min(b.f, 0)), ultimo: 0, ultimoFecha: '', motivo: '', notas: '', hist: [{ f: hoy(), t: 'Ejemplo' }] };
      aplicar(c, INICIO[b.k], hoy());
      c.fecha = sumar(hoy(), b.k === 'silencio' ? -2 : b.f);
      clientes.push(c);
    });
    persistir(); vista = 'hoy'; abierto = null; pintar();
  }

  // ---------- Copia de seguridad ----------
  function bajar(blob, nombre) {
    var a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = nombre;
    document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }
  function descargarCopia() {
    bajar(new Blob([JSON.stringify({ app: 'seguimiento-salamandra', v: 1, fecha: hoy(), cfg: cfg, clientes: clientes })], { type: 'application/json' }), 'seguimiento-clientes-copia-' + hoy() + '.json');
  }
  function restaurarCopia(ev) {
    var file = ev.target.files && ev.target.files[0]; if (!file) return;
    var r = new FileReader();
    r.onload = function () {
      try {
        var d = JSON.parse(r.result);
        if (!d || d.app !== 'seguimiento-salamandra' || !Array.isArray(d.clientes)) throw 0;
        var ids = {}; clientes.forEach(function (c) { ids[c.id] = 1; });
        var nuevos = d.clientes.filter(function (c) { return c && c.id && !ids[c.id] && typeof c.nombre === 'string'; });
        clientes = clientes.concat(nuevos); persistir();
        if (d.cfg && d.cfg.resena && !cfg.resena) { cfg.resena = d.cfg.resena; guardar(K_CFG, cfg); $('cfgResena').value = cfg.resena; }
        aviso('Copia restaurada: ' + nuevos.length + ' clientes agregados.');
        vista = 'todos'; pintar();
      } catch (e) { aviso('Ese archivo no es una copia de esta herramienta.'); }
      ev.target.value = '';
    };
    r.readAsText(file);
  }

  // ---------- Excel (.xlsx) generado en el navegador, sin librerías ----------
  var CRC = (function () { var t = [], c, n, k; for (n = 0; n < 256; n++) { c = n; for (k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  function crc32(b) { var c = 0xFFFFFFFF; for (var i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }
  function zip(files) {
    var enc = new TextEncoder(), partes = [], central = [], off = 0;
    function u16(v) { return [v & 255, (v >>> 8) & 255]; }
    function u32(v) { return [v & 255, (v >>> 8) & 255, (v >>> 16) & 255, (v >>> 24) & 255]; }
    files.forEach(function (f) {
      var nom = enc.encode(f.n), dat = enc.encode(f.d), crc = crc32(dat);
      var loc = [].concat(u32(0x04034b50), u16(20), u16(0x0800), u16(0), u16(0), u16(0x21), u32(crc), u32(dat.length), u32(dat.length), u16(nom.length), u16(0));
      partes.push(new Uint8Array(loc), nom, dat);
      central.push(new Uint8Array([].concat(u32(0x02014b50), u16(20), u16(20), u16(0x0800), u16(0), u16(0), u16(0x21), u32(crc), u32(dat.length), u32(dat.length), u16(nom.length), u16(0), u16(0), u16(0), u16(0), u32(0), u32(off))), nom);
      off += loc.length + nom.length + dat.length;
    });
    var tam = central.reduce(function (s, p) { return s + p.length; }, 0);
    var fin = new Uint8Array([].concat(u32(0x06054b50), u16(0), u16(0), u16(files.length), u16(files.length), u32(tam), u32(off), u16(0)));
    return new Blob(partes.concat(central, [fin]), { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  }
  function xml(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, ''); }
  function col(i) { var s = ''; i++; while (i) { var m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = (i - m - 1) / 26; } return s; }
  function hoja(filas, anchos) {
    var x = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>';
    anchos.forEach(function (w, i) { x += '<col min="' + (i + 1) + '" max="' + (i + 1) + '" width="' + w + '" customWidth="1"/>'; });
    x += '</cols><sheetData>';
    filas.forEach(function (f, r) {
      x += '<row r="' + (r + 1) + '">';
      f.forEach(function (v, i) { x += '<c r="' + col(i) + (r + 1) + '" t="inlineStr"' + (r === 0 ? ' s="1"' : ' s="2"') + '><is><t xml:space="preserve">' + xml(v) + '</t></is></c>'; });
      x += '</row>';
    });
    return x + '</sheetData><autoFilter ref="A1:' + col(filas[0].length - 1) + filas.length + '"/></worksheet>';
  }
  function descargarExcel() {
    var filas = [['Nombre', 'WhatsApp', 'Canal', 'Qué necesita', 'Responsable', 'Estado', 'Último mensaje enviado', 'Fecha del último mensaje', 'Próximo mensaje', 'Fecha del próximo seguimiento', 'Motivo (si se perdió)', 'Notas', 'Registrado']];
    clientes.forEach(function (c) {
      filas.push([c.nombre, c.tel, c.canal, c.necesita, c.resp, ESTADOS[c.estado], c.ultimo ? 'Mensaje ' + c.ultimo + ' · ' + MSG[c.ultimo].t : '', dmy(c.ultimoFecha),
        c.paso ? 'Mensaje ' + c.paso + ' · ' + MSG[c.paso].t : '', dmy(c.fecha), c.motivo, c.notas, dmy(c.creado)]);
    });
    var msgs = [['Mensaje', 'Cuándo se usa', 'Texto']];
    var cuandoM = { 1: 'Día 0: primera respuesta', 2: 'Después de enviar precio o propuesta', 3: 'Día 3 sin respuesta', 4: 'Cuando dice "lo pienso"', 5: 'Después de una cita o llamada', 6: 'Día 10 sin respuesta', 7: '60 a 90 días después', 8: 'Después de la venta' };
    for (var m = 1; m <= 8; m++) msgs.push(['Mensaje ' + m + ' · ' + MSG[m].t, cuandoM[m], MSG[m].x]);
    var estilos = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Arial"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Arial"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF0C142B"/></patternFill></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="3"><xf/><xf fontId="1" fillId="2" applyFont="1" applyFill="1"><alignment vertical="center" wrapText="1"/></xf><xf applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>';
    var blob = zip([
      { n: '[Content_Types].xml', d: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/worksheets/sheet2.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>' },
      { n: '_rels/.rels', d: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>' },
      { n: 'xl/workbook.xml', d: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Clientes" sheetId="1" r:id="rId1"/><sheet name="Mensajes" sheetId="2" r:id="rId2"/></sheets><definedNames><definedName name="_xlnm._FilterDatabase" localSheetId="0" hidden="1">Clientes!$A$1:$M$' + filas.length + '</definedName></definedNames></workbook>' },
      { n: 'xl/_rels/workbook.xml.rels', d: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet2.xml"/><Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>' },
      { n: 'xl/styles.xml', d: estilos },
      { n: 'xl/worksheets/sheet1.xml', d: hoja(filas, [22, 16, 12, 28, 16, 18, 34, 14, 34, 16, 20, 36, 12]) },
      { n: 'xl/worksheets/sheet2.xml', d: hoja(msgs, [36, 30, 90]) }
    ]);
    bajar(blob, 'seguimiento-clientes-' + hoy() + '.xlsx');
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', iniciarAcceso); else iniciarAcceso();
})();
