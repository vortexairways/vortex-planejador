/*
 * © 2026 Titanocs · Vortex Airways. Todos os direitos reservados. / All rights reserved.
 * Programa de computador protegido por direito autoral (Lei 9.609/98 e Lei 9.610/98). Proibida a cópia, a reprodução
 * ou a adaptação, no todo ou em parte, sem autorização escrita do titular.
 */
import { readFileSync } from "node:fs";
import vm from "node:vm";
import test from "node:test";
import assert from "node:assert/strict";

const source = name => readFileSync(new URL("../docs/" + name, import.meta.url), "utf8");
const scale = vm.runInThisContext(source("escala.js") + "\nVortexScale;");

test("família da aeronave: A318 a A321 juntos, Boeing pelo 7x7, MD-80, E-Jets e o resto sem fabricante", () => {
  const cases = { "Airbus A321": "A320", "Airbus A320neo": "A320", "Airbus A319": "A320", "Airbus A220-300": "A220", "Airbus A330": "A330",
    "Airbus A380": "A380", "Boeing 737 MAX": "737", "Boeing 737-800": "737", "Boeing 787-10 Dreamliner": "787", "Boeing 727 Freighter": "727",
    "Boeing 707-320C": "707", "Douglas MD-11": "MD-11", "McDonnell Douglas MD-82": "MD-80", "Embraer E195": "E-Jets", "Embraer E175": "E-Jets",
    "ATR 72-600": "ATR", "Pilatus PC-12": "PC-12", "Modelo Novo": "Modelo Novo", "": "", null: "" };
  for (const [model, expected] of Object.entries(cases)) assert.equal(scale.family(model === "null" ? null : model), expected, model);
});

test("experiência por família: voos e horas do piloto, da mais voada para a menos", () => {
  const stats = scale.familyStats([
    { model: "Douglas MD-11", minutes: 300, date: "2026-11-01" }, { model: "Douglas MD-11", minutes: 280, date: "2026-11-02" },
    { model: "Airbus A321", minutes: 90, date: "2026-11-03" }, { model: "Airbus A320neo", minutes: 80, date: "2026-11-04" },
    { model: "Airbus A380", minutes: 0, date: "2026-11-05" }, null,
  ]);
  assert.deepEqual(stats.map(item => [item.family, item.flights, item.minutes]), [["MD-11", 2, 580], ["A320", 2, 170]]);
  assert.deepEqual(stats[1].models, ["Airbus A320neo", "Airbus A321"]);
});

// Malha de brinquedo: o circuito do Astro (ENTC → UUWW → HLLM → GCTS → ENTC) e uma ida e volta LEMD ⇄ EFHK.
const network = [
  ["ENTC", "UUWW", 180], ["UUWW", "HLLM", 300], ["HLLM", "GCTS", 240], ["GCTS", "ENTC", 330], ["ENTC", "GCTS", 330],
  ["LEMD", "EFHK", 200], ["EFHK", "LEMD", 210], ["EFHK", "OTHH", 280],
];
const next = (plane, where) => network.filter(([origin]) => origin === where)
  .map(([origin, destination, minutes]) => ({ origin, destination, minutes: plane.model === "Airbus A321" ? minutes + 30 : minutes, fresh: destination === "HLLM" }));
const md11 = { prefix: "NK4I2I", model: "Douglas MD-11" }, a321 = { prefix: "NA321A", model: "Airbus A321" };

test("escala: avulso, ida e volta e sequência no tempo do piloto, com o mesmo avião", () => {
  const list = scale.suggest({ starts: [{ plane: md11, origin: "LEMD" }], next, limit: 8 * 60 });
  assert.deepEqual(list.map(item => [item.kind, item.legs.map(leg => leg.origin + "-" + leg.destination).join(","), item.minutes]), [
    ["sequencia", "LEMD-EFHK,EFHK-OTHH", 480], ["idaevolta", "LEMD-EFHK,EFHK-LEMD", 410], ["avulso", "LEMD-EFHK", 200]]);
  assert.ok(list.every(item => item.plane === md11 && item.family === "MD-11"));
  // Pouco tempo: só o que cabe. O tempo disponível é limite rígido (revisão do Codex, 30/11: com 60 min saía uma de 63).
  assert.deepEqual(scale.suggest({ starts: [{ plane: md11, origin: "LEMD" }], next, limit: 200 }).map(item => item.minutes), [200]);
  assert.deepEqual(scale.suggest({ starts: [{ plane: md11, origin: "LEMD" }], next, limit: 199 }), []);
  assert.deepEqual(scale.suggest({ starts: [{ plane: md11, origin: "LEMD" }], next, limit: 150 }), []);
});

