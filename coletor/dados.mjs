/*
 * © 2026 Titanocs · Vortex Airways. Todos os direitos reservados. / All rights reserved.
 * Programa de computador protegido por direito autoral (Lei 9.609/98 e Lei 9.610/98). Proibida a cópia, a reprodução
 * ou a adaptação, no todo ou em parte, sem autorização escrita do titular.
 */
// Validação e montagem do docs/dados.json. Uma leitura incompleta nunca substitui os dados publicados.
const airportCode = /^[A-Z0-9]{3,5}$/;
const tailCode = /^[A-Z0-9-]{2,12}$/;
const pilotName = /^[\w.-]{1,40}$/;
const isoDay = /^\d{4}-\d{2}-\d{2}$/;
const isRecord = value => value !== null && typeof value === "object" && !Array.isArray(value);
const label = (value, limit) => typeof value === "string" && value.trim() && value.length <= limit;
const validCode = code => typeof code === "string" && airportCode.test(code);
const count = (value, max) => Number.isInteger(value) && value >= 0 && value <= max;
const amount = (value, min, max) => typeof value === "number" && Number.isFinite(value) && value >= min && value <= max;

// ---- Desgaste da frota (pedido do Rafael, 09/12/2026) ----
// Limites do próprio PilOps, conferidos no código da página em 09/12/2026: motor por categoria (linha aérea 200 h, jato
// 160 h, turboélice 120 h, hélice 80 h), pneus 90 ciclos e freios 70 ciclos. O PilOps marca a peça como "Atenção" a
// partir de 50% do limite e "Degradado" a partir de 80%; no limite o avião vai para AOG (em solo).
export const wearLimits = Object.freeze({ engine: Object.freeze({ PROPELLERS: 80, TURBOPROPS: 120, JETS: 160, AIRLINERS: 200 }),
  engineDefault: 80, tires: 90, brakes: 70 });
const wearParts = ["engine", "tires", "brakes"];
const wearNumber = value => typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 100000
  ? Math.round(value * 10) / 10 : null;

// Junta à frota lida na página o desgaste da lista de aeronaves da companhia (a mesma que a página do PilOps usa).
export function fleetWear(fleet, list) {
  if (!Array.isArray(fleet) || !Array.isArray(list)) return fleet;
  const byPrefix = new Map(list.filter(item => isRecord(item) && typeof item.registration === "string").map(item => [item.registration, item]));
  return fleet.map(plane => {
    const item = isRecord(plane) ? byPrefix.get(plane.prefix) : null;
    if (!item) return plane;
    const wear = { engine: wearNumber(item.engineHours), engineMax: wearLimits.engine[item.type?.category] ?? wearLimits.engineDefault,
      tires: wearNumber(item.tireCycles), tiresMax: wearLimits.tires, brakes: wearNumber(item.brakeCycles), brakesMax: wearLimits.brakes };
    if (wearParts.every(part => wear[part] === null)) return plane;
    const flags = String(plane.status || "").split(" · ").filter(part => part && part !== "Sem alerta no cartão");
    if (item.status === "MAINTENANCE" && !flags.includes("MANUTENÇÃO")) flags.unshift("MANUTENÇÃO");
    if (item.status === "AOG" && !flags.includes("AOG")) flags.unshift("AOG");
    return { ...plane, status: flags.join(" · ") || "Sem alerta no cartão", wear };
  });
}

