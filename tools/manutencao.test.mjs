/*
 * © 2026 Titanocs · Vortex Airways. Todos os direitos reservados. / All rights reserved.
 * Programa de computador protegido por direito autoral (Lei 9.609/98 e Lei 9.610/98). Proibida a cópia, a reprodução
 * ou a adaptação, no todo ou em parte, sem autorização escrita do titular.
 */
// Alerta de manutenção (pedido do Rafael, 09/12/2026): horas de motor e ciclos de pneu e freio de cada avião, com os
// limites do PilOps, do PilOps até o planejador.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { buildSnapshot, fleetWear, wearLimits } from "../coletor/dados.mjs";
import { publicSnapshot } from "../coletor/publicacao.mjs";

const plain = value => JSON.parse(JSON.stringify(value));
const plane = (prefix, status = "Sem alerta no cartão") => ({ prefix, model: "Douglas MD-11", airport: "SBGL", base: "SBGL", status });
const base = { capturedAt: "2026-12-09T12:00:00Z", reportedFleet: 3, hubs: ["SBGL"],
  routes: [{ origin: "SBGL", destination: "LEMD", code: "VTX0001" }], pilots: [], flights: [],
  fleet: [plane("N6KZLB"), plane("N6D7I2"), plane("NE2XUQ")] };
// Como a lista de aeronaves da companhia chega do PilOps (campos conferidos em 09/12/2026).
const api = (registration, engineHours, tireCycles, brakeCycles, status = "AVAILABLE", category = "AIRLINERS") =>
  ({ registration, engineHours, tireCycles, brakeCycles, status, type: { category, name: "X", fuelCapacity: 1 }, id: "x", fuel: 1 });

test("limites do PilOps: motor por categoria, pneus 90 e freios 70 ciclos", () => {
  assert.deepEqual(plain(wearLimits), { engine: { PROPELLERS: 80, TURBOPROPS: 120, JETS: 160, AIRLINERS: 200 }, engineDefault: 80, tires: 90, brakes: 70 });
});

test("desgaste do PilOps entra na frota lida, com AOG e manutenção do próprio PilOps", () => {
  const fleet = fleetWear(base.fleet, [
    api("N6KZLB", 118.1727777, 16, 16),
    api("N6D7I2", 137.35, 30, 30, "AOG"),
    api("NOUTRO", 1, 1, 1),
    api("NE2XUQ", 69.08, 10, 10, "MAINTENANCE", "JETS"),
  ]);
  assert.deepEqual(plain(fleet[0].wear), { engine: 118.2, engineMax: 200, tires: 16, tiresMax: 90, brakes: 16, brakesMax: 70 });
  assert.equal(fleet[0].status, "Sem alerta no cartão");
  assert.equal(fleet[1].status, "AOG");
  assert.equal(fleet[2].status, "MANUTENÇÃO");
  assert.equal(fleet[2].wear.engineMax, 160, "jato: 160 h");
  // Lista ausente ou sem o avião: a frota fica como veio da página.
  assert.equal(fleetWear(base.fleet, null), base.fleet);
  assert.equal(fleetWear([plane("NZZZZZ")], [api("N6KZLB", 1, 1, 1)])[0].wear, undefined);
});

