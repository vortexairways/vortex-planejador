/*
 * © 2026 Titanocs · Vortex Airways. Todos os direitos reservados. / All rights reserved.
 * Programa de computador protegido por direito autoral (Lei 9.609/98 e Lei 9.610/98). Proibida a cópia, a reprodução
 * ou a adaptação, no todo ou em parte, sem autorização escrita do titular.
 */
// Mapa da frota no topo do planejador (docs/frota-mapa.js): aviões por aeroporto, malha, voos ao vivo da versão dos
// admins (conferidos de novo pela página), trilha e enquadramento.
import { readFileSync } from "node:fs";
import vm from "node:vm";
import test from "node:test";
import assert from "node:assert/strict";

const source = readFileSync(new URL("../docs/frota-mapa.js", import.meta.url), "utf8");
const fleetMap = vm.runInNewContext(source + "\nVortexFleetMap;");
const plain = value => JSON.parse(JSON.stringify(value));
const airports = {
  LEMD: { lat: 40.47, lon: -3.56 }, EFHK: { lat: 60.32, lon: 24.96 }, RJTT: { lat: 35.55, lon: 139.78 },
  KRDU: { lat: 35.88, lon: -78.79 }, SBGL: { lat: -22.81, lon: -43.25 },
};

test("aviões agrupados por aeroporto, com os em uso contados e o aeroporto sem coordenada de fora", () => {
  const fleet = [
    { prefix: "N2IUPG", model: "Douglas MD-11", airport: "LEMD", status: "Sem alerta no cartão" },
    { prefix: "N6KZLB", model: "Douglas MD-11", airport: "LEMD", status: "EM USO" },
    { prefix: "A1", model: "A380", airport: "rjtt", status: "EM USO · Atenção em motor" },
    { prefix: "Z9", model: "B707", airport: "XXXX", status: "" },
  ];
  const { groups, missing } = plain(fleetMap.groups(fleet, airports));
  assert.equal(missing, 1);
  assert.deepEqual(groups.map(group => [group.code, group.planes.length, group.inUse]), [["LEMD", 2, 1], ["RJTT", 1, 1]]);
  assert.deepEqual(groups[0].planes.map(plane => plane.prefix), ["N2IUPG", "N6KZLB"]);
  assert.equal(groups[0].lat, 40.47);
});

test("a malha vira um par por ligação, sem rota sem aeroporto no mapa", () => {
  const pairs = plain(fleetMap.pairs([
    { origin: "LEMD", destination: "EFHK" }, { origin: "EFHK", destination: "LEMD" },
    { origin: "LEMD", destination: "RJTT" }, { origin: "LEMD", destination: "ZZZZ" }, { origin: "LEMD", destination: "LEMD" },
  ], airports));
  assert.deepEqual(pairs, [{ origin: "LEMD", destination: "EFHK" }, { origin: "LEMD", destination: "RJTT" }]);
});

test("voos ao vivo: campos conferidos, sem posição vai para a origem, lixo fica de fora", () => {
  const list = plain(fleetMap.flights([
    { id: "f1", lat: 62.5, lon: 4.2, origin: "lemd", destination: "EFHK", pilot: "astronauta", aircraft: "Airbus A380",
      registration: "N6D7I2", state: "IN_FLIGHT", heading: -30, altitude: 37000, speed: 480, groundSpeed: 512, cargo: 121106, pax: 0, minutes: 95 },
    { id: "f2", lat: 0, lon: 0, origin: "SBGL", destination: "LEMD", state: "BOARDING", heading: "x", cargo: -5 },
    { id: "f3", lat: null, lon: null, origin: "ABCD", destination: "LEMD" },
    { id: "<script>", lat: 10, lon: 10 },
    { id: "f4", lat: 95, lon: 10, origin: "" },
    { id: "f5", lat: 10, lon: 10, state: "WHATEVER", pilot: 42, origin: "KRDU" },
  ], airports));
  assert.deepEqual(list.map(flight => flight.id), ["f1", "f2", "f5"]);
  assert.equal(list[0].heading, 330);
  assert.equal(list[0].origin, "LEMD");
  assert.equal(list[0].placed, true);
  assert.equal(list[0].cargo, 121106);
  assert.equal(list[0].groundSpeed, 512);
  assert.equal(list[1].groundSpeed, null);
  assert.deepEqual([list[1].lat, list[1].lon, list[1].placed], [-22.81, -43.25, false]);
  assert.equal(list[1].heading, null);
  assert.equal(list[1].cargo, null);
  assert.equal(list[2].state, "");
  assert.equal(list[2].pilot, "");
  assert.deepEqual(plain(fleetMap.flights("nada", airports)), []);
});

