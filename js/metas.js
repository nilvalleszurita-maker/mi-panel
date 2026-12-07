// Módulo Metas: objetivos de 2027, 2028 y a largo plazo.
//
// Cada meta tiene un tipo que decide de dónde sale su progreso:
//   pasos   → subpasos que vas marcando (si un subpaso tiene «asig», se marca
//             solo cuando esa asignatura está aprobada en Estudio).
//   numero  → un número que subes o bajas (p. ej. 100 € online).
//   peso    → apuntas tu peso; progreso de «inicioKg» a «total» kg.
//   ahorro  → lo que entra en las cuentas de los destinos Trade Republic y
//             Extras de Reparto entre «inicio» y «fin», menos lo que sale.
//   saldo   → saldo actual de la cuenta de Trade Republic (piso).
//   boxeo   → semanas del periodo con las sesiones de boxeo de GYM_BOXEO hechas.
// En todas se pueden añadir subpasos (botón «Editar»). En las de pasos mueven
// la barra; en las demás son una ayuda y la barra sale del número.
// Al llegar al 100 % la meta sale como «Logrado» y pasa a la vitrina.
//
// Datos: Store.get().metas = { lista: [meta], version }
//   meta: { id, plazo: 'a2027'|'a2028'|'largo', area, titulo, porque, tipo,
//           estrella, inicio, fin, total, unidad, paso, actual, inicioKg,
//           historial: [{ fecha, kg }], pasos: [{ id, txt, hecho, asig }],
//           sinRitmo, padre, proximo, logradoEn }
const Metas = (() => {
  const AREAS = {
    Dinero: 'var(--verde)', Estudio: 'var(--tipo-gym)', Cuerpo: 'var(--tipo-box)',
    Proyectos: 'var(--ambar)', Personal: '#c8a8ff',
  };
  const PLAZOS = { a2027: ['2027', 'este año'], a2028: ['2028', 'el siguiente'], largo: ['Largo plazo', 'después'] };
  // Ahorro de 2027: lo que el plan de Reparto mete cada mes en Trade Republic + Extras
  // (curso hasta abril, verano con algo más). Sirve para el ritmo, no para el total.
  const CURVA_AHORRO = [132, 132, 132, 132, 299, 299, 349, 349, 299, 299, 299, 299];

  let plazo = 'a2027';
  let editando = null;
  let creando = false;

  const datos = () => Store.get().metas;
  const lista = () => datos().lista;
  const r1 = n => Math.round(n * 10) / 10;
  const num = n => { const r = r1(n); const [e, d] = String(r).split('.'); return e.replace(/\B(?=(\d{3})+(?!\d))/g, '.') + (d ? ',' + d : ''); };
  const pid = () => 'p' + Store.id();
  const P = (...txts) => txts.map(t => (typeof t === 'string' ? { id: pid(), txt: t, hecho: false } : { id: pid(), hecho: false, ...t }));
  const fechaCorta = f => { const d = U.deIso(f); return `${d.getDate()} ${U.MESES[d.getMonth()].slice(0, 3)} ${d.getFullYear()}`; };
  const diasEntre = (a, b) => Math.round((U.deIso(b) - U.deIso(a)) / 864e5);

  // ---------- Metas de partida ----------
  function iniciales() {
    return [
      { id: 'ahorro-2027', plazo: 'a2027', estrella: true, area: 'Dinero', titulo: 'Ahorrar 3.500 € en 2027', porque: 'Hacer crecer mis inversiones', tipo: 'ahorro', total: 3500, unidad: '€', inicio: '2027-01-01', fin: '2027-12-31', proximo: 'Aplicar el reparto el 8 de enero' },
      { id: 'media-bcn', plazo: 'a2027', estrella: true, area: 'Cuerpo', titulo: 'Media maratón de Barcelona', porque: 'Mi primera media', tipo: 'pasos', inicio: '2026-12-07', fin: '2027-02-14', pasos: P('Inscribirme', 'Tirada larga de 16 km', 'Correrla'), proximo: 'Inscribirme esta semana' },
      { id: 'calistenia', plazo: 'a2027', estrella: true, area: 'Cuerpo', titulo: 'Calistenia: de plancha a pino', porque: 'Dominar mi cuerpo', tipo: 'pasos', inicio: '2027-01-01', fin: '2027-12-31', pasos: P('Pino contra la pared 60 s', 'Pino libre 15–30 s', 'Pike press con apoyo', 'De plancha a pino'), proximo: '2 sesiones por semana de pino contra la pared' },
      { id: 'peso-80', plazo: 'a2027', area: 'Cuerpo', titulo: 'Llegar a 80 kg', porque: 'Verme y sentirme más fuerte', tipo: 'peso', inicioKg: 73, actual: 73, total: 80, unidad: 'kg', historial: [], inicio: '2026-11-05', fin: '2028-02-29', proximo: 'Llegar a las kcal del plan toda la semana' },
      { id: 'finales-enero', plazo: 'a2027', area: 'Estudio', titulo: 'Aprobar los finales de enero', porque: 'Acabar la fase comuna sin arrastrar nada', tipo: 'pasos', inicio: '2026-09-15', fin: '2027-01-31', sinRitmo: 'Finales del 8 al 21 de enero',
        pasos: P({ txt: 'Informàtica', asig: 'informatica' }, { txt: 'Mètodes Matemàtics', asig: 'metodes-matematics' }, { txt: 'Sistemes Mecànics', asig: 'sistemes-mecanics' }, { txt: 'Mecànica de Fluids', asig: 'mecanica-fluids' }),
        proximo: 'Hacer el plan de estudio de los finales' },
      { id: 'primavera', plazo: 'a2027', area: 'Estudio', titulo: 'Aprobar el cuatrimestre de primavera', porque: 'Entrar en Mecánica', tipo: 'pasos', inicio: '2027-02-01', fin: '2027-07-15', sinRitmo: 'Empieza en febrero', pasos: [], proximo: 'Añadir las asignaturas como subpasos en febrero' },
      { id: 'c1', plazo: 'a2027', area: 'Personal', titulo: 'C1 de inglés', porque: 'La llave para Australia y las prácticas', tipo: 'pasos', inicio: '2027-02-01', fin: '2027-08-31', padre: 'australia', pasos: P('Elegir examen y fecha', 'Inscribirme', 'Preparación (feb–jun)', 'Aprobado'), proximo: 'Elegir examen y fecha de verano' },
      { id: 'cerdena', plazo: 'a2027', area: 'Personal', titulo: 'Viaje a Cerdeña con mis amigos', porque: 'Celebrar el curso', tipo: 'pasos', inicio: '2026-12-07', fin: '2027-06-30', pasos: P('Fijar fechas con el grupo', 'Reservar vuelos', 'Reservar alojamiento', '¡Viaje hecho!'), proximo: 'Fijar fechas con el grupo' },
      { id: 'boxeo-2027', plazo: 'a2027', area: 'Cuerpo', titulo: 'Boxeo 2 veces por semana', porque: 'Coger nivel para pelear', tipo: 'boxeo', unidad: 'semanas cumplidas', inicio: '2027-01-01', fin: '2027-12-31', proximo: '2 sesiones entre lunes y jueves' },
      { id: 'online-100', plazo: 'a2027', area: 'Proyectos', titulo: 'Primeros 100 € online', porque: 'Ver que puedo ganar fuera de la agencia', tipo: 'numero', actual: 0, total: 100, unidad: '€', paso: 10, inicio: '2027-01-01', fin: '2027-09-30', proximo: 'Elegir un modelo antes de marzo' },
      { id: 'sorteo-valencia', plazo: 'a2027', area: 'Cuerpo', titulo: 'Apuntarme al sorteo de la media de Valencia', porque: 'Correr la de 2028', tipo: 'pasos', inicio: '2027-01-01', fin: '2027-11-30', padre: 'media-valencia', sinRitmo: 'El sorteo abre en noviembre', pasos: P('Apuntarme al sorteo (noviembre)'), proximo: 'Atento a la apertura del sorteo' },
      { id: 'media-valencia', plazo: 'a2028', area: 'Cuerpo', titulo: 'Media maratón de Valencia', porque: 'Correr una SuperHalf', tipo: 'pasos', inicio: '2027-11-01', fin: '2028-10-31', sinRitmo: 'En octubre de 2028', pasos: P('Conseguir dorsal', 'Correrla'), proximo: 'Apuntarme al sorteo en noviembre de 2027' },
      { id: 'pelea', plazo: 'a2028', area: 'Cuerpo', titulo: 'Primera pelea de boxeo', porque: 'Ponerme a prueba', tipo: 'pasos', inicio: '2027-06-01', fin: '2028-12-31', sinRitmo: 'En 2028', pasos: P('Hablarlo con el entrenador', 'Sparring de forma regular', 'Licencia y revisión médica', 'Pelear'), proximo: 'Hablarlo con el entrenador' },
      { id: 'laser', plazo: 'a2028', area: 'Personal', titulo: 'Empezar el láser', porque: 'Para mí', tipo: 'pasos', inicio: '2028-01-01', fin: '2028-03-31', sinRitmo: 'A principios de 2028', pasos: P('Cita de valoración', 'Primera sesión'), proximo: 'Pedir cita de valoración en enero de 2028' },
      { id: 'practicas', plazo: 'a2028', area: 'Estudio', titulo: 'Prácticas en una empresa', porque: 'Experiencia real', tipo: 'pasos', inicio: '2027-10-01', fin: '2028-09-15', sinRitmo: 'Verano de 2028', pasos: P('CV y LinkedIn al día', 'Lista de empresas', 'Enviar solicitudes', 'Pasar una entrevista', 'Empezar las prácticas'), proximo: 'CV y LinkedIn al día en otoño de 2027' },
      { id: 'piso', plazo: 'largo', area: 'Dinero', titulo: 'Piso: 25.000 €', porque: 'Que el alquiler pague la hipoteca', tipo: 'saldo', total: 25000, unidad: '€', inicio: '2026-10-01', fin: '2030-10-01', sinRitmo: 'Fecha flexible', proximo: 'Cumplir el ahorro de 2027' },
      { id: 'carrera', plazo: 'largo', area: 'Estudio', titulo: 'Terminar la carrera', porque: 'Ser ingeniero', tipo: 'pasos', inicio: '2025-09-01', fin: '2030-07-31', pasos: P('Aprobar la fase comuna', 'Entrar en Mecánica (o Eléctrica)', 'Aprobar 3º', 'TFG y título'), proximo: 'Aprobar los finales de enero' },
      { id: 'australia', plazo: 'largo', area: 'Personal', titulo: 'Vivir en Australia', porque: 'Vivir algo distinto al acabar la carrera', tipo: 'pasos', inicio: '2027-01-01', fin: '2031-12-31', sinRitmo: 'Después de la carrera', pasos: P('C1 de inglés', 'Ahorrar ~5.000 AUD + vuelo', 'Pedir la visa (abre el 1 de julio)', 'Irme'), proximo: 'Sacarme el C1 en verano de 2027' },
    ].map(m => ({ pasos: [], historial: [], ...m }));
  }

  function asegurar() {
    if (!datos() || !Array.isArray(datos().lista)) {
      Store.get().metas = { lista: iniciales(), version: 1 };
      Store.guardar();
    }
  }

  // ---------- Progreso ----------
  // Cuentas de Trade Republic y Extras según los destinos de Reparto.
  function cuentasAhorro() {
    const ds = Store.get().reparto?.destinos || [];
    const es = (d, id, nombre) => d.id === id || d.nombre.trim().toLowerCase() === nombre;
    return {
      todas: ds.filter(d => d.cuenta && (es(d, 'd-tr', 'trade republic') || es(d, 'd-extras', 'extras'))).map(d => d.cuenta),
      tr: ds.filter(d => d.cuenta && es(d, 'd-tr', 'trade republic')).map(d => d.cuenta),
    };
  }

  function ahorroNeto(m) {
    const set = new Set(cuentasAhorro().todas);
    let neto = 0;
    for (const t of Store.get().finanzas.traspasos) {
      if (t.fecha < m.inicio || t.fecha > m.fin) continue;
      const entra = set.has(t.a), sale = set.has(t.de);
      if (entra && !sale) neto += t.importe;
      else if (sale && !entra) neto -= t.importe;
    }
    return Math.round(neto * 100) / 100;
  }

  function semanasBoxeo(m) {
    const cfg = typeof GYM_BOXEO !== 'undefined' ? GYM_BOXEO : { porSemana: 2 };
    let lunes = U.lunes(U.deIso(m.inicio));
    const fin = U.deIso(m.fin), hoy = new Date();
    let total = 0, hechas = 0;
    while (lunes <= fin) {
      total++;
      const domingo = new Date(lunes); domingo.setDate(domingo.getDate() + 6);
      if (lunes <= hoy) {
        let n = 0;
        for (let i = 0; i < 7; i++) { const d = new Date(lunes); d.setDate(d.getDate() + i); if (Gym.estado(U.iso(d)).boxeo) n++; }
        if (n >= cfg.porSemana) hechas++;
      }
      lunes = new Date(lunes); lunes.setDate(lunes.getDate() + 7);
    }
    return { hechas, total };
  }

  function aprobada(asigId) {
    if (typeof EstudioDatos === 'undefined' || !EstudioDatos.asignatura(asigId)) return false;
    const c = EstudioDatos.calculo(asigId);
    if (c.reev && c.reev.final !== null) return c.reev.final >= 5;
    return c.pendiente === 0 && c.totalPesos > 0 && c.asegurado >= 5;
  }
  const pasoHecho = p => p.hecho || (p.asig ? aprobada(p.asig) : false);

  // { actual, total, p (0–1), valor (texto) }
  function medir(m) {
    const pasos = m.pasos || [];
    if (m.tipo === 'pasos') {
      const h = pasos.filter(pasoHecho).length;
      return { actual: h, total: pasos.length, p: pasos.length ? h / pasos.length : 0, valor: `${h} de ${pasos.length} pasos` };
    }
    if (m.tipo === 'peso') {
      const p = Math.max(0, Math.min(1, (m.actual - m.inicioKg) / (m.total - m.inicioKg)));
      return { actual: m.actual, total: m.total, p, valor: `${num(m.actual)} kg de ${num(m.total)} kg` };
    }
    if (m.tipo === 'boxeo') {
      const s = semanasBoxeo(m);
      return { actual: s.hechas, total: s.total, p: s.total ? s.hechas / s.total : 0, valor: `${s.hechas} de ${s.total} semanas cumplidas` };
    }
    let actual = m.actual || 0;
    if (m.tipo === 'ahorro') actual = ahorroNeto(m);
    if (m.tipo === 'saldo') { const s = Finanzas.saldos(); actual = cuentasAhorro().tr.reduce((x, id) => x + (s[id] || 0), 0); }
    const total = m.total || 1;
    return { actual, total, p: Math.max(0, Math.min(1, actual / total)), valor: m.unidad === '€' ? `${num(actual)} € de ${num(total)} €` : `${num(actual)} de ${num(total)}${m.unidad ? ' ' + m.unidad : ''}` };
  }

  // Fracción de tiempo esperada: lineal, o según la curva del plan para el ahorro.
  function esperado(m) {
    const hoy = U.iso();
    if (hoy <= m.inicio) return 0;
    if (hoy >= m.fin) return 1;
    if (m.tipo === 'ahorro') {
      const d = U.deIso(hoy), i = d.getMonth();
      const total = CURVA_AHORRO.reduce((s, x) => s + x, 0);
      const antes = CURVA_AHORRO.slice(0, i).reduce((s, x) => s + x, 0);
      const diasMes = new Date(d.getFullYear(), i + 1, 0).getDate();
      return (antes + CURVA_AHORRO[i] * d.getDate() / diasMes) / total;
    }
    return diasEntre(m.inicio, hoy) / diasEntre(m.inicio, m.fin);
  }

  function ritmo(m, med) {
    if (med.p >= 1) return { txt: 'Logrado ✓', clase: 'logrado' };
    if (m.sinRitmo) return { txt: m.sinRitmo, clase: 'neutro' };
    if (U.iso() < m.inicio) return { txt: `Empieza el ${fechaCorta(m.inicio)}`, clase: 'neutro' };
    const dif = (med.p - esperado(m)) * 100;
    if (dif >= 5) return { txt: 'Vas adelantado', clase: 'bien' };
    if (dif < -8) return { txt: 'Vas por detrás', clase: 'mal' };
    return { txt: 'En ritmo', clase: 'normal' };
  }

  // Guarda la fecha en que se logra (y la quita si deja de estarlo).
  function anotarLogros(medidas) {
    let cambio = false;
    for (const m of lista()) {
      const ok = medidas.get(m.id).p >= 1;
      if (ok && !m.logradoEn) { m.logradoEn = U.iso(); cambio = true; }
      if (!ok && m.logradoEn) { m.logradoEn = null; cambio = true; }
    }
    if (cambio) Store.guardar();
  }

  // ---------- Pintado ----------
  let esperandoEstudio = false;
  function render(el) {
    asegurar();
    if (typeof EstudioDatos !== 'undefined' && !EstudioDatos.estaSincronizado() && !esperandoEstudio) {
      esperandoEstudio = true;
      EstudioDatos.asegurar().then(() => { if (location.hash === '#metas' && el.isConnected) render(el); });
    }
    const medidas = new Map(lista().map(m => [m.id, medir(m)]));
    anotarLogros(medidas);
    const logradas = lista().filter(m => m.logradoEn);
    const visibles = lista().filter(m => m.plazo === plazo);

    el.innerHTML = `
      <header class="hoy-cab">
        <div class="hoy-saludo">
          <span class="hoy-fecha">Metas · ${logradas.length} de ${lista().length} logradas</span>
          <h1>A dónde voy</h1>
        </div>
      </header>
      <div class="segmentado tres metas-plazos" role="tablist" aria-label="Plazo">
        ${Object.entries(PLAZOS).map(([k, [t, sub]]) => `
          <button role="tab" class="${plazo === k ? 'activo' : ''}" aria-selected="${plazo === k}" data-acc="plazo" data-v="${k}">
            ${t} · ${lista().filter(m => m.plazo === k).length}<span class="peq muted">${sub}</span>
          </button>`).join('')}
      </div>
      <div class="metas-lista">
        ${visibles.map(m => tarjeta(m, medidas.get(m.id))).join('') || '<p class="muted centro">No hay metas en este plazo.</p>'}
      </div>
      ${creando ? formulario() : '<button class="btn btn-sec ancho" data-acc="nueva">+ Nueva meta</button>'}
      <section class="bloque metas-vitrina">
        <h2>Vitrina de logros</h2>
        ${logradas.length ? logradas.sort((a, b) => b.logradoEn.localeCompare(a.logradoEn)).map(m => `
          <div class="meta-logro">
            <span class="meta-trofeo" style="--c:${AREAS[m.area] || 'var(--acento)'}" aria-hidden="true">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M8 21h8"></path><path d="M12 17v4"></path><path d="M7 4h10v5a5 5 0 0 1-10 0z"></path><path d="M17 5h3v2a3 3 0 0 1-3 3"></path><path d="M7 5H4v2a3 3 0 0 0 3 3"></path></svg>
            </span>
            <span class="crece"><strong>${U.esc(m.titulo)}</strong><span class="muted peq">Logrado el ${fechaCorta(m.logradoEn)} · «${U.esc(m.porque)}»</span></span>
          </div>`).join('') : '<p class="muted peq">Cuando cumplas una meta saldrá aquí como lograda.</p>'}
      </section>`;
  }

  function tarjeta(m, med) {
    const c = AREAS[m.area] || 'var(--acento)';
    const rt = ritmo(m, med);
    const ed = editando === m.id;
    const restan = diasEntre(U.iso(), m.fin);
    const quedan = med.p >= 1 ? 'conseguida' : restan < 0 ? 'fecha pasada' : restan > 400 ? `quedan ${num(restan / 365)} años` : restan > 60 ? `quedan ${Math.round(restan / 30)} meses` : `quedan ${restan} días`;
    const padre = m.padre && lista().find(x => x.id === m.padre);
    const hijos = lista().filter(x => x.padre === m.id);
    const pasos = m.pasos || [];
    const fuente = {
      ahorro: 'Lo que metes en Trade Republic y Extras, menos lo que sacas',
      saldo: 'Saldo de Trade Republic en Finanzas',
      boxeo: 'Se rellena sola desde Entreno',
      peso: 'Apunta tu peso cuando te peses',
      numero: 'Lo apuntas tú',
      pasos: pasos.some(p => p.asig) ? 'Se marcan solos al aprobar en Estudio' : 'Vas marcando los pasos',
    }[m.tipo] || '';
    const a = `data-id="${m.id}"`;

    return `
      <article class="meta ${med.p >= 1 ? 'lograda' : ''}" style="--c:${c}">
        <div class="meta-cab">
          <span class="meta-area">${U.esc(m.area)}${m.estrella ? ' ★' : ''}</span>
          <span class="meta-ritmo ${rt.clase}">${U.esc(rt.txt)}</span>
          <button class="btn btn-sec btn-mini" data-acc="editar" ${a} aria-pressed="${ed}">${ed ? 'Listo' : 'Editar'}</button>
        </div>
        ${ed ? `<input class="meta-input meta-titulo-input" data-g="titulo" ${a} value="${U.esc(m.titulo)}" aria-label="Título de la meta">`
          : `<h3 class="meta-titulo">${U.esc(m.titulo)}</h3>`}
        <p class="meta-porque muted">«${U.esc(m.porque)}»</p>
        <div class="fila-entre peq"><strong>${med.valor}</strong><span class="muted">${quedan} · ${fechaCorta(m.fin)}</span></div>
        <div class="barra meta-barra"><div style="width:${Math.round(med.p * 100)}%;background:${c}"></div></div>
        <div class="fila-entre peq muted"><span>${fuente}</span><span>${Math.round(med.p * 100)} %</span></div>

        ${m.tipo === 'numero' ? `
          <div class="meta-botones">
            <button class="btn btn-sec" data-acc="menos" ${a}>− ${num(m.paso || 1)} ${U.esc(m.unidad || '')}</button>
            <button class="btn btn-sec" data-acc="mas" ${a}>+ ${num(m.paso || 1)} ${U.esc(m.unidad || '')}</button>
          </div>` : ''}

        ${m.tipo === 'peso' ? `
          <form class="meta-peso" data-form="peso" ${a}>
            <label class="peq muted">Peso de hoy
              <input name="kg" inputmode="decimal" autocomplete="off" placeholder="${String(m.actual).replace('.', ',')}" aria-label="Peso de hoy en kg">
            </label>
            <button class="btn btn-mini" type="submit">Guardar</button>
            <span class="peq muted">${m.historial?.length ? `Último: ${num(m.historial[m.historial.length - 1].kg)} kg el ${fechaCorta(m.historial[m.historial.length - 1].fecha)}` : `Empezaste en ${num(m.inicioKg)} kg`}</span>
          </form>` : ''}

        ${pasos.length && !ed ? `
          <div class="meta-pasos">
            ${m.tipo === 'pasos' ? '' : `<span class="peq muted">Subpasos · ${pasos.filter(pasoHecho).length} de ${pasos.length}</span>`}
            ${pasos.map(p => {
              const auto = p.asig && aprobada(p.asig);
              const h = pasoHecho(p);
              return `
                <label class="meta-paso ${h ? 'hecho' : ''}">
                  <input type="checkbox" data-g="paso" ${a} data-paso="${p.id}" ${h ? 'checked' : ''} ${auto ? 'disabled' : ''}>
                  <span>${U.esc(p.txt)}${auto ? ' <span class="muted peq">· aprobada en Estudio</span>' : ''}</span>
                </label>`;
            }).join('')}
          </div>` : ''}

        ${ed ? `
          <div class="meta-editor">
            <span class="peq"><strong>Subpasos</strong></span>
            ${pasos.map(p => `
              <div class="meta-editor-fila">
                <input class="meta-input" data-g="paso-txt" ${a} data-paso="${p.id}" value="${U.esc(p.txt)}" aria-label="Texto del subpaso">
                <button class="icon-btn peq" data-acc="borrar-paso" ${a} data-paso="${p.id}" aria-label="Quitar ${U.esc(p.txt)}">×</button>
              </div>`).join('')}
            <form class="meta-editor-fila" data-form="paso" ${a}>
              <input class="meta-input" name="txt" placeholder="Nuevo subpaso…" autocomplete="off" aria-label="Nuevo subpaso">
              <button class="btn btn-mini" type="submit">Añadir</button>
            </form>
            <span class="peq muted">${m.tipo === 'pasos' ? 'El progreso de esta meta sale de sus subpasos.' : 'La barra sigue saliendo del número; los subpasos te ayudan a llegar.'}</span>
            <label class="peq muted">Próximo paso
              <input class="meta-input" data-g="proximo" ${a} value="${U.esc(m.proximo || '')}" autocomplete="off">
            </label>
            <label class="peq muted">Fecha límite
              <input class="meta-input" type="date" data-g="fin" ${a} value="${m.fin}">
            </label>
            <button class="enlace peligro" data-acc="borrar-meta" ${a}>Borrar esta meta</button>
          </div>` : ''}

        ${padre || hijos.length ? `
          <div class="meta-cadena peq"><span class="muted">${padre ? 'Forma parte de' : 'Le ayuda'}</span>
            ${padre ? U.esc(padre.titulo) : hijos.map(h => U.esc(h.titulo)).join(' · ')}</div>` : ''}

        <div class="meta-proximo peq"><span class="muted">Próximo paso:</span> ${med.p >= 1 ? 'Conseguida 🎉' : U.esc(m.proximo || '—')}</div>
      </article>`;
  }

  function formulario() {
    return `
      <form class="bloque meta-form" data-form="nueva">
        <h3>Nueva meta · ${PLAZOS[plazo][0]}</h3>
        <label>Qué quieres conseguir<input name="titulo" required maxlength="60" autocomplete="off" placeholder="Ej.: Leer 12 libros"></label>
        <label>Por qué lo quieres<input name="porque" maxlength="80" autocomplete="off" placeholder="Una frase para cuando cueste"></label>
        <label>Área
          <select name="area">${Object.keys(AREAS).map(k => `<option>${k}</option>`).join('')}</select>
        </label>
        <label>Cómo se mide
          <select name="tipo">
            <option value="pasos">Pasos que vas marcando</option>
            <option value="numero">Un número (p. ej. 12 libros, 500 €)</option>
          </select>
        </label>
        <div class="dos-col">
          <label>Objetivo (si es número)<input name="total" inputmode="decimal" placeholder="12"></label>
          <label>Unidad<input name="unidad" maxlength="12" placeholder="libros"></label>
        </div>
        <label>Fecha límite<input name="fin" type="date" required value="${plazo === 'a2027' ? '2027-12-31' : plazo === 'a2028' ? '2028-12-31' : '2031-12-31'}"></label>
        <div class="fila-botones">
          <button type="button" class="btn btn-sec" data-acc="cancelar">Cancelar</button>
          <button type="submit" class="btn">Crear meta</button>
        </div>
      </form>`;
  }

  // ---------- Eventos ----------
  const meta = id => lista().find(m => m.id === id);

  function alClic(e, rerender) {
    const b = e.target.closest('[data-acc]');
    if (!b) return;
    const acc = b.dataset.acc, m = b.dataset.id && meta(b.dataset.id);
    if (acc === 'plazo') { plazo = b.dataset.v; editando = null; }
    else if (acc === 'editar') editando = editando === m.id ? null : m.id;
    else if (acc === 'nueva') creando = true;
    else if (acc === 'cancelar') creando = false;
    else if (acc === 'menos' || acc === 'mas') {
      const d = (m.paso || 1) * (acc === 'mas' ? 1 : -1);
      m.actual = Math.max(0, r1((m.actual || 0) + d));
    } else if (acc === 'borrar-paso') m.pasos = m.pasos.filter(p => p.id !== b.dataset.paso);
    else if (acc === 'borrar-meta') {
      if (!confirm(`¿Borrar la meta «${m.titulo}»?`)) return;
      Store.get().metas.lista = lista().filter(x => x.id !== m.id);
      editando = null;
    } else return;
    Store.guardar();
    rerender();
  }

  // Los textos se guardan al momento sin repintar (para no cerrar el teclado).
  function alEscribir(e, rerender) {
    const t = e.target, m = t.dataset.id && meta(t.dataset.id);
    if (!m) return;
    const g = t.dataset.g;
    if (g === 'paso') {
      const p = m.pasos.find(x => x.id === t.dataset.paso);
      if (p) p.hecho = t.checked;
      Store.guardar(); rerender(); return;
    }
    if (g === 'paso-txt') { const p = m.pasos.find(x => x.id === t.dataset.paso); if (p) p.txt = t.value; }
    else if (g === 'titulo') m.titulo = t.value;
    else if (g === 'proximo') m.proximo = t.value;
    else if (g === 'fin') { if (t.value) m.fin = t.value; }
    else return;
    Store.guardar();
  }

  function alEnviar(e, rerender) {
    const f = e.target.closest('form[data-form]');
    if (!f) return;
    e.preventDefault();
    const fd = new FormData(f);
    if (f.dataset.form === 'paso') {
      const txt = String(fd.get('txt') || '').trim();
      if (!txt) return;
      meta(f.dataset.id).pasos.push({ id: pid(), txt, hecho: false });
    } else if (f.dataset.form === 'peso') {
      const kg = U.numero(fd.get('kg'));
      if (!(kg > 20 && kg < 300)) { alert('Escribe tu peso en kg, por ejemplo 74,5.'); return; }
      const m = meta(f.dataset.id);
      m.actual = kg;
      m.historial = (m.historial || []).filter(x => x.fecha !== U.iso()).concat({ fecha: U.iso(), kg });
    } else if (f.dataset.form === 'nueva') {
      const titulo = String(fd.get('titulo') || '').trim();
      if (!titulo) return;
      const tipo = fd.get('tipo') === 'numero' ? 'numero' : 'pasos';
      const total = U.numero(fd.get('total'));
      lista().push({
        id: 'm' + Store.id(), plazo, area: fd.get('area'), titulo, porque: String(fd.get('porque') || '').trim() || 'Sin motivo todavía',
        tipo, inicio: U.iso(), fin: fd.get('fin'), pasos: [], historial: [], proximo: 'Decide el primer paso',
        ...(tipo === 'numero' ? { actual: 0, total: total > 0 ? total : 10, unidad: String(fd.get('unidad') || '').trim(), paso: 1 } : {}),
      });
      creando = false;
    }
    Store.guardar();
    rerender();
  }

  return { id: 'metas', nombre: 'Metas', icono: '🎯', render, alClic, alEscribir, alEnviar };
})();