test("escala: o solo entre pernas entra no limite e aparece separado, com a folga (revisão do Codex, 30/11)", () => {
  const start = [{ plane: md11, origin: "LEMD" }];
  // 8 h com 30 min de solo: LEMD-EFHK-OTHH (480 de voo + 30 de solo = 510) não cabe mais; a ida e volta (410 + 30) cabe.
  const list = scale.suggest({ starts: start, next, limit: 8 * 60, ground: 30 });
  assert.deepEqual(list.map(item => [item.legs.map(leg => leg.origin + "-" + leg.destination).join(","), item.minutes, item.ground, item.total, item.spare]),
    [["LEMD-EFHK,EFHK-LEMD", 410, 30, 440, 40], ["LEMD-EFHK", 200, 0, 200, 280]]);
  assert.ok(list.every(item => item.total <= 8 * 60));
  // Com 8h30 a sequência volta, sem folga.
  const roomy = scale.suggest({ starts: start, next, limit: 510, ground: 30 });
  assert.deepEqual(roomy.find(item => item.kind === "sequencia")?.spare, 0);
  // 60 min nunca sugere mais de 60 (o caso do Codex: uma perna de 63 min).
  const short = (plane, where) => where === "SBSP" ? [{ origin: "SBSP", destination: "SBRJ", minutes: 63 }, { origin: "SBSP", destination: "SBCF", minutes: 58 }] : [];
  assert.deepEqual(scale.suggest({ starts: [{ plane: md11, origin: "SBSP" }], next: short, limit: 60, ground: 30 }).map(item => item.total), [58]);
});

test("escala: terminar onde começou acha o circuito do Astro e a ida e volta", () => {
  const circuit = scale.suggest({ starts: [{ plane: md11, origin: "ENTC" }], next, limit: 18 * 60, home: true });
  assert.deepEqual(circuit.map(item => item.legs.map(leg => leg.origin).concat(item.legs.at(-1).destination).join(" → ")),
    ["ENTC → UUWW → HLLM → GCTS → ENTC", "ENTC → GCTS → ENTC"]);
  assert.ok(circuit.every(item => item.circuit));
  assert.equal(circuit[0].kind, "sequencia");
  assert.equal(circuit[1].kind, "idaevolta");
  // Sem tempo para o circuito inteiro, só a ida e volta; com menos ainda, nada (avulso não termina onde começou).
  assert.deepEqual(scale.suggest({ starts: [{ plane: md11, origin: "ENTC" }], next, limit: 11 * 60, home: true }).map(item => item.kind), ["idaevolta"]);
  assert.deepEqual(scale.suggest({ starts: [{ plane: md11, origin: "ENTC" }], next, limit: 5 * 60, home: true }), []);
});

test("escala: a família preferida sobe na ordem, sem tirar as outras; o lugar onde o piloto parou também conta", () => {
  const starts = [{ plane: md11, origin: "LEMD" }, { plane: a321, origin: "LEMD" }];
  const plain = scale.suggest({ starts, next, limit: 4 * 60, count: 6 });
  assert.equal(plain[0].family, "A320"); // o A321 leva 230 dos 240 min, o MD-11 200: o A321 usa melhor o tempo
  // Mesmo caminho com dois aviões: fica um só, o da família preferida; o MD-11 de EFHK (outro caminho) continua.
  const preferred = scale.suggest({ starts: [...starts, { plane: md11, origin: "EFHK" }], next, limit: 4 * 60, prefer: "A320", count: 6 });
  assert.equal(preferred[0].family, "A320");
  assert.ok(preferred.some(item => item.family === "MD-11"), "a família preferida não exclui as outras");
  const paths = preferred.map(item => item.legs.map(leg => leg.origin + "-" + leg.destination).join());
  assert.equal(new Set(paths).size, paths.length, "caminho repetido com outro avião");
  const known = scale.suggest({ starts, next, limit: 4 * 60, known: ["MD-11"], count: 6 });
  assert.equal(known[0].family, "MD-11");
  const there = scale.suggest({ starts: [{ plane: md11, origin: "LEMD" }, { plane: md11, origin: "EFHK" }], next, limit: 5 * 60, last: "EFHK" });
  assert.equal(there[0].origin, "EFHK");
  // Entrada estranha não quebra.
  assert.deepEqual(scale.suggest({ starts, next: null, limit: 60 }), []);
  assert.deepEqual(scale.suggest({ starts: [{ plane: null, origin: "LEMD" }, { plane: md11, origin: "x" }], next, limit: 600 }), []);
});