test("telemetria pela trilha (30/11): altitude, velocidade, proa, decolagem e velocidade sobre o solo", () => {
  // O PilOps não manda altitude nem velocidade na lista de voos; a extensão junta o último ponto da trilha.
  const start = Date.parse("2026-11-30T10:00:00Z");
  const recent = Array.from({ length: 10 }, (_, index) => [start + index * 20000, 25, 60 + index * 0.05, 38000]);
  const [flight, ground, odd] = plain(fleetMap.flights([
    { id: "t1", lat: 25, lon: 60.45, origin: "OTHH", destination: "RJTT", state: "IN_FLIGHT", altitude: null, speed: null, heading: null,
      telemetry: { at: "2026-11-30T10:03:00Z", altitude: 38002, speed: 289, heading: 75, takeoff: "2026-11-30T07:12:00Z",
        recent: [...recent, ["x", 1, 2, 3], [start, 25, 60, 38000]] } },
    { id: "t2", lat: 25, lon: 60, state: "TAXING", altitude: 120, speed: 12, heading: 10, telemetry: { altitude: 38000, speed: 300, heading: 90 } },
    { id: "t3", lat: 25, lon: 60, state: "IN_FLIGHT", telemetry: "lixo" },
  ], airports));
  assert.deepEqual([flight.altitude, flight.speed, flight.heading], [38002, 289, 75]);
  assert.equal(flight.takeoff, Date.parse("2026-11-30T07:12:00Z"));
  assert.equal(flight.telemetryAt, Date.parse("2026-11-30T10:03:00Z"));
  // 0,05° de longitude a cada 20 s na latitude 25: ≈ 489 nós sobre o solo, nível.
  const knots = Math.round(fleetMap.miles([25, 60], [25, 60.05]) * 180);
  assert.ok(Math.abs(flight.motion.ground - knots) <= 1, "solo " + flight.motion.ground + " para " + knots);
  assert.equal(flight.motion.rate, 0);
  // O que veio na lista vale antes da telemetria; sem pontos com hora, sem medida.
  assert.deepEqual([ground.altitude, ground.speed, ground.heading, ground.motion, ground.takeoff], [120, 12, 10, null, null]);
  assert.deepEqual([odd.altitude, odd.speed, odd.motion, odd.takeoff], [null, null, null, null]);
});

test("trilha: pontos inválidos fora, longitudes contínuas no antimeridiano e no máximo 2000 pontos", () => {
  const track = plain(fleetMap.track([[35, 170, 30000], [0, 0], [36, 179], [37, -179], ["x", 1], [38, -170]]));
  assert.deepEqual(track, [[35, 170, 30000], [36, 179, null], [37, 181, null], [38, 190, null]]);
  const long = Array.from({ length: 5001 }, (_, index) => [10, -170 + index * 0.01]);
  const kept = fleetMap.track(long);
  assert.ok(kept.length <= 2001);
  assert.deepEqual(plain(kept.at(-1)), [10, long.at(-1)[1], null]);
  assert.deepEqual(plain(kept[0]), [10, -170, null]);
  // Altitude absurda (fora de -2000 a 70.000 pés) vira sem altitude.
  assert.deepEqual(plain(fleetMap.track([[1, 1, 90000], [2, 2, -5000], [3, 3, "x"]])).map(point => point[2]), [null, null, null]);
});

test("enquadramento e arco de grande círculo", () => {
  assert.equal(fleetMap.bounds([]), null);
  assert.deepEqual(plain(fleetMap.bounds([[40, 170], [30, -170]])), [[30, 170], [40, 190]]);
  const arc = fleetMap.greatCircle([35.55, 139.78], [35.88, -78.79]);
  assert.deepEqual(plain(arc[0]), [35.55, 139.78]);
  for (let i = 1; i < arc.length; i++) assert.ok(Math.abs(arc[i][1] - arc[i - 1][1]) < 180, "sem salto de longitude");
  const end = arc.at(-1);
  assert.ok(Math.abs(end[0] - 35.88) < 1e-6 && Math.abs(((end[1] + 78.79) % 360 + 360) % 360) < 1e-6);
  const nm = fleetMap.miles([40.47, -3.56], [60.32, 24.96]);
  assert.ok(nm > 1570 && nm < 1610, String(nm));
});

