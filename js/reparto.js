// Módulo Reparto: a dónde va el dinero que ganas trabajando.
//
// Ciclo de cobro: lo trabajado en un mes se cobra el día «diaCobro» (8) del mes
// siguiente, y con ese dinero se pagan los gastos fijos hasta el próximo cobro:
//   - los del mismo mes que se cobran el día 8 o después, y
//   - los del mes siguiente que se cobran antes del día 8 (p. ej. el gym el 1).
// Ej.: el cobro del 8 de enero (trabajo de diciembre) paga los fijos del 8 de
// enero en adelante y el gym del 1 de febrero. El gym del 1 de enero ya lo
// pagó el cobro del 8 de diciembre (trabajo de noviembre).
// Un fijo sin «día» cuenta como cobrado después del día de cobro.
//
// Orden de prioridad:
//   1. Gastos fijos del ciclo (Finanzas → Gastos fijos, con «día» y «hasta»).
//   2. Destinos «mínimos» (p. ej. Otros gastos 130 € a su cuenta): van justo
//      después de los fijos y también se cubren con ahorros si hace falta.
//   3. Si lo ganado no llega a fijos + mínimos, lo que falta sale de las cuentas
//      de respaldo (p. ej. la cuenta remunerada), en orden, y ese mes no se invierte.
//   3. Lo que sobra va a los destinos en orden: cada uno hasta su importe
//      (Extras 100 €, Robo advisor 50 €…) y el que es «el resto» se lleva lo demás.
//
// Solo cuenta el dinero de trabajar (neto de Trabajo). Cualquier otro dinero
// (regalos, etc.) solo entra si lo metes en una cuenta de respaldo.
//
// Datos (Store.get().reparto):
//   destinos: [{ id, nombre, importe, resto, minimo, cuenta }]  // cuenta = id de Finanzas
//   respaldo: [idCuenta]                                // de dónde cubrir fijos, en orden
//   respaldoAuto: false si has elegido el respaldo a mano; si no, se usan solas
//                 Dinero (la principal) y las cuentas con «remunerada» en el nombre,
//                 salvo las de Trade Republic («… TR»).
// Dinero como respaldo: cuenta lo que ya tienes en Dinero sin lo cobrado de este
// ciclo (eso ya está en lo ganado); no crea traspaso, porque los fijos salen de ahí.
//   diaCobro: 8
//   aplicados: { 'AAAA-MM' (mes de cobro): { fecha, plan, traspasos: [ids] } }
// «Aplicar el reparto» crea los traspasos en Finanzas (marcados con «reparto»)
// y guarda el plan de ese momento; «Deshacer» los borra.
const Reparto = (() => {
  const hoy = new Date();
  let mes = { a: hoy.getFullYear(), m: hoy.getMonth() };
  let prueba = null;        // importe de prueba (no se guarda)
  let configurando = false;
  let abiertoFijos = false;

  const r = () => Store.get().reparto;
  const fin = () => Store.get().finanzas;
  const r2 = n => Math.round(n * 100) / 100;
  const euros = n => U.euros(r2(n));
  const claveMes = (a = mes.a, m = mes.m) => `${a}-${String(m + 1).padStart(2, '0')}`;
  const cuenta = id => fin().cuentas.find(c => c.id === id) || null;
  const principal = () => fin().cuentas.find(c => c.principal);
  const diaCobro = () => r().diaCobro || 8;
  const mesTrabajado = () => { const d = new Date(mes.a, mes.m - 1, 1); return { a: d.getFullYear(), m: d.getMonth() }; };
  const mesSiguiente = () => { const d = new Date(mes.a, mes.m + 1, 1); return { a: d.getFullYear(), m: d.getMonth() }; };
  const fechaCobro = () => U.iso(new Date(mes.a, mes.m, Math.min(diaCobro(), new Date(mes.a, mes.m + 1, 0).getDate())));
  const corto = (a, m) => U.MESES[m].slice(0, 3);

  // ---------- Cálculo ----------
  // Lo que se cobra este mes = neto de lo trabajado el mes anterior.
  function ingresosDelMes() {
    const w = mesTrabajado();
    const t = typeof Trabajo !== 'undefined' && Trabajo.netoMes ? Trabajo.netoMes(w.a, w.m) : { neto: 0, cobrado: 0, pendiente: 0, dias: 0 };
    return { agencia: t.neto, pendiente: t.pendiente, cobrado: t.cobrado || 0, dias: t.dias, total: t.neto };
  }

  // Fijos que paga este cobro: los de este mes desde el día de cobro y los del
  // mes siguiente antes del día de cobro.
  function fijosDelCiclo(a = mes.a, m = mes.m) {
    const dc = diaCobro();
    const s2 = new Date(a, m + 1, 1), sig = { a: s2.getFullYear(), m: s2.getMonth() };
    const deEste = Finanzas.fijosDelMes(a, m).filter(x => !x.dia || x.dia >= dc)
      .map(x => ({ ...x, clave: claveMes(a, m), cuando: x.dia ? `${x.dia} ${corto(a, m)}` : U.MESES[m] }));
    const delSig = Finanzas.fijosDelMes(sig.a, sig.m).filter(x => x.dia && x.dia < dc)
      .map(x => ({ ...x, clave: claveMes(sig.a, sig.m), cuando: `${x.dia} ${corto(sig.a, sig.m)}` }));
    return [...deEste, ...delSig].map(x => {
      const pago = Finanzas.pagoFijo ? Finanzas.pagoFijo(x.id, x.clave) : null;
      return { ...x, pagado: !!pago, pagadoImporte: pago ? pago.importe : 0 };
    });
  }

  // v2: se añade «Otros gastos». v3: «Otros gastos» deja de ser prioritario (ya no
  // va antes que nada ni se cubre con ahorros): solo recibe si sobra, como Extras,
  // y es un gasto (no cuenta como ahorrado ni invertido).
  const esOtros = d => d.id === 'd-otros' || d.nombre.trim().toLowerCase() === 'otros gastos';
  function migrar() {
    const v = r().version || 1;
    if (v >= 4) return;
    // v4: la cuenta remunerada de Trade Republic sale del respaldo (también si lo
    // elegiste a mano); si luego la vuelves a marcar, se respeta.
    if (v === 3) {
      r().respaldo = r().respaldo.filter(id => { const c = cuenta(id); return !c || !esTR(normal(c.nombre)); });
      r().version = 4; Store.guardar(); return;
    }
    if (v < 2 && !r().destinos.some(d => d.minimo || esOtros(d)))
      r().destinos.unshift({ id: 'd-otros', nombre: 'Otros gastos', importe: 130, resto: false, minimo: false, gasto: true, cuenta: null });
    for (const d of r().destinos.filter(esOtros)) { d.minimo = false; d.gasto = true; }
    r().respaldo = r().respaldo.filter(id => { const c = cuenta(id); return !c || !esTR(normal(c.nombre)); });
    r().version = 4;
    Store.guardar();
  }

  // Respaldo por defecto: Dinero y las cuentas con «remunerada» en el nombre (Cuenta
  // remunerada, Remunerada 2…) menos las de Trade Republic, en el orden de Finanzas. Si lo eliges a mano en
  // «Configurar», se respeta.
  const normal = t => t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  // Las de Trade Republic («… TR», «Trade Republic») no cuentan como respaldo.
  const esTR = n => /(^|[^a-z])tr([^a-z]|$)/.test(n) || n.includes('trade republic');
  function ajustarRespaldo() {
    if (r().respaldoAuto === false) return;
    // Se recalcula entera (no se suma a la anterior), así una cuenta que deja de
    // cumplir la regla también sale.
    const nuevo = fin().cuentas
      .filter(c => c.principal || (normal(c.nombre).includes('remunerada') && !esTR(normal(c.nombre))))
      .map(c => c.id);
    if (JSON.stringify(nuevo) !== JSON.stringify(r().respaldo)) { r().respaldo = nuevo; Store.guardar(); }
  }

  // Dinero que ya tienes en la cuenta principal y puede cubrir fijos: su saldo sin
  // lo cobrado de este ciclo (ya contado como ganado) y sumando los fijos del
  // ciclo ya pagados (ya salieron de ahí).
  function disponiblePrincipal(saldos, fijos) {
    const p = principal();
    if (!p) return 0;
    const cobrado = ingresosDelMes().cobrado || 0;
    const pagados = fijos.reduce((s, x) => s + x.pagadoImporte, 0);
    return r2(Math.max(0, (saldos[p.id] || 0) - cobrado + pagados));
  }

  function calcular(ingresos) {
    const fijos = fijosDelCiclo();
    const totalFijos = r2(fijos.reduce((s, x) => s + x.importe, 0));
    const totalMinimos = r2(r().destinos.filter(d => d.minimo && !d.resto).reduce((s, d) => s + (d.importe || 0), 0));
    const necesario = r2(totalFijos + totalMinimos);
    const saldos = Finanzas.saldos();

    // 1–3. Fijos y mínimos; lo que falte, de las cuentas de respaldo.
    let falta = r2(Math.max(0, necesario - ingresos));
    const respaldo = [];
    for (const id of r().respaldo) {
      const c = cuenta(id);
      if (!c || falta <= 0) continue;
      const tiene = c.principal ? disponiblePrincipal(saldos, fijos) : Math.max(0, saldos[id] || 0);
      const saca = r2(Math.min(falta, tiene));
      if (saca > 0) { respaldo.push({ cuenta: id, nombre: c.nombre, importe: saca, saldo: tiene, principal: !!c.principal }); falta = r2(falta - saca); }
    }

    // Mínimos: con lo que quede tras los fijos (incluido lo sacado de ahorros).
    let paraMinimos = r2(Math.max(0, ingresos + r2(Math.max(0, necesario - ingresos) - falta) - totalFijos));
    const destinos = r().destinos.map(d => ({ ...d, asignado: 0 }));
    for (const d of destinos.filter(x => x.minimo && !x.resto)) {
      d.asignado = r2(Math.min(d.importe || 0, paraMinimos));
      paraMinimos = r2(paraMinimos - d.asignado);
    }

    // 4. Lo que sobra, por orden de prioridad.
    let sobra = r2(Math.max(0, ingresos - necesario));
    for (const d of destinos.filter(x => !x.resto && !x.minimo)) {
      d.asignado = r2(Math.min(d.importe || 0, sobra));
      sobra = r2(sobra - d.asignado);
    }
    const resto = destinos.filter(x => x.resto);
    resto.forEach((d, i) => {
      d.asignado = i === resto.length - 1 ? sobra : r2(sobra / resto.length);
      sobra = r2(sobra - d.asignado);
    });

    return {
      ingresos: r2(ingresos), fijos, totalFijos, totalMinimos, necesario, cubierto: r2(Math.min(ingresos, totalFijos)),
      pagadoFijos: r2(fijos.reduce((s, x) => s + x.pagadoImporte, 0)),
      respaldo, faltaSinCubrir: falta, destinos, sinDestino: sobra,
      invertido: r2(destinos.filter(d => !d.minimo && !d.gasto).reduce((s, d) => s + d.asignado, 0)),
    };
  }

  // ---------- Pintado ----------
  function render(el) {
    migrar();
    ajustarRespaldo();
    const clave = claveMes();
    const aplicado = r().aplicados[clave];
    const ing = ingresosDelMes();
    const enPrueba = prueba !== null && !aplicado;
    const plan = aplicado ? aplicado.plan : calcular(enPrueba ? prueba : ing.total);
    const esFuturo = fechaCobro() > U.iso();
    const w = mesTrabajado();
    const faltan = r2(Math.max(0, (plan.necesario ?? plan.totalFijos) - plan.ingresos));
    const faltanFijos = r2(plan.totalFijos - plan.cubierto);
    const minimos = plan.destinos.filter(d => d.minimo && !d.resto);
    // Desglose de fijos con lo pagado al momento (aunque el plan esté aplicado).
    const fijosVivos = fijosDelCiclo();
    const pagadoFijos = r2(fijosVivos.reduce((s, x) => s + (x.pagado ? x.importe : 0), 0));
    const pendienteFijos = r2(fijosVivos.reduce((s, x) => s + (x.pagado ? 0 : x.importe), 0));
    const normales = plan.destinos.filter(d => !(d.minimo && !d.resto));
    const paso = (d, n) => {
      const c = cuenta(d.cuenta);
      const objetivo = d.resto ? null : d.importe;
      const pct = objetivo ? Math.round(d.asignado / objetivo * 100) : (d.asignado > 0 ? 100 : 0);
      const lleno = objetivo ? d.asignado >= objetivo : d.asignado > 0;
      return `
        <li class="rep-paso ${lleno ? 'ok' : d.minimo ? 'parcial' : d.asignado > 0 ? 'ok' : 'vacio'}">
          <span class="rep-num">${n}</span>
          <div class="crece">
            <div class="rep-cab"><span>${U.esc(d.nombre)}</span><strong>${euros(d.asignado)}${objetivo ? ` <span class="muted">/ ${euros(objetivo)}</span>` : ''}</strong></div>
            <div class="barra"><div style="width:${pct}%;background:${d.minimo ? 'var(--acento)' : 'var(--verde)'}"></div></div>
            <span class="peq muted">${d.resto ? 'Se lleva todo lo que sobra' : d.minimo ? `Mínimo: ${euros(d.importe)} al mes, se cubre con ahorros si hace falta` : `Hasta ${euros(d.importe)} al mes`} · ${c ? `a ${U.esc(c.nombre)}` : '<span class="rep-aviso">sin cuenta asignada</span>'}</span>
          </div>
        </li>`;
    };

    el.innerHTML = `
      <header class="hoy-cab">
        <div class="hoy-saludo">
          <span class="hoy-fecha">Reparto · cobro del ${diaCobro()} de ${U.MESES[mes.m]}</span>
          <h1>A dónde va mi dinero</h1>
        </div>
      </header>
      <div class="nav-periodo">
        <button class="icon-btn" data-acc="mes-ant" aria-label="Mes anterior">‹</button>
        <h2>${U.MESES[mes.m]} ${mes.a}</h2>
        <button class="icon-btn" data-acc="mes-sig" aria-label="Mes siguiente">›</button>
      </div>

      <section class="bloque rep-ingresos">
        <span class="muted peq mayus">${enPrueba ? 'Probando con' : aplicado ? 'Repartido' : `Cobro del ${diaCobro()} de ${U.MESES[mes.m]}`}</span>
        <strong class="rep-total">${euros(plan.ingresos)}</strong>
        ${enPrueba ? `<span class="peq muted">Lo real este mes: ${euros(ing.total)}</span>` : `
          <span class="peq muted">Trabajado en ${U.MESES[w.m]}: ${euros(ing.agencia)} neto (${ing.dias} ${ing.dias === 1 ? 'día' : 'días'})</span>
          ${ing.pendiente > 0 && !aplicado ? `<span class="peq rep-aviso">${euros(ing.pendiente)} aún sin cobrar: no estarán en Dinero hasta que los cobres.</span>` : ''}`}
        ${aplicado ? '' : `
          <label class="rep-prueba peq muted">¿Y si cobrara…?
            <input id="rep-prueba" data-g="prueba" value="${prueba ?? ''}" inputmode="decimal" placeholder="${String(ing.total).replace('.', ',')}" aria-label="Probar con otro importe en euros">
            ${enPrueba ? '<button class="enlace peq" data-acc="quitar-prueba">Volver a lo real</button>' : ''}
          </label>`}
      </section>

      <ol class="rep-pasos">
        <li class="rep-paso ${faltan > 0 ? 'parcial' : 'ok'}">
          <span class="rep-num">1</span>
          <div class="crece">
            <button class="rep-cab" data-acc="ver-fijos" aria-expanded="${abiertoFijos}">
              <span>Gastos fijos</span><strong>${euros(plan.cubierto)} <span class="muted">/ ${euros(plan.totalFijos)}</span></strong>
            </button>
            <div class="barra"><div style="width:${plan.totalFijos ? Math.round(plan.cubierto / plan.totalFijos * 100) : 100}%;background:var(--acento)"></div></div>
            ${abiertoFijos ? `
              <ul class="rep-fijos peq">
                ${fijosVivos.map(f => `
                  <li class="${f.pagado ? 'pagado' : ''}">
                    <button class="fijo-check ${f.pagado ? 'on' : ''}" data-acc="pagar-fijo" data-id="${U.esc(f.id)}" data-clave="${f.clave}"
                      aria-pressed="${f.pagado}" aria-label="${f.pagado ? 'Desmarcar' : 'Marcar'} ${U.esc(f.nombre)} como pagado">${f.pagado ? '✓' : ''}</button>
                    <span class="crece">${U.esc(f.nombre)} <span class="muted">· ${U.esc(f.cuando || '')}</span></span>
                    <span>${euros(f.importe)}</span>
                  </li>`).join('')}
              </ul>
              <a class="enlace peq" href="#finanzas">Editar los gastos fijos en Finanzas</a>` : ''}
            <span class="peq rep-pendiente">${pendienteFijos > 0
              ? `Pendiente de pagar: <strong>${euros(pendienteFijos)}</strong>${pagadoFijos > 0 ? ` <span class="muted">· pagado ${euros(pagadoFijos)}</span>` : ''}`
              : fijosVivos.length ? '<span class="pos">✓ Todos los gastos fijos pagados</span>' : ''}</span>
            <span class="peq muted">${faltanFijos > 0 ? `Lo trabajado no llega: faltan ${euros(faltanFijos)}.` : `Cubiertos con lo trabajado en ${U.MESES[w.m]}.`} Hasta el próximo cobro (${diaCobro()} de ${U.MESES[mesSiguiente().m]}).</span>
          </div>
        </li>

        ${minimos.map((d, i) => paso(d, i + 2)).join('')}

        ${faltan > 0 ? `
        <li class="rep-paso respaldo ${plan.faltaSinCubrir > 0 ? 'mal' : 'ok'}">
          <span class="rep-num">${minimos.length + 2}</span>
          <div class="crece">
            <div class="rep-cab"><span>Cubrir con ahorros</span><strong>${euros(faltan - plan.faltaSinCubrir)}</strong></div>
            ${plan.respaldo.map(x => x.principal
              ? `<span class="peq">Usa <strong>${euros(x.importe)}</strong> que ya tienes en ${U.esc(x.nombre)} <span class="muted">(disponibles ${euros(x.saldo)})</span></span>`
              : `<span class="peq">Saca <strong>${euros(x.importe)}</strong> de ${U.esc(x.nombre)} <span class="muted">(tenía ${euros(x.saldo)})</span></span>`).join('')}
            ${plan.faltaSinCubrir > 0 ? `<span class="peq rep-mal">Aun así faltan ${euros(plan.faltaSinCubrir)}: no hay saldo suficiente en las cuentas de respaldo.</span>` : ''}
            ${!r().respaldo.length ? `<span class="peq muted">Elige cuentas de respaldo en «Configurar».</span>` : ''}
            <span class="peq muted">Este mes no se invierte nada.</span>
          </div>
        </li>` : ''}

        ${normales.map((d, i) => paso(d, i + minimos.length + (faltan > 0 ? 3 : 2))).join('')}
      </ol>

      ${plan.sinDestino > 0 ? `<p class="peq muted centro">${euros(plan.sinDestino)} se quedan en ${U.esc(principal()?.nombre || 'Dinero')} (no hay destino «el resto»).</p>` : ''}

      ${enPrueba ? '' : tarjetaQueda(ing, fijosVivos)}

      <section class="resumen rep-resumen">
        <div class="tarjeta"><span class="muted">${plan.totalMinimos > 0 ? 'Fijos y mínimos' : 'Gastos fijos'}</span><strong>${euros(plan.necesario ?? plan.totalFijos)}</strong></div>
        <div class="tarjeta"><span class="muted">De ahorros</span><strong class="${faltan > 0 ? 'neg' : ''}">${euros(faltan - plan.faltaSinCubrir)}</strong></div>
        <div class="tarjeta"><span class="muted">Ahorrado e invertido</span><strong class="pos">${euros(plan.invertido)}</strong></div>
      </section>

      ${aplicado ? `
        <p class="peq muted centro">Aplicado el ${U.deIso(aplicado.fecha).getDate()} de ${U.MESES[U.deIso(aplicado.fecha).getMonth()]}: los traspasos están en Finanzas.</p>
        <button class="btn btn-sec ancho" data-acc="deshacer">Deshacer el reparto de ${U.MESES[mes.m]}</button>`
      : enPrueba ? `<p class="peq muted centro">Es una prueba: para aplicar, vuelve a lo real.</p>`
      : esFuturo ? `<p class="peq muted centro">Podrás aplicar el reparto a partir del ${diaCobro()} de ${U.MESES[mes.m]}, cuando cobres.</p>`
      : `<button class="btn ancho" data-acc="aplicar" ${plan.ingresos <= 0 && faltan <= 0 ? 'disabled' : ''}>Aplicar el reparto (crear los traspasos en Finanzas)</button>`}

      ${configurando ? configuracion() : `<button class="enlace centro-bloque" data-acc="configurar">Configurar destinos y respaldo</button>`}`;
  }

  // Lo que quedaría en las cuentas de respaldo (Dinero, Cuenta remunerada, Remunerada 2)
  // después de pagar los fijos de este cobro: saldo de ahora + lo trabajado aún sin
  // cobrar − los fijos que aún no has marcado como pagados. Y qué fijos del cobro
  // siguiente se podrían pagar con eso, por orden de fecha.
  function tarjetaQueda(ing, fijos) {
    const ids = r().respaldo.filter(id => cuenta(id));
    if (!ids.length) return '';
    const saldos = Finanzas.saldos();
    const ahora = r2(ids.reduce((s, id) => s + (saldos[id] || 0), 0));
    const porCobrar = r2(ing.pendiente || 0);
    const porPagar = r2(fijos.reduce((s, x) => s + (x.pagado ? 0 : x.importe), 0));
    const queda = r2(ahora + porCobrar - porPagar);
    const nombres = ids.map(id => cuenta(id).nombre);
    const lista = nombres.length > 1 ? `${nombres.slice(0, -1).join(', ')} y ${nombres.at(-1)}` : nombres[0];

    const sig = mesSiguiente();
    const proximos = fijosDelCiclo(sig.a, sig.m).filter(x => !x.pagado)
      .map(x => ({ ...x, orden: x.clave + '-' + String(x.dia || 99).padStart(2, '0') }))
      .sort((a, b) => a.orden.localeCompare(b.orden));
    let resto = queda;
    const filas = proximos.map(x => {
      const llega = resto >= x.importe;
      if (llega) resto = r2(resto - x.importe);
      return `<li class="${llega ? 'ok' : 'no'}"><span class="rep-q-marca" aria-hidden="true">${llega ? '✓' : '✗'}</span>
        <span class="crece">${U.esc(x.nombre)} <span class="muted">· ${U.esc(x.cuando)}</span></span><span>${euros(x.importe)}</span></li>`;
    });
    const noLlegan = proximos.filter((x, i) => filas[i].startsWith('<li class="no"'));
    const faltaria = r2(noLlegan.reduce((s, x) => s + x.importe, 0) - Math.max(0, resto));
    return `
      <section class="tarjeta rep-queda">
        <span class="muted peq">Después de pagar los fijos de este cobro</span>
        <strong class="rep-queda-cifra ${queda < 0 ? 'neg' : ''}">${euros(queda)}</strong>
        <span class="peq muted">te quedarían entre ${U.esc(lista)}.</span>
        <span class="peq muted">Ahora tienes ${euros(ahora)}${porCobrar > 0 ? ` + ${euros(porCobrar)} por cobrar` : ''}${porPagar > 0 ? ` − ${euros(porPagar)} de fijos por pagar` : ''}.</span>
        ${proximos.length ? `
          <h3 class="rep-queda-tit">Con eso podrías pagar los fijos del cobro del ${diaCobro()} de ${U.MESES[sig.m]}</h3>
          <ul class="rep-queda-lista peq">${filas.join('')}</ul>
          <span class="peq ${noLlegan.length ? 'rep-mal' : 'pos'}">${noLlegan.length
            ? `No llega para todos: faltarían ${euros(faltaria)}.`
            : `Todos cubiertos, y aún te quedarían ${euros(resto)}.`}</span>` : ''}
      </section>`;
  }

  function configuracion() {
    const cuentas = fin().cuentas;
    const opciones = sel => `<option value="">Sin cuenta</option>` + cuentas.filter(c => !c.principal)
      .map(c => `<option value="${c.id}" ${c.id === sel ? 'selected' : ''}>${U.esc(c.nombre)}</option>`).join('');
    return `
      <section class="bloque rep-config">
        <div class="cab-bloque"><h3>Destinos, por prioridad</h3><button class="enlace" data-acc="configurar">Listo</button></div>
        <p class="muted peq nota">Después de los gastos fijos van los «mínimos» (se cubren con ahorros si no llegas) y luego el resto de destinos, de arriba abajo. «El resto» se lleva lo que sobre.</p>
        ${r().destinos.map((d, i, l) => `
          <div class="rep-destino">
            <input data-dest="${d.id}" data-campo="nombre" value="${U.esc(d.nombre)}" maxlength="30" aria-label="Nombre del destino">
            <div class="rep-destino-fila">
              ${d.resto ? `<span class="muted peq rep-resto">El resto</span>`
                : `<input data-dest="${d.id}" data-campo="importe" value="${d.importe || ''}" inputmode="decimal" placeholder="0" aria-label="Importe al mes para ${U.esc(d.nombre)}">`}
              <select data-dest="${d.id}" data-campo="cuenta" aria-label="Cuenta de ${U.esc(d.nombre)}">${opciones(d.cuenta)}</select>
            </div>
            <div class="rep-destino-acc">
              <label class="peq"><input type="checkbox" data-dest="${d.id}" data-campo="minimo" ${d.minimo ? 'checked' : ''}> Mínimo</label>
              <label class="peq"><input type="checkbox" data-dest="${d.id}" data-campo="resto" ${d.resto ? 'checked' : ''}> El resto</label>
              <span class="crece"></span>
              <button class="icon-btn peq" data-acc="subir" data-id="${d.id}" ${i === 0 ? 'disabled' : ''} aria-label="Subir ${U.esc(d.nombre)}">↑</button>
              <button class="icon-btn peq" data-acc="bajar" data-id="${d.id}" ${i === l.length - 1 ? 'disabled' : ''} aria-label="Bajar ${U.esc(d.nombre)}">↓</button>
              <button class="icon-btn peq" data-acc="borrar" data-id="${d.id}" aria-label="Quitar ${U.esc(d.nombre)}">×</button>
            </div>
            ${d.cuenta ? '' : `<button class="btn btn-sec btn-mini" data-acc="crear-cuenta" data-id="${d.id}">Crear la cuenta «${U.esc(d.nombre)}» en Finanzas</button>`}
          </div>`).join('')}
        <button class="enlace" data-acc="nuevo-destino">+ Añadir destino</button>

        <h3>Si no llego a los gastos fijos</h3>
        <p class="muted peq nota">Lo que falte sale de estas cuentas, en este orden.</p>
        ${cuentas.map(c => `
          <label class="rep-respaldo"><input type="checkbox" data-respaldo="${c.id}" ${r().respaldo.includes(c.id) ? 'checked' : ''}>
            <span class="crece">${U.esc(c.nombre)}${c.principal ? ' <span class="muted peq">(lo que ya tienes)</span>' : ''}</span><span class="muted peq">${euros(Finanzas.saldos()[c.id] || 0)}</span></label>`).join('')}
        <h3>Día de cobro</h3>
        <label class="rep-respaldo"><span class="crece">Cobras lo del mes anterior el día</span>
          <input class="rep-dia" data-g="dia-cobro" value="${diaCobro()}" inputmode="numeric" aria-label="Día del mes en que cobras"></label>
        <a class="enlace peq" href="#finanzas">Los gastos fijos se editan en Finanzas: pon el día en que se cobra cada uno (el gym, el 1) y «hasta» para los que terminan, como el curso.</a>
      </section>`;
  }

  // ---------- Aplicar y deshacer ----------
  // Fecha de los traspasos: hoy si es el mes de cobro; si no, el día de cobro.
  function fechaDelMes() {
    const h = new Date();
    if (h.getFullYear() === mes.a && h.getMonth() === mes.m) return U.iso(h);
    return fechaCobro();
  }

  function aplicar() {
    const clave = claveMes();
    const plan = calcular(ingresosDelMes().total);
    const p = principal();
    if (!p) { alert('Falta la categoría principal en Finanzas.'); return false; }
    const sinCuenta = plan.destinos.filter(d => d.asignado > 0 && !cuenta(d.cuenta));
    if (sinCuenta.length && !confirm(`${sinCuenta.map(d => d.nombre).join(', ')} no tiene cuenta: ese dinero se quedará en ${p.nombre}. ¿Aplicar igualmente?`)) return false;
    const fecha = fechaDelMes(), ids = [];
    const traspaso = (de, a, importe) => {
      const id = Store.id();
      fin().traspasos.push({ id, de, a, importe: r2(importe), fecha, creado: Date.now(), reparto: clave });
      ids.push(id);
    };
    plan.respaldo.filter(x => x.cuenta !== p.id).forEach(x => traspaso(x.cuenta, p.id, x.importe));
    plan.destinos.filter(d => d.asignado > 0 && cuenta(d.cuenta)).forEach(d => traspaso(p.id, d.cuenta, d.asignado));
    r().aplicados[clave] = { fecha, plan, traspasos: ids };
  }

  function deshacer() {
    const clave = claveMes();
    if (!confirm(`¿Deshacer el reparto de ${U.MESES[mes.m]}? Se borran sus traspasos en Finanzas.`)) return false;
    fin().traspasos = fin().traspasos.filter(t => t.reparto !== clave);
    delete r().aplicados[clave];
  }

  // ---------- Eventos ----------
  function alClic(e, rerender) {
    const b = e.target.closest('[data-acc]');
    if (!b) return;
    const acc = b.dataset.acc;
    const lista = r().destinos;
    const i = lista.findIndex(d => d.id === b.dataset.id);

    if (acc === 'mes-ant' || acc === 'mes-sig') {
      const d = new Date(mes.a, mes.m + (acc === 'mes-sig' ? 1 : -1), 1);
      mes = { a: d.getFullYear(), m: d.getMonth() };
      prueba = null;
    } else if (acc === 'quitar-prueba') prueba = null;
    else if (acc === 'ver-fijos') abiertoFijos = !abiertoFijos;
    else if (acc === 'pagar-fijo') { Finanzas.alternarPagoFijo(b.dataset.id, b.dataset.clave); rerender(); return; }
    else if (acc === 'configurar') configurando = !configurando;
    else if (acc === 'aplicar') { if (aplicar() === false) return; }
    else if (acc === 'deshacer') { if (deshacer() === false) return; }
    else if (acc === 'subir' && i > 0) [lista[i - 1], lista[i]] = [lista[i], lista[i - 1]];
    else if (acc === 'bajar' && i >= 0 && i < lista.length - 1) [lista[i + 1], lista[i]] = [lista[i], lista[i + 1]];
    else if (acc === 'borrar' && i >= 0) {
      if (!confirm(`¿Quitar «${lista[i].nombre}» del reparto?`)) return;
      lista.splice(i, 1);
    } else if (acc === 'nuevo-destino') lista.push({ id: 'd-' + Store.id(), nombre: 'Nuevo destino', importe: 0, resto: false, cuenta: null });
    else if (acc === 'crear-cuenta' && i >= 0) {
      const d = lista[i], nombre = d.nombre.trim() || 'Nueva cuenta';
      let c = fin().cuentas.find(x => x.nombre.trim().toLowerCase() === nombre.toLowerCase());
      if (!c) {
        const usados = fin().cuentas.map(x => x.color);
        const color = [1, 2, 3, 4, 5, 6, 7, 8].find(n => !usados.includes(n)) || null;
        c = { id: 'c' + Store.id(), nombre, base: 0, color, principal: false };
        fin().cuentas.push(c);
      }
      d.cuenta = c.id;
    } else return;

    Store.guardar();
    rerender();
  }

  // Lo escrito se guarda al momento sin repintar (para no cerrar el teclado);
  // casillas y desplegables sí repintan.
  function alEscribir(e, rerender) {
    const t = e.target;
    if (t.dataset.g === 'dia-cobro') {
      const d = parseInt(t.value, 10);
      if (d >= 1 && d <= 28) { r().diaCobro = d; Store.guardar(); }
      return;
    }
    if (t.dataset.g === 'prueba') {
      const v = t.value.trim();
      prueba = v === '' ? null : U.numero(v);
      rerender();
      const campo = document.getElementById('rep-prueba');
      if (campo) { campo.focus(); campo.setSelectionRange(campo.value.length, campo.value.length); }
      return;
    }
    if (t.dataset.respaldo) {
      const id = t.dataset.respaldo;
      const orden = fin().cuentas.map(c => c.id);
      const set = new Set(r().respaldo);
      t.checked ? set.add(id) : set.delete(id);
      r().respaldo = orden.filter(x => set.has(x));
      r().respaldoAuto = false; // elegido a mano: ya no se ajusta solo
      Store.guardar(); rerender(); return;
    }
    const d = r().destinos.find(x => x.id === t.dataset.dest);
    if (!d) return;
    const campo = t.dataset.campo;
    if (campo === 'nombre') d.nombre = t.value;
    else if (campo === 'importe') d.importe = U.numero(t.value);
    else if (campo === 'cuenta') d.cuenta = t.value || null;
    else if (campo === 'resto') { d.resto = t.checked; if (t.checked) d.minimo = false; }
    else if (campo === 'minimo') { d.minimo = t.checked; if (t.checked) d.resto = false; }
    Store.guardar();
    if (campo === 'cuenta' || campo === 'resto' || campo === 'minimo') rerender();
  }

  // Para Trabajo: abrir Reparto en un mes concreto.
  function irAMes(a, m) { mes = { a, m }; prueba = null; }

  return { id: 'reparto', nombre: 'Reparto', icono: '🧮', render, alClic, alEscribir, irAMes, calcular };
})();