test("progresso: pernas conferidas pelos voos do piloto, na ordem, desde o dia da escala; marcada à mão vale até confirmar", () => {
  const saved = { pilot: "astronauta", since: "2026-11-30",
    legs: [{ origin: "ENTC", destination: "UUWW" }, { origin: "UUWW", destination: "HLLM", manual: true }, { origin: "HLLM", destination: "GCTS" }] };
  const flights = [
    { pilot: "Astronauta", origin: "ENTC", destination: "UUWW", date: "2026-11-29", minutes: 180 }, // antes da escala
    { pilot: "astronauta", origin: "ENTC", destination: "UUWW", date: "2026-11-30", minutes: 175 },
    { pilot: "rafarick", origin: "UUWW", destination: "HLLM", date: "2026-11-30", minutes: 300 }, // outro piloto
    { pilot: "astronauta", origin: "HLLM", destination: "GCTS", date: "2026-11-30", minutes: 0 }, // não concluído
  ];
  const first = scale.progress(saved, flights);
  assert.deepEqual(first.legs.map(leg => leg.status), ["pilops", "manual", "todo"]);
  assert.deepEqual([first.next, first.done, first.total, first.complete, first.minutes], [2, 2, 3, false, 175]);
  const later = scale.progress(saved, [...flights, { pilot: "astronauta", origin: "UUWW", destination: "HLLM", date: "2026-12-01", minutes: 290 },
    { pilot: "astronauta", origin: "HLLM", destination: "GCTS", date: "2026-12-02", minutes: 240 }]);
  assert.deepEqual(later.legs.map(leg => leg.status), ["pilops", "pilops", "pilops"]);
  // Fora de ordem não conta: com a 1ª perna por fazer, um voo da 2ª (mesmo dia, antes da escala) não marca nada.
  const order = scale.progress({ pilot: "astronauta", since: "2026-11-30", legs: [{ origin: "LEMD", destination: "EFHK" }, { origin: "EFHK", destination: "OTHH" }] },
    [{ pilot: "astronauta", prefix: "NK4I2I", origin: "EFHK", destination: "OTHH", date: "2026-11-30", minutes: 279 }]);
  assert.deepEqual(order.legs.map(leg => leg.status), ["todo", "todo"]);
  // Voo já lido ao montar a escala (seen) não conta, mesmo na ordem certa.
  const old = { pilot: "astronauta", prefix: "NK4I2I", origin: "LEMD", destination: "EFHK", date: "2026-11-30", minutes: 200 };
  const fresh = { ...old, minutes: 205 };
  const ignored = scale.progress({ pilot: "astronauta", since: "2026-11-30", seen: [scale.flightKey(old)], legs: [{ origin: "LEMD", destination: "EFHK" }] }, [old]);
  assert.equal(ignored.legs[0].status, "todo");
  const counted = scale.progress({ pilot: "astronauta", since: "2026-11-30", seen: [scale.flightKey(old)], legs: [{ origin: "LEMD", destination: "EFHK" }] }, [old, fresh]);
  assert.equal(counted.legs[0].flight.minutes, 205);
  // Guardado e lido de volta com a lista de voos já vistos.
  assert.deepEqual(scale.read({ v: 1, pilot: "astronauta", since: "2026-11-30", seen: [scale.flightKey(old), 5], legs: [{ origin: "LEMD", destination: "EFHK" }] }).seen,
    [scale.flightKey(old)]);
  assert.deepEqual([later.next, later.complete, later.minutes], [-1, true, 705]);
  // Um voo vale para uma perna só: ida e volta repetida precisa de dois voos.
  const twice = scale.progress({ pilot: "a", since: "2026-11-30", legs: [{ origin: "LEMD", destination: "EFHK" }, { origin: "EFHK", destination: "LEMD" },
    { origin: "LEMD", destination: "EFHK" }] }, [{ pilot: "a", origin: "LEMD", destination: "EFHK", date: "2026-11-30", minutes: 200 },
    { pilot: "a", origin: "EFHK", destination: "LEMD", date: "2026-11-30", minutes: 210 }]);
  assert.deepEqual(twice.legs.map(leg => leg.status), ["pilops", "provavel", "todo"]);
  // Sem piloto, nada é conferido (só as marcadas à mão).
  assert.deepEqual(scale.progress({ ...saved, pilot: "" }, flights).legs.map(leg => leg.status), ["todo", "manual", "todo"]);
});