test("trilha colorida pela altitude: solo = começo do voo, topo = maior altitude", () => {
  // Decolagem a 2.000 pés, subida, cruzeiro a 37.000 e descida.
  const flown = [[0, 0, 2000], [0, 1, 2000], [0, 2, 12000], [0, 3, 37000], [0, 4, 37000], [0, 5, 37000], [0, 6, 20000], [0, 7, 3000]];
  const scale = plain(fleetMap.altitudeRuns(flown));
  assert.equal(scale.base, 2000);
  assert.equal(scale.top, 37000);
  assert.equal(scale.measured, true);
  // Sai do vermelho, abre até o meio do caminho e volta a fechar na descida, sem saltar mais que dois degraus de cor por vez.
  const levels = scale.runs.map(run => run.level), highest = levels.indexOf(Math.max(...levels));
  assert.equal(levels[0], 0);
  assert.ok(levels.every((level, i) => !i || (i <= highest ? level > levels[i - 1] : level < levels[i - 1])), String(levels));
  assert.ok(levels.every((level, i) => !i || Math.abs(level - levels[i - 1]) <= 1), String(levels));
  assert.ok(levels.at(-1) < 1, "perto do pouso, vermelho de novo");
  // Cada trecho emenda no seguinte e o último chega à posição atual.
  for (let i = 1; i < scale.runs.length; i++) assert.deepEqual(scale.runs[i]["points"][0], scale.runs[i - 1].points.at(-1));
  assert.deepEqual(scale.runs[0].points[0], [0, 0]);
  // Cruzeiro longo (o relato de 24/12: quase tudo verde): o verde pleno fica só no quarto final, e a ponta é verde.
  const long = plain(fleetMap.altitudeRuns([[0, 0, 0], [0, 2, 37000], [0, 60, 37000]])).runs, at = level => long.find(run => run.level >= level).points[0][1];
  assert.ok(at(6) > 15 && at(6) < 30, "amarelo no primeiro terço: " + at(6));
  assert.ok(at(12) > 40 && at(12) < 50, "verde pleno: " + at(12));
  assert.equal(long.at(-1).level, 12);
  assert.deepEqual(scale.runs.at(-1).points.at(-1), [0, 7]);
  // Voo baixo: o topo é ao menos 10.000 pés acima do solo.
  assert.equal(fleetMap.altitudeRuns([[0, 0, 500], [0, 1, 3000]]).top, 10500);
  // Sem altitude: um trecho só, cinza, e sem escala na legenda.
  const blind = plain(fleetMap.altitudeRuns([[0, 0, null], [0, 1, null], [0, 2, null]]));
  assert.equal(blind.measured, false);
  assert.deepEqual(blind.runs.map(run => [run.level, run.points.length]), [[-1, 3]]);
  assert.deepEqual(plain(fleetMap.altitudeRuns([[0, 0, 100]])).runs, []);
  // Vermelho no solo, amarelo no meio da subida e verde-claro no cruzeiro (pedido do Rafael, 24/12).
  assert.equal(fleetMap.altitudeColor(0), "hsl(4, 88%, 57%)");
  assert.equal(fleetMap.altitudeColor(6), "hsl(50, 80%, 62%)");
  assert.equal(fleetMap.altitudeColor(12), "hsl(125, 72%, 66%)");
  assert.equal(fleetMap.altitudeColor(-1), "#c9d4e0");
  // Subindo a 12.000 pés, o cruzeiro ainda não chegou: a ponta da trilha não sai verde.
  const early = [[0, 0, 0], [0, 1, 6000], [0, 2, 12000]];
  assert.equal(fleetMap.altitudeRuns(early).top, 12000);
  assert.equal(fleetMap.altitudeRuns(early, true).top, 30000);
  assert.ok(plain(fleetMap.altitudeRuns(early, true)).runs.at(-1).level < 6);
});

