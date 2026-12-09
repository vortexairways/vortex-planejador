/*
 * © 2026 Titanocs · Vortex Airways. Todos os direitos reservados. / All rights reserved.
 * Programa de computador protegido por direito autoral (Lei 9.609/98 e Lei 9.610/98). Proibida a cópia, a reprodução
 * ou a adaptação, no todo ou em parte, sem autorização escrita do titular.
 */
// Patentes, selos, rota do dia, sugestão da semana, retrospectiva do mês, voo em grupo e link do SimBrief.
// Ideias 22 a 29 do pente fino de 29/11/2026, calibradas pela pesquisa do Codex no Reddit (mesma data). Só regras e
// contas, sem tocar na página: o planner.js desenha, os testes conferem (tools/comunidade.test.mjs).
const VortexCommunity = (() => {
  const pair = item => item.origin + "-" + item.destination;
  const done = flight => flight && flight.minutes > 0 && typeof flight.date === "string";

  // Data da primeira publicação do planejador (commit 91e7011), inclusive.
  const hoursRankingStart = "2026-11-04";
  const achievements = [
    { id: "voo-1", metric: "flights", goal: 1, icon: "✈", pt: "Primeira decolagem", en: "First takeoff" },
    { id: "voos-10", metric: "flights", goal: 10, icon: "✈", pt: "Piloto de linha", en: "Line pilot" },
    { id: "voos-30", metric: "flights", goal: 30, icon: "✈", pt: "Ritmo de cruzeiro", en: "Cruise rhythm" },
    { id: "horas-10", metric: "minutes", goal: 600, icon: "◷", pt: "Dez horas no ar", en: "Ten hours aloft" },
    { id: "horas-50", metric: "minutes", goal: 3000, icon: "◷", pt: "Cinquenta horas no ar", en: "Fifty hours aloft" },
    { id: "horas-100", metric: "minutes", goal: 6000, icon: "◷", pt: "Clube das cem horas", en: "Hundred-hour club" },
    { id: "rotas-3", metric: "routes", goal: 3, icon: "↗", pt: "Explorar a malha", en: "Explore the network" },
    { id: "rotas-10", metric: "routes", goal: 10, icon: "↗", pt: "Cartógrafo Vortex", en: "Vortex cartographer" },
    { id: "rotas-20", metric: "routes", goal: 20, icon: "↗", pt: "Malha sem fronteiras", en: "Network without borders" },
    { id: "aeroportos-15", metric: "airports", goal: 15, icon: "◎", pt: "Quinze aeroportos", en: "Fifteen airports" },
    { id: "longa-1", metric: "long", goal: 1, icon: "↔", pt: "Longo alcance", en: "Long range" },
    { id: "curtas-5", metric: "short", goal: 5, icon: "↔", pt: "Ponte aérea", en: "Regional specialist" },
  ];
  function hoursRankingFlights(flights, today) {
    return flights.filter(flight => {
      if (!done(flight) || !text(flight.pilot, 40) || !Number.isInteger(flight.minutes) || !/^\d{4}-\d{2}-\d{2}$/.test(flight.date) ||
        flight.date < hoursRankingStart || flight.date > today) return false;
      const stamp = Date.parse(flight.date + "T00:00:00Z");
      return Number.isFinite(stamp) && new Date(stamp).toISOString().slice(0, 10) === flight.date;
    });
  }

  function achievementProgress(flights, today) {
    const byPilot = new Map();
    for (const flight of hoursRankingFlights(flights, today).sort((a, b) => a.date.localeCompare(b.date))) {
      let pilot = byPilot.get(flight.pilot);
      if (!pilot) {
        pilot = { routes: new Set(), airports: new Set(), minutes: 0, flights: 0, long: 0, short: 0, earned: new Map() };
        byPilot.set(flight.pilot, pilot);
      }
      pilot.flights++;
      pilot.minutes += flight.minutes;
      const validPair = /^[A-Z0-9]{3,4}$/.test(flight.origin) && /^[A-Z0-9]{3,4}$/.test(flight.destination) && flight.origin !== flight.destination;
      if (validPair) {
        pilot.airports.add(flight.origin);
        pilot.airports.add(flight.destination);
        if (flight.paid === true) pilot.routes.add(pair(flight));
      }
      if (flight.nm >= 2500) pilot.long++;
      if (flight.nm > 0 && flight.nm <= 750) pilot.short++;
      for (const entry of achievements) if (!pilot.earned.has(entry.id) && achievementValue(pilot, entry.metric) >= entry.goal) {
        pilot.earned.set(entry.id, flight.date);
      }
    }
    return new Map([...byPilot].map(([name, pilot]) => [name, achievements.map(entry => ({ ...entry,
      value: achievementValue(pilot, entry.metric), date: pilot.earned.get(entry.id) ?? null }))]));
  }
  const achievementValue = (pilot, metric) => pilot[metric] instanceof Set ? pilot[metric].size : pilot[metric];
  const compareHoursRanking = (a, b) => b.minutes - a.minutes || b.flights - a.flights ||
    a.name.localeCompare(b.name, "pt-BR", { sensitivity: "base" }) || a.name.localeCompare(b.name, "pt-BR");

  const firstMonthlyRanking = "2026-12";
  const monthBadgeIds = ["mes-ouro", "mes-prata", "mes-bronze"];
  const validMonth = month => typeof month === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(month) && month >= firstMonthlyRanking;

  function monthlyRanking(flights, today, month = today.slice(0, 7)) {
    if (!validMonth(month) || month > today.slice(0, 7)) return null;
    const [year, number] = month.split("-").map(Number);
    const start = month + "-01", end = new Date(Date.UTC(year, number, 0)).toISOString().slice(0, 10);
    const pilots = new Map();
    for (const flight of hoursRankingFlights(flights, today < end ? today : end)) {
      if (flight.date < start) continue;
      const row = pilots.get(flight.pilot) || { name: flight.pilot, minutes: 0, flights: 0 };
      row.minutes += flight.minutes;
      row.flights++;
      pilots.set(row.name, row);
    }
    return { month, start, end, ranking: [...pilots.values()].sort(compareHoursRanking)
      .map((row, index) => ({ ...row, position: index + 1 })) };
  }

  // Melhores pousos do mês (pedido do Rafael, 09/12/2026): média das notas de pouso do PilOps (0 a 100) de cada piloto
  // nos voos do mês, com pelo menos 2 pousos com nota; no empate, o melhor pouso. Vale todo voo com nota, traslado também.
  const minLandings = 2;
  function landingRanking(flights, month) {
    if (typeof month !== "string" || !/^\d{4}-\d{2}$/.test(month)) return null;
    const pilots = new Map();
    let scored = 0, best = null;
    for (const flight of flights || []) {
      if (!flight || typeof flight.date !== "string" || flight.date.slice(0, 7) !== month ||
          typeof flight.landing !== "number" || !Number.isFinite(flight.landing)) continue;
      scored++;
      const row = pilots.get(flight.pilot) || { name: flight.pilot, landings: 0, total: 0, best: -1 };
      row.landings++;
      row.total += flight.landing;
      row.best = Math.max(row.best, flight.landing);
      pilots.set(flight.pilot, row);
      if (!best || flight.landing > best.landing) best = flight;
    }
    const ranking = [...pilots.values()].filter(row => row.landings >= minLandings)
      .map(row => ({ name: row.name, landings: row.landings, average: row.total / row.landings, best: row.best }))
      .sort((a, b) => b.average - a.average || b.best - a.best || a.name.localeCompare(b.name, "pt-BR"))
      .map((row, index) => ({ ...row, position: index + 1 }));
    return { month, scored, minLandings, ranking, best };
  }

  // Somente pódios publicados geram selos permanentes. Coletas tardias não alteram um resultado registrado.
  function monthlyPodiums(config, today) {
    if (config?.version !== 1 || !Array.isArray(config.months)) return null;
    const results = new Map();
    for (const entry of config.months) {
      const { month, podium } = entry || {};
      if (!validMonth(month) || month >= today.slice(0, 7) || results.has(month) ||
          !Array.isArray(podium) || podium.length < 1 || podium.length > 3) continue;
      if (!podium.every(row => text(row?.name, 40) && Number.isInteger(row.flights) && row.flights > 0 &&
          Number.isInteger(row.minutes) && row.minutes >= row.flights) ||
          new Set(podium.map(row => row.name.toLowerCase())).size !== podium.length) continue;
      results.set(month, { month, podium: podium.map(({ name, minutes, flights }, index) => ({ name, minutes, flights, position: index + 1 })) });
    }
    return [...results.values()].sort((a, b) => b.month.localeCompare(a.month));
  }

  // Patentes por horas na Vortex (total do PilOps). Faixas da pesquisa do Codex: 0–10 h, 10–50 h, 50–150 h, 150 h+.
  const ranks = [
    { min: 0, pt: "Cadete", en: "Cadet" },
    { min: 10 * 60, pt: "Primeiro Oficial", en: "First Officer" },
    { min: 50 * 60, pt: "Comandante", en: "Captain" },
    { min: 150 * 60, pt: "Comandante Sênior", en: "Senior Captain" },
  ];
  function rankOf(minutes) {
    if (!Number.isFinite(minutes) || minutes < 0) return null;
    const level = ranks.reduce((best, rank, index) => minutes >= rank.min ? index : best, 0);
    const next = ranks[level + 1] || null;
    const floor = ranks[level].min;
    return { level, stripes: level + 1, pt: ranks[level].pt, en: ranks[level].en, next,
      toNext: next ? next.min - minutes : 0, progress: next ? (minutes - floor) / (next.min - floor) : 1 };
  }

  // Semanas de segunda a domingo já fechadas desde o início do histórico lido: vencedor(es) pelo ranking semanal.
  function weeklyWinners(flights, routes, today, since) {
    if (!since || !today) return [];
    const list = [];
    let week = VortexOperation.weekWindow(since);
    const current = VortexOperation.weekWindow(today);
    while (week.end < current.start) {
      const { ranking } = VortexOperation.weekly(week, flights, routes);
      const top = ranking[0];
      if (top) {
        const winners = ranking.filter(item => item.flights === top.flights && item.routes === top.routes).map(item => item.name);
        // A primeira semana pode ter começado antes do histórico: fica marcada como parcial.
        list.push({ ...week, winners, flights: top.flights, routes: top.routes, partial: week.start < since });
      }
      const next = new Date(week.end + "T00:00:00Z");
      next.setUTCDate(next.getUTCDate() + 1);
      week = VortexOperation.weekWindow(next.toISOString().slice(0, 10));
    }
    return list.reverse();
  }

  // Desafio oficial cumprido: todas as rotas dele voadas pelo piloto dentro do período, com voo pago.
  function challengeFinishers(operation, flights) {
    if (!operation) return [];
    const legs = operation.routes.filter(item => item.route).map(pair);
    if (!legs.length) return [];
    const byPilot = new Map();
    for (const flight of flights) {
      if (!done(flight) || flight.paid !== true || flight.date < operation.start || flight.date > operation.end) continue;
      if (!byPilot.has(flight.pilot)) byPilot.set(flight.pilot, new Set());
      byPilot.get(flight.pilot).add(pair(flight));
    }
    return [...byPilot].filter(([, flown]) => legs.every(leg => flown.has(leg))).map(([name]) => name).sort();
  }

  // Selos. Só contam voos concluídos lidos pelo planejador (desde a data do histórico); detalhe vai no cartão do piloto.
  const badgeOrder = [...monthBadgeIds, "campeao", "desafio", "grupo", "desbravador", "explorador", "primeiro"];
  function badges(flights, routes, { operation = null, winners = [], podiums = [], event = null } = {}) {
    const registered = new Set(routes.map(pair));
    const result = new Map();
    const give = (name, id, detail) => {
      if (!result.has(name)) result.set(name, new Map());
      result.get(name).set(id, detail);
    };
    const ordered = flights.filter(done).slice().sort((a, b) => a.date.localeCompare(b.date));
    const pioneers = new Map(), visited = new Map();
    for (const flight of ordered) {
      if (!result.get(flight.pilot)?.has("primeiro")) give(flight.pilot, "primeiro", flight.date);
      if (!registered.has(pair(flight))) continue;
      if (!visited.has(flight.pilot)) visited.set(flight.pilot, new Set());
      visited.get(flight.pilot).add(pair(flight));
      // Desbravador: quem voou a rota no primeiro dia em que ela aparece no histórico (empate no dia vale para todos).
      const first = pioneers.get(pair(flight));
      if (!first) pioneers.set(pair(flight), { date: flight.date, pilots: new Set([flight.pilot]) });
      else if (first.date === flight.date) first.pilots.add(flight.pilot);
    }
    for (const [name, set] of visited) if (set.size >= 3) give(name, "explorador", set.size);
    const opened = new Map();
    for (const [route, item] of pioneers) for (const name of item.pilots) {
      if (!opened.has(name)) opened.set(name, []);
      opened.get(name).push(route.replace("-", " → "));
    }
    for (const [name, list] of opened) give(name, "desbravador", list.sort());
    for (const name of challengeFinishers(operation, flights)) give(name, "desafio", operation.title);
    const titles = new Map();
    for (const week of winners) for (const name of week.winners) titles.set(name, [...(titles.get(name) || []), week.start]);
    for (const [name, weeks] of titles) give(name, "campeao", weeks);
    for (const { month, podium } of podiums) for (const { name, position } of podium) {
      const id = monthBadgeIds[position - 1];
      give(name, id, [...(result.get(name)?.get(id) || []), month]);
    }
    if (event && event.past) for (const name of eventPilots(event, flights)) give(name, "grupo", event.day);
    return result;
  }
  const sortedBadges = map => map ? badgeOrder.filter(id => map.has(id)).map(id => ({ id, detail: map.get(id) })) : [];

  // Escolha estável por chave (dia ou semana): o mesmo resultado para todos os pilotos naquele período.
  function hash(text) {
    let value = 2166136261;
    for (const char of String(text)) value = Math.imul(value ^ char.codePointAt(0), 16777619) >>> 0;
    return value;
  }
  function pick(list, key) {
    if (!list.length) return null;
    const sorted = list.slice().sort((a, b) => pair(a.route).localeCompare(pair(b.route)));
    return sorted[hash(key) % sorted.length];
  }

  // Rota do dia: entre as rotas com avião livre na origem e sem problema de cadastro, primeiro as que ainda não têm voo,
  // depois as mais rentáveis com amostra boa (só a ordem), depois qualquer uma pronta.
  // entries: [{ route, ready, problem, fresh, profitable }]
  function dailyRoute(entries, day) {
    const usable = entries.filter(item => item.ready && !item.problem);
    for (const [kind, test] of [["fresh", item => item.fresh], ["profit", item => item.profitable], ["ready", () => true]]) {
      const chosen = pick(usable.filter(test), "dia " + day);
      if (chosen) return { ...chosen, kind };
    }
    return null;
  }

  // Sugestão automática da semana (quando não há desafio oficial em andamento): 1 ou 2 pernas. A primeira é uma rota
  // sem voo, sem problema e com avião que dá para usar (pronto ou a reposicionar); a segunda continua do destino dela.
  // entries: [{ route, ready, movable, problem, fresh }]
  function weeklySuggestion(entries, weekStart) {
    const usable = entries.filter(item => !item.problem && (item.ready || item.movable));
    const first = pick(usable.filter(item => item.fresh && item.ready), "semana " + weekStart) ||
      pick(usable.filter(item => item.fresh), "semana " + weekStart) || pick(usable, "semana " + weekStart);
    if (!first) return null;
    const onward = entries.filter(item => !item.problem && item.route.origin === first.route.destination &&
      item.route.destination !== first.route.origin);
    const back = entries.find(item => !item.problem && item.route.origin === first.route.destination &&
      item.route.destination === first.route.origin);
    const second = pick(onward.filter(item => item.fresh), "volta " + weekStart) || back || pick(onward, "volta " + weekStart);
    return { legs: second ? [first, second] : [first], start: weekStart };
  }
  // Quem voou cada perna da sugestão na semana (só quem participou aparece).
  function suggestionProgress(suggestion, flights, week) {
    const legs = new Set(suggestion.legs.map(item => pair(item.route)));
    const pilots = new Map();
    for (const flight of flights) {
      if (!done(flight) || flight.paid !== true || flight.date < week.start || flight.date > week.end || !legs.has(pair(flight))) continue;
      if (!pilots.has(flight.pilot)) pilots.set(flight.pilot, new Set());
      pilots.get(flight.pilot).add(pair(flight));
    }
    return [...pilots].map(([name, flown]) => ({ name, legs: flown.size, complete: flown.size === legs.size }))
      .sort((a, b) => b.legs - a.legs || a.name.localeCompare(b.name));
  }

  // "Comece por aqui" (sugestão 4 de 29/11): voos curtos para quem está chegando. Avião livre na origem, sem problema
  // de cadastro, até 2h30 de bloco; os mais curtos primeiro e no máximo um por aeroporto de saída.
  // entries: [{ route, ready, problem, minutes }]
  function starterRoutes(entries, count = 3, most = 150) {
    const usable = entries.filter(item => item.ready && !item.problem && Number.isFinite(item.minutes) && item.minutes > 0 && item.minutes <= most)
      .sort((a, b) => a.minutes - b.minutes || pair(a.route).localeCompare(pair(b.route)));
    const origins = new Set(), list = [];
    for (const item of usable) {
      if (origins.has(item.route.origin)) continue;
      origins.add(item.route.origin);
      list.push(item);
      if (list.length >= count) break;
    }
    return list;
  }

  // Retrospectiva de um mês ("2026-11"): totais, rota do mês e piloto do mês.
  const months = flights => [...new Set(flights.filter(done).map(flight => flight.date.slice(0, 7)))].sort().reverse();
  function monthRecap(flights, month, today = null) {
    const list = flights.filter(flight => done(flight) && flight.date.startsWith(month + "-"));
    const routes = new Map(), pilots = new Map(), airports = new Set();
    let minutes = 0, miles = 0;
    for (const flight of list) {
      minutes += flight.minutes;
      miles += Number.isFinite(flight.nm) ? flight.nm : 0;
      airports.add(flight.origin);
      airports.add(flight.destination);
      routes.set(pair(flight), (routes.get(pair(flight)) || 0) + 1);
      const pilot = pilots.get(flight.pilot) || { name: flight.pilot, flights: 0, minutes: 0 };
      pilot.flights += 1;
      pilot.minutes += flight.minutes;
      pilots.set(flight.pilot, pilot);
    }
    const topRoute = [...routes].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0];
    const topPilot = [...pilots.values()].sort((a, b) => b.flights - a.flights || b.minutes - a.minutes || a.name.localeCompare(b.name))[0];
    return { month, flights: list.length, minutes, nm: miles, airports: [...airports].sort(), pilots: pilots.size,
      topRoute: topRoute ? { origin: topRoute[0].split("-")[0], destination: topRoute[0].split("-")[1], count: topRoute[1] } : null,
      topPilot: topPilot || null, partial: Boolean(today && today.slice(0, 7) === month) };
  }

  // Voo em grupo (docs/evento.json, opcional). Cada piloto faz o próprio voo na mesma janela.
  const code = value => typeof value === "string" && /^[A-Z0-9]{3,5}$/.test(value);
  const text = (value, most) => typeof value === "string" && value.trim() && value.length <= most;
  const dayIn = (stamp, zone = "America/Sao_Paulo") => new Intl.DateTimeFormat("sv-SE", { timeZone: zone }).format(new Date(stamp));
  function readEvent(config, routes, now = Date.now()) {
    const start = Date.parse(config?.start);
    if (!config || !Number.isFinite(start) || !code(config.origin) || !code(config.destination) ||
        config.origin === config.destination || ![config.title?.pt, config.title?.en].every(value => text(value, 100)) ||
        (config.aircraft !== undefined && !text(config.aircraft, 80)) ||
        (config.note !== undefined && ![config.note?.pt, config.note?.en].every(value => text(value, 300)))) return null;
    // Some uma semana depois do horário marcado.
    if (now > start + 7 * 86400000) return null;
    const route = routes.find(item => item.origin === config.origin && item.destination === config.destination) || null;
    const phase = now < start ? "proximo" : now < start + 3 * 3600000 ? "agora" : "encerrado";
    return { title: config.title, start: new Date(start).toISOString(), origin: config.origin, destination: config.destination,
      aircraft: config.aircraft || "", note: config.note || null, route, phase, past: phase === "encerrado", day: dayIn(start) };
  }
  // Quem voou a rota do evento no dia dele (horário de Brasília); o histórico do PilOps só guarda a data.
  function eventPilots(event, flights) {
    return [...new Set(flights.filter(flight => done(flight) && flight.date === event.day &&
      flight.origin === event.origin && flight.destination === event.destination).map(flight => flight.pilot))].sort();
  }

  // SimBrief já preenchido para o site aberto: origem, destino, tipo e matrícula do avião, número do voo da rota.
  // Mesma tabela de tipos da versão dos admins (completo.js), variantes específicas antes das genéricas.
  const simbriefTypes = [[/A380/i, "A388"], [/A220-300/i, "BCS3"], [/A220-100/i, "BCS1"], [/737\s*MAX\s*-?\s*9/i, "B39M"], [/737\s*MAX/i, "B38M"],
    [/737-800/i, "B738"], [/727/i, "B722"], [/A320\s*neo/i, "A20N"], [/A321\s*neo/i, "A21N"], [/A321/i, "A321"], [/A320/i, "A320"], [/A319/i, "A319"],
    [/MD-?11\s*(F\b|Freighter)/i, "MD1F"], [/MD-?11/i, "MD11"], [/707/i, "B703"], [/E195/i, "E195"], [/E190/i, "E190"],
    [/A330-900|A330\s*neo/i, "A339"], [/A330-800/i, "A338"], [/A330-200/i, "A332"], [/A330/i, "A333"], [/A350-1000/i, "A35K"], [/A350/i, "A359"],
    [/787-10/i, "B78X"], [/787-9/i, "B789"], [/787-8/i, "B788"], [/747-8/i, "B748"], [/777\s*(F\b|Freighter)/i, "B77F"], [/777-300/i, "B77W"]];
  const simbriefType = model => simbriefTypes.find(([test]) => test.test(model || ""))?.[1] ?? null;
  function simbriefUrl(route, plane = null) {
    if (!route || !code(route.origin) || !code(route.destination)) return null;
    const params = new URLSearchParams({ orig: route.origin, dest: route.destination });
    const type = simbriefType(plane?.model);
    if (type) params.set("type", type);
    if (plane?.prefix) params.set("reg", plane.prefix);
    const flight = /^([A-Z]{3})(\d{1,4})$/.exec(route.code || "");
    if (flight) { params.set("airline", flight[1]); params.set("fltnum", String(Number(flight[2]))); }
    return "https://dispatch.simbrief.com/options/custom?" + params;
  }

  return { ranks, rankOf, hoursRankingStart, hoursRankingFlights, achievements, achievementProgress, compareHoursRanking, firstMonthlyRanking, monthlyRanking, landingRanking, monthlyPodiums, monthBadgeIds, weeklyWinners, challengeFinishers, badges, sortedBadges, badgeOrder, pick, dailyRoute, starterRoutes,
    weeklySuggestion, suggestionProgress, months, monthRecap, readEvent, eventPilots, simbriefType, simbriefUrl, dayIn };
})();
