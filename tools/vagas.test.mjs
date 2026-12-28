/*
 * © 2026 Titanocs · Vortex Airways. Todos os direitos reservados. / All rights reserved.
 * Programa de computador protegido por direito autoral (Lei 9.609/98 e Lei 9.610/98). Proibida a cópia, a reprodução
 * ou a adaptação, no todo ou em parte, sem autorização escrita do titular.
 */
import { readFileSync } from "node:fs";
import vm from "node:vm";
import test from "node:test";
import assert from "node:assert/strict";

const file = path => new URL("../" + path, import.meta.url);
const reader = vm.runInNewContext(readFileSync(file("coletor/leitura-vagas.js"), "utf8") + "\nVortexStandsReader;");
const stands = vm.runInNewContext(readFileSync(file("docs/vagas.js"), "utf8") + "\nVortexStands;");
const plain = value => JSON.parse(JSON.stringify(value));

test("leitor entende os números das barras de carga e passageiros", () => {
  assert.equal(reader.number("1.234"), 1234);
  assert.equal(reader.number("1,234"), 1234);
  assert.equal(reader.number("12,5"), 12.5);
  assert.equal(reader.number("3,5k"), 3500);
  assert.deepEqual(plain(reader.amount("1.234 / 5.000 lbs")), { text: "1.234 / 5.000 lbs", unit: "lb", value: 1234, max: 5000, pct: 24.7 });
  assert.deepEqual(plain(reader.amount("12 de 40")), { text: "12 de 40", value: 12, max: 40, pct: 30 });
  assert.deepEqual(plain(reader.amount("80%")), { text: "80%", pct: 80 });
  assert.deepEqual(plain(reader.amount("Lotada 300/300")), { text: "Lotada 300/300", value: 300, max: 300, pct: 100, full: true });
  assert.deepEqual(plain(reader.amount("", 0.25)), { text: "", pct: 25 });
  assert.equal(reader.amount("—"), null);
  assert.equal(reader.amount(""), null);
});

test("leitor entende a tabela que o dono vê (print do Astro, 27/11/2026)", () => {
  assert.deepEqual(plain(reader.amount("0 lbs / 90.000 lbs\n0%")), { text: "0 lbs / 90.000 lbs 0%", unit: "lb", value: 0, max: 90000, pct: 0 });
  assert.deepEqual(plain(reader.amount("0lbs/90.000lbs 0%")), { text: "0lbs/90.000lbs 0%", unit: "lb", value: 0, max: 90000, pct: 0 });
  assert.deepEqual(plain(reader.amount("320 / 1500 Passageiros 21%")), { text: "320 / 1500 Passageiros 21%", value: 320, max: 1500, pct: 21 });
  assert.deepEqual(plain(reader.routesOf("0 / 10", "UTAA")), { codes: [], destinations: [], count: 0, limit: 10, text: "0 / 10" });
});

test("leitor converte validade e rotas da vaga", () => {
  assert.equal(reader.expiry("18d 19h restantes\n16 dez 2026"), "2026-12-16");
  assert.equal(reader.expiry("3 fev. 2027"), "2027-02-03");
  assert.equal(reader.routesOf("—", "LEMD"), null);
  assert.deepEqual(plain(reader.routesOf("VTX0090 LEMD → KRDU", "LEMD")),
    { codes: ["VTX0090"], destinations: ["KRDU"], count: 1, text: "VTX0090 LEMD → KRDU" });
});

const data = {
  capturedAt: "2026-11-27T15:00:00Z",
  stands: [
    { code: "LEMD-C-01", airport: "LEMD", size: "large", cargo: { value: 4000, max: 10000, pct: 40, unit: "lb" }, pax: { value: 120, max: 200, pct: 60 },
      routes: { codes: ["VTX0090"], destinations: ["KRDU"] } },
    { code: "LEMD-C-02", airport: "LEMD", size: "medium", cargo: { pct: 50, max: 2000, unit: "kg" }, pax: { value: 30, max: 30, pct: 100, full: true }, routes: null },
    { code: "KRDU-C-01", airport: "KRDU", size: "small", cargo: null, pax: null, routes: null },
    { code: "ruim", airport: "lemd" },
  ],
};

