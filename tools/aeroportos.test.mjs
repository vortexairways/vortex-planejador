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
});