// ---- Nota de pouso (pedido do Rafael, 09/12/2026) ----
// A nota de pouso (0 a 100) que o PilOps dá a cada voo, a mesma que aparece ao clicar no voo do histórico da companhia
// (/flight/info). A extensão manda as notas em "landings" (piloto, origem, destino, prefixo, distância e nota); cada uma
// vai para o voo guardado de mesmo piloto, rota e avião com a mesma distância (a página mostra a distância com duas casas).
const landingValue = value => typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 100;
function cleanLandings(list) {
  if (!Array.isArray(list)) return [];
  return list.filter(item => isRecord(item) && pilotName.test(item.pilot || "") && validCode(item.origin) && validCode(item.destination) &&
    tailCode.test(item.prefix || "") && amount(item.nm, 0, 20000) && landingValue(item.landing)).slice(0, 1000);
}
export function withLandings(flights, list) {
  const landings = cleanLandings(list);
  if (!landings.length || !Array.isArray(flights)) return flights;
  const used = new Set();
  return flights.map(flight => {
    if (!isRecord(flight) || landingValue(flight.landing)) return flight;
    const at = landings.findIndex((item, index) => !used.has(index) && item.pilot === flight.pilot && item.origin === flight.origin &&
      item.destination === flight.destination && item.prefix === flight.prefix && Math.abs(item.nm - flight.nm) < 0.05);
    if (at < 0) return flight;
    used.add(at);
    return { ...flight, landing: Math.round(landings[at].landing * 100) / 100 };
  });
}

function cleanWear(wear) {
  if (!isRecord(wear)) return null;
  if (!wearParts.every(part => (wear[part] === null || amount(wear[part], 0, 100000)) && amount(wear[part + "Max"], 1, 100000))) return null;
  if (wearParts.every(part => wear[part] === null)) return null;
  return Object.fromEntries(wearParts.flatMap(part => [[part, wear[part]], [part + "Max", wear[part + "Max"]]]));
}

// O PilOps mostra só os 10 últimos voos; guardamos tudo o que já foi lido, sem repetir.
const flightKey = f => [f.date, f.pilot, f.prefix, f.origin, f.destination, f.minutes, f.revenue].join("|");
const operationalKey = f => [f.date, f.pilot, f.prefix, f.origin, f.destination, f.minutes, f.nm].join("|");
const maxStoredFlights = 20000;
// Dia em que cada rota apareceu pela primeira vez no dados.json (pedido do Rafael, 03/12: etiqueta "Nova"). As datas das
// rotas cadastradas até 03/12 saíram do histórico do site; as seguintes ganham o dia da sincronização que as leu.
const routesSeenSeed = Object.freeze({
  "CYYT-KMKE": "2026-11-11",
  "EFHK-OTHH": "2026-11-04",
  "EFHK-RJTT": "2026-11-04",
  "EFHK-SBSP": "2026-11-04",
  "ENTC-GCTS": "2026-11-27",
  "ENTC-HLLM": "2026-11-27",
  "ENTC-UUWW": "2026-11-27",
  "FALE-UTAA": "2026-12-02",
  "GCTS-CYYT": "2026-11-11",
  "GCTS-ENTC": "2026-11-27",
  "GCTS-SBRF": "2026-12-02",
  "HLLM-ENTC": "2026-11-27",
  "HLLM-GCTS": "2026-11-27",
  "KMKE-SBSP": "2026-11-11",
  "KRDU-SBGL": "2026-11-04",
  "KSTL-GCTS": "2026-12-02",
  "LEMD-EFHK": "2026-11-04",
  "LEMD-KRDU": "2026-11-04",
  "LEMD-OTHH": "2026-11-04",
  "LEMD-RJTT": "2026-11-04",
  "LEMD-SBGL": "2026-11-04",
  "LPMT-LPPT": "2026-11-04",
  "LPPT-LPMT": "2026-11-04",
  "LTAI-GCTS": "2026-11-11",
  "LTAI-OTHH": "2026-11-18",
  "OMDM-RJTT": "2026-11-06",
  "OMDM-SBCP": "2026-11-04",
  "OTHH-LEMD": "2026-11-04",
  "OTHH-RJTT": "2026-11-04",
  "RJTT-EFHK": "2026-11-04",
  "RJTT-KRDU": "2026-11-04",
  "RJTT-LEMD": "2026-11-04",
  "RJTT-OMDM": "2026-11-06",
  "RODN-KSTL": "2026-12-02",
  "SABE-SBCT": "2026-11-04",
  "SBCG-SBMA": "2026-11-04",
  "SBCP-OMDM": "2026-11-04",
  "SBCT-SBCF": "2026-11-04",
  "SBEG-SBRF": "2026-11-04",
  "SBGL-KRDU": "2026-11-30",
  "SBGL-LEMD": "2026-11-04",
  "SBKP-KRDU": "2026-11-04",
  "SBKP-SBGL": "2026-11-06",
  "SBMA-SBRF": "2026-11-04",
  "SBRF-FALE": "2026-12-02",
  "SBSP-EFHK": "2026-11-04",
  "SBSP-LTAI": "2026-11-11",
  "SUMU-SBCG": "2026-11-04",
  "UTAA-RODN": "2026-12-02",
  "UUWW-ENTC": "2026-11-27",
  "UUWW-GCTS": "2026-11-27",
  "UUWW-HLLM": "2026-11-27"
});
const seenKey = r => r.origin + "-" + r.destination;

