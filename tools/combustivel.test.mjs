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
  const a380 = fuel.estimate("Airbus A380", 315); // 25.000 × 330/60 = 137.500 + 2.063 (1,5%)
  assert.equal(a380.fuel, 139563); assert.equal(a380.trip, 137500); assert.equal(a380.margin, 2063);
  assert.equal(a380.overTank, false); assert.equal(a380.source, "catalogue"); assert.equal(a380.below, false);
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
  const name = "Airbus A380";
  const low = fuel.estimate(name, 200, { route: { fuel: 41400, count: 10 }, model: { perHour: 19500, count: 30 } });
  assert.equal(low.fuel, 90927); assert.equal(low.source, "catalogue"); assert.equal(low.below, true); assert.equal(low.count, 10); // 25.000 × 215/60 + 1,5%
  // Rota que gastou mais que a referência (avião pesado): vale a rota.
  const heavy = fuel.estimate(name, 315, { route: { fuel: 150000, count: 10 }, model: { perHour: 12000, count: 30 } });
  assert.equal(heavy.fuel, 152250); assert.equal(heavy.source, "route"); assert.equal(heavy.count, 10);
  // Consumo medido acima da referência: vale o medido.
  const measured = fuel.estimate(name, 315, { model: { perHour: 30000, count: 30 } });
  assert.equal(measured.fuel, 167475); assert.equal(measured.source, "model"); assert.equal(measured.burn, 30000);
  assert.equal(fuel.estimate(name, 315, { model: { perHour: 0, count: 1 } }).below, false);
  // Modelo sem ficha: só o medido.
  const unknown = fuel.estimate("Modelo novo", 60, { model: { perHour: 6000, count: 2 } });
  assert.equal(unknown.fuel, 8500); assert.equal(unknown.tank, null); assert.equal(unknown.overTank, false); // 6.000 × 75/60 + 1.000
  // Sem tempo, só com a rota: o gasto da rota.
  assert.equal(fuel.estimate("Douglas MD-11", null, { route: { fuel: 50000, count: 4 } }).fuel, 51000);
});

test("tanque e limite combinado seguem o Mercado de Aeronaves do PilOps", () => {
  const md11 = fuel.info("Douglas MD-11");
  assert.equal(md11.tank, 256900); assert.equal(md11.limit, 361323);
  const a400 = fuel.info("Airbus A400M");
  assert.equal(a400.tank, 111000); assert.equal(a400.limit, 142199);
  for (const plane of fleet) { const item = fuel.info(plane.model); assert.ok(item.limit > item.tank, plane.model); }
});

test("MD-11, A330 e 787-10: pelo peso e pelo tempo, perto dos planos do SimBrief só com passageiros", () => {
  // [modelo, minutos, táxi + viagem do plano, peso de pouso perto do usado na conta]
  for (const [name, minutes, plan] of [["Douglas MD-11", 739, 192200], ["Douglas MD-11", 553, 152700], ["Douglas MD-11", 541, 141600],
    ["Boeing 787-10 Dreamliner", 519, 101800], ["Boeing 787-10 Dreamliner", 548, 108200]]) {
    const error = fuel.estimate(name, minutes).trip / plan - 1;
    assert.ok(error > -0.06 && error < 0.08, name + " " + minutes + " min: " + (error * 100).toFixed(1) + "%");
  }
  const long = fuel.estimate("Douglas MD-11", 701, { model: { perHour: 12550, count: 30 }, timeSource: "pilops" });
  assert.ok(Math.abs(long.fuel - 194937) < 2500, String(long.fuel)); // RJTT → KRDU
  assert.equal(long.source, "weight"); assert.equal(long.margin, fuel.margin(long.trip));
});

test("carga toda no simulador: sempre mais combustível, perto dos planos cheios e dentro da decolagem máxima", () => {
  for (const [name, minutes, plan] of [["Douglas MD-11", 232, 69300], ["Douglas MD-11", 545, 174200], ["Douglas MD-11", 580, 188900],
    ["Airbus A330", 157, 35100], ["Airbus A330", 579, 126800], ["Boeing 787-10 Dreamliner", 497, 109800]]) {
    const row = fuel.estimate(name, minutes), error = row.fullFuel / (plan + fuel.margin(plan)) - 1;
    assert.ok(row.fullFuel > row.fuel && Math.abs(error) < 0.07, name + " " + minutes + " min: " + (error * 100).toFixed(1) + "%");
  }
});

test("por peso, voo longo demais: o peso dos passageiros não é cortado e o tanque estourado aparece (Codex, 03/12)", () => {
  const long = fuel.estimate("Airbus A330", 795, { timeSource: "catalog" });
  assert.equal(long.fuel, 177193); assert.equal(long.overTank, true); assert.equal(long.overTakeoff, true); // antes 167.062, dentro do tanque
  assert.ok(long.fullFuel >= long.fuel);
  const normal = fuel.estimate("Airbus A330", 579);
  assert.equal(normal.overTank, false); assert.equal(normal.overTakeoff, false);
  for (const name of ["Airbus A330", "Boeing 787-10 Dreamliner", "Douglas MD-11"]) {
    let last = 0;
    for (let minutes = 30; minutes < 1100; minutes += 10) {
      const row = fuel.estimate(name, minutes);
      assert.ok(row.fuel > last && row.fullFuel >= row.fuel, name + " " + minutes);
      last = row.fuel;
    }
  }
});

test("por peso, a rota que gastou mais ainda sobe a previsão e a que gastou menos não baixa", () => {
  const free = fuel.estimate("Douglas MD-11", 315);
  const up = fuel.estimate("Douglas MD-11", 315, { route: { fuel: 120000, count: 5 } });
  assert.equal(up.fuel, 121800); assert.equal(up.source, "route"); assert.equal(up.count, 5); assert.ok(up.fullFuel >= up.fuel);
  assert.equal(fuel.estimate("Douglas MD-11", 315, { route: { fuel: 41400, count: 5 } }).fuel, free.fuel);
});