test("publicação leva horas e ciclos; sem leitura nova, fica a última de cada avião", () => {
  const read = { ...base, fleet: fleetWear(base.fleet, [api("N6KZLB", 118.2, 16, 16), api("N6D7I2", 170, 75, 30)]) };
  const first = buildSnapshot(read, base, new Date("2026-12-09T15:00:00Z")).snapshot;
  assert.equal(first.wearAt, "2026-12-09T15:00:00.000Z");
  assert.deepEqual(plain(first.fleet[1].wear), { engine: 170, engineMax: 200, tires: 75, tiresMax: 90, brakes: 30, brakesMax: 70 });
  assert.equal(first.fleet[2].wear, undefined, "avião fora da lista do PilOps fica sem números");
  const shown = publicSnapshot(first);
  assert.equal(shown.wearAt, first.wearAt);
  assert.deepEqual(plain(shown.fleet[0].wear), plain(first.fleet[0].wear));
  // Leitura sem horas e ciclos (extensão antiga, PilOps fora do ar): mantém os publicados e a hora deles.
  const later = buildSnapshot(base, first, new Date("2026-12-09T16:00:00Z")).snapshot;
  assert.equal(later.wearAt, first.wearAt);
  assert.deepEqual(plain(later.fleet[1].wear), plain(first.fleet[1].wear));
  // Números inválidos não entram.
  const bad = { ...base, fleet: [{ ...plane("N6KZLB"), wear: { engine: -1, engineMax: 200, tires: 1, tiresMax: 90, brakes: 1, brakesMax: 70 } },
    plane("N6D7I2"), plane("NE2XUQ")] };
  assert.equal(buildSnapshot(bad, base).snapshot.fleet[0].wear, undefined);
  assert.equal(publicSnapshot(buildSnapshot(base, base).snapshot).wearAt, undefined, "sem nenhum desgaste, sem wearAt");
});

test("planejador: amarelo a partir de 50% do limite, vermelho a partir de 80% ou em AOG, com quanto falta", () => {
  const planner = readFileSync(new URL("../docs/planner.js", import.meta.url), "utf8");
  const code = planner.slice(planner.indexOf("const wearNames = "), planner.indexOf("function renderMaintenance()"));
  const { maintenanceOf, maintenanceText } = vm.runInNewContext(code + "\n({ maintenanceOf, maintenanceText });",
    { T: pt => pt, locale: () => "pt-BR" });
  const wear = (engine, tires = 0, brakes = 0) => ({ engine, engineMax: 200, tires, tiresMax: 90, brakes, brakesMax: 70 });
  assert.equal(maintenanceOf({ status: "Sem alerta no cartão", wear: wear(99) }), null);
  const yellow = maintenanceOf({ status: "Atenção em motor", wear: wear(118.2, 16, 16) });
  assert.equal(yellow.level, "yellow");
  assert.equal(maintenanceText(yellow), "motor 118 de 200 h (59%), faltam 82 h");
  const red = maintenanceOf({ status: "Sem alerta no cartão", wear: wear(150, 75, 60) });
  assert.equal(red.level, "red");
  assert.equal(maintenanceText(red), "freios 60 de 70 ciclos (86%), faltam 10 ciclos · pneus 75 de 90 ciclos (83%), faltam 15 ciclos · motor 150 de 200 h (75%), faltam 50 h");
  const grounded = maintenanceOf({ status: "AOG", wear: wear(200) });
  assert.equal(grounded.level, "red");
  assert.match(maintenanceText(grounded), /^AOG: em solo no PilOps, precisa de manutenção · motor 200 de 200 h \(100%\), no limite$/);
  // Coleta antiga, sem números: vale o cartão do PilOps.
  assert.equal(maintenanceOf({ status: "EM USO · Atenção em motor" }).level, "yellow");
  assert.equal(maintenanceOf({ status: "Degradado em pneus" }).level, "red");
  assert.equal(maintenanceText(maintenanceOf({ status: "Degradado em pneus" })), "pneus degradado no PilOps");
  assert.equal(maintenanceOf({ status: "EM USO" }), null);
});

test("planejador mostra o alerta perto do status da frota e etiqueta o avião", () => {
  const planner = readFileSync(new URL("../docs/planner.js", import.meta.url), "utf8");
  const html = readFileSync(new URL("../docs/index.html", import.meta.url), "utf8");
  assert.match(html, /<div id="maintenance-alert" class="maintenance-alert" role="status" hidden><\/div>/);
  assert.ok(planner.includes("function renderAlerts() {\n  renderMaintenance();") || planner.includes("function renderAlerts() {\r\n  renderMaintenance();"));
  assert.ok(planner.includes("wearAt = data.wearAt || null;"));
  assert.ok(/maintenance\.level === "red" \? "bad" : "warn"/.test(planner));
});