function cleanPilots(pilots) {
  if (!Array.isArray(pilots) || pilots.length < 1 || pilots.length > 500) return null;
  if (!pilots.every(p => isRecord(p) && pilotName.test(p.name || "") && (p.role === null || label(p.role, 20)) &&
      (p.level === null || count(p.level, 1000)) && count(p.totalMinutes, 10_000_000) && count(p.companyMinutes, 10_000_000) &&
      (p.joined === null || isoDay.test(p.joined || ""))) || new Set(pilots.map(p => p.name)).size !== pilots.length) return null;
  return pilots.map(({ name, role, level, totalMinutes, companyMinutes, joined }) =>
    ({ name, role, level, totalMinutes, companyMinutes, joined }));
}

function cleanFlights(flights) {
  if (!Array.isArray(flights) || flights.length > 200) return null;
  if (!flights.every(f => isRecord(f) && pilotName.test(f.pilot || "") && tailCode.test(f.prefix || "") && label(f.model, 120) &&
      validCode(f.origin) && validCode(f.destination) && isoDay.test(f.date || "") && count(f.minutes, 3000) &&
      amount(f.nm, 0, 20000) && [f.fuel, f.payload].every(v => v === undefined || v === null || amount(v, 0, 2_000_000)) &&
      (f.landing === undefined || f.landing === null || landingValue(f.landing)) &&
      (f.revenue === null || amount(f.revenue, -1e10, 1e10)))) return null;
  return flights.map(withFuel);
}

// As "lbs" do histórico do PilOps são o combustível utilizado. Até a versão 1.5.0 a extensão chamava esse
// número de "payload"; voos antigos são convertidos aqui.
export function withFuel({ pilot, prefix, model, origin, destination, date, minutes, nm, fuel, payload, revenue, landing }) {
  const used = fuel ?? payload ?? null;
  return { pilot, prefix, model, origin, destination, date, minutes, nm, fuel: used, revenue, ...(landingValue(landing) ? { landing } : {}) };
}

// Voos que a extensão do dono publicou no dados.json entre duas coletas do Rafael. Entram no histórico privado
// na forma pública (sem receita nem combustível, só "paid"). Se o Rafael ainda vir o voo na lista do PilOps,
// buildSnapshot troca essa versão pela completa (mesma chave operacional).
export function withPublished(previous, published) {
  if (!isRecord(published) || !Array.isArray(published.flights)) return previous;
  const plain = isRecord(previous) ? previous : published;
  // Nota de pouso publicada vale também para o mesmo voo do histórico privado que ainda não a tem.
  const landingOf = new Map(published.flights.filter(f => isRecord(f) && landingValue(f.landing)).map(f => [operationalKey(f), f.landing]));
  const base = landingOf.size && Array.isArray(plain.flights) ? { ...plain, flights: plain.flights.map(f =>
    isRecord(f) && !landingValue(f.landing) && landingOf.has(operationalKey(f)) ? { ...f, landing: landingOf.get(operationalKey(f)) } : f) } : plain;
  const known = new Set((base.flights || []).map(operationalKey));
  const extra = published.flights.filter(f => isRecord(f) && pilotName.test(f.pilot || "") && tailCode.test(f.prefix || "") &&
    label(f.model, 120) && validCode(f.origin) && validCode(f.destination) && isoDay.test(f.date || "") &&
    count(f.minutes, 3000) && amount(f.nm, 0, 20000) && !known.has(operationalKey(f)))
    .map(({ pilot, prefix, model, origin, destination, date, minutes, nm, paid, landing }) =>
      ({ pilot, prefix, model, origin, destination, date, minutes, nm, paid: paid === true, ...(landingValue(landing) ? { landing } : {}) }));
  const routesSeen = base.routesSeen || published.routesSeen || null;
  if (!extra.length) return routesSeen ? { ...base, routesSeen } : base;
  return { ...base, flights: [...(base.flights || []), ...extra], flightsSince: base.flightsSince || published.flightsSince || null,
    ...(routesSeen ? { routesSeen } : {}) };
}