test("planejador soma as vagas da origem e prefere as ligadas à rota", () => {
  const read = stands.read(data);
  assert.equal(read.stands.length, 3);
  const airport = plain(stands.forRoute(read, { origin: "LEMD", destination: "SBGL", code: "VTX0001" }));
  assert.equal(airport.basis, "airport");
  assert.equal(airport.count, 2);
  // 4.000 lb + 50% de 2.000 kg (2.204,6 lb).
  assert.equal(Math.round(airport.cargo.value), 6205);
  assert.equal(airport.pax.value, 150);
  assert.equal(airport.pax.full, 1);
  const linked = plain(stands.forRoute(read, { origin: "LEMD", destination: "KRDU", code: "VTX0090" }));
  assert.equal(linked.basis, "route");
  assert.equal(linked.count, 1);
  assert.equal(linked.cargo.value, 4000);
  assert.equal(stands.forRoute(read, { origin: "SBGL", destination: "LEMD" }).count, 0);
  assert.equal(stands.read({ stands: [] }), null);
});

test("ocupação estimada respeita assentos e peso livre do avião", () => {
  const summary = stands.forRoute(stands.read(data), { origin: "LEMD", destination: "KRDU", code: "VTX0090" });
  assert.deepEqual(plain(stands.fill(summary, { seats: 100, room: 3000 })), { seats: 100, cargo: 3000 });
  assert.deepEqual(plain(stands.fill(summary, { seats: 300, room: 9000 })), { seats: 120, cargo: 4000 });
  assert.deepEqual(plain(stands.fill(summary, { seats: null, room: null })), { seats: null, cargo: null });
});

test("vagas lotadas: carga ou passageiros em 95% ou mais, por aeroporto, o mais lotado primeiro", () => {
  const bar = (pct, full) => ({ max: 100, value: pct, pct, ...(full ? { full: true } : {}) });
  const data = stands.read({ capturedAt: "2026-12-03T03:21:26Z", stands: [
    { code: "LEMD-1", airport: "LEMD", cargo: bar(100), pax: bar(40) },
    { code: "LEMD-2", airport: "LEMD", cargo: bar(10), pax: bar(96) },
    { code: "OTHH-1", airport: "OTHH", cargo: bar(97), pax: bar(0) },
    { code: "OTHH-2", airport: "OTHH", cargo: bar(0), pax: bar(0) },
    { code: "SBGL-1", airport: "SBGL", cargo: bar(94), pax: bar(94) },
  ] });
  assert.deepEqual(plain(stands.crowded(data)), [{ code: "LEMD", stands: 2, full: 2 }, { code: "OTHH", stands: 2, full: 1 }]);
  assert.deepEqual(plain(stands.crowded(null)), []);
});

// ---- Aluguel e renovação automática das vagas (pedido do Rafael, 10/12/2026) ----
test("leitor entende o aluguel por mês e a renovação automática que o dono vê", () => {
  assert.deepEqual(plain(reader.rentOf("P$ 150,000.00 + Pp$ 800.00")), { money: 150000, coins: 800, text: "P$ 150,000.00 + Pp$ 800.00" });
  assert.deepEqual(plain(reader.rentOf("P$ 150.000,00 + Pp$ 800,00")), { money: 150000, coins: 800, text: "P$ 150.000,00 + Pp$ 800,00" });
  assert.deepEqual(plain(reader.rentOf("P$ 1,234,567.50")), { money: 1234567.5, text: "P$ 1,234,567.50" });
  assert.equal(reader.rentOf("—"), null);
  assert.equal(reader.rentOf(""), null);
  const cell = (text, control = null) => ({ innerText: text, querySelector: () => control, querySelectorAll: () => [] });
  const attrs = values => ({ getAttribute: name => values[name] ?? null });
  assert.equal(reader.renewOf(cell("", attrs({ "aria-checked": "true" }))), true);
  assert.equal(reader.renewOf(cell("", attrs({ "data-state": "unchecked" }))), false);
  assert.equal(reader.renewOf(cell("", { getAttribute: () => null, checked: true })), true);
  assert.equal(reader.renewOf(cell("Desativada")), false, "desativada não é ativada");
  assert.equal(reader.renewOf(cell("Ativada")), true);
  assert.equal(reader.renewOf(cell("Não")), false);
  assert.equal(reader.renewOf(cell("—")), null);
});