test("trilha de todos os voos no ar: a lida no PilOps e, sem ela, a estimada desde a origem", () => {
  const base = { id: "v1", origin: "LEMD", destination: "EFHK", state: "IN_FLIGHT", lat: 50.4, lon: 10.7 };
  const [read, old] = plain(fleetMap.flights([{ ...base, telemetry: { trail: [[40.47, -3.56, 2000], ["x"], [50.4, 10.7, 37000]] } }, { ...base, id: "v2" }], airports));
  assert.deepEqual([read.trail, old.trail], [[[40.47, -3.56, 2000], [50.4, 10.7, 37000]], []]);
  // Estimada: sai do solo na origem, chega à altitude em 120 milhas e termina no avião.
  const from = [40.47, -3.56], guess = plain(fleetMap.guessTrail(from, { lat: 50.4, lon: 10.7, altitude: 37000 }));
  assert.deepEqual(guess[0], [...from, 0]);
  assert.ok(Math.abs(guess.at(-1)[0] - 50.4) < 1e-6 && Math.abs(guess.at(-1)[1] - 10.7) < 1e-6 && guess.at(-1)[2] === 37000);
  const top = guess.findIndex(point => point[2] === 37000);
  assert.equal(Math.round(fleetMap.miles(from, guess[top])), 120);
  assert.ok(guess.every((point, index) => !index || point[2] >= guess[index - 1][2]), "a subida não volta");
  // Voo curto (menos de 120 milhas voadas) e voo sem altitude conhecida.
  assert.equal(fleetMap.guessTrail(from, { lat: 40.9, lon: -3.2, altitude: 9000 }).length, 13);
  assert.ok(fleetMap.guessTrail(from, { lat: 50.4, lon: 10.7, altitude: null }).every(point => point[2] === null));
});

test("painel do voo: progresso pela distância, com pouso em 100% e embarque em 0%", () => {
  const air = { origin: "LEMD", destination: "EFHK", state: "IN_FLIGHT", placed: true, lat: 50.4, lon: 10.7 };
  const done = fleetMap.progress(air, airports);
  assert.ok(Math.abs(done.total - fleetMap.miles([40.47, -3.56], [60.32, 24.96])) < 1e-9);
  assert.ok(Math.abs(done.remaining - fleetMap.miles([50.4, 10.7], [60.32, 24.96])) < 1e-9);
  assert.ok(done.percent > 30 && done.percent < 70, String(done.percent));
  assert.deepEqual(plain(fleetMap.progress({ ...air, state: "LANDED" }, airports)), { total: done.total, remaining: 0, percent: 100 });
  assert.equal(fleetMap.progress({ ...air, state: "BOARDING", placed: false, lat: 40.47, lon: -3.56 }, airports).percent, 0);
  // Mais longe do destino que a própria origem (desvio logo na saída): 0%, nunca negativo.
  assert.equal(fleetMap.progress({ ...air, lat: 30, lon: -15 }, airports).percent, 0);
  assert.equal(fleetMap.progress({ ...air, destination: "ZZZZ" }, airports), null);
  // Táxi no portão, um pouco mais longe do destino que o ponto do aeroporto: falta o total, não mais que ele.
  const taxi = fleetMap.progress({ ...air, state: "TAXING", lat: 40.3, lon: -3.9 }, airports);
  assert.equal(taxi.remaining, taxi.total);
  assert.equal(taxi.percent, 0);
  assert.equal(fleetMap.progress({ ...air, destination: "LEMD" }, airports), null);
});

test("painel do voo: razão de subida e velocidade sobre o solo medidas por duas leituras", () => {
  const before = { altitude: 10000, lat: -22.81, lon: -43.25, placed: true, at: 0 };
  const now = { altitude: 11800, lat: -22.81, lon: -43.15, placed: true, at: 60000 };
  const measured = fleetMap.motion(before, now);
  assert.equal(measured.rate, 1800);
  assert.equal(measured.ground, Math.round(fleetMap.miles([-22.81, -43.25], [-22.81, -43.15]) * 60));
  assert.equal(fleetMap.motion(before, { ...now, altitude: 9990 }).rate, 0);
  assert.equal(fleetMap.motion(before, { ...now, altitude: 8200, at: 120000 }).rate, -900);
  assert.equal(fleetMap.motion(before, { ...now, at: 10000 }), null);
  assert.equal(fleetMap.motion(before, { ...now, at: 900000 }), null);
  assert.equal(fleetMap.motion(null, now), null);
  assert.deepEqual(plain(fleetMap.motion({ ...before, altitude: null, placed: false }, now)), { rate: null, ground: null });
  // Salto de posição impossível (o PilOps trocou o voo de lugar): sem velocidade.
  assert.equal(fleetMap.motion(before, { ...now, lon: -30 }).ground, null);
  assert.equal(fleetMap.motion(before, { ...now, lon: -43.25 + 15 / 60 / Math.cos(22.81 * Math.PI / 180) }).ground, null);
});