// Rotas incompletas (segunda revisão do Codex, 28/11/2026; substitui a regra da "metade" da primeira revisão, que
// deixava passar 20 de 39 rotas): uma lista sem o total da página (routesConfirmed diferente de true) não pode
// apagar mais que duas rotas publicadas, e nenhuma lista vazia substitui a malha. Nesses casos ficam as rotas
// publicadas e o resto da leitura (frota, pilotos, voos) segue. Lista confirmada pelo total vale sempre, mesmo com
// muitas rotas removidas. Devolve o motivo ou null.
// Terceira revisão do Codex (28/11): rota que a página mostrou inativa (routesInactive) é prova, não ausência; não conta
// como faltando e sai da malha mesmo quando as publicadas ficam. Rota que só não apareceu continua publicada.
const routeKey = r => [r.code, r.origin, r.destination].join("|");
const validRoute = r => isRecord(r) && validCode(r.origin) && validCode(r.destination) && r.origin !== r.destination &&
  typeof r.code === "string" && /^VTX[0-9]{1,12}$/.test(r.code);
// Quarta revisão do Codex: sem o total confirmado, nenhuma rota publicada sai só por não ter aparecido (antes, até
// duas saíam); e uma malha vazia vale quando o total do painel confirmou a lista e a página mostrou as rotas inativas.
export function routesKept(input, previous) {
  if (!Array.isArray(previous?.routes) || !previous.routes.length) return null;
  const inactiveShown = Array.isArray(input?.routesInactive) && input.routesInactive.length > 0;
  if (Array.isArray(input?.routes) && !input.routes.length && !(input?.routesConfirmed === true && inactiveShown)) {
    return "a leitura não trouxe nenhuma rota ativa; ficaram as publicadas";
  }
  if (input?.routesConfirmed === true) return null;
  const read = new Set((Array.isArray(input?.routes) ? input.routes : []).map(routeKey));
  const off = new Set((Array.isArray(input?.routesInactive) ? input.routesInactive : []).map(routeKey));
  const missing = previous.routes.filter(r => !read.has(routeKey(r)) && !off.has(routeKey(r))).length;
  return missing > 0 ? "a lista lida (sem o total da página) não tem " + missing + " das " + previous.routes.length +
    " rotas publicadas; elas ficaram publicadas" : null;
}

