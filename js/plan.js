// Módulo Plan de ahorro (subpestaña de Dinero): objetivos hasta junio de 2030.
//
// No guarda saldos: los lee de Finanzas (Finanzas.saldos()), así que si cambias
// un saldo en Cuentas, el plan se actualiza solo. Lo que guarda es la
// configuración (Store.get().plan) y las casillas de «transferencia hecha».
//
// Cuentas del plan (se buscan por nombre la primera vez y se recuerda su id):
//   piso       → «S&P 500»        objetivo 25.000 €, 5 % anual
//   australia  → «Remunerada 2»   objetivo 5.000 €, 1,81 % anual
//   robo       → «Robo advisor»   50 €/mes, sin objetivo
//   caprichos  → «Caprichos»      100 €/mes (si no existe, se crea en Finanzas)
// Gastos fijos: los de Finanzas → Gastos fijos de este mes (los que añadas o
// quites allí cambian el plan), pagados desde la categoría principal.
//
// Aportación mensual de cada objetivo (se recalcula con el saldo de hoy):
//   r = (1 + tasa)^(1/12) − 1 ; n = meses que quedan hasta el fin (incluido)
//   aportación = (objetivo − saldo·(1+r)^n) · r / ((1+r)^n − 1)
// A repartir este mes = aportaciones + robo + caprichos + gastos fijos.
// Bruto = neto × 435 / 398,02 (agencia).
const Plan = (() => {
  const DEFECTO = {
    inicio: '2027-01', fin: '2030-06',
    objetivos: [
      { clave: 'piso', titulo: 'Piso', nombreCuenta: 'S&P 500', objetivo: 25000, tasa: 5, etiqueta: 'Inversión' },
      { clave: 'australia', titulo: 'Australia', nombreCuenta: 'Remunerada 2', objetivo: 5000, tasa: 1.81, etiqueta: 'Remunerada' },
    ],
    fijas: [
      { clave: 'robo', titulo: 'Robo advisor', nombreCuenta: 'Robo advisor', importe: 50, nota: 'Sin objetivo fijo' },
      { clave: 'caprichos', titulo: 'Caprichos', nombreCuenta: 'Caprichos', importe: 100, nota: 'Viajes y compras', crear: true },
    ],
    cuentas: {},   // clave → id de la cuenta de Finanzas
    hechos: {},    // 'AAAA-MM' → { clave: true }
  };
  let ajustes = false;

  const fin = () => Store.get().finanzas;
  const plan = () => {
    const s = Store.get();
    if (!s.plan || !Array.isArray(s.plan.objetivos)) { s.plan = JSON.parse(JSON.stringify(DEFECTO)); Store.guardar(); }
    s.plan.cuentas = s.plan.cuentas || {};
    s.plan.hechos = s.plan.hechos || {};
    return s.plan;
  };
  const norm = t => String(t || '').trim().toLowerCase();
  const neto2bruto = n => n * 435 / 398.02;
  const r2 = n => Math.round(n * 100) / 100;
  const euros = n => U.euros(r2(n));
  const eurosRedondo = n => U.euros(Math.round(n)).replace(/,00\s/, ' ');
  const claveMes = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;

  // Id de la cuenta de un elemento del plan: el guardado, o la que se llame igual.
  function cuentaDe(x) {
    const p = plan(), cs = fin().cuentas;
    let c = cs.find(c => c.id === p.cuentas[x.clave]);
    if (!c) c = cs.find(c => norm(c.nombre) === norm(x.nombreCuenta));
    if (!c && x.crear) {
      const usados = new Set(cs.map(c => c.color));
      const color = [1, 2, 3, 4, 5, 6, 7, 8].find(n => !usados.has(n)) || null;
      c = { id: Store.id(), nombre: x.nombreCuenta, base: 0, color };
      cs.push(c);
    }
    if (c && p.cuentas[x.clave] !== c.id) { p.cuentas[x.clave] = c.id; Store.guardar(); }
    return c || null;
  }
  const colorDe = c => (c && c.color ? `var(--serie-${c.color})` : 'var(--serie-otros)');
  // Para texto: el gris de «otros» no se lee bien sobre la tarjeta.
  const colorTexto = c => (c && c.color ? `var(--serie-${c.color})` : 'var(--texto-2)');

  // Meses que quedan hasta el fin, contando el actual (o desde el inicio si aún no ha empezado).
  function mesesQuedan() {
    const p = plan(), hoy = new Date();
    const [ai, mi] = p.inicio.split('-').map(Number), [af, mf] = p.fin.split('-').map(Number);
    const desde = Math.max(hoy.getFullYear() * 12 + hoy.getMonth(), ai * 12 + mi - 1);
    return Math.max(0, af * 12 + mf - 1 - desde + 1);
  }

  function aportacion(objetivo, saldo, tasaPct, n) {
    if (n <= 0) return Math.max(0, objetivo - saldo);
    const r = Math.pow(1 + tasaPct / 100, 1 / 12) - 1;
    const f = Math.pow(1 + r, n);
    const a = r === 0 ? (objetivo - saldo) / n : (objetivo - saldo * f) * r / (f - 1);
    return Math.max(0, a);
  }

  function calcular() {
    const p = plan(), saldos = Finanzas.saldos(), n = mesesQuedan();
    const objetivos = p.objetivos.map(o => {
      const c = cuentaDe(o), saldo = c ? (saldos[c.id] || 0) : 0;
      return { ...o, cuenta: c, saldo, mensual: aportacion(o.objetivo, saldo, o.tasa, n), pct: Math.min(1, Math.max(0, saldo / o.objetivo)) };
    });
    const fijas = p.fijas.map(x => { const c = cuentaDe(x); return { ...x, cuenta: c, saldo: c ? (saldos[c.id] || 0) : 0, mensual: x.importe }; });
    const hoy = new Date();
    const gastos = Finanzas.fijosDelMes(hoy.getFullYear(), hoy.getMonth());
    const totalGastos = gastos.reduce((s, g) => s + (g.importe || 0), 0);
    const principal = fin().cuentas.find(c => c.principal);
    const neto = objetivos.reduce((s, o) => s + o.mensual, 0) + fijas.reduce((s, x) => s + x.mensual, 0) + totalGastos;
    return {
      n, objetivos, fijas, gastos, totalGastos, principal, neto, bruto: neto2bruto(neto),
      ahorrado: objetivos.reduce((s, o) => s + o.saldo, 0), meta: objetivos.reduce((s, o) => s + o.objetivo, 0),
    };
  }

  // ---------- Pintado ----------
  function render(el) {
    const p = plan(), c = calcular();
    const mes = claveMes(), hechos = p.hechos[mes] || {};
    const [af, mf] = p.fin.split('-').map(Number);
    const check = (clave, texto) => `
      <label class="plan-check"><input type="checkbox" data-g="hecho" data-clave="${clave}" ${hechos[clave] ? 'checked' : ''}>
        <span>${texto}</span></label>`;
    const [piso, ...otros] = c.objetivos;

    el.innerHTML = `
      <header class="hoy-cab">
        <div class="hoy-saludo">
          <span class="hoy-fecha">Plan hasta ${U.MESES[mf - 1]} ${af}</span>
          <h1>Mis objetivos</h1>
        </div>
      </header>

      <section class="plan-destacada">
        <div class="plan-dest-fila">
          <div><span class="plan-dest-etq">Este mes tienes que repartir</span><strong class="plan-num plan-num-xl">${eurosRedondo(c.neto)}</strong></div>
          <div class="plan-dest-der"><span class="plan-dest-etq">En bruto</span><strong class="plan-num">${eurosRedondo(c.bruto)}</strong></div>
        </div>
        <div class="plan-dest-pie">
          <span>Total ahorrado ${eurosRedondo(c.ahorrado)} de ${eurosRedondo(c.meta)}</span>
          <span>Quedan ${c.n} ${c.n === 1 ? 'mes' : 'meses'}</span>
        </div>
      </section>

      ${piso ? `
      <section class="plan-card plan-grande">
        <div class="plan-card-cab">
          <span class="punto" style="background:${colorDe(piso.cuenta)}"></span>
          <span class="crece">${U.esc(piso.titulo)} · ${U.esc(piso.cuenta?.nombre || piso.nombreCuenta)}</span>
          <span class="plan-chip">+${eurosRedondo(piso.mensual)}/mes</span>
        </div>
        <strong class="plan-num plan-num-xl">${euros(piso.saldo)}</strong>
        <div class="barra"><div style="width:${(piso.pct * 100).toFixed(1)}%;background:${colorDe(piso.cuenta)}"></div></div>
        <div class="fila-entre peq muted"><span>${(piso.pct * 100).toFixed(1).replace('.', ',')} % de ${eurosRedondo(piso.objetivo)}</span><span>${U.esc(piso.etiqueta)} · ${String(piso.tasa).replace('.', ',')} %</span></div>
        ${piso.cuenta ? '' : `<p class="peq rep-aviso">No encuentro la cuenta «${U.esc(piso.nombreCuenta)}» en Cuentas.</p>`}
        ${check(piso.clave, 'Transferencia de este mes hecha')}
      </section>` : ''}

      <div class="plan-grid">
        ${otros.map(o => `
          <section class="plan-card">
            <div class="plan-card-cab"><span class="punto" style="background:${colorDe(o.cuenta)}"></span><span class="crece">${U.esc(o.titulo)}</span></div>
            <strong class="plan-num">${euros(o.saldo)}</strong>
            <div class="barra"><div style="width:${(o.pct * 100).toFixed(1)}%;background:${colorDe(o.cuenta)}"></div></div>
            <span class="peq muted">${(o.pct * 100).toFixed(0)} % de ${eurosRedondo(o.objetivo)}</span>
            <span class="peq plan-mas" style="color:${colorTexto(o.cuenta)}">+${eurosRedondo(o.mensual)}/mes</span>
            ${o.cuenta ? '' : `<span class="peq rep-aviso">Falta la cuenta «${U.esc(o.nombreCuenta)}»</span>`}
            ${check(o.clave, 'Hecha')}
          </section>`).join('')}
        ${c.fijas.map(x => `
          <section class="plan-card">
            <div class="plan-card-cab"><span class="punto" style="background:${colorDe(x.cuenta)}"></span><span class="crece">${U.esc(x.titulo)}</span></div>
            <strong class="plan-num">${euros(x.saldo)}</strong>
            <span class="peq muted">${U.esc(x.nota)}</span>
            <span class="peq plan-mas" style="color:${colorTexto(x.cuenta)}">+${eurosRedondo(x.mensual)}/mes</span>
            ${check(x.clave, 'Hecha')}
          </section>`).join('')}
        <section class="plan-card">
          <div class="plan-card-cab"><span class="punto" style="background:${colorDe(c.principal)}"></span><span class="crece">Gastos fijos</span></div>
          <strong class="plan-num">${euros(c.totalGastos)}</strong>
          ${c.gastos.length ? c.gastos.map(g => `<span class="peq muted">${U.esc(g.nombre)} ${eurosRedondo(g.importe)}</span>`).join('') : '<span class="peq muted">Sin gastos fijos</span>'}
          <a class="peq enlace-sec" href="#finanzas">Desde ${U.esc(c.principal?.nombre || 'Dinero')} · editar</a>
        </section>
      </div>

      ${ajustes ? formAjustes(p) : '<button class="enlace centro-bloque" data-acc="ajustes">Ajustar objetivos, rentabilidades y plazo</button>'}`;
  }

  function formAjustes(p) {
    return `
      <form class="bloque plan-ajustes" data-form="ajustes">
        <h3>Ajustes del plan</h3>
        <label>Termina en<input type="month" name="fin" value="${p.fin}" required></label>
        ${p.objetivos.map(o => `
          <fieldset><legend>${U.esc(o.titulo)} · ${U.esc(o.nombreCuenta)}</legend>
            <div class="dos-col">
              <label>Objetivo (€)<input name="obj-${o.clave}" inputmode="decimal" value="${String(o.objetivo).replace('.', ',')}"></label>
              <label>Rentabilidad anual (%)<input name="tasa-${o.clave}" inputmode="decimal" value="${String(o.tasa).replace('.', ',')}"></label>
            </div>
          </fieldset>`).join('')}
        <div class="dos-col">
          ${p.fijas.map(x => `<label>${U.esc(x.titulo)} (€/mes)<input name="imp-${x.clave}" inputmode="decimal" value="${String(x.importe).replace('.', ',')}"></label>`).join('')}
        </div>
        <p class="peq muted">Los gastos fijos se cambian en Cuentas → Gastos fijos. Los saldos salen de Cuentas.</p>
        <div class="fila-botones">
          <button type="button" class="btn btn-sec" data-acc="ajustes">Cancelar</button>
          <button type="submit" class="btn">Guardar</button>
        </div>
      </form>`;
  }

  // ---------- Eventos ----------
  function alClic(e, rerender) {
    const b = e.target.closest('[data-acc]');
    if (!b) return;
    if (b.dataset.acc === 'ajustes') { ajustes = !ajustes; rerender(); }
  }

  function alEscribir(e, rerender) {
    const t = e.target;
    if (t.dataset.g !== 'hecho') return;
    const p = plan(), mes = claveMes();
    p.hechos[mes] = p.hechos[mes] || {};
    p.hechos[mes][t.dataset.clave] = t.checked;
    // Solo se guardan los dos últimos meses (las casillas se reinician cada mes).
    Object.keys(p.hechos).sort().slice(0, -2).forEach(k => delete p.hechos[k]);
    Store.guardar();
  }

  function alEnviar(e, rerender) {
    const f = e.target.closest('form[data-form="ajustes"]');
    if (!f) return;
    e.preventDefault();
    const fd = new FormData(f), p = plan();
    if (fd.get('fin')) p.fin = fd.get('fin');
    p.objetivos.forEach(o => {
      const obj = U.numero(fd.get(`obj-${o.clave}`)), tasa = U.numero(fd.get(`tasa-${o.clave}`));
      if (obj > 0) o.objetivo = obj;
      if (tasa >= 0) o.tasa = tasa;
    });
    p.fijas.forEach(x => { const v = U.numero(fd.get(`imp-${x.clave}`)); if (v >= 0) x.importe = v; });
    ajustes = false;
    Store.guardar();
    rerender();
  }

  return { id: 'plan', nombre: 'Plan de ahorro', icono: '🎯', render, alClic, alEscribir, alEnviar, calcular };
})();