// Tabela mínima da aba Vagas, com ou sem as colunas que só o dono vê.
function standsPage(owner) {
  const cell = (text, extra = {}) => ({ innerText: text, innerHTML: text, querySelectorAll: () => [],
    querySelector: selector => (selector.startsWith("img") ? extra.img : selector.includes("switch") ? extra.control : null) ?? null });
  const head = ["VAGA", "TAMANHO", "CARGA", "PASSAGEIROS", "ROTAS", "EXPIRA", ...(owner ? ["RENOVAÇÃO AUTOMÁTICA", "ALUGUEL / MÊS"] : [])];
  const row = (code, renew, rent) => ({ querySelectorAll: () => [
    cell(code + "\nMadrid, ES", { img: { getAttribute: () => "Stand type LARGE" } }), cell("Grande"),
    cell("0 lbs / 90.000 lbs 0%"), cell("0 / 1500 Passageiros 0%"), cell("0 / 10"), cell("16 dez 2026"),
    ...(owner ? [cell("", { control: { getAttribute: name => name === "aria-checked" ? String(renew) : null } }), cell(rent)] : [])] });
  const rows = [row("LEMD-C-01", true, "P$ 150,000.00 + Pp$ 800.00"), row("LEMD-C-02", false, "P$ 225,000.00 + Pp$ 1,200.00")];
  const table = { querySelector: () => ({ innerText: head.join(" ") }),
    querySelectorAll: selector => selector === "thead th" ? head.map(innerText => ({ innerText })) : rows };
  const tab = { innerText: "Vagas", getAttribute: () => "true" };
  return { location: new URL("https://pilops.com/pt-BR/app/companies/cmpi0v4et3bukpl0d9hgcj5o1/"), body: { innerText: "2 Vagas" },
    querySelectorAll: selector => selector === '[role="tab"]' ? [tab] : selector === "table" ? [table] : [] };
}

test("a leitura da página traz renovação e aluguel só quando as colunas do dono existem", () => {
  const owner = plain(reader.readPage(standsPage(true)));
  assert.equal(owner.state, "ok");
  assert.deepEqual(owner.stands.map(stand => [stand.code, stand.autoRenew, stand.rent?.money, stand.rent?.coins, stand.expires]),
    [["LEMD-C-01", true, 150000, 800, "2026-12-16"], ["LEMD-C-02", false, 225000, 1200, "2026-12-16"]]);
  const other = plain(reader.readPage(standsPage(false)));
  assert.equal(other.state, "ok");
  assert.ok(other.stands.every(stand => !("autoRenew" in stand) && !("rent" in stand)));
});

test("o aluguel (P$) nunca vai ao vagas.json público; vai à parte para o histórico cifrado", async () => {
  const { standRates, standRents } = await import(file("coletor/publicacao.mjs"));
  const rows = plain(reader.readPage(standsPage(true))).stands;
  const at = "2026-12-10T12:00:00.000Z";
  const published = standRates(null, rows, at);
  assert.ok(published.every(stand => !("rent" in stand)), "standRates tira o aluguel");
  assert.ok(!JSON.stringify(published).includes("150000"), "nenhum valor do aluguel sobra no público");
  assert.deepEqual(published.map(stand => stand.autoRenew), [true, false], "a renovação automática (sem P$) fica");
  assert.deepEqual(standRents(rows, at), { capturedAt: at, stands: {
    "LEMD-C-01": { money: 150000, coins: 800 }, "LEMD-C-02": { money: 225000, coins: 1200 } } });
  assert.equal(standRents(plain(reader.readPage(standsPage(false))).stands, at), null, "sem a coluna do dono, nada");
  assert.equal(standRents([{ code: "X-1", rent: { money: -5 } }], at), null);
});

