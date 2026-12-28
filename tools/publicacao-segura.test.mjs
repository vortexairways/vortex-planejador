/*
 * © 2026 Titanocs · Vortex Airways. Todos os direitos reservados. / All rights reserved.
 * Programa de computador protegido por direito autoral (Lei 9.609/98 e Lei 9.610/98). Proibida a cópia, a reprodução
 * ou a adaptação, no todo ou em parte, sem autorização escrita do titular.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fuelStats, percentageMonitor, profitRanking, publicFuel, publicFuelMinimum, publicSnapshot, routeEarnings } from "../coletor/publicacao.mjs";
import { buildSnapshot, routesKept, routesNote } from "../coletor/dados.mjs";

// fuel: combustível utilizado no voo (as "lbs" do histórico do PilOps).
const flight = (date, revenue, fuel = 100, model = "Test Plane") => ({ pilot: "Piloto", prefix: "NABCDE", model,
  origin: "LEMD", destination: "KRDU", date, minutes: 60, nm: 3000, revenue, fuel });
const base = { capturedAt: "2026-11-10T12:00:00Z", reportedFleet: 1,
  fleet: [{ prefix: "NABCDE", model: "Test Plane", airport: "LEMD", base: "LEMD", status: "Disponivel" }],
  hubs: ["LEMD"], routes: [{ origin: "LEMD", destination: "KRDU", code: "VTX0001" }], pilots: [], flights: [],
};

test("voo concluído com pagamento oculto entra sem inventar receita nem duplicar a leitura completa", () => {
  const existing = flight("2026-11-09", 1234, 900);
  const masked = flight("2026-11-10", null, null);
  const partial = buildSnapshot({ ...base, flights: [{ ...existing, revenue: null, fuel: null }, masked] }, { ...base, flights: [existing] });
  assert.equal(partial.report.flightsAdded, 1);
  assert.deepEqual(partial.snapshot.flights.map(row => row.revenue), [null, 1234]);
  const complete = buildSnapshot({ ...base, flights: [flight("2026-11-10", 4567, 1200)] }, partial.snapshot);
  assert.equal(complete.report.flightsAdded, 0);
  assert.deepEqual(complete.snapshot.flights.map(row => row.revenue), [4567, 1234]);
});
const forbidden = new Set(["revenue", "payload", "price", "activeFlights", "activeFlightsCapturedAt", "balance", "value", "reference"]);
function audit(value) {
  if (Array.isArray(value)) return value.forEach(audit);
  if (value && typeof value === "object") for (const [key, child] of Object.entries(value)) {
    assert.ok(!forbidden.has(key), "campo privado publicado: " + key); audit(child);
  }
}

test("JSON público exclui valores, cargas, voos em andamento e campos imprevistos", () => {
  const source = { ...base, balance: 9876543.21, activeFlights: [{ pilot: "Sigilo" }], activeFlightsCapturedAt: base.capturedAt,
    flights: [flight("2026-11-10", 53123.47)] };
  const safe = publicSnapshot(source);
  audit(safe);
  assert.equal(safe.flights.length, 1); assert.equal(safe.flights[0].paid, true);
  assert.ok(!JSON.stringify(safe).includes("53123.47"));
  assert.ok(!JSON.stringify(safe).includes("Sigilo"));
});

test("variação compara o P$ por voo com a mediana anterior, sem publicar a referência absoluta", () => {
  const result = percentageMonitor([flight("2026-11-10", 180), flight("2026-11-09", 200)]);
  assert.equal(result.groups[0].change, -0.1); assert.equal(result.groups[0].state, "queda"); audit(result);
  // O combustível gasto não entra na conta: mesma receita com outro consumo continua estável.
  const stable = percentageMonitor([flight("2026-11-10", 200, 50), flight("2026-11-09", 200, 100)]);
  assert.equal(stable.groups[0].change, 0);
  const rise = percentageMonitor([flight("2026-11-10", 240), flight("2026-11-09", 200)]);
  assert.equal(rise.groups[0].change, 0.2); assert.equal(rise.groups[0].state, "alta");
});

test("comparações não misturam modelos nem incluem traslados sem receita", () => {
  const result = percentageMonitor([flight("2026-11-10", 0), flight("2026-11-09", 200), flight("2026-11-08", 100, 100, "Outro modelo")]);
  assert.equal(result.readCount, 2); assert.equal(result.groups.length, 2);
  assert.ok(result.groups.every(group => group.change === null && group.state === "unico"));
});

test("uma coleta posterior não recoloca valores financeiros nem voos em andamento na publicação", () => {
  const raw = buildSnapshot({ ...base, flights: [flight("2026-11-09", 200)] }, null).snapshot;
  const next = buildSnapshot({ ...base, activeFlights: [{ pilot: "Sigilo" }], flights: [flight("2026-11-10", 180)] }, raw).snapshot;
  const safe = publicSnapshot(next); audit(safe);
  assert.equal(safe.flights.length, 2);
  assert.equal("revenueMonitor" in safe, false);
  assert.equal(percentageMonitor(next.flights).groups[0].change, -0.1);
  assert.equal(next.flights[0].revenue, 180); assert.equal("activeFlights" in next, false);
});

test("sem cache local, reler um voo já público o enriquece sem duplicar o histórico", () => {
  const previous = publicSnapshot({ ...base, flights: [flight("2026-11-09", 200)] });
  const next = buildSnapshot({ ...base, flights: [flight("2026-11-09", 200), flight("2026-11-10", 180)] }, previous);
  assert.equal(next.snapshot.flights.length, 2); assert.equal(next.report.flightsAdded, 1);
  audit(publicSnapshot(next.snapshot));
});

test("voos antigos com o combustível em payload viram fuel no arquivo privado", () => {
  const { fuel, ...legacy } = flight("2026-11-09", 200, 1234);
  const raw = buildSnapshot({ ...base, flights: [{ ...legacy, payload: 1234 }] }, null).snapshot;
  assert.equal(raw.flights[0].fuel, 1234); assert.equal("payload" in raw.flights[0], false);
  const next = buildSnapshot({ ...base, flights: [flight("2026-11-10", 180, 999)] }, { ...raw, flights: [{ ...legacy, payload: 1234 }] }).snapshot;
  assert.deepEqual(next.flights.map(f => f.fuel), [999, 1234]);
  assert.ok(next.flights.every(f => !("payload" in f)));
});

test("catálogo publicado não contém preços e a interface não oferece valores ou voos em andamento", () => {
  const catalog = readFileSync(new URL("../docs/aeronaves.js", import.meta.url), "utf8");
  const html = readFileSync(new URL("../docs/index.html", import.meta.url), "utf8");
  const planner = readFileSync(new URL("../docs/planner.js", import.meta.url), "utf8");
  assert.ok(!catalog.includes("price") && !catalog.includes("P$"));
  assert.ok(!html.includes('id="live-card"'));
  assert.ok(!planner.includes("flight.revenue") && !planner.includes("flight.payload") && !planner.includes("money("));
});

test("renda em P$ não é publicada: nem por voo nem como mediana (fica só na versão dos admins, cifrada)", () => {
  const flights = [flight("2026-11-10", 71234.5, 100), flight("2026-11-09", 81234.5, 100), flight("2026-11-08", 91234.5, 50)];
  const safe = publicSnapshot({ ...base, flights });
  assert.equal("revenueEstimates" in safe, false);
  const text = JSON.stringify(safe);
  // O consumo (lb/h e lb/nm em fuelStats) continua público; P$ não, nem a mediana (81234,5).
  for (const word of ["perFlight", "revenue\"", "71234", "81234", "91234"]) assert.ok(!text.includes(word), word);
  const site = readFileSync(new URL("../docs/dados.json", import.meta.url), "utf8");
  assert.ok(!site.includes("revenueEstimates") && !site.includes("perFlight"));
  const planner = readFileSync(new URL("../docs/planner.js", import.meta.url), "utf8");
  for (const word of ["revenueEstimates", "Renda estimada", "Melhor enchimento", "fillExtension", "encher"]) {
    assert.ok(!planner.includes(word), "o planejador público ainda cita " + word);
  }
});

test("consumo publicado vem do combustível utilizado, sem voo, piloto ou data", () => {
  const flights = [flight("2026-11-10", 300, 9000), flight("2026-11-09", 100, 12000), flight("2026-11-08", 0, 6000),
    { ...flight("2026-11-07", 200, 500), minutes: 20 }, flight("2026-11-06", 400, 30000, "Outro modelo")];
  const result = fuelStats(flights);
  const model = result.models.find(item => item.model === "Test Plane");
  // Traslado entra no consumo do modelo; voo de menos de 30 minutos não.
  assert.deepEqual({ ...model }, { model: "Test Plane", count: 3, perHour: 9000, perNm: 3 });
  const route = result.routes.find(item => item.model === "Test Plane");
  // Na rota, só voos pagos (inclusive o curto): mediana de 500, 9000 e 12000.
  assert.deepEqual({ ...route }, { origin: "LEMD", destination: "KRDU", model: "Test Plane", count: 3, fuel: 9000 });
  assert.equal(fuelStats([{ ...flight("2026-11-10", 100), fuel: undefined, payload: 4321 }]).routes[0].fuel, 4321);
  const text = JSON.stringify(result);
  assert.ok(!text.includes("Piloto") && !text.includes("2026-11") && !text.includes("NABCDE"));
  audit(result);
});

test("voo novo sai no site sem receita nem combustível, e quem o relê recupera o P$", () => {
  const privateSnapshot = buildSnapshot({ ...base, flights: [flight("2026-11-10", 200, 90)] }, null, new Date("2026-11-10T12:00:00Z")).snapshot;
  const published = publicSnapshot(privateSnapshot);
  // O dono lê a Vortex (com o P$ e o combustível que a página mostra) partindo do dados.json público.
  const owner = buildSnapshot({ ...base, flights: [flight("2026-11-11", 210, 95), flight("2026-11-10", 200, 90)] }, published,
    new Date("2026-11-11T12:00:00Z"));
  assert.ok(owner);
  const ownerPublished = publicSnapshot(owner.snapshot);
  audit(ownerPublished);
  assert.ok(ownerPublished.flights.every(item => !("fuel" in item) && !("revenue" in item)));
  assert.deepEqual(ownerPublished.flights.map(item => item.date).sort(), ["2026-11-10", "2026-11-11"]);
  // Se o voo ainda estiver entre os 10 últimos, a nova leitura devolve o P$ a ele.
  const reread = buildSnapshot({ ...base, flights: [flight("2026-11-11", 210, 95)] }, ownerPublished, new Date("2026-11-11T13:00:00Z")).snapshot;
  assert.equal(reread.flights.filter(item => item.date === "2026-11-11").length, 1);
  assert.equal(reread.flights.find(item => item.date === "2026-11-11").revenue, 210);
});

test("rotas: lista sem o total da página não apaga a malha publicada; lista confirmada vale", () => {
  // Segunda revisão do Codex (28/11/2026): uma leitura de 20 das 39 rotas, sem o total, substituía a malha.
  const routes = (count, from = 1) => Array.from({ length: count }, (_, i) => ({ origin: "LEMD", destination: "KRDU", code: "VTX" + (i + from) }));
  const published = { ...buildSnapshot(base, null).snapshot, routes: routes(39) };
  let out = buildSnapshot({ ...base, routes: routes(20) }, published);
  assert.equal(out.snapshot.routes.length, 39, "ficam as 39 publicadas");
  assert.match(out.report.routesKept, /não tem 19 das 39 rotas publicadas/);
  assert.equal(out.snapshot.fleet.length, base.fleet.length, "o resto da leitura segue publicado");
  out = buildSnapshot({ ...base, routes: routes(39, 100) }, published);
  assert.equal(out.snapshot.routes[0].code, "VTX1", "mesmo tamanho com outras rotas também não substitui");
  assert.equal(out.snapshot.routes.length, 78, "as ativas novas que a página mostrou entram junto com as publicadas");
  // Quarta revisão do Codex: sem o total, nem duas a menos saem (antes saíam): só a inativa mostrada pela página sai.
  out = buildSnapshot({ ...base, routes: routes(37) }, published);
  assert.equal(out.snapshot.routes.length, 39, "sem o total, rota que só não apareceu fica publicada");
  assert.match(out.report.routesKept, /não tem 2 das 39 rotas publicadas/);
  out = buildSnapshot({ ...base, routes: routes(20), routesConfirmed: true }, published);
  assert.equal(out.snapshot.routes.length, 20, "confirmada pelo total da página, vale mesmo com muitas a menos");
  out = buildSnapshot({ ...base, routes: [], routesConfirmed: true }, published);
  assert.equal(out.snapshot.routes.length, 39, "nenhuma rota ativa, sem as inativas mostradas, não substitui a malha");
  // Quarta revisão do Codex: total do painel confirmado e todas mostradas inativas: a malha vazia vale.
  out = buildSnapshot({ ...base, routes: [], routesConfirmed: true, routesInactive: routes(39) }, published);
  assert.equal(out.snapshot.routes.length, 0, "a última rota desativada sai de verdade");
  assert.equal(out.report.routesKept, null);
  assert.match(routesKept({ routes: [] }, published), /nenhuma rota ativa/);
  assert.equal(buildSnapshot({ ...base, routes: routes(1) }, null).report.routesKept, null, "primeira coleta não tem com o que comparar");
});

// Terceira revisão do Codex (28/11/2026): inativa confirmada é prova; ausência não é.
test("rotas: inativa que a página mostrou sai mesmo sem o total; a que só não apareceu fica", () => {
  const routes = (count, from = 1) => Array.from({ length: count }, (_, i) => ({ origin: "LEMD", destination: "KRDU", code: "VTX" + (i + from) }));
  const published = { ...buildSnapshot(base, null).snapshot, routes: routes(10) };
  // Três inativas explícitas, sem total: antes contavam como "faltando" e ficavam publicadas.
  let out = buildSnapshot({ ...base, routes: routes(7), routesInactive: routes(3, 8) }, published);
  assert.equal(out.report.routesKept, null);
  assert.deepEqual(out.snapshot.routes.map(r => r.code), routes(7).map(r => r.code));
  // Lista parcial (sem total) com uma inativa explícita: as ausentes ficam, a inativa sai.
  out = buildSnapshot({ ...base, routes: routes(3), routesInactive: routes(1, 10) }, published);
  assert.match(out.report.routesKept, /não tem 6 das 10 rotas publicadas/);
  assert.deepEqual(out.snapshot.routes.map(r => r.code), routes(9).map(r => r.code));
  // Inativa com outro trecho (mesmo código) não derruba a publicada; lixo na lista é ignorado.
  out = buildSnapshot({ ...base, routes: routes(3), routesInactive: [{ origin: "SBGR", destination: "SBKP", code: "VTX10" }, { code: "x" }] },
    published);
  assert.equal(out.snapshot.routes.length, 10);
});

test("hangares parciais: aeronave sem hangar na leitura fica com a base publicada; leitura completa vale", () => {
  const published = buildSnapshot(base, null).snapshot;
  const noBase = { ...base, fleet: [{ ...base.fleet[0], base: null }] };
  let out = buildSnapshot(noBase, published);
  assert.equal(out.snapshot.fleet[0].base, "LEMD");
  assert.equal(out.report.basesKept, 1);
  assert.match(routesNote(out.report), /^Hangares: a leitura veio parcial; 1 aeronave ficou com a base publicada\.$/);
  out = buildSnapshot({ ...noBase, basesConfirmed: true, basesSeen: ["LEMD"] }, published);
  assert.equal(out.snapshot.fleet[0].base, null, "hangares completos e o hangar dela lido: saiu do hangar de verdade");
  assert.equal(out.report.basesKept, 0);
  // Quarta revisão do Codex: completo, mas o hangar da base publicada não apareceu na leitura: fica a base publicada.
  out = buildSnapshot({ ...noBase, basesConfirmed: true, basesSeen: ["SBGR"] }, published);
  assert.equal(out.snapshot.fleet[0].base, "LEMD");
  assert.equal(out.report.basesKept, 1);
});

test("rotas incertas (\"Vaga lotada\" na visão do dono) só ficam se já estavam publicadas como ativas", () => {
  const published = { ...buildSnapshot(base, null).snapshot,
    routes: [{ origin: "LEMD", destination: "EFHK", code: "VTX0090" }, { origin: "ENTC", destination: "HLLM", code: "VTX0000" }] };
  const reading = { ...base, routesConfirmed: true, routes: [
    { origin: "LEMD", destination: "EFHK", code: "VTX0090", uncertain: true },
    { origin: "SBGR", destination: "SBKP", code: "VTX0777", uncertain: true },
    { origin: "ENTC", destination: "HLLM", code: "VTX0000" }] };
  const out = buildSnapshot(reading, published);
  assert.deepEqual(out.snapshot.routes.map(r => r.code), ["VTX0090", "VTX0000"]);
  assert.ok(out.snapshot.routes.every(r => !("uncertain" in r)), "a marca não vai para o site");
  assert.deepEqual(out.report.routesUncertain, { total: 2, kept: 1, codes: ["VTX0090", "VTX0777"] });
  assert.match(routesNote(out.report), /^Rotas: 2 rotas mostram .*status \(VTX0090, VTX0777\).*1 seguem como estavam publicadas e 1 ficam de fora/);
  assert.equal(routesNote(buildSnapshot({ ...base, routesConfirmed: true }, published).report), null);
});

test("consumo público: só grupos com 3 voos ou mais, arredondados; o site publicado já segue a regra", () => {
  // Revisão do Codex (28/11/2026): num grupo de um voo só, a mediana era o combustível exato de um voo público.
  const three = [flight("2026-11-10", 300, 9040), flight("2026-11-09", 100, 12000), flight("2026-11-08", 200, 8000)];
  const lone = flight("2026-11-07", 200, 7777, "Avião raro");
  const safe = publicSnapshot({ ...base, flights: [...three, lone] }).fuelStats;
  assert.deepEqual(safe.routes.map(item => [item.model, item.count, item.fuel]), [["Test Plane", 3, 9000]]);
  assert.deepEqual(safe.models.map(item => item.model), ["Test Plane"]);
  assert.ok(!JSON.stringify(safe).includes("7777") && !JSON.stringify(safe).includes("Avião raro"));
  const model = safe.models[0];
  assert.equal(model.perHour % 50, 0);
  assert.equal(model.perNm * 2, Math.round(model.perNm * 2));
  // O que vem da coleta anterior também passa pela regra.
  const old = { routes: [{ origin: "LEMD", destination: "KRDU", model: "X", count: 1, fuel: 5123 }], models: [{ model: "X", count: 2, perHour: 1234, perNm: 3.3 }] };
  assert.deepEqual(publicFuel(old), { routes: [], models: [] });
  assert.deepEqual(publicFuel(null), { routes: [], models: [] });
  const site = JSON.parse(readFileSync(new URL("../docs/dados.json", import.meta.url), "utf8")).fuelStats;
  for (const item of [...site.routes, ...site.models]) assert.ok(item.count >= publicFuelMinimum, JSON.stringify(item));
  for (const item of site.routes) assert.equal(item.fuel % 100, 0);
});

test("o público não recebe a posição nem os índices das rotas mais rentáveis", () => {
  const leg = (origin, destination, date, revenue, minutes, model = "Test Plane") =>
    ({ pilot: "Piloto", prefix: "NABCDE", model, origin, destination, date, minutes, nm: 500, revenue, fuel: 100 });
  const flights = [
    leg("LEMD", "KRDU", "2026-11-10", 91234, 480), leg("LEMD", "KRDU", "2026-11-08", 88765, 470, "Outro"),
    leg("SBGR", "SBRJ", "2026-11-09", 15432, 50), leg("SBGR", "SBRJ", "2026-11-07", 14876, 55),
    leg("KRDU", "LEMD", "2026-11-06", 61111, 430),
    leg("SBRJ", "SBGR", "2026-11-05", 0, 50), // traslado: não entra
    leg("SBKP", "SBGR", "2026-11-04", 7000, 0), // sem tempo: não entra
  ];
  const ranking = profitRanking(flights);
  const earnings = routeEarnings(flights);
  const value = pair => earnings.find(item => item.origin + "-" + item.destination === pair);
  assert.equal(value("LEMD-KRDU").count, 2);
  assert.equal(value("LEMD-KRDU").perFlight, (91234 + 88765) / 2);
  assert.ok(!earnings.some(item => item.origin === "SBRJ" || item.origin === "SBKP"), "traslado e voo sem tempo ficam de fora");
  const byHour = [...earnings].sort((a, b) => b.perHour - a.perHour).map(item => item.origin + "-" + item.destination);
  const byFlight = [...earnings].sort((a, b) => b.perFlight - a.perFlight).map(item => item.origin + "-" + item.destination);
  assert.deepEqual(ranking.routes.map(item => item.origin + "-" + item.destination), byHour);
  assert.deepEqual(ranking.routes.map(item => item.byHour), [1, 2, 3]);
  assert.deepEqual([...ranking.routes].sort((a, b) => a.byFlight - b.byFlight).map(item => item.origin + "-" + item.destination), byFlight);
  assert.equal(ranking.readCount, 5);
  audit(ranking);
  const snapshot = publicSnapshot({ ...base, flights, profitRanking: ranking, revenueMonitor: percentageMonitor(flights) });
  assert.equal("profitRanking" in snapshot, false);
  assert.equal("revenueMonitor" in snapshot, false);
  const text = JSON.stringify(snapshot);
  for (const secret of ["91234", "88765", "15432", "14876", "61111", "perFlight"]) assert.ok(!text.includes(secret), secret);
  assert.deepEqual(Object.keys(ranking.routes[0]).sort(), ["byFlight", "byHour", "count", "destination", "lastDate", "origin"]);
  // Sem voos pagos (sincronização sem a chave), a lista vem vazia: quem sincroniza mantém a anterior.
  assert.deepEqual(profitRanking(flights.map(({ revenue, ...rest }) => rest)), { readCount: 0, routes: [] });
});

test("rotas novas: cada rota guarda o dia em que apareceu; a data antiga segue e a rota nova ganha o dia da leitura", () => {
  const now = new Date("2026-12-10T12:00:00Z");
  const reading = { ...base, routes: [{ origin: "LEMD", destination: "KRDU", code: "VTX0001" }, { origin: "UUWW", destination: "GCTS", code: "VTX0000" },
    { origin: "SBGL", destination: "SBKP", code: "VTX0009" }], routesConfirmed: true };
  const first = buildSnapshot(reading, { ...base, routesSeen: { "LEMD-KRDU": "2026-11-20" } }, now).snapshot;
  assert.deepEqual(first.routesSeen, { "LEMD-KRDU": "2026-11-20", "UUWW-GCTS": "2026-11-27", "SBGL-SBKP": "2026-12-10" });
  // 22h10 do dia 10 em Brasília já é dia 11 em Londres: vale o dia de Brasília.
  assert.equal(buildSnapshot(reading, base, new Date("2026-12-11T01:10:00Z")).snapshot.routesSeen["SBGL-SBKP"], "2026-12-10");
  // Sem datas anteriores (publicação antiga), as rotas da malha de 03/12 voltam com a data do histórico do site.
  const fresh = buildSnapshot(reading, base, now).snapshot;
  assert.equal(fresh.routesSeen["LEMD-KRDU"], "2026-11-04");
  const safe = publicSnapshot(first);
  assert.deepEqual(safe.routesSeen, first.routesSeen);
  assert.deepEqual(publicSnapshot({ ...first, routesSeen: { "LEMD-KRDU": "ontem", "XXXX-YYYY": "2026-12-01" } }).routesSeen, {});
});

test("site com CSP e sem script embutido; balões do mapa só com texto (11/12/2026)", () => {
  const html = readFileSync(new URL("../docs/index.html", import.meta.url), "utf8");
  const planner = readFileSync(new URL("../docs/planner.js", import.meta.url), "utf8");
  const csp = /<meta http-equiv="Content-Security-Policy" content="([^"]+)">/.exec(html)?.[1] ?? "";
  assert.match(csp, /script-src 'self' https:\/\/unpkg\.com(;|$)/, "scripts só do próprio site e do Leaflet");
  assert.doesNotMatch(csp, /script-src[^;]*'unsafe-(inline|eval)'/);
  assert.match(csp, /object-src 'none'/);
  assert.equal(/<script>/.test(html), false, "script embutido seria bloqueado pela CSP");
  assert.equal(/\son[a-z]+="/.test(html), false, "atributo on... seria bloqueado pela CSP");
  // O Leaflet trata texto em balão como HTML: só elemento montado por element() (textContent).
  const tips = [...planner.matchAll(/\.(?:bindTooltip|setTooltipContent|bindPopup|setPopupContent)\((.{0,40})/g)].map(m => m[1].trim());
  assert.ok(tips.length >= 5);
  // Aceita: element(...), a variável tip (um element), "" (vazio) e () => função que monta o elemento (parkPopup/crowdedPopup).
  for (const arg of tips) assert.match(arg, /^(element\(|tip,|"",|\(\) => (parkPopup|crowdedPopup)\()/, "balão com texto cru: " + arg);
});

test("revisão do Codex (27/12): avião que faltou na leitura parcial fica marcado; P$ corrigido troca o voo; distância separa", async () => {
  const { buildSnapshot } = await import("../coletor/dados.mjs");
  const plane = (prefix, airport = "LEMD", status = "Sem alerta no cartão") => ({ prefix, model: "Boeing 747-8", airport, base: null, status });
  const flight = extra => ({ pilot: "Piloto", prefix: "N1", model: "Boeing 747-8", origin: "LEMD", destination: "KRDU", date: "2026-12-26", minutes: 500, nm: 3500.5, fuel: 1, revenue: 100, ...extra });
  const input = extra => ({ fleet: [plane("N1")], reportedFleet: 2, routes: [{ origin: "LEMD", destination: "KRDU", code: "VTX1" }], routesConfirmed: true, hubs: ["LEMD"], pilots: null, flights: null, ...extra });
  const previous = { capturedAt: "2026-12-27T10:00:00Z", fleet: [plane("N1"), plane("N2", "KRDU", "Atenção em motor")], routes: [], flights: [flight({ landing: 90 })] };
  const states = out => out.snapshot.fleet.map(p => p.prefix + ":" + p.status).join();
  const partial = buildSnapshot(input(), previous);
  assert.equal(states(partial), "N1:Sem alerta no cartão,N2:SEM LEITURA · Atenção em motor");
  assert.deepEqual(partial.report.fleetKept, ["N2"]);
  assert.equal(states(buildSnapshot(input(), partial.snapshot)), states(partial), "a marca não se repete");
  assert.equal(states(buildSnapshot(input({ reportedFleet: 1 }), partial.snapshot)), "N1:Sem alerta no cartão", "lista completa confirma a saída");
  const flights = list => buildSnapshot(input({ flights: list }), previous).snapshot.flights.map(f => [f.nm, f.revenue, f.landing ?? null]);
  assert.deepEqual(flights([flight({ revenue: 120 })]), [[3500.5, 120, 90]]);
  assert.deepEqual(flights([flight({ revenue: null })]), [[3500.5, 100, 90]]);
  assert.equal(flights([flight({ nm: 3700 })]).length, 2);
});