test("ordem só provada por dias diferentes; mesmo dia fica 'provavel' até confirmar (revisão do Codex, 30/11)", () => {
  const legs = [{ origin: "LEMD", destination: "EFHK" }, { origin: "EFHK", destination: "LEMD" }];
  const flown = [{ pilot: "a", origin: "EFHK", destination: "LEMD", date: "2026-11-30", minutes: 210 }, // voada antes
    { pilot: "a", origin: "LEMD", destination: "EFHK", date: "2026-11-30", minutes: 200 }];
  const same = scale.progress({ pilot: "a", since: "2026-11-30", legs }, flown);
  assert.deepEqual(same.legs.map(leg => leg.status), ["pilops", "provavel"]);
  assert.deepEqual([same.next, same.done, same.likely, same.complete], [-1, 1, 1, false]);
  // Confirmada pelo piloto (marca à mão): conta.
  const confirmed = scale.progress({ pilot: "a", since: "2026-11-30", legs: [legs[0], { ...legs[1], manual: true }] }, flown);
  assert.deepEqual([confirmed.legs[1].status, confirmed.complete], ["pilops", true]);
  // Dias diferentes provam a ordem.
  const days = scale.progress({ pilot: "a", since: "2026-11-30", legs }, [flown[1], { ...flown[0], date: "2026-12-01" }]);
  assert.deepEqual([days.legs.map(leg => leg.status), days.complete], [["pilops", "pilops"], true]);
  // A perna provável não trava as seguintes: elas continuam sendo conferidas.
  const three = scale.progress({ pilot: "a", since: "2026-11-30", legs: [...legs, { origin: "LEMD", destination: "OTHH" }] },
    [...flown, { pilot: "a", origin: "LEMD", destination: "OTHH", date: "2026-12-01", minutes: 400 }]);
  assert.deepEqual(three.legs.map(leg => leg.status), ["pilops", "provavel", "pilops"]);
});

test("rota desativada depois de montada a escala: a escala fica, só a perna é marcada (revisão do Codex, 30/11)", () => {
  const live = (origin, destination) => network.some(([a, b]) => a === origin && b === destination) && !(origin === "UUWW" && destination === "HLLM");
  const saved = scale.read({ v: 1, pilot: "astronauta", since: "2026-11-30", prefix: "NK4I2I",
    legs: [{ origin: "ENTC", destination: "UUWW", manual: true }, { origin: "UUWW", destination: "HLLM" }] }, live);
  assert.ok(saved, "a escala não some");
  assert.deepEqual(saved.legs.map(leg => Boolean(leg.offline)), [false, true]);
  const status = scale.progress(saved, []);
  assert.deepEqual([status.next, status.legs[1].offline], [1, true]);
  // Pernas que não se encadeiam continuam recusadas.
  assert.equal(scale.read({ ...saved, legs: [{ origin: "ENTC", destination: "UUWW" }, { origin: "HLLM", destination: "GCTS" }] }, live), null);
});