test("ao vivo a cada 20 s: leituras guardadas e base da medida", () => {
  const at = second => ({ altitude: 30000 + second * 10, lat: -22, lon: -43 + second / 1000, placed: true, at: second * 1000 });
  let list = [];
  for (const second of [0, 20, 40, 60, 80, 100]) list = fleetMap.remember(list, at(second));
  assert.equal(list.length, 6);
  // Leitura repetida (o PilOps não atualizou) não entra.
  const same = fleetMap.remember(list, { ...list.at(-1), at: 120000 });
  assert.equal(same.length, 6);
  assert.equal(same.at(-1).at, 100000);
  // Mais de 10 min depois, as antigas saem.
  assert.deepEqual(fleetMap.remember(list, at(700)).map(item => item.at), [100000, 700000]);
  // Reta sobre os últimos 3 min: subida de 600 ft/min (10 ft/s) e 1/1000 de grau de longitude por segundo.
  const now = at(120);
  const knots = Math.round(fleetMap.miles([-22, -43], [-22, -43 + 0.001]) * 3600);
  const straight = fleetMap.trend([...list, now], now);
  assert.equal(straight.rate, 600);
  assert.ok(Math.abs(straight.ground - knots) <= 1, "reta " + straight.ground + " para " + knots);
  // O PilOps atualizou a posição a cada 15 s e a página leu a cada 20 s: a reta erra pouco.
  const lagged = [];
  for (let second = 0; second <= 180; second += 20) lagged.push({ ...at(Math.floor(second / 15) * 15), at: second * 1000 });
  const kept = lagged.reduce((acc, sample) => fleetMap.remember(acc, sample), []);
  const measured = fleetMap.trend(kept, kept.at(-1));
  assert.ok(Math.abs(measured.ground - knots) / knots < 0.08, "velocidade medida " + measured.ground + " para " + knots);
  // Poucas leituras: a conta simples contra a mais recente com 20 s ou mais; com menos de 20 s, nada.
  assert.equal(fleetMap.trend([at(0), at(15)], at(15)), null);
  assert.equal(fleetMap.trend([at(0), at(25)], at(25)).rate, 600);
  // Salto de posição (o PilOps reposicionou o voo) não vira velocidade.
  const jump = [at(0), at(20), { ...at(40), lon: 10 }];
  assert.equal(fleetMap.trend(jump, jump[2]).ground, null);
});

test("painel do voo: fase pelo estado do PilOps e pela razão medida", () => {
  const air = { state: "IN_FLIGHT", altitude: 35000 };
  assert.equal(fleetMap.phase({ state: "BOARDING" }, null, null), "embarque");
  assert.equal(fleetMap.phase({ state: "TAXING" }, null, null), "taxi");
  assert.equal(fleetMap.phase({ state: "LANDED" }, null, null), "pousou");
  assert.equal(fleetMap.phase({ state: "" }, null, null), "aberto");
  assert.equal(fleetMap.phase(air, null, 500), "voo");
  assert.equal(fleetMap.phase(air, 1500, 500), "subida");
  assert.equal(fleetMap.phase(air, 0, 500), "cruzeiro");
  assert.equal(fleetMap.phase({ ...air, altitude: 4000 }, 100, 30), "nivelado");
  assert.equal(fleetMap.phase(air, -1800, 120), "descida");
  assert.equal(fleetMap.phase(air, -800, 25), "aproximacao");
});