test("vagas vencendo: as próximas 30 dias (e as vencidas), por data, com as sem rota marcadas", () => {
  const data = stands.read({ capturedAt: "2026-12-10T10:00:00Z", stands: [
    { code: "ENTC-C-01", airport: "ENTC", size: "large", expires: "2026-12-25", autoRenew: true, routes: { codes: [], destinations: [], count: 0 } },
    { code: "LEMD-C-01", airport: "LEMD", size: "large", expires: "2026-12-12", routes: { codes: ["VTX0090"], destinations: ["KRDU"], count: 1 } },
    { code: "OLD-1", airport: "SBGL", expires: "2026-12-08" },
    { code: "FAR-1", airport: "SBGL", expires: "2027-01-10" },
    { code: "SEM-1", airport: "SBGL", expires: null },
    { code: "RUIM-1", airport: "SBGL", expires: "25/12/2026" },
  ] });
  assert.equal(data.stands.find(stand => stand.code === "ENTC-C-01").autoRenew, true);
  assert.equal(data.stands.find(stand => stand.code === "LEMD-C-01").autoRenew, null);
  assert.deepEqual(plain(stands.expiring(data, { today: "2026-12-10" })), [
    { code: "OLD-1", airport: "SBGL", size: null, expires: "2026-12-08", daysLeft: -2, autoRenew: null, routes: null, unused: false },
    { code: "LEMD-C-01", airport: "LEMD", size: "large", expires: "2026-12-12", daysLeft: 2, autoRenew: null, routes: 1, unused: false },
    { code: "ENTC-C-01", airport: "ENTC", size: "large", expires: "2026-12-25", daysLeft: 15, autoRenew: true, routes: 0, unused: true },
  ]);
  assert.equal(stands.expiring(data, { today: "2026-12-10", days: 31 }).length, 4, "10/01 entra com 31 dias");
  assert.deepEqual(plain(stands.expiring(null, { today: "2026-12-10" })), []);
  assert.deepEqual(plain(stands.expiring(data, {})), [], "sem o dia de hoje, nada");
});

test("vaga em construção (10/12): reconhecida pelo texto e fora das contas de lotação do aeroporto", async () => {
  const { standBuilding } = await import(file("coletor/publicacao.mjs"));
  assert.equal(standBuilding({ cargo: { text: "Quando pronta" }, pax: { text: "Quando pronta" } }), true);
  assert.equal(standBuilding({ building: true }), true);
  assert.equal(standBuilding({ cargo: { text: "—" }, pax: null }), false);
  assert.equal(standBuilding({ cargo: { text: "Quando pronta", pct: 10 }, pax: { text: "Quando pronta" } }), false, "com número, não é obra");
  const bar = pct => ({ value: pct, max: 100, pct });
  const data = stands.read({ capturedAt: "2026-12-10T22:00:00Z", stands: [
    { code: "LEMD-C-01", airport: "LEMD", cargo: bar(99), pax: bar(99), routes: { codes: [], destinations: ["KRDU"], count: 1 } },
    { code: "LEMD-C-08", airport: "LEMD", building: true, cargo: null, pax: null, routes: { codes: [], destinations: [], count: 0 } },
  ] });
  assert.equal(data.stands[1].building, true);
  assert.deepEqual(plain(stands.crowded(data)), [{ code: "LEMD", stands: 1, full: 1 }], "a obra não impede 'todas as vagas lotadas'");
  assert.equal(stands.forRoute(data, { origin: "LEMD", destination: "KRDU", code: "" }).atAirport, 1);
});

test("carga por rota (22/12): a vaga da rota vale no lugar da soma do aeroporto e diz quanto do avião ela enche", () => {
  const stand = (code, cargo, pax, max = [90000, 1500], count = 1) => ({ code, airport: "LEMD", size: "large", routes: { codes: [], destinations: [], count },
    cargo: { value: cargo, max: max[0], unit: "lb" }, pax: { value: pax, max: max[1] } });
  const raw = { capturedAt: "2026-12-22T03:15:00Z", stands: [stand("A", 7000, 100, [8000, 120]), stand("B", 90000, 1500), stand("C", 9000, 1500), stand("D", 0, 0, [90000, 1500], 0)] };
  const plane = { seats: 381, room: 200000 }, toDoha = { origin: "LEMD", destination: "OTHH", code: "VTX1" };
  // Sem a carga por rota: média das vagas com rota (a D, sem rota, fica fora) e a faixa entre elas.
  const average = plain(stands.ready(stands.read(raw), toDoha, plane));
  assert.deepEqual([average.exact, average.stands, average.cargoLow, average.cargoHigh], [false, 3, 7000, 90000]);
  assert.ok(Math.abs(average.share - (0.3 * (7 / 8 + 1 + 0.1) / 3 + 0.7 * (100 / 120 + 1 + 1) / 3)) < 1e-9);
  // Com a carga por rota: só a vaga dela, com o limite da vaga mais parecida.
  const read = stands.read({ ...raw, routes: [{ origin: "LEMD", destination: "OTHH", cargo: 9010, pax: 1500 }, { origin: "LEMD", destination: "EFHK", cargo: 90000, pax: 1500 },
    { origin: "lemd", destination: "X", cargo: 1, pax: 1 }, { origin: "LEMD", destination: "SBGL", cargo: "9", pax: 1 }] });
  assert.equal(read.routes.length, 2, "linha fora do formato não entra");
  const own = plain(stands.ready(read, toDoha, plane));
  assert.equal(own.exact, true);
  assert.ok(Math.abs(own.share - (0.5 * 9010 / 90000 + 0.5)) < 1e-9);
  assert.equal(stands.ready(read, { origin: "LEMD", destination: "EFHK" }, plane).share, 1);
  assert.equal(stands.ready(read, toDoha, { seats: 381, room: 9010 }).share, 1, "avião pequeno sai cheio com a mesma vaga");
  const summary = plain(stands.forRoute(read, toDoha));
  assert.deepEqual([summary.basis, summary.count, summary.cargo.value, summary.cargo.max], ["route", 1, 9010, 90000]);
  assert.equal(stands.routeBinding(read, toDoha, [toDoha, { origin: "LEMD", destination: "EFHK", code: "VTX2" }]), "explicit");
  assert.equal(stands.ready(read, { origin: "KRDU", destination: "SBGL" }, plane), null);
});