test("link e o que fica guardado: só os aeroportos, pernas encadeadas e cadastradas", () => {
  const legs = [{ origin: "ENTC", destination: "UUWW" }, { origin: "UUWW", destination: "HLLM" }];
  assert.equal(scale.encode(legs), "ENTC-UUWW,UUWW-HLLM");
  const isRoute = (origin, destination) => network.some(([a, b]) => a === origin && b === destination);
  assert.deepEqual(scale.decode("ENTC-UUWW,UUWW-HLLM", isRoute), legs);
  assert.deepEqual(scale.decode("entc-uuww", isRoute), [legs[0]]);
  assert.equal(scale.decode("SBGL-SUMU,SUMU-SBCG,SBCG-SBMA,SBMA-SBRF,SBRF-SBGL").length, 5);
  for (const bad of ["", "ENTC-UUWW,HLLM-GCTS", "ENTC-ENTC", "ENTC-XXXX", "ENTC-UUWW,UUWW-HLLM,HLLM-GCTS,GCTS-ENTC,ENTC-UUWW,UUWW-HLLM", "<b>", null]) {
    assert.equal(scale.decode(bad, isRoute), null, String(bad));
  }
  const saved = scale.read({ v: 1, pilot: " astronauta ", since: "2026-11-30", prefix: "NK4I2I", model: "Douglas MD-11",
    legs: [{ origin: "ENTC", destination: "UUWW", manual: true }, { origin: "UUWW", destination: "HLLM", manual: "sim" }] }, isRoute);
  assert.deepEqual(saved, { v: 1, pilot: "astronauta", since: "2026-11-30", prefix: "NK4I2I", model: "Douglas MD-11",
    legs: [{ origin: "ENTC", destination: "UUWW", manual: true }, { origin: "UUWW", destination: "HLLM" }] });
  assert.equal(scale.read({ ...saved, v: 2 }, isRoute), null);
  assert.equal(scale.read({ ...saved, since: "ontem" }, isRoute), null);
  assert.equal(scale.read({ ...saved, legs: [{ origin: "ENTC", destination: "UUWW" }, null] }, isRoute), null);
  assert.equal(scale.read("lixo", isRoute), null);
});

test("blocos curtos exigem vagas em cada perna e comparam P$ por hora com o solo", () => {
  const stands = vm.runInNewContext(source("vagas.js") + "\nVortexStands;");
  const plane = { prefix: "NZT75I", model: "Embraer E195" };
  const routes = [
    { origin: "SUMU", destination: "SBCG", code: "VTX0099", minutes: 130 },
    { origin: "SBCG", destination: "SBMA", code: "VTX0099", minutes: 160 },
    { origin: "SUMU", destination: "SBGL", code: "VTX0008", minutes: 360 },
  ];
  const rows = (includeDirect) => stands.read({ capturedAt: "2026-12-04T08:44:31.788Z", stands: [
    { airport: "SUMU", code: "SUMU-C-01", routes: { count: 1, destinations: includeDirect ? ["SBCG"] : [] } },
    { airport: "SBCG", code: "SBCG-C-01", routes: { count: 1 } },
    ...(includeDirect ? [{ airport: "SUMU", code: "SUMU-C-02", routes: { count: 1, codes: ["VTX0008"] } }] : []),
  ] });
  const search = (data, home = false) => scale.suggest({ starts: [{ plane, origin: "SUMU" }], short: true, home, limit: 400, ground: 30,
    next: (_, from) => routes.filter(leg => leg.origin === from).map(leg => ({ ...leg, binding: stands.routeBinding(data, leg, routes) })),
    estimate: (_, leg) => ({ perFlight: leg.destination === "SBGL" ? 3000000 : 2000000, basis: "route", count: 2 }),
  });
  assert.equal(search(rows(false)).length, 0, "duas saídas na origem sem vínculo explícito não sustentam o bloco");
  assert.equal(search(rows(true), true).length, 0, "o percurso é aberto e não volta a SUMU");
  const [block] = search(rows(true));
  assert.equal(block.total, 320);
  assert.equal(block.value.first, 2000000);
  assert.equal(block.value.total, 4000000);
  assert.equal(block.value.perHour, 750000);
  assert.equal(Math.round(block.value.baseline.perHour), 500000);
});