test("painel do voo: chegada estimada pela velocidade sobre o solo", () => {
  assert.equal(fleetMap.eta(450, 450, 1000), 1000 + 3600000);
  assert.equal(fleetMap.eta(100, 40, 0), null);
  assert.equal(fleetMap.eta(null, 450, 0), null);
  assert.equal(fleetMap.eta(0, 300, 5), 5);
  assert.equal(fleetMap.eta(4053, 5900, 0), null);
  assert.equal(fleetMap.validGroundSpeed(5900, 0, 475), 475);
});

test("chegada de um 787 no início de KRDU → SBGL usa a referência da rota", () => {
  const read = Date.parse("2026-12-01T12:38:00Z");
  const leg = { total: 4061, minutes: 530 };
  // A referência tira a parte fixa da rota (30 min de táxi, subida e descida): 500 min para os 4.061 nm.
  const byRoute = read + 4053 / 4061 * 500 * 60000;
  for (const speed of [164, 245, 5900, null]) {
    assert.ok(Math.abs(fleetMap.eta(4053, speed, read, { ...leg, phase: "subida" }) - byRoute) < 1);
  }
  assert.equal(fleetMap.eta(2000, 500, read, { ...leg, phase: "cruzeiro" }), read + 4 * 3600000);
  assert.ok(Math.abs(fleetMap.eta(4053, 164, read, { ...leg, phase: "cruzeiro" }) - byRoute) < 1);
  assert.equal(fleetMap.eta(100, 200, read, { ...leg, phase: "aproximacao" }), read + 30 * 60000);
});

test("chegada prevista não salta ao cruzar 240 e 120 nm em descida (Codex, 03/12)", () => {
  const leg = { total: 5000, minutes: 600, phase: "descida" };
  for (const speed of [220, 480]) {
    for (let remaining = 300; remaining > 5; remaining--) {
      const before = fleetMap.eta(remaining, speed, 0, leg), after = fleetMap.eta(remaining - 1, speed, 0, leg);
      assert.ok(Math.abs(after - before) < 60000, speed + " kt a " + remaining + " nm: " + (after - before) / 60000 + " min");
    }
  }
  assert.ok(Math.abs(fleetMap.eta(120, 220, 0, leg) - 120 / 220 * 3600000) < 1);
  const cruise = 5000 / 570 * 60; // 600 min da rota menos 30 min fixos
  assert.ok(Math.abs(fleetMap.eta(240, 220, 0, leg) - 240 / cruise * 3600000) < 1);
  assert.ok(Math.abs(fleetMap.eta(200, 220, 0, { ...leg, phase: "subida" }) - 200 / cruise * 3600000) < 1);
  assert.ok(Math.abs(fleetMap.eta(200, null, 0, leg) - 200 / cruise * 3600000) < 1);
  assert.ok(Math.abs(fleetMap.eta(200, 400, 0) - 200 / 400 * 3600000) < 1);
});

test("início do voo não soma de novo o táxi e a subida (relato do Astro, 10/12)", () => {
  // MD-11 numa rota de 2.000 nm que leva 280 min no histórico: 30 min fixos, 250 min no trecho.
  const leg = { total: 2000, minutes: 280 };
  const min = stamp => stamp / 60000;
  // Acabou de decolar (subindo, 10 nm percorridos): chega em ~249 min, não nos 280 min da rota inteira.
  assert.ok(Math.abs(min(fleetMap.eta(1990, 180, 0, { ...leg, phase: "subida" })) - 1990 / 2000 * 250) < 0.01);
  // Ainda parado, sem decolagem: soma a metade de saída da parte fixa (15 min).
  assert.ok(Math.abs(min(fleetMap.eta(2000, null, 0, { ...leg, departed: false })) - (250 + 15)) < 0.01);
  // Em cruzeiro, a velocidade medida continua mandando.
  assert.equal(fleetMap.eta(1500, 500, 0, { ...leg, phase: "cruzeiro" }), 3 * 3600000);
  // Rota curta: a parte fixa não passa de 40% do tempo (60 min → 24 min fixos).
  assert.ok(Math.abs(min(fleetMap.eta(300, null, 0, { total: 300, minutes: 60 })) - 36) < 0.01);
});

