/*
 * © 2026 Titanocs · Vortex Airways. Todos os direitos reservados. / All rights reserved.
 * Programa de computador protegido por direito autoral (Lei 9.609/98 e Lei 9.610/98). Proibida a cópia, a reprodução
 * ou a adaptação, no todo ou em parte, sem autorização escrita do titular.
 */
// Somente este resultado pode ser enviado ao GitHub aberto. O histórico voo a voo fica local. A renda estimada
// (medianas de P$) foi publicada só em 27/11/2026: desde então, por decisão do Rafael, ela sai daqui e fica só
// na versão dos admins (cifrada, fora deste repositório). O público vê variações percentuais, consumo e a ORDEM das rotas mais rentáveis (29/11).
// As "lbs" do histórico do PilOps são o COMBUSTÍVEL UTILIZADO em cada voo (campo fuel), não a carga.
const median = values => {
  const sorted = [...values].sort((a, b) => a - b), mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
};
const rounded = value => Number.isFinite(value) ? Math.round(value * 1000000) / 1000000 : null;
const positive = value => Number.isFinite(value) && value > 0;
const fuelOf = flight => flight.fuel ?? flight.payload;
const routeKey = flight => [flight.origin, flight.destination, flight.model].join("|");
const newestFirst = list => [...list].sort((a, b) => b.date.localeCompare(a.date));
function grouped(list, keyOf) {
  const groups = new Map();
  for (const flight of list) {
    const key = keyOf(flight);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(flight);
  }
  return [...groups.values()];
}

// Na mesma rota e modelo a distância não muda, então o P$ por voo é comparável de um voo para outro. Medido em
// 27/11/2026, ele oscila menos (5–15%) do que o P$ dividido pelo combustível (12–35%).
export function percentageMonitor(flights) {
  const paid = [...flights].reverse().filter(f => positive(f.revenue)).sort((a, b) => a.date.localeCompare(b.date));
  return { readCount: paid.length, groups: grouped(paid, routeKey).map(list => {
    const changes = list.map((flight, i) => i ? flight.revenue / median(list.slice(0, i).map(f => f.revenue)) - 1 : null);
    const change = rounded(changes.at(-1));
    const state = list.length < 2 ? "unico" : change <= -0.10 ? "queda" : change >= 0.10 ? "alta"
      : changes.some(value => value !== null && value <= -0.10) ? "recuperada" : "estavel";
    const { origin, destination, model } = list[0];
    return { origin, destination, model, count: list.length, lastDate: list.at(-1).date, change, state };
  }) };
}

// Consumo real da frota: combustível utilizado nos voos da Vortex. Por modelo, lb por hora e por nm (voos de
// 30 min ou mais, incluindo traslados, últimos 30); por rota e modelo, a mediana do combustível dos últimos
// 10 voos pagos.
export function fuelStats(flights) {
  const valid = newestFirst(flights.filter(f => positive(fuelOf(f)) && positive(f.minutes) && positive(f.nm) &&
    typeof f.date === "string"));
  const models = grouped(valid.filter(f => f.minutes >= 30), f => f.model).map(all => {
    const list = all.slice(0, 30);
    return { model: list[0].model, count: list.length,
      perHour: Math.round(median(list.map(f => fuelOf(f) / f.minutes * 60))),
      perNm: Math.round(median(list.map(f => fuelOf(f) / f.nm)) * 10) / 10 };
  });
  const routes = grouped(valid.filter(f => positive(f.revenue)), routeKey).map(all => {
    const list = all.slice(0, 10), { origin, destination, model } = list[0];
    return { origin, destination, model, count: list.length, fuel: Math.round(median(list.map(fuelOf))) };
  });
  return { routes, models };
}

// O site público só recebe consumo de grupos com 3 voos ou mais, com valores arredondados (revisão do Codex,
// 28/11/2026: em 21 grupos de um voo só a "mediana" era o combustível exato daquele voo, e o voo aparece na lista
// pública). Rota: 100 lb; modelo: 50 lb/h e 0,5 lb/nm. Vale também para o consumo reaproveitado da coleta anterior.
export const publicFuelMinimum = 3;
const roundTo = (value, step) => Math.round(value / step) * step;
export function publicFuel(stats) {
  const enough = item => Number.isInteger(item?.count) && item.count >= publicFuelMinimum;
  return {
    routes: (Array.isArray(stats?.routes) ? stats.routes : []).filter(item => enough(item) && positive(item.fuel))
      .map(({ origin, destination, model, count, fuel }) => ({ origin, destination, model, count, fuel: roundTo(fuel, 100) })),
    models: (Array.isArray(stats?.models) ? stats.models : []).filter(item => enough(item) && positive(item.perHour) && positive(item.perNm))
      .map(({ model, count, perHour, perNm }) => ({ model, count, perHour: roundTo(perHour, 50), perNm: roundTo(perNm, 0.5) })),
  };
}

