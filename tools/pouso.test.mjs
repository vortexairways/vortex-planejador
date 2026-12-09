/*
 * © 2026 Titanocs · Vortex Airways. Todos os direitos reservados. / All rights reserved.
 * Programa de computador protegido por direito autoral (Lei 9.609/98 e Lei 9.610/98). Proibida a cópia, a reprodução
 * ou a adaptação, no todo ou em parte, sem autorização escrita do titular.
 */
// Nota de pouso do PilOps (pedido do Rafael, 09/12/2026): lida pela extensão na página de cada voo, guardada no voo do
// histórico e usada no ranking "Melhores pousos do mês" do mapa.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { buildSnapshot, withLandings, withPublished } from "../coletor/dados.mjs";
import { publicSnapshot } from "../coletor/publicacao.mjs";

const flight = (pilot, origin, destination, date, nm, extra = {}) => ({ pilot, prefix: "NC2MKY", model: "Douglas MD-11",
  origin, destination, date, minutes: 388, nm, fuel: 75155, revenue: 7482011.23, ...extra });
const base = { capturedAt: "2026-12-09T12:00:00Z", reportedFleet: 1, hubs: ["UTAA"],
  fleet: [{ prefix: "NC2MKY", model: "Douglas MD-11", airport: "RODN", base: "UTAA", status: "Sem alerta no cartão" }],
  routes: [{ origin: "UTAA", destination: "RODN", code: "VTX0001" }], pilots: [], flights: [] };
// Como a extensão manda: piloto, rota, avião, distância (com as casas da API) e a nota.
const landing = (pilot, origin, destination, nm, score) => ({ pilot, origin, destination, prefix: "NC2MKY", nm, landing: score, at: "2026-12-09T10:00:00Z" });

test("nota vai para o voo de mesmo piloto, rota, avião e distância; inválida ou sem par fica de fora", () => {
  const flights = [flight("astronauta", "UTAA", "RODN", "2026-12-09", 3513.53), flight("astronauta", "RODN", "UTAA", "2026-12-08", 3490.1)];
  const out = withLandings(flights, [
    landing("astronauta", "UTAA", "RODN", 3513.528105, 76.28234),
    landing("astronauta", "RODN", "UTAA", 3400, 90),
    landing("astronauta", "RODN", "UTAA", 3490.1, 140),
    { pilot: "x y", origin: "RODN", destination: "UTAA", prefix: "NC2MKY", nm: 3490.1, landing: 80 },
  ]);
  assert.equal(out[0].landing, 76.28);
  assert.equal(out[1].landing, undefined);
  assert.equal(withLandings(flights, null), flights);
});

test("a nota entra no histórico, é publicada e não se perde em coletas sem ela", () => {
  const read = { ...base, flights: [flight("astronauta", "UTAA", "RODN", "2026-12-09", 3513.53)],
    landings: [landing("astronauta", "UTAA", "RODN", 3513.528, 76.28234)] };
  const first = buildSnapshot(read, base).snapshot;
  assert.equal(first.flights[0].landing, 76.28);
  const shown = publicSnapshot(first);
  assert.equal(shown.flights[0].landing, 76.28);
  assert.equal(shown.flights[0].revenue, undefined);
  // Coleta seguinte sem notas (extensão antiga ou PilOps fora do ar): a nota fica.
  const later = buildSnapshot({ ...base, flights: read.flights }, first).snapshot;
  assert.equal(later.flights[0].landing, 76.28);
  // Sem o arquivo privado: a versão pública com nota é trocada pela completa sem perder a nota.
  const recovered = buildSnapshot({ ...base, flights: read.flights }, shown).snapshot;
  assert.equal(recovered.flights.length, 1);
  assert.equal(recovered.flights[0].landing, 76.28);
  assert.equal(recovered.flights[0].revenue, 7482011.23);
  // Voo antigo, fora da lista lida, ganha a nota quando ela chega depois.
  const old = buildSnapshot({ ...base, flights: [flight("Titanocs", "UTAA", "RODN", "2026-12-09", 3500)],
    landings: [landing("astronauta", "UTAA", "RODN", 3513.53, 76.28)] }, { ...base, flights: [read.flights[0]] }).snapshot;
  assert.equal(old.flights.find(f => f.pilot === "astronauta").landing, 76.28);
  assert.equal(old.flights.find(f => f.pilot === "Titanocs").landing, undefined);
});

test("nota publicada passa para o histórico privado do mesmo voo", () => {
  const privateFlight = flight("astronauta", "UTAA", "RODN", "2026-12-09", 3513.53);
  const published = publicSnapshot({ ...base, flights: [{ ...privateFlight, landing: 76.28 }] });
  const merged = withPublished({ ...base, flights: [privateFlight] }, published);
  assert.equal(merged.flights[0].landing, 76.28);
  assert.equal(merged.flights[0].revenue, 7482011.23);
  const extra = withPublished({ ...base, flights: [] }, published);
  assert.equal(extra.flights[0].landing, 76.28);
});

test("melhores pousos do mês: média com pelo menos 2 pousos, empate pelo melhor pouso, melhor pouso do mês", () => {
  const source = readFileSync(new URL("../docs/comunidade.js", import.meta.url), "utf8");
  const community = vm.runInNewContext(source + "\nVortexCommunity;", {});
  const f = (pilot, date, landing, origin = "SBGL", destination = "LEMD") => ({ pilot, date, landing, origin, destination });
  const result = community.landingRanking([
    f("astronauta", "2026-12-09", 76.28), f("astronauta", "2026-12-08", 85.5),
    f("Titanocs", "2026-12-05", 85.88, "LEMD", "SBGL"), f("Titanocs", "2026-12-04", 69.02), f("Titanocs", "2026-12-01", 80.21),
    f("nassis89", "2026-12-07", 95), f("FabianoEgidio", "2026-12-02", 80.89), f("FabianoEgidio", "2026-12-03", 80.89),
    f("astronauta", "2026-11-30", 100), { pilot: "astronauta", date: "2026-12-06" },
  ], "2026-12");
  assert.deepEqual(JSON.parse(JSON.stringify(result.ranking.map(row => [row.position, row.name, Math.round(row.average * 100) / 100, row.landings]))),
    [[1, "astronauta", 80.89, 2], [2, "FabianoEgidio", 80.89, 2], [3, "Titanocs", 78.37, 3]]);
  assert.equal(result.scored, 8);
  assert.equal(result.best.pilot, "nassis89", "um pouso só não entra no ranking, mas conta como melhor pouso do mês");
  assert.equal(community.landingRanking([], "2026-12").ranking.length, 0);
});

test("mapa mostra os melhores pousos do mês no painel do ranking", () => {
  const planner = readFileSync(new URL("../docs/planner.js", import.meta.url), "utf8");
  const leaders = planner.slice(planner.indexOf("function paintMissionLeaders()"), planner.indexOf("const missionColors"));
  assert.match(leaders, /VortexCommunity\.landingRanking\(flightLog/);
  assert.match(leaders, /Melhores pousos do mês/);
  assert.match(leaders, /Melhor pouso: @/);
});