test("reposição (24/12): cada hora traz o mesmo a toda vaga, até o limite dela, e o ritmo gravado não entra na conta", () => {
  const stand = (code, cargo, ritmo) => ({ code, airport: "LEMD", routes: { codes: [], destinations: [], count: 1 },
    cargo: { value: cargo, max: 90000, unit: "lb" }, pax: { value: 500, max: 1500 }, ...(ritmo ? { ritmo } : {}) });
  const read = stands.read({ capturedAt: "2026-12-24T12:42:00Z", stands: [stand("A", 30000, { carga: [0, 0, 0, 0], pax: [0, 0, 0] }), stand("B", 80000)],
    routes: [{ origin: "LEMD", destination: "OTHH", cargo: 30000, pax: 500 }, { origin: "LEMD", destination: "SBGL", cargo: 80000, pax: 500 }] });
  const at = (destination, hours) => { const { cargo, pax } = stands.ready(read, { origin: "LEMD", destination }, { seats: 381, room: 90000, hours }); return [cargo, pax]; };
  const { cargo, pax } = stands.refill;
  assert.deepEqual(at("OTHH", 0), [30000, 500]);
  assert.deepEqual(at("OTHH", 2), [30000 + 2 * cargo, 500 + 2 * pax], "medições zeradas (vaga cheia) não dizem que ela não enche");
  assert.deepEqual(at("SBGL", 9), [90000, 1500], "não passa do limite da vaga");
  const own = plain(stands.flow(read, "LEMD", "OTHH"));
  assert.deepEqual([own.cargo, own.pax, own.routeStands, own.cargoFull], [cargo, pax, 1, 0]);
  assert.equal(stands.flow(read, "LEMD").routeStands, 2);
  assert.equal(stands.flow(read, "SBGL"), null);
});

test("revisão do Codex (27/12): vaga de outra rota e leitura mantida há muito tempo não contam para esta", () => {
  const at = Date.parse("2026-12-27T12:00:00Z"), bar = (value, max) => ({ value, max, unit: "lb", pct: value / max * 100 });
  const stand = (code, cargo, routes, extra) => ({ code, airport: "LEMD", cargo: bar(cargo, 90000), pax: bar(600, 1500), routes, ...extra });
  const ready = (rows, destination = "KRDU") => {
    const out = stands.ready(stands.read({ capturedAt: "2026-12-27T12:00:00Z", stands: rows }), { origin: "LEMD", destination }, { seats: 300, room: 50000, now: at });
    return out && [out.stands, out.cargo, out.exact];
  };
  const mine = { codes: [], destinations: ["KRDU"], count: 1 }, other = { codes: [], destinations: ["SBGL"], count: 1 }, unknown = { codes: [], destinations: [], count: 2 };
  assert.deepEqual(ready([stand("A", 90000, other), stand("B", 10000, unknown)]), [1, 10000, false], "uma vaga só, sem dizer de qual rota: não é exata");
  assert.deepEqual(ready([stand("A", 90000, other), stand("B", 10000, mine)]), [1, 10000, true]);
  assert.equal(ready([stand("A", 90000, other)]), null);
  assert.equal(ready([stand("A", 90000, mine, { keptFrom: "2026-12-27T05:00:00Z" })]), null);
  assert.deepEqual(ready([stand("A", 90000, mine, { keptFrom: "2026-12-27T08:00:00Z" })]), [1, 90000, true]);
});