// Rotas mais rentáveis (pedido do Rafael, 29/11/2026). Por par origem → destino, com qualquer modelo: a mediana dos
// últimos 10 voos pagos, em P$ por hora de voo e por voo. Os valores ficam na versão dos admins (servico.js, finance);
// o público recebe só a POSIÇÃO de cada rota nas duas ordens (1 = a que mais rende), sem P$.
export const earningsFlights = 10;
const pairOf = item => item.origin + "-" + item.destination;
export function routeEarnings(flights) {
  const paid = newestFirst(flights.filter(f => positive(f.revenue) && positive(f.minutes) && typeof f.date === "string" &&
    typeof f.origin === "string" && typeof f.destination === "string"));
  return grouped(paid, pairOf).map(all => {
    const list = all.slice(0, earningsFlights), { origin, destination } = list[0];
    return { origin, destination, count: list.length, lastDate: list[0].date,
      perFlight: median(list.map(f => f.revenue)), perHour: median(list.map(f => f.revenue / f.minutes * 60)) };
  });
}
export function profitRanking(flights) {
  const earnings = routeEarnings(flights);
  const placeBy = key => new Map([...earnings].sort((a, b) => b[key] - a[key] || pairOf(a).localeCompare(pairOf(b)))
    .map((item, index) => [item, index + 1]));
  const byHour = placeBy("perHour"), byFlight = placeBy("perFlight");
  return {
    readCount: earnings.reduce((sum, item) => sum + item.count, 0),
    routes: [...earnings].sort((a, b) => byHour.get(a) - byHour.get(b)).map(item => ({ origin: item.origin,
      destination: item.destination, count: item.count, lastDate: item.lastDate, byHour: byHour.get(item), byFlight: byFlight.get(item) })),
  };
}

export function publicSnapshot(data) {
  return {
    capturedAt: data.capturedAt, reportedFleet: data.reportedFleet,
    fleet: data.fleet.map(({ prefix, model, airport, base, status, wear }) => ({ prefix, model, airport, base, status, ...(wear ? { wear: { ...wear } } : {}) })),
    // Hora da leitura de horas e ciclos (desgaste) da frota, quando houver.
    ...(data.wearAt ? { wearAt: data.wearAt } : {}),
    routes: data.routes.map(({ origin, destination, code }) => ({ origin, destination, code })),
    hubs: [...data.hubs],
    pilots: (data.pilots || []).map(({ name, role, level, totalMinutes, companyMinutes, joined }) =>
      ({ name, role, level, totalMinutes, companyMinutes, joined })),
    pilotsCapturedAt: data.pilotsCapturedAt || null,
    flights: (data.flights || []).map(f => ({ pilot: f.pilot, prefix: f.prefix, model: f.model,
      origin: f.origin, destination: f.destination, date: f.date, minutes: f.minutes, nm: f.nm,
      paid: Number.isFinite(f.revenue) ? f.revenue > 0 : f.paid === true,
      // Nota de pouso do PilOps (0 a 100), quando já lida (09/12/2026).
      ...(typeof f.landing === "number" && Number.isFinite(f.landing) ? { landing: f.landing } : {}) })),
    flightsSince: data.flightsSince || null,
    // Dia em que cada rota apareceu (etiqueta "Nova" no quadro de destaques).
    routesSeen: Object.fromEntries(data.routes.map(r => [r.origin + "-" + r.destination, data.routesSeen?.[r.origin + "-" + r.destination]])
      .filter(([, day]) => typeof day === "string" && /^\d{4}-\d{2}-\d{2}$/.test(day))),
    fuelStats: publicFuel(fuelStats(data.flights || [])),
  };
}

// ---- Ritmo das vagas (pedido do Rafael, 04/12/2026) ----
// A cada sincronização, compara cada vaga com a leitura anterior publicada e guarda quanto ela encheu por hora (carga em
// lb/h e passageiros/h; as últimas 8 medições). Fica de fora o intervalo em que a vaga estava lotada (95% ou mais: não
// junta mais nada) ou em que ela esvaziou (um voo levou). Leituras com menos de 12 min ou mais de 12 h de distância
// também não contam. Sem P$: vai no docs/vagas.json público. O Preencher usa a mediana para dizer se vale esperar.
// Sexta revisão do Codex (04/12): só mede com a quantidade lida (value) nas duas pontas, nunca pela porcentagem
// arredondada (130% sem value virava 37.000 lb/h); lotada também pelo value/max; e o intervalo que termina lotado não
// mede (a vaga parou de juntar no meio dele). O que se mede é a variação líquida: esvaziar e encher de novo no mesmo
// intervalo não aparece.
export const standRateSamples = 8;
const kgPerPoundRate = 0.45359237;
function standAmount(item, weight) {
  if (!item || typeof item !== "object" || typeof item.value !== "number" || !Number.isFinite(item.value) || item.value < 0) return null;
  return weight && item.unit === "kg" ? item.value / kgPerPoundRate : item.value;
}
const standFull = item => Boolean(item && (item.full === true || (typeof item.pct === "number" && item.pct >= 95) ||
  (typeof item.value === "number" && typeof item.max === "number" && item.max > 0 && item.value / item.max >= 0.95)));