test("painel do voo: horário de Brasília inclui o dia se a chegada for após a meia-noite", () => {
  const planner = readFileSync(new URL("../docs/planner.js", import.meta.url), "utf8");
  const panel = planner.slice(planner.indexOf("const livePhaseText"), planner.indexOf("// \"Próxima perna prevista:"));
  const liveState = { at: "2026-12-01T12:38:00Z" };
  const { liveFacts, liveArrivalText } = vm.runInNewContext(panel + "\n({ liveFacts, liveArrivalText });", {
    T: pt => pt, locale: () => "pt-BR", VortexFleetMap: fleetMap, airports, liveState, liveMotion: new Map(),
    blockEstimate: () => ({ minutes: 530 }), flightLevel: altitude => altitude, number: new Intl.NumberFormat("pt-BR"),
  });
  const flight = { id: "f1", aircraft: "Boeing 787-10 Dreamliner", origin: "KRDU", destination: "SBGL",
    lat: 35.77, lon: -78.77, placed: true, state: "IN_FLIGHT", altitude: 3500, heading: 173, speed: 245,
    motion: { ground: 164, rate: 1000 }, telemetryAt: Date.parse(liveState.at) };
  const facts = liveFacts(flight);
  // Já subindo: 500 min da rota sem os 30 min fixos (calibragem de 10/12), não os 530 min.
  assert.match(facts.arrival, /^≈ 17:5[67]$/);
  assert.equal(facts.speed, "245 kts");
  assert.equal(liveFacts({ ...flight, telemetryAt: flight.telemetryAt - 181000 }).phase, "voo");
  assert.equal(liveFacts({ ...flight, placed: false }).arrival, "");
  liveState.at = "2026-12-02T02:50:00Z";
  assert.equal(liveArrivalText(Date.parse("2026-12-02T03:15:00Z"), Date.parse(liveState.at)), "≈ 02/12 · 00:15");
});

test("escala manda no destino ao vivo, não o PilOps (30/11)", () => {
  const live = (origin, destination, registration = "N6D7I2") => ({ id: "f1", origin, destination, registration, state: "IN_FLIGHT" });
  const routes = ["LEMD-EFHK", "EFHK-OTHH", "LEMD-OTHH", "OTHH-RJTT", "SBGR-SBRJ", "SBRJ-SBSV", "SBGR-SBBR", "SBBR-SBSV"]
    .map(pair => ({ origin: pair.slice(0, 4), destination: pair.slice(5) }));
  // A cadeia vale para o voo em que a carga foi colocada (flightId; revisão do Codex, 30/11).
  const chain = { prefix: "n6d7i2", legs: ["LEMD", "EFHK", "OTHH"], next: 1, flightId: "f1" };
  // O PilOps diz OTHH; a escala da Admin diz EFHK primeiro.
  const [first] = plain(fleetMap.follow([live("LEMD", "OTHH")], { chains: [chain], routes }));
  assert.deepEqual([first.destination, first.later, first.reported], ["EFHK", ["OTHH"], "OTHH"]);
  // PilOps já certo: nada muda além da próxima perna prevista.
  const [right] = plain(fleetMap.follow([live("LEMD", "EFHK")], { chains: [chain], routes }));
  assert.deepEqual([right.destination, right.later, right.reported], ["EFHK", ["OTHH"], ""]);
  // Segunda perna (EFHK → OTHH): última parada, sem próxima perna.
  const [second] = plain(fleetMap.follow([live("EFHK", "OTHH")], { chains: [chain], routes }));
  assert.deepEqual([second.destination, second.later], ["OTHH", []]);
  // Outro avião, destino fora da cadeia ou cadeia estranha: fica como o PilOps mandou (LEMD-OTHH é rota da malha).
  for (const [flight, chains] of [[live("LEMD", "OTHH", "PR-ABC"), [chain]], [live("LEMD", "KJFK"), [chain]],
    [live("LEMD", "OTHH"), [{ prefix: "N6D7I2", legs: ["LEMD", "xx"] }]], [live("LEMD", "OTHH"), "nada"]]) {
    const [kept] = fleetMap.follow([flight], { chains, routes });
    assert.equal(kept, flight);
  }
  // Ida e volta com origem repetida: o "next" da Admin escolhe a perna certa.
  const loop = { prefix: "N6D7I2", legs: ["SBGR", "SBRJ", "SBGR", "SBSV"], next: 3, flightId: "f1" };
  assert.equal(fleetMap.follow([live("SBGR", "SBSV")], { chains: [loop] })[0].destination, "SBSV");
  assert.equal(fleetMap.follow([live("SBGR", "SBSV")], { chains: [{ ...loop, next: 1 }] })[0].destination, "SBRJ");
  // Sem cadeia: origem → destino que não é rota da malha vai pela parada do caminho mais curto, se só houver uma.
  const [byNetwork] = plain(fleetMap.follow([live("EFHK", "RJTT")], { routes }));
  assert.deepEqual([byNetwork.destination, byNetwork.later, byNetwork.reported], ["OTHH", ["RJTT"], "RJTT"]);
  // Dois caminhos (SBGR → SBRJ → SBSV e SBGR → SBBR → SBSV): sem como saber, fica o do PilOps.
  assert.equal(fleetMap.follow([live("SBGR", "SBSV")], { routes })[0].destination, "SBSV");
  // Rota direta da malha: fica.
  assert.equal(fleetMap.follow([live("LEMD", "OTHH")], { routes })[0].destination, "OTHH");
  // Funciona depois da conferência de flights() (é assim que o planejador chama).
  const checked = fleetMap.flights([{ ...live("LEMD", "OTHH"), lat: 50, lon: 10 }], {});
  assert.equal(fleetMap.follow(checked, { chains: [chain], routes })[0].destination, "EFHK");
});

