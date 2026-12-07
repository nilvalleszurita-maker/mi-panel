// Módulo Calendario: un mes con todo junto.
//   - Entrenos: el día del color de su entreno (franjas si hay varios), como en Gym.
//   - Trabajo: icono de maletín en la esquina (jornadas de Trabajo).
//   - Exámenes: icono de libro (fechas de Estudio).
//   - Cobro: «€» el día de cobro (Reparto → día de cobro, 8 por defecto).
//   - Gastos fijos: aparecen en el detalle del día en que se cobran.
// Filtros arriba para ver solo lo que interese. Tocar un día muestra su detalle.
// No guarda datos propios: lo lee todo de los otros módulos.
const Calendario = (() => {
  const hoy = new Date();
  let mes = { a: hoy.getFullYear(), m: hoy.getMonth() };
  let sel = U.iso(hoy);
  const ver = { entrenos: true, trabajo: true, examenes: true, dinero: true };

  const ICO_TRABAJO = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="7" width="18" height="13" rx="2"></rect><path d="M8 7V5h8v2"></path></svg>';
  const ICO_EXAMEN = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 19V6a2 2 0 0 1 2-2h12v15H6a2 2 0 0 0-2 2"></path><path d="M9 8h6"></path></svg>';

  const clave = (a, m) => `${a}-${String(m + 1).padStart(2, '0')}`;
  const euros = n => U.euros(Math.round(n * 100) / 100);
  const diaCobro = () => Store.get().reparto?.diaCobro || 8;

  // ---------- Datos del mes ----------
  function datosMes() {
    const k = clave(mes.a, mes.m);
    const trabajo = {};
    for (const j of Store.get().trabajo?.jornadas || []) {
      if (!j.fecha.startsWith(k)) continue;
      (trabajo[j.fecha] = trabajo[j.fecha] || []).push(j);
    }
    const examenes = {};
    if (typeof EstudioDatos !== 'undefined') {
      for (const x of EstudioDatos.examenes(`${k}-01`)) {
        if (!x.fecha.startsWith(k)) continue;
        (examenes[x.fecha] = examenes[x.fecha] || []).push(x);
      }
    }
    const fijos = {};
    if (typeof Finanzas !== 'undefined' && Finanzas.fijosDelMes) {
      const ultimo = new Date(mes.a, mes.m + 1, 0).getDate();
      for (const f of Finanzas.fijosDelMes(mes.a, mes.m)) {
        if (!f.dia) continue;
        const fecha = U.iso(new Date(mes.a, mes.m, Math.min(f.dia, ultimo)));
        (fijos[fecha] = fijos[fecha] || []).push(f);
      }
    }
    const cobro = U.iso(new Date(mes.a, mes.m, Math.min(diaCobro(), new Date(mes.a, mes.m + 1, 0).getDate())));
    return { trabajo, examenes, fijos, cobro };
  }

  const entrenosDe = fecha => (typeof Gym !== 'undefined' ? Gym.estado(fecha).tipos : []);

  // ---------- Pintado ----------
  let esperandoEstudio = false;
  function render(el) {
    // Las fechas de examen llegan con los datos de Estudio (se cargan aparte).
    if (typeof EstudioDatos !== 'undefined' && !EstudioDatos.estaSincronizado() && !esperandoEstudio) {
      esperandoEstudio = true;
      EstudioDatos.asegurar().then(() => { if (location.hash === '#calendario' && el.isConnected) render(el); });
    }
    const d = datosMes();
    const primero = new Date(mes.a, mes.m, 1);
    const huecos = (primero.getDay() + 6) % 7;
    const diasMes = new Date(mes.a, mes.m + 1, 0).getDate();
    const hoyIso = U.iso();
    if (!sel.startsWith(clave(mes.a, mes.m))) sel = hoyIso.startsWith(clave(mes.a, mes.m)) ? hoyIso : `${clave(mes.a, mes.m)}-01`;

    let diasTrab = 0, neto = 0, entrenos = 0;
    for (const lista of Object.values(d.trabajo)) { diasTrab++; lista.forEach(j => { neto += Trabajo.netoDe(j); }); }

    const celdas = [];
    for (let i = 0; i < huecos; i++) celdas.push('<span></span>');
    for (let n = 1; n <= diasMes; n++) {
      const fecha = U.iso(new Date(mes.a, mes.m, n));
      const tipos = ver.entrenos ? entrenosDe(fecha) : [];
      entrenos += entrenosDe(fecha).length;
      const trab = ver.trabajo && !!d.trabajo[fecha];
      const exam = ver.examenes && !!d.examenes[fecha];
      const cobro = ver.dinero && fecha === d.cobro;
      const fondo = tipos.length ? Gym.fondoTipos(tipos) : '';
      const partes = [
        tipos.map(id => Gym.tipoPorId(id)?.nombre.toLowerCase()).join(' y '),
        trab && 'trabajo', exam && 'examen', cobro && 'día de cobro',
      ].filter(Boolean);
      celdas.push(`
        <button class="cal-dia calg-dia ${tipos.length ? 'con' : ''} ${tipos.length > 1 ? 'varios' : ''} ${fecha === hoyIso ? 'hoy' : ''} ${fecha === sel ? 'sel' : ''}"
          ${fondo ? `style="background:${fondo}"` : ''} data-acc="dia" data-fecha="${fecha}"
          aria-label="${n} de ${U.MESES[mes.m]}${partes.length ? `: ${partes.join(', ')}` : ''}" aria-pressed="${fecha === sel}">
          <span>${n}</span>
          <span class="calg-iconos">
            ${exam ? `<span class="calg-ico calg-exam">${ICO_EXAMEN}</span>` : ''}
            ${cobro ? '<span class="calg-ico calg-cobro">€</span>' : ''}
            ${trab ? `<span class="calg-ico calg-trab">${ICO_TRABAJO}</span>` : ''}
          </span>
        </button>`);
    }

    const filtro = (k, txt) => `<button class="chip ${ver[k] ? 'on' : ''}" data-acc="filtro" data-k="${k}" aria-pressed="${ver[k]}">${txt}</button>`;
    const nExam = Object.values(d.examenes).reduce((s, l) => s + l.length, 0);

    el.innerHTML = `
      <div class="chips calg-filtros" role="group" aria-label="Qué mostrar">
        ${filtro('entrenos', 'Entrenos')}${filtro('trabajo', 'Trabajo')}${filtro('examenes', 'Exámenes')}${filtro('dinero', 'Cobros y fijos')}
      </div>
      <div class="nav-periodo">
        <button class="icon-btn" data-acc="mes-ant" aria-label="Mes anterior">‹</button>
        <h2>${U.MESES[mes.m]} ${mes.a}</h2>
        <button class="icon-btn" data-acc="mes-sig" aria-label="Mes siguiente">›</button>
      </div>
      ${mes.a === hoy.getFullYear() && mes.m === hoy.getMonth() ? '' : '<button class="enlace" data-acc="mes-hoy">Volver a este mes</button>'}
      <section class="bloque">
        <div class="cal">
          ${['L', 'M', 'X', 'J', 'V', 'S', 'D'].map(x => `<span class="cal-cab muted peq">${x}</span>`).join('')}
          ${celdas.join('')}
        </div>
        <div class="cal-leyenda muted peq">
          ${['gym', 'carrera', 'boxeo'].map(id => Gym.tipoPorId(id)).filter(Boolean).map(t => `<span><span class="marca" style="background:${t.color}"></span>${U.esc(t.nombre)}</span>`).join('')}
          <span><span class="calg-ico calg-trab">${ICO_TRABAJO}</span>Trabajo</span>
          <span><span class="calg-ico calg-exam">${ICO_EXAMEN}</span>Examen</span>
          <span><span class="calg-ico calg-cobro">€</span>Cobro</span>
        </div>
      </section>
      ${detalle(d)}
      <section class="resumen">
        <div class="tarjeta"><span class="muted">Trabajado</span><strong>${diasTrab} ${diasTrab === 1 ? 'día' : 'días'}</strong><span class="muted peq">${euros(neto)} netos</span></div>
        <div class="tarjeta"><span class="muted">Entrenos</span><strong>${entrenos}</strong><span class="muted peq">gym, carrera y boxeo</span></div>
        <div class="tarjeta"><span class="muted">Exámenes</span><strong>${nExam}</strong><span class="muted peq">este mes</span></div>
      </section>`;
  }

  function detalle(d) {
    const f = U.deIso(sel);
    const items = [];
    for (const id of entrenosDe(sel)) {
      const t = Gym.tipoPorId(id);
      items.push({ color: t.color, titulo: t.nombre, sub: 'Entreno hecho', href: '#gym' });
    }
    for (const j of d.trabajo[sel] || []) {
      const horas = j.hora_inicio && j.hora_fin ? ` · ${j.hora_inicio}–${j.hora_fin}` : '';
      items.push({ color: 'var(--cal-trabajo)', titulo: `Trabajo${j.lugar ? ` · ${U.esc(j.lugar)}` : ''}`, sub: `${horas.slice(3) || 'Jornada'} · ${euros(Trabajo.netoDe(j))} netos`, href: '#trabajo' });
    }
    for (const x of d.examenes[sel] || []) {
      items.push({ color: 'var(--cal-examen)', titulo: `Examen · ${U.esc(x.asignatura)}`, sub: `${U.esc(x.nombre)}${x.aprox ? ' (fecha aproximada)' : ''}`, href: '#estudio' });
    }
    if (sel === d.cobro) {
      const ant = new Date(mes.a, mes.m - 1, 1);
      items.push({ color: 'var(--verde)', titulo: 'Día de cobro', sub: `Lo trabajado en ${U.MESES[ant.getMonth()]} · abre Reparto`, href: '#reparto', reparto: true });
    }
    for (const x of d.fijos[sel] || []) items.push({ color: 'var(--muted)', titulo: `Gasto fijo · ${U.esc(x.nombre)}`, sub: euros(x.importe), href: '#finanzas' });

    return `
      <section class="bloque calg-detalle">
        <h3>${f.getDate()} de ${U.MESES[f.getMonth()]}${sel === U.iso() ? ' · hoy' : ''}</h3>
        ${items.length ? items.map(it => `
          <a class="calg-item" href="${it.href}" ${it.reparto ? 'data-acc="ir-reparto"' : ''}>
            <span class="calg-punto" style="background:${it.color}"></span>
            <span class="crece"><strong>${it.titulo}</strong><span class="muted peq">${it.sub}</span></span>
            <span class="muted" aria-hidden="true">›</span>
          </a>`).join('') : '<p class="muted peq">Nada apuntado este día.</p>'}
      </section>`;
  }

  // ---------- Eventos ----------
  function alClic(e, rerender) {
    const b = e.target.closest('[data-acc]');
    if (!b) return;
    const acc = b.dataset.acc;
    if (acc === 'ir-reparto') { if (typeof Reparto !== 'undefined') Reparto.irAMes(mes.a, mes.m); return; }
    if (acc === 'dia') sel = b.dataset.fecha;
    else if (acc === 'filtro') ver[b.dataset.k] = !ver[b.dataset.k];
    else if (acc === 'mes-ant' || acc === 'mes-sig') {
      const d = new Date(mes.a, mes.m + (acc === 'mes-sig' ? 1 : -1), 1);
      mes = { a: d.getFullYear(), m: d.getMonth() };
    } else if (acc === 'mes-hoy') { mes = { a: hoy.getFullYear(), m: hoy.getMonth() }; sel = U.iso(); }
    else return;
    rerender();
  }

  return { id: 'calendario', nombre: 'Calendario', icono: '📅', render, alClic };
})();