export function standRates(previous, stands, at) {
  const then = Date.parse(previous?.capturedAt), now = Date.parse(at);
  const hours = (now - then) / 3600e3;
  const before = new Map((Array.isArray(previous?.stands) ? previous.stands : []).filter(stand => stand && typeof stand.code === "string").map(stand => [stand.code, stand]));
  const usable = Number.isFinite(hours) && hours >= 0.2 && hours <= 12;
  // O aluguel (P$) lido pelo dono nunca sai no vagas.json público (10/12/2026): vai cifrado, por standRents.
  return stands.map(({ rent, ...stand }) => {
    const old = before.get(stand.code);
    const kept = old?.ritmo && typeof old.ritmo === "object" ? old.ritmo : {};
    const ritmo = {};
    for (const [key, weight] of [["carga", true], ["pax", false]]) {
      const samples = Array.isArray(kept[key]) ? kept[key].filter(value => typeof value === "number" && Number.isFinite(value) && value >= 0) : [];
      const source = key === "carga" ? "cargo" : "pax";
      const v0 = standAmount(old?.[source], weight), v1 = standAmount(stand[source], weight);
      // Vaga mantida com a leitura anterior (keptFrom, regras.js) não é medição nova.
      if (usable && !stand.keptFrom && !old?.keptFrom && v0 !== null && v1 !== null && v1 >= v0 && !standFull(old[source]) && !standFull(stand[source])) samples.push(Math.round((v1 - v0) / hours * 10) / 10);
      if (samples.length) ritmo[key] = samples.slice(-standRateSamples);
    }
    return Object.keys(ritmo).length ? { ...stand, ritmo } : stand;
  });
}

// ---- Vaga em construção (PilOps "New Stands", 10/12/2026) ----
// A Vortex construiu vagas novas (SBGL-C-08, LEMD-C-08, KJFK-C-08): enquanto a obra dura (7 dias), carga e passageiros
// mostram "Quando pronta" e a validade "Em construção · Pronta em 6d 18h". Sem barra nenhuma, elas não podem barrar a
// publicação das outras (de 13:52 a 20h de 10/12 nenhuma vaga foi publicada por isso). Reconhece pelo texto, então vale
// também para a leitura das extensões antigas, que não marcam "building".
const standBuildingText = /quando pronta|em constru[çc][ãa]o|when ready|under construction/i;
const standMeasured = item => Boolean(item && (Number.isFinite(item.value) || Number.isFinite(item.pct) || item.full === true));
export function standBuilding(row) {
  if (!row || typeof row !== "object") return false;
  if (row.building === true) return true;
  const said = item => item && typeof item === "object" && typeof item.text === "string" && standBuildingText.test(item.text) && !standMeasured(item);
  return said(row.cargo) && said(row.pax);
}

// ---- Aluguel das vagas (pedido do Rafael, 10/12/2026) ----
// O PilOps passou a cobrar o aluguel conforme a lotação do aeroporto (até 74% preço base, 75-99% ×1,5, 100% ×2, também
// nas renovações automáticas). Só o dono vê o aluguel por mês na aba Vagas. O valor nunca vai ao vagas.json público
// (standRates tira o campo "rent"); esta coleção vai para o histórico cifrado (reservado.json), que a Admin com a
// chave abre. Sem nenhum aluguel lido, null: o histórico guarda o da última leitura do dono.
export function standRents(stands, at) {
  const rents = {};
  for (const stand of Array.isArray(stands) ? stands : []) {
    const rent = stand?.rent;
    if (!stand || typeof stand.code !== "string" || !rent || typeof rent !== "object") continue;
    const value = key => typeof rent[key] === "number" && Number.isFinite(rent[key]) && rent[key] >= 0 ? rent[key] : null;
    if (value("money") === null && value("coins") === null) continue;
    rents[stand.code] = { money: value("money"), coins: value("coins") };
  }
  return Object.keys(rents).length ? { capturedAt: at, stands: rents } : null;
}

// ---- Ritmo guardado à parte (04/12/2026) ----
// A Vortex · Dono antiga grava docs/vagas.json sem o ritmo e apagava as medições a cada sincronização. O ritmo vai também
// para docs/vagas-ritmo.json, que só as versões novas escrevem: quem sincroniza depois junta as medições guardadas ali
// (as do vagas.json valem primeiro, quando existem: as Admins 2.0.53 a 2.0.56 só gravam lá).
export function withSavedRates(previous, saved) {
  if (!previous || !Array.isArray(previous.stands)) return previous;
  const kept = saved && typeof saved.ritmo === "object" && saved.ritmo ? saved.ritmo : {};
  return { ...previous, stands: previous.stands.map(stand => stand && !stand.ritmo && kept[stand.code] && typeof kept[stand.code] === "object"
    ? { ...stand, ritmo: kept[stand.code] } : stand) };
}
export function standRatesFile(stands, at) {
  const ritmo = {};
  for (const stand of stands) if (stand && typeof stand.code === "string" && stand.ritmo) ritmo[stand.code] = stand.ritmo;
  return { version: 1, capturedAt: at, ritmo };
}