// Aviso das rotas para a mensagem da sincronização (extensões e coletor local), ou null.
// Terceira revisão do Codex (28/11): diz QUAIS rotas estão sem status (o admin confere no PilOps) e quantas aeronaves
// ficaram com a base publicada porque a leitura dos hangares veio parcial.
export function routesNote(report) {
  const parts = [];
  const unsure = report?.routesUncertain;
  if (unsure?.total) {
    const codes = Array.isArray(unsure.codes) && unsure.codes.length
      ? " (" + unsure.codes.slice(0, 8).join(", ") + (unsure.codes.length > 8 ? " e mais " + (unsure.codes.length - 8) : "") + ")" : "";
    parts.push(unsure.total + (unsure.total === 1 ? " rota mostra" : " rotas mostram") + " a situação da vaga no lugar do status" + codes +
      " (\"Vaga lotada\"); " + unsure.kept + " seguem como estavam publicadas" +
      (unsure.total > unsure.kept ? " e " + (unsure.total - unsure.kept) + " ficam de fora até um admin sincronizar" : ""));
  }
  if (report?.routesKept) parts.push(report.routesKept);
  const notes = parts.length ? ["Rotas: " + parts.join("; ") + "."] : [];
  if (report?.basesKept) {
    notes.push("Hangares: a leitura veio parcial; " + report.basesKept + (report.basesKept === 1 ? " aeronave ficou" : " aeronaves ficaram") +
      " com a base publicada.");
  }
  return notes.length ? notes.join(" ") : null;
}

