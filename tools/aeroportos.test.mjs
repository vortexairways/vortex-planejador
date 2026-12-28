/*
 * © 2026 Titanocs · Vortex Airways. Todos os direitos reservados. / All rights reserved.
 * Programa de computador protegido por direito autoral (Lei 9.609/98 e Lei 9.610/98). Proibida a cópia, a reprodução
 * ou a adaptação, no todo ou em parte, sem autorização escrita do titular.
 */
import { readFileSync } from "node:fs";
import vm from "node:vm";
import test from "node:test";
import assert from "node:assert/strict";

const read = name => readFileSync(new URL("../docs/" + name, import.meta.url), "utf8");
const near = vm.runInNewContext(read("aeroportos-rede.js") + "\nairports;");

// 23/12/2026: LEMD → FVHA e FVHA → RJTT entraram na malha e ficaram fora do mapa, porque o PilOps usa o código antigo de
// Harare e o cadastro só tinha o atual. Falhou aqui? O código novo entra em "renamed", de gerar-aeroportos-rede.mjs.
test("todo aeroporto da malha publicada tem coordenadas", () => {
  const all = vm.runInNewContext("const airports = {};" + read("aeroportos.js") + "\nairports;");
  const { routes, hubs, fleet } = JSON.parse(read("dados.json"));
  const codes = new Set([...hubs, ...routes.flatMap(route => [route.origin, route.destination]), ...fleet.map(plane => plane.airport)].filter(Boolean));
  assert.deepEqual([...codes].filter(code => !near[code] && !all[code]), []);
});

test("código antigo tem as coordenadas do atual e aponta para ele", () => {
  assert.equal(near.FVHA.city, "Harare");
  assert.ok(Math.abs(near.FVHA.lat + 17.93) < .1 && Math.abs(near.FVHA.lon - 31.09) < .1);
  assert.equal(near.FVHA.current, "FVRG");
  assert.equal("current" in near.LEMD, false);
});

test("rota com aeroporto desconhecido não aparece como falta de avião", () => {
  const page = read("planner.js"), from = page.indexOf("function routeCoverage("), to = page.indexOf("// Aeroportos restritos de uma rota", from);
  const coverage = vm.runInNewContext(page.slice(from, to) + "\nrouteCoverage;", { distance: () => null, fleet: [{ prefix: "N1", airport: "LEMD" }],
    rangeAllows: () => false, airportAllows: () => true, unavailable: () => false, reservationOf: () => null, aircraftCatalog: [{ name: "A", range: 9999 }],
    VortexNetwork: { airportReview: () => null } });
  assert.equal(coverage({ origin: "LEMD", destination: "ZZZZ" }).status, "cadastro");
  // Alcance de catálogo sobra, mas o tanque não leva o combustível do trecho (revisão do Codex, 27/12).
  const slice = (start, end) => page.slice(page.indexOf(start), page.indexOf(end, page.indexOf(start)));
  const planes = [{ prefix: "N1", model: "Curto", airport: "RJTT", status: "" }, { prefix: "N2", model: "Longo", airport: "RJTT", status: "AOG · Degradado em motor" },
    { prefix: "N3", model: "Longo", airport: "RJTT", status: "SEM LEITURA" }, { prefix: "N4", model: "Longo", airport: "LEMD", status: "" }];
  const world = vm.createContext({ fleet: planes, distance: () => 5800, rangeAllows: () => true, reservationOf: () => null, aircraftCatalog: [{ name: "Curto", range: 6000 }, { name: "Longo", range: 9000 }],
    blockEstimate: () => ({ minutes: 700, source: "x" }), planFuel: model => ({ overTank: model === "Curto" }), VortexNetwork: { airportReview: () => null } });
  vm.runInContext(slice("const unavailable =", "// Os estados vêm") + slice("const airportAllows =", "function returnButton(") + slice("const canFly =", "// Aeroportos da rede ao alcance") +
    slice("function routeCoverage(", "// Aeroportos restritos de uma rota") + slice("function circuitFrom(", "function scopeMatches(") + "\nconst hubs = new Set(), coverage = new Map(); this.out = { routeCoverage, circuitFrom, canFly };", world);
  const go = { origin: "RJTT", destination: "KRDU" }, back = { origin: "KRDU", destination: "RJTT" };
  const cover = world.out.routeCoverage(go);
  assert.deepEqual([cover.status, [...cover.free].map(p => p.prefix).join(), [...cover.options].map(o => o.name).join()], ["reposicionar", "N4", "Longo"], "AOG e sem leitura não contam como livres");
  assert.equal(world.out.canFly(planes[0], "RJTT", "KRDU"), false);
  const circuit = { legs: [go, back], miles: [5800, 5800], longest: 5800 };
  const turned = world.out.circuitFrom(circuit, "RJTT");
  assert.deepEqual([turned.ready.length, turned.capable.map(p => p.prefix).join(), turned.impossible], [0, "N4", null]);
  world.planFuel = (model, route) => ({ overTank: route.origin === "KRDU" });
  const stuck = world.out.circuitFrom(circuit, "RJTT");
  assert.deepEqual([stuck.anyCapable.length, stuck.impossible.origin], [0, "KRDU"], "diz qual perna nenhum avião faz");
});
