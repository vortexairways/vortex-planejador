/*
 * © 2026 Titanocs · Vortex Airways. Todos os direitos reservados. / All rights reserved.
 * Programa de computador protegido por direito autoral (Lei 9.609/98 e Lei 9.610/98). Proibida a cópia, a reprodução
 * ou a adaptação, no todo ou em parte, sem autorização escrita do titular.
 */
import { readFileSync } from "node:fs";
import vm from "node:vm";
import test from "node:test";
import assert from "node:assert/strict";

const fuel = vm.runInNewContext(readFileSync(new URL("../docs/combustivel.js", import.meta.url), "utf8") + "\nVortexFuel;");
const fleet = JSON.parse(readFileSync(new URL("../docs/dados.json", import.meta.url), "utf8")).fleet;

test("toda aeronave da frota publicada tem ficha de combustível", () => {
  for (const plane of fleet) assert.ok(fuel.info(plane.model), "sem ficha: " + plane.model);
});

test("sem histórico, previsão usa o catálogo: queima (viagem + 15 min de táxi e subida) + 1,5% de folga, no mínimo 1.000 lb", () => {
  const md11 = fuel.estimate("Douglas MD-11", 315); // 17.500 × 330/60 = 96.250 + 1.444 (1,5%)
  assert.equal(md11.fuel, 97694); assert.equal(md11.trip, 96250); assert.equal(md11.margin, 1444);
  assert.equal(md11.overTank, false); assert.equal(md11.source, "catalogue"); assert.equal(md11.below, false);
  assert.equal(fuel.estimate("Embraer E195", 61).fuel, 7080); // 4.800 × 76/60 = 6.080 + 1.000 (mínimo)
  assert.equal(fuel.estimate("Embraer E195", 600).overTank, true);
  assert.equal(fuel.estimate("Modelo desconhecido", 60), null);
  assert.equal(fuel.estimate("Douglas MD-11", null), null);
  assert.equal(fuel.reserveMinutes, 0);
});

test("regra da folga: 1,5% da queima, no mínimo 1.000 lb (a mesma do plano do SimBrief na Admin)", () => {
  assert.equal(fuel.margin(10000), 1000);
  assert.equal(fuel.margin(66667), 1000);
  assert.equal(fuel.margin(101411), 1521);
  assert.equal(fuel.margin(200000), 3000);
});

test("histórico da Vortex só sobe a previsão: nunca abaixo do consumo de referência", () => {
  // MD-11 LEMD → EFHK, 200 min no histórico, rota com mediana de 41.400 lb e modelo a 12.650 lb/h: vale a referência.
  const lemd = fuel.estimate("Douglas MD-11", 200, { route: { fuel: 41400, count: 10 }, model: { perHour: 12650, count: 30 } });
  assert.equal(lemd.fuel, 63708); assert.equal(lemd.source, "catalogue"); assert.equal(lemd.below, true); assert.equal(lemd.count, 10); // 17.500 × 215/60 + 1.000
  // Rota que gastou mais que a referência (avião pesado): vale a rota.
  const heavy = fuel.estimate("Douglas MD-11", 315, { route: { fuel: 110000, count: 10 }, model: { perHour: 12000, count: 30 } });
  assert.equal(heavy.fuel, 111650); assert.equal(heavy.source, "route"); assert.equal(heavy.count, 10); // 110.000 + 1.650
  // Consumo medido acima da referência: vale o medido.
  const measured = fuel.estimate("Douglas MD-11", 315, { model: { perHour: 20000, count: 30 } });
  assert.equal(measured.fuel, 111650); assert.equal(measured.source, "model"); assert.equal(measured.burn, 20000); // 20.000 × 330/60 + 1.650
  assert.equal(fuel.estimate("Douglas MD-11", 315, { model: { perHour: 0, count: 1 } }).below, false);
  // Modelo sem ficha: só o medido.
  const unknown = fuel.estimate("Modelo novo", 60, { model: { perHour: 6000, count: 2 } });
  assert.equal(unknown.fuel, 8500); assert.equal(unknown.tank, null); assert.equal(unknown.overTank, false); // 6.000 × 75/60 + 1.000
  // Sem tempo, só com a rota: o gasto da rota.
  assert.equal(fuel.estimate("Douglas MD-11", null, { route: { fuel: 50000, count: 4 } }).fuel, 51000);
});

test("tanque e limite combinado seguem o Mercado de Aeronaves do PilOps", () => {
  const md11 = fuel.info("Douglas MD-11");
  assert.equal(md11.tank, 256900); assert.equal(md11.limit, 361323);
  for (const plane of fleet) { const item = fuel.info(plane.model); assert.ok(item.limit > item.tank, plane.model); }
});

test("787-10 KRDU → SBGL: a duração de catálogo já inclui a margem fora do cruzeiro", () => {
  const model = { perHour: 13050, count: 4 };
  const name = "Boeing 787-10 Dreamliner";
  assert.equal(fuel.estimate(name, 530, { model, timeSource: "pilops" }).fuel, 120316);
  const catalog = fuel.estimate(name, 530, { model, timeSource: "catalog" });
  assert.equal(catalog.fuel, 117004);
  assert.equal(catalog.taxiMinutes, 0);
});