test("escala velha da mesma matrícula não põe parada num voo direto (revisão do Codex, 30/11)", () => {
  const live = (origin, destination, id = "novo") => ({ id, origin, destination, registration: "N6D7I2", state: "IN_FLIGHT" });
  const routes = ["LEMD-EFHK", "EFHK-OTHH", "LEMD-OTHH"].map(pair => ({ origin: pair.slice(0, 4), destination: pair.slice(5) }));
  // Escala de outro voo (ou sem número do voo, como a Minha escala e a Admin anterior à 2.0.30): LEMD → OTHH é rota
  // direta, então fica o destino do PilOps e EFHK vira só "parada prevista".
  for (const chain of [{ prefix: "N6D7I2", legs: ["LEMD", "EFHK", "OTHH"], next: 1, flightId: "voo-velho" },
    { prefix: "N6D7I2", legs: ["LEMD", "EFHK", "OTHH"], next: 1 }, { prefix: "N6D7I2", legs: ["LEMD", "EFHK", "OTHH"] }]) {
    const [shown] = plain(fleetMap.follow([live("LEMD", "OTHH")], { chains: [chain], routes }));
    assert.deepEqual([shown.destination, shown.expected, shown.later, shown.reported], ["OTHH", "EFHK", undefined, undefined], JSON.stringify(chain));
  }
  // O mesmo voo em que a carga foi colocada: a escala manda.
  const bound = { prefix: "N6D7I2", legs: ["LEMD", "EFHK", "OTHH"], next: 1, flightId: "novo" };
  assert.equal(fleetMap.follow([live("LEMD", "OTHH")], { chains: [bound], routes })[0].destination, "EFHK");
  // Sem vínculo, mas LEMD → OTHH nem é rota da malha: o avião certamente para; vale a parada da escala.
  const noDirect = routes.filter(route => route.destination !== "OTHH" || route.origin !== "LEMD");
  const [stops] = plain(fleetMap.follow([live("LEMD", "OTHH")], { chains: [{ prefix: "N6D7I2", legs: ["LEMD", "EFHK", "OTHH"] }], routes: noDirect }));
  assert.deepEqual([stops.destination, stops.later, stops.reported], ["EFHK", ["OTHH"], "OTHH"]);
  // Sem vínculo e o PilOps já indo à parada da escala: nada muda além da próxima perna prevista.
  const [agrees] = plain(fleetMap.follow([live("LEMD", "EFHK")], { chains: [{ prefix: "N6D7I2", legs: ["LEMD", "EFHK", "OTHH"] }], routes }));
  assert.deepEqual([agrees.destination, agrees.later, agrees.expected], ["EFHK", ["OTHH"], undefined]);
  // Número do voo em formato estranho é ignorado (fica sem vínculo).
  const [odd] = plain(fleetMap.follow([live("LEMD", "OTHH", "a b")], { chains: [{ ...bound, flightId: "a b" }], routes }));
  assert.equal(odd.destination, "OTHH");
});
