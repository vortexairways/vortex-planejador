/*
 * © 2026 Titanocs · Vortex Airways. Todos os direitos reservados. / All rights reserved.
 * Programa de computador protegido por direito autoral (Lei 9.609/98 e Lei 9.610/98). Proibida a cópia, a reprodução
 * ou a adaptação, no todo ou em parte, sem autorização escrita do titular.
 */
// Reservas de avião (docs/reservas.js): o que o planejador aceita do reservas.json e o que vale agora.
import { readFileSync } from "node:fs";
import vm from "node:vm";
import test from "node:test";
import assert from "node:assert/strict";

const inner = vm.runInNewContext(readFileSync(new URL("../docs/reservas.js", import.meta.url), "utf8") + "\nVortexReservations;");
// O módulo roda em outro contexto: as respostas passam por JSON para comparar com objetos daqui.
const plain = value => value === null ? null : JSON.parse(JSON.stringify(value));
const reservations = { read: (data, at) => plain(inner.read(data, at)), active: (items, at) => plain(inner.active(items, at)),
  of: (items, prefix, at) => plain(inner.of(items, prefix, at)) };
const now = Date.parse("2026-11-29T18:00:00Z");
const item = (prefix, until, extra = {}) => ({ prefix, pilot: "Piloto", until, note: "LEMD → KJFK", ...extra });

test("lê só reservas bem formadas da versão 1", () => {
  assert.deepEqual(reservations.read(null), []);
  assert.deepEqual(reservations.read({ version: 2, items: [item("NK4I2I", "2026-11-29T20:00:00Z")] }), []);
  const read = reservations.read({ version: 1, items: [item("NK4I2I", "2026-11-29T20:00:00Z"), item("x y", "2026-11-29T20:00:00Z"),
    item("NZT75I", "amanhã"), item("NE2XUQ", "2026-11-29T20:00:00Z", { pilot: "" }), item("N6D7I2", "2026-11-29T21:00:00Z", { note: 5 }), null] });
  assert.deepEqual(read, [
    { prefix: "NK4I2I", pilot: "Piloto", until: "2026-11-29T20:00:00.000Z", note: "LEMD → KJFK", at: null },
    { prefix: "N6D7I2", pilot: "Piloto", until: "2026-11-29T21:00:00.000Z", note: "", at: null }]);
});

test("quarta revisão do Codex: uma reserva por avião (a gravada por último), sem @ e sem campos extras", () => {
  const read = reservations.read({ version: 1, items: [
    item("NK4I2I", "2026-11-29T20:00:00Z", { pilot: "@@velho", at: "2026-11-29T15:00:00Z" }),
    item("NK4I2I", "2026-11-29T22:00:00Z", { pilot: " @novo", at: "2026-11-29T16:00:00Z", extra: "não vai" }),
    item("NK4I2I", "2026-11-29T23:00:00Z", { pilot: "sem-data" }),
    item("NE2XUQ", "2026-11-29T20:00:00Z", { pilot: "@", at: "2026-11-29T16:00:00Z" }),
    item("N6D7I2", "2026-11-29T20:00:00Z", { pilot: 7 }),
    item("NZT75I", "2026-11-29T20:00:00Z", { note: "<b>" + "x".repeat(80), at: "data ruim" })] });
  assert.deepEqual(read, [
    { prefix: "NK4I2I", pilot: "novo", until: "2026-11-29T22:00:00.000Z", note: "LEMD → KJFK", at: "2026-11-29T16:00:00.000Z" },
    { prefix: "NZT75I", pilot: "Piloto", until: "2026-11-29T20:00:00.000Z", note: "b" + "x".repeat(59), at: null }]);
  // Com now, as vencidas saem já na leitura (como a extensão faz ao gravar).
  assert.deepEqual(reservations.read({ version: 1, items: [item("NK4I2I", "2026-11-29T17:00:00Z")] }, now), []);
});

test("vencidas não valem; a que vale é a do avião pedido, em ordem de vencimento", () => {
  const items = reservations.read({ version: 1, items: [item("NK4I2I", "2026-11-29T21:00:00Z"), item("NE2XUQ", "2026-11-29T17:59:00Z"),
    item("N6D7I2", "2026-11-29T19:00:00Z")] });
  assert.deepEqual(reservations.active(items, now).map(entry => entry.prefix), ["N6D7I2", "NK4I2I"]);
  assert.equal(reservations.of(items, "NE2XUQ", now), null);
  assert.equal(reservations.of(items, "NK4I2I", now).until, "2026-11-29T21:00:00.000Z");
});

test("o reservas.json publicado é lido pelo planejador", () => {
  const published = JSON.parse(readFileSync(new URL("../docs/reservas.json", import.meta.url), "utf8"));
  assert.equal(published.version, 1);
  assert.ok(Array.isArray(published.items));
  assert.equal(reservations.read(published).length, published.items.length);
});
