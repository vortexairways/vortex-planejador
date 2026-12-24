/*
 * © 2026 Titanocs · Vortex Airways. Todos os direitos reservados. / All rights reserved.
 * Programa de computador protegido por direito autoral (Lei 9.609/98 e Lei 9.610/98). Proibida a cópia, a reprodução
 * ou a adaptação, no todo ou em parte, sem autorização escrita do titular.
 */
import { existsSync, readFileSync } from "node:fs";
import vm from "node:vm";
import test from "node:test";
import assert from "node:assert/strict";

const file = name => new URL("../docs/" + name, import.meta.url);
const read = name => readFileSync(file(name), "utf8");
const { aircraftPhoto, aircraftShape, aircraftShapes } = vm.runInNewContext(read("aeronaves.js") + "\n({ aircraftPhoto, aircraftShape, aircraftShapes });");
const models = [...new Set(JSON.parse(read("dados.json")).fleet.map(plane => plane.model))];

// Falhou aqui? Entrou um modelo novo na frota: o voo dele aparece sem foto até ela existir em img/ e em creditos.html.
test("todo modelo da frota tem foto, e toda foto tem crédito", () => {
  const credits = read("creditos.html");
  assert.ok(models.length > 5);
  for (const model of models) {
    const photo = aircraftPhoto(model);
    assert.ok(photo && existsSync(file(photo.slice(2))), "sem foto: " + model);
    assert.ok(credits.includes('src="' + photo.slice(2) + '"'), "sem crédito: " + model);
  }
  assert.equal(aircraftPhoto("Cessna 152"), null);
  assert.equal(aircraftPhoto(""), null);
});

test("silhueta do avião segue o número de motores", () => {
  const kind = model => Object.keys(aircraftShapes).find(name => aircraftShape(model).includes(aircraftShapes[name]));
  assert.deepEqual(["Boeing 747-8", "Airbus A380", "Boeing 707-320C", "Douglas MD-11", "Boeing 727 Freighter", "Airbus A400M", "Boeing 787-10 Dreamliner", ""].map(kind),
    ["quatro", "quatro", "quatro", "tres", "cauda", "helices", "dois", "dois"]);
});
