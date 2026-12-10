/*
 * © 2026 Titanocs · Vortex Airways. Todos os direitos reservados. / All rights reserved.
 * Programa de computador protegido por direito autoral (Lei 9.609/98 e Lei 9.610/98). Proibida a cópia, a reprodução
 * ou a adaptação, no todo ou em parte, sem autorização escrita do titular.
 */
"use strict";

// Vagas da Vortex publicadas pelo dono da companhia (extensão "Vortex · Dono", botão "Sincronizar Vortex (dono)").
// Cada vaga traz as barras de carga e de passageiros como o PilOps mostra ao dono: número, limite e/ou percentual.
const VortexStands = (() => {
  const kgPerPound = 0.45359237;
  const finite = value => typeof value === "number" && Number.isFinite(value);
  const list = value => Array.isArray(value) ? value.filter(item => typeof item === "string") : [];

  function reading(raw) {
    if (!raw || typeof raw !== "object") return null;
    const value = finite(raw.value) && raw.value >= 0 ? raw.value : null;
    const max = finite(raw.max) && raw.max > 0 ? raw.max : null;
    const pct = finite(raw.pct) && raw.pct >= 0 ? Math.min(raw.pct, 100) : null;
    if (value === null && pct === null && raw.full !== true) return null;
    return { value, max, pct, unit: raw.unit === "kg" ? "kg" : "lb", full: raw.full === true || pct === 100 };
  }

  // Ritmo da vaga (04/12/2026): a mediana das últimas medições de quanto ela encheu por hora (carga em lb/h,
  // passageiros/h), gravadas a cada sincronização pela Vortex · Admin. Com menos de 3 medições não conta.
  // Mediana de verdade: com quantidade par, a média dos dois do meio (sexta revisão do Codex: [3000, 5000] dava 5000).
  const median = values => {
    const sorted = [...values].sort((a, b) => a - b), mid = Math.floor(sorted.length / 2);
    return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
  };
  function rate(raw) {
    if (!raw || typeof raw !== "object") return null;
    const pick = values => Array.isArray(values) ? values.filter(value => finite(value) && value >= 0) : [];
    const cargo = pick(raw.carga), pax = pick(raw.pax);
    if (cargo.length < 3 && pax.length < 3) return null;
    return { cargo: cargo.length >= 3 ? median(cargo) : null, pax: pax.length >= 3 ? median(pax) : null, samples: Math.max(cargo.length, pax.length) };
  }

  // saved: docs/vagas-ritmo.json (04/12), o ritmo guardado à parte; vale para a vaga que veio sem ritmo no vagas.json.
  function read(data, saved = null) {
    if (!data || !Array.isArray(data.stands) || !Number.isFinite(Date.parse(data.capturedAt))) return null;
    const kept = saved && typeof saved.ritmo === "object" && saved.ritmo ? saved.ritmo : {};
    const stands = data.stands.filter(stand => stand && typeof stand.code === "string" && /^[A-Z0-9]{3,5}$/.test(stand.airport))
      .map(stand => ({
        code: stand.code, airport: stand.airport, size: stand.size ?? null, expires: stand.expires ?? null,
        autoRenew: typeof stand.autoRenew === "boolean" ? stand.autoRenew : null,
        // Vaga em construção (PilOps, 10/12/2026): ainda não junta carga nem passageiros.
        building: stand.building === true,
        cargo: reading(stand.cargo), pax: reading(stand.pax),
        routes: stand.routes ? { codes: list(stand.routes.codes), destinations: list(stand.routes.destinations),
          count: Number.isInteger(stand.routes.count) ? stand.routes.count : null } : null,
        rate: rate(stand.ritmo || kept[stand.code]),
      }));
    return { capturedAt: data.capturedAt, stands };
  }

  // Quanto há na vaga: o número mostrado ou, sem ele, o percentual da barra × o limite.
  const current = item => item.value ?? (item.pct !== null && item.max ? item.pct / 100 * item.max : null);
  const inPounds = (item, value) => item.unit === "kg" ? value / kgPerPound : value;

  function total(stands, key, weight) {
    let value = 0, max = 0, known = 0, full = 0, pctSum = 0, pctCount = 0;
    for (const stand of stands) {
      const item = stand[key];
      if (!item) continue;
      const amount = current(item);
      if (amount !== null) { value += weight ? inPounds(item, amount) : amount; known++; }
      if (item.max) max += weight ? inPounds(item, item.max) : item.max;
      if (item.pct !== null) { pctSum += item.pct; pctCount++; }
      if (item.full) full++;
    }
    return { value: known ? value : null, max: max || null, known, full,
      pct: pctCount ? Math.round(pctSum / pctCount) : null };
  }

  // A lotação do aeroporto só pode ser atribuída a um trecho quando o vínculo é explícito ou 1:1.
  function routeBinding(data, route, activeRoutes) {
    if (!data || !route || !Array.isArray(activeRoutes)) return null;
    const here = data.stands.filter(stand => stand.airport === route.origin && !stand.building);
    const directions = activeRoutes.filter(item => item.origin === route.origin);
    if (!directions.some(item => item.destination === route.destination)) return null;
    const codeIsUnique = route.code && !directions.some(item => item.code === route.code && item.destination !== route.destination);
    const matched = here.some(stand => stand.routes && (stand.routes.destinations.length
      ? stand.routes.destinations.includes(route.destination)
      : codeIsUnique && stand.routes.codes.includes(route.code)));
    if (matched) return "explicit";
    const assigned = here[0]?.routes;
    return here.length === 1 && assigned?.count === 1 && !assigned.codes.length && !assigned.destinations.length &&
      directions.every(item => item.destination === route.destination) ? "inferred" : null;
  }

  // Vagas na origem da rota. Se alguma vaga lista rotas e inclui esta (código VTX ou destino), valem só essas.
  function forRoute(data, route) {
    if (!data || !route) return null;
    const here = data.stands.filter(stand => stand.airport === route.origin && !stand.building);
    const linked = here.filter(stand => stand.routes &&
      (stand.routes.codes.includes(route.code) || stand.routes.destinations.includes(route.destination)));
    const chosen = linked.length ? linked : here;
    return { count: chosen.length, atAirport: here.length, basis: linked.length ? "route" : "airport",
      cargo: total(chosen, "cargo", true), pax: total(chosen, "pax", false) };
  }

  // O que um avião levaria do que há nas vagas: assentos até o limite e carga até o peso livre (limite − combustível).
  function fill(summary, { seats = null, room = null } = {}) {
    if (!summary?.count) return null;
    const pax = summary.pax.value, cargo = summary.cargo.value;
    return {
      seats: pax === null || seats === null ? null : Math.min(Math.floor(pax), seats),
      cargo: cargo === null || room === null ? null : Math.min(cargo, Math.max(room, 0)),
    };
  }

  // Vagas lotadas (pedido do Rafael, 03/12): a carga ou os passageiros da vaga em 95% ou mais. Vaga cheia não junta mais
  // nada, então o aeroporto precisa de voo saindo. Um item por aeroporto, o mais lotado primeiro.
  const crowdedAt = 95;
  const isFull = stand => [stand.cargo, stand.pax].some(item => item && (item.full || (item.pct ?? -1) >= crowdedAt));
  function crowded(data) {
    if (!data) return [];
    const by = new Map();
    for (const stand of data.stands) {
      if (stand.building) continue;
      const item = by.get(stand.airport) ?? { code: stand.airport, stands: 0, full: 0 };
      item.stands++;
      if (isFull(stand)) item.full++;
      by.set(stand.airport, item);
    }
    return [...by.values()].filter(item => item.full > 0)
      .sort((a, b) => b.full / b.stands - a.full / a.stands || b.full - a.full || a.code.localeCompare(b.code));
  }

  // Ritmo típico de uma vaga com rota num aeroporto (a leitura não diz o destino de cada vaga): a mediana entre elas.
  // Sexta revisão do Codex (04/12): a lotação vem por categoria e sobre todas as vagas com rota (routeStands), não só as
  // que têm ritmo; carga lotada não tira o ritmo dos passageiros. full: vagas lotadas em tudo o que se leu delas.
  const catFull = item => Boolean(item && (item.full || (item.pct ?? -1) >= crowdedAt));
  const catKnown = item => Boolean(item && (item.full || finite(item.pct)));
  function flow(data, airport) {
    if (!data) return null;
    const withRoute = data.stands.filter(stand => stand.airport === airport && !stand.building && (stand.routes?.count ?? 1) > 0);
    const rates = withRoute.filter(stand => stand.rate).map(stand => stand.rate);
    const cargo = rates.map(item => item.cargo).filter(finite), pax = rates.map(item => item.pax).filter(finite);
    if (!cargo.length && !pax.length) return null;
    const count = test => withRoute.filter(test).length;
    return { cargo: cargo.length ? median(cargo) : null, pax: pax.length ? median(pax) : null, stands: rates.length,
      cargoStands: cargo.length, paxStands: pax.length, routeStands: withRoute.length,
      cargoKnown: count(stand => catKnown(stand.cargo)), cargoFull: count(stand => catFull(stand.cargo)),
      paxKnown: count(stand => catKnown(stand.pax)), paxFull: count(stand => catFull(stand.pax)),
      full: count(stand => [stand.cargo, stand.pax].some(catKnown) && [stand.cargo, stand.pax].filter(catKnown).every(catFull)),
      capturedAt: data.capturedAt };
  }

  // Vagas vencendo (pedido do Rafael, 10/12/2026). Desde 10/12 o PilOps cobra o aluguel conforme a lotação do aeroporto
  // (até 74% preço base, 75-99% ×1,5, 100% ×2), também na renovação automática, e só renova até 3 meses à frente.
  // Lista as vagas que vencem até "days" dias depois de "today" (AAAA-MM-DD; as já vencidas também), da mais próxima à
  // mais distante. unused: vaga sem nenhuma rota ligada (candidata a deixar vencer).
  const dayMs = 864e5;
  function expiring(data, { today, days = 30 } = {}) {
    const start = Date.parse(String(today ?? "") + "T00:00:00Z");
    if (!data || !Array.isArray(data.stands) || !Number.isFinite(start)) return [];
    const limit = start + days * dayMs;
    return data.stands.map(stand => ({ stand, at: /^\d{4}-\d{2}-\d{2}$/.test(stand.expires ?? "") ? Date.parse(stand.expires + "T00:00:00Z") : NaN }))
      .filter(item => Number.isFinite(item.at) && item.at <= limit)
      .map(({ stand, at }) => ({ code: stand.code, airport: stand.airport, size: stand.size ?? null, expires: stand.expires,
        daysLeft: Math.round((at - start) / dayMs), autoRenew: typeof stand.autoRenew === "boolean" ? stand.autoRenew : null,
        routes: Number.isInteger(stand.routes?.count) ? stand.routes.count : null, unused: stand.routes?.count === 0 }))
      .sort((a, b) => a.expires.localeCompare(b.expires) || a.code.localeCompare(b.code));
  }

  return { read, forRoute, routeBinding, fill, crowded, isFull, flow, expiring };
})();
