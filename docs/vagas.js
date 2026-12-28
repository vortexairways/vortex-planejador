/*
 * © 2026 Titanocs · Vortex Airways. Todos os direitos reservados. / All rights reserved.
 * Programa de computador protegido por direito autoral (Lei 9.609/98 e Lei 9.610/98). Proibida a cópia, a reprodução
 * ou a adaptação, no todo ou em parte, sem autorização escrita do titular.
 */
"use strict";

// Vagas da Vortex, publicadas pela extensão dos admins na conta que vê as barras no PilOps.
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

  // Quanto entra numa vaga a cada reposição do PilOps, uma por hora, no minuto 12 (24/12/2026). É a média de 582 reposições
  // de carga (libras) e 34 de passageiros, de 12 a 24/12: abaixo de 90% a vaga sempre enche, e a diferença entre uma vaga e
  // outra é só acaso. O ritmo medido em cada vaga saiu da conta: perto de cheia quase nada entra, e a previsão errava até
  // 22% para baixo.
  // shortcut: um valor só para todas as vagas; medir de novo no histórico do vagas.json se o PilOps mudar a reposição.
  const refill = { cargo: 9400, pax: 350 };

  function read(data) {
    if (!data || !Array.isArray(data.stands) || !Number.isFinite(Date.parse(data.capturedAt))) return null;
    const stands = data.stands.filter(stand => stand && typeof stand.code === "string" && /^[A-Z0-9]{3,5}$/.test(stand.airport))
      .map(stand => ({
        code: stand.code, airport: stand.airport, size: stand.size ?? null, expires: stand.expires ?? null,
        autoRenew: typeof stand.autoRenew === "boolean" ? stand.autoRenew : null,
        // Vaga em construção (PilOps, 10/12/2026): ainda não junta carga nem passageiros.
        building: stand.building === true,
        // Leitura anterior mantida porque a última veio ilegível (keptFrom, regras.js da extensão).
        ...(Number.isFinite(Date.parse(stand.keptFrom)) ? { keptFrom: stand.keptFrom } : {}),
        cargo: reading(stand.cargo), pax: reading(stand.pax),
        routes: stand.routes ? { codes: list(stand.routes.codes), destinations: list(stand.routes.destinations),
          count: Number.isInteger(stand.routes.count) ? stand.routes.count : null } : null,
      }));
    // O que espera em cada rota (22/12/2026), lido na aba Rotas pela conta do dono; sem isso, só se sabe por aeroporto.
    const routes = (Array.isArray(data.routes) ? data.routes : []).filter(route => route && [route.origin, route.destination].every(code => /^[A-Z0-9]{3,5}$/.test(code)) &&
      [route.cargo, route.pax].every(value => finite(value) && value >= 0));
    return { capturedAt: data.capturedAt, stands, routes };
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

  // A vaga de uma rota, montada com o que a aba Rotas mostra. Os limites vêm da vaga do aeroporto com a carga mais parecida
  // (é a mesma vaga, lida em outra aba minutos depois).
  function routeStand(data, route) {
    const own = (data?.routes ?? []).find(item => item.origin === route.origin && item.destination === route.destination);
    if (!own) return null;
    const gap = stand => Math.abs(inPounds(stand.cargo, current(stand.cargo) ?? 0) - own.cargo) + Math.abs((current(stand.pax) ?? 0) - own.pax);
    const like = data.stands.filter(stand => stand.airport === route.origin && stand.routes?.count > 0 && stand.cargo?.max && stand.pax?.max)
      .sort((a, b) => gap(a) - gap(b))[0];
    const bar = (value, max) => reading({ value, max, pct: max ? value / max * 100 : null });
    return { cargo: bar(own.cargo, like ? inPounds(like.cargo, like.cargo.max) : null), pax: bar(own.pax, like?.pax.max ?? null) };
  }

  // Vaga ligada a esta rota pela própria leitura, e vaga que a leitura mostra ligada só a outras (revisão do Codex, 27/12).
  const isLinked = (stand, route) => Boolean(stand.routes && (stand.routes.codes.includes(route.code) || stand.routes.destinations.includes(route.destination)));
  const isOthers = (stand, route) => stand.routes?.destinations.length > 0 && !isLinked(stand, route);

  // A lotação do aeroporto só pode ser atribuída a um trecho quando o vínculo é explícito ou 1:1.
  function routeBinding(data, route, activeRoutes) {
    if (!data || !route || !Array.isArray(activeRoutes)) return null;
    const here = data.stands.filter(stand => stand.airport === route.origin && !stand.building);
    const directions = activeRoutes.filter(item => item.origin === route.origin);
    if (!directions.some(item => item.destination === route.destination)) return null;
    const codeIsUnique = route.code && !directions.some(item => item.code === route.code && item.destination !== route.destination);
    const matched = routeStand(data, route) || here.some(stand => stand.routes && (stand.routes.destinations.length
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
    const linked = here.filter(stand => isLinked(stand, route));
    const own = routeStand(data, route);
    const chosen = own ? [own] : linked.length ? linked : here;
    return { count: chosen.length, atAirport: here.length, basis: own || linked.length ? "route" : "airport",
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

  // Quanto do que o avião levaria de uma vaga cheia já está na origem (22/12/2026): share vai de 0 a 1. Sem a carga da
  // própria rota, vale a média das vagas com rota do aeroporto, e a carga pesa menos na conta (0,3). Conferido em 38 voos
  // de 27/11 a 08/12: o erro mediano da renda estimada caiu de 25% para 20%.
  // shortcut: com a carga da própria rota o peso é meio a meio, sem voo para conferir; rever quando houver uns 30.
  // hours: como estará depois de tantas reposições. Vaga com a leitura mantida há mais de keptHours não entra na conta.
  const keptHours = 6;
  function ready(data, route, { seats = null, room = null, hours = 0, now = Date.now() } = {}) {
    if (!data || !route) return null;
    const own = routeStand(data, route);
    const later = (key, value, max) => hours > 0 ? Math.min(max, value + refill[key] * hours) : value;
    const items = (own ? [own] : data.stands.filter(stand => stand.airport === route.origin && !stand.building && (stand.routes?.count ?? 1) > 0 &&
      !isOthers(stand, route) && !(now - Date.parse(stand.keptFrom) > keptHours * 3600000)))
      .filter(stand => stand.cargo && stand.pax && current(stand.cargo) !== null && current(stand.pax) !== null)
      .map(stand => {
        const cargoMax = stand.cargo.max ? inPounds(stand.cargo, stand.cargo.max) : Infinity, paxMax = stand.pax.max ?? Infinity;
        return { stand, cargoMax, paxMax, cargo: later("cargo", inPounds(stand.cargo, current(stand.cargo)), cargoMax),
          pax: Math.floor(later("pax", current(stand.pax), paxMax)) };
      });
    if (!items.length) return null;
    const average = pick => items.reduce((sum, item) => sum + pick(item), 0) / items.length;
    const part = (value, most) => most > 0 && Number.isFinite(most) ? Math.min(1, value / most) : 1;
    const weight = own ? 0.5 : 0.3;
    const cargos = items.map(item => item.cargo);
    return { exact: Boolean(own) || items.length === 1 && isLinked(items[0].stand, route), stands: items.length, cargo: average(item => item.cargo), pax: Math.floor(average(item => item.pax)),
      cargoLow: Math.min(...cargos), cargoHigh: Math.max(...cargos),
      share: weight * average(item => part(item.cargo, Math.min(item.cargoMax, room ?? Infinity))) +
        (1 - weight) * average(item => part(item.pax, Math.min(item.paxMax, seats ?? Infinity))) };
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

  // O que entra por hora nas vagas com rota de um aeroporto, com a lotação por categoria (sexta revisão do Codex, 04/12).
  // full: vagas lotadas em tudo o que se leu delas.
  const catFull = item => Boolean(item && (item.full || (item.pct ?? -1) >= crowdedAt));
  const catKnown = item => Boolean(item && (item.full || finite(item.pct)));
  // destination: só a vaga desta rota, quando a leitura traz a carga por rota (24/12/2026).
  function flow(data, airport, destination = null) {
    if (!data) return null;
    const own = destination ? routeStand(data, { origin: airport, destination }) : null;
    const withRoute = own ? [own] : data.stands.filter(stand => stand.airport === airport && !stand.building && (stand.routes?.count ?? 1) > 0);
    if (!withRoute.length) return null;
    const count = test => withRoute.filter(test).length;
    return { ...refill, stands: withRoute.length, routeStands: withRoute.length,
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

  return { read, forRoute, routeBinding, fill, ready, crowded, isFull, flow, expiring, refill };
})();