// input: leitura da extensão; previous: dados.json publicado (ou null).
export function buildSnapshot(input, previous, now = new Date()) {
  const data = input;
  if (!isRecord(data) || !Array.isArray(data.fleet) || data.fleet.length < 1 || data.fleet.length > 250 ||
      !Array.isArray(data.routes) || data.routes.length > 1000 ||
      !Array.isArray(data.hubs) || data.hubs.length < 1 || data.hubs.length > 20 ||
      !Number.isInteger(data.reportedFleet) || data.reportedFleet < data.fleet.length || data.reportedFleet > 250) return null;
  const { fleet, routes, hubs } = data;
  if (!fleet.every(p => isRecord(p) && typeof p.prefix === "string" && tailCode.test(p.prefix) &&
    label(p.model, 120) && validCode(p.airport) && (p.base === null || validCode(p.base)) && label(p.status, 180)) ||
    new Set(fleet.map(p => p.prefix)).size !== fleet.length ||
    !routes.every(r => isRecord(r) && validCode(r.origin) && validCode(r.destination) &&
      r.origin !== r.destination && typeof r.code === "string" && /^VTX[0-9]{1,12}$/.test(r.code)) ||
    !hubs.every(validCode) || new Set(hubs).size !== hubs.length) return null;
  // Rotas de status incerto (visão do dono, "Vaga lotada") só ficam se já estavam publicadas como ativas.
  const published = new Set((Array.isArray(previous?.routes) ? previous.routes : []).map(routeKey));
  const unsure = routes.filter(r => r.uncertain === true);
  const usable = routes.filter(r => r.uncertain !== true || published.has(routeKey(r)));
  const inactive = Array.isArray(data.routesInactive) ? data.routesInactive.filter(validRoute).slice(0, 1000) : [];
  const kept = routesKept({ ...data, routes: usable, routesInactive: inactive }, previous);
  // Com as publicadas mantidas, ainda vale o que a página provou: sai a inativa confirmada, entra a ativa nova.
  let finalRoutes = usable;
  if (kept) {
    const off = new Set(inactive.map(routeKey));
    finalRoutes = previous.routes.filter(r => !off.has(routeKey(r)));
    const known = new Set(finalRoutes.map(routeKey));
    for (const r of usable) if (!known.has(routeKey(r))) finalRoutes.push(r);
    if (!finalRoutes.length) finalRoutes = previous.routes;
  }
  // Hangares parciais (basesConfirmed diferente de true): aeronave sem hangar na leitura fica com a base publicada.
  // Quarta revisão do Codex: mesmo com a leitura completa, a base publicada só sai se o hangar dela foi lido (basesSeen);
  // um hangar que não apareceu não prova que o avião saiu de lá.
  const oldBases = new Map((Array.isArray(previous?.fleet) ? previous.fleet : []).filter(p => isRecord(p) && p.base && validCode(p.base))
    .map(p => [p.prefix, p.base]));
  const seenHangars = new Set(Array.isArray(data.basesSeen) ? data.basesSeen.filter(validCode) : []);
  let basesKept = 0;
  // Desgaste: leitura com horas e ciclos vale para a frota toda; sem nenhum (extensão antiga ou PilOps fora do ar), fica
  // o publicado de cada avião.
  const wearRead = fleet.some(p => cleanWear(p.wear));
  const oldWear = new Map((Array.isArray(previous?.fleet) ? previous.fleet : []).filter(p => isRecord(p) && cleanWear(p.wear))
    .map(p => [p.prefix, cleanWear(p.wear)]));
  const fleetOut = fleet.map(({ prefix, model, airport, base, status, wear }) => {
    if (base === null && oldBases.has(prefix) && (data.basesConfirmed !== true || !seenHangars.has(oldBases.get(prefix)))) {
      basesKept++;
      base = oldBases.get(prefix);
    }
    const condition = wearRead ? cleanWear(wear) : oldWear.get(prefix) ?? null;
    return { prefix, model, airport, base, status, ...(condition ? { wear: condition } : {}) };
  });
  const wearAt = wearRead ? now.toISOString() : fleetOut.some(p => p.wear) && typeof previous?.wearAt === "string" ? previous.wearAt : null;

  // Pilotos e voos são opcionais: se a leitura falhar, mantemos o que já estava publicado.
  const pilots = data.pilots === undefined || data.pilots === null ? null : cleanPilots(data.pilots);
  const newFlights = data.flights === undefined || data.flights === null ? null : cleanFlights(data.flights);
  const merged = new Map((previous?.flights || []).map(f => [flightKey(f), Number.isFinite(f.revenue) ? withFuel(f) : f]));
  const observed = new Set([...merged.values()].map(operationalKey));
  let added = 0;
  for (const read of newFlights || []) {
    let f = read;
    const key = operationalKey(f);
    if (f.revenue === null && observed.has(key)) continue;
    if (!merged.has(flightKey(f))) {
      // Sem o arquivo privado, recupera o histórico operacional público sem duplicar os voos relidos.
      const recovered = [...merged].find(([, old]) => !Number.isFinite(old.revenue) && operationalKey(old) === key);
      if (recovered) {
        merged.delete(recovered[0]);
        // A versão pública já tinha a nota de pouso: ela continua no voo completo.
        if (landingValue(recovered[1].landing) && !landingValue(f.landing)) f = { ...f, landing: recovered[1].landing };
      } else added++;
      merged.set(flightKey(f), f);
      observed.add(key);
    }
  }
  const flights = withLandings([...merged.values()], data.landings).sort((a, b) => b.date.localeCompare(a.date)).slice(0, maxStoredFlights);
  const today = now.toISOString().slice(0, 10);
  const oldSeen = isRecord(previous?.routesSeen) ? previous.routesSeen : {};
  const routesSeen = {};
  for (const r of finalRoutes) {
    const key = seenKey(r), known = [oldSeen[key], routesSeenSeed[key]].find(day => typeof day === "string" && isoDay.test(day));
    routesSeen[key] = known || today;
  }

  return {
    snapshot: {
      capturedAt: now.toISOString(),
      reportedFleet: data.reportedFleet,
      fleet: fleetOut,
      ...(wearAt ? { wearAt } : {}),
      routes: finalRoutes.map(({ origin, destination, code }) => ({ origin, destination, code })),
      hubs,
      pilots: pilots || previous?.pilots || [],
      pilotsCapturedAt: pilots ? now.toISOString() : previous?.pilotsCapturedAt || null,
      flights,
      // Primeiro dia em que o histórico de voos foi lido: o ranking por voos vale a partir daqui.
      flightsSince: previous?.flightsSince || (newFlights ? (flights.at(-1)?.date || today) : null),
      routesSeen,
    },
    report: { pilotsRead: Boolean(pilots), pilotsInvalid: data.pilots != null && !pilots,
      flightsRead: Boolean(newFlights), flightsInvalid: data.flights != null && !newFlights, flightsAdded: added,
      routesKept: kept, routesUncertain: { total: unsure.length, kept: unsure.filter(r => published.has(routeKey(r))).length,
        codes: unsure.map(r => r.code) }, basesKept },
  };
}
