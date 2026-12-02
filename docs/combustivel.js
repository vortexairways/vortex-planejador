/*
 * © 2026 Titanocs · Vortex Airways. Todos os direitos reservados. / All rights reserved.
 * Programa de computador protegido por direito autoral (Lei 9.609/98 e Lei 9.610/98). Proibida a cópia, a reprodução
 * ou a adaptação, no todo ou em parte, sem autorização escrita do titular.
 */
"use strict";

// Ficha dos modelos da frota da Vortex, em libras (lb).
// Limite combinado (combustível + carga + passageiros) e capacidade do tanque: Mercado de Aeronaves do
// PilOps, lido em 27/11/2026. O consumo vem primeiro do histórico da Vortex (combustível utilizado nos voos,
// publicado em fuelStats); o lb/h de catálogo abaixo só vale para modelo que ainda não voou. O abastecimento
// real é decidido no planejamento do voo (PilOps/MSFS), com vento, altitude e alternado.
const VortexFuel = (() => {
  // Folga além do que o voo queima (30/11: era 45 min de "reserva"; o Rafael calibrou pelo SimBrief e quer 70 mil lb no
  // MD-11 LEMD → EFHK, que queima 68.783). O nome continua reserveMinutes para a Admin antiga.
  const reserveMinutes = 25;
  // Modelo | consumo de catálogo lb/h | tanque no PilOps | limite combinado no PilOps
  const sheet = `Airbus A220-300|4600|38565|67250
Airbus A320neo|5300|42145|76414
Airbus A321|6200|47100|97691
Boeing 737 MAX|5300|45694|85640
Embraer E195|4800|29100|50563
Boeing 727 Freighter|10500|70920|107744
Boeing 707-320C|15000|160000|178500
Airbus A330|12800|172013|233021
Boeing 787-10 Dreamliner|12500|223646|258773
Douglas MD-11|17500|256900|361323
Airbus A380|25000|559937|639340`.split("\n").map(line => {
    const [model, burn, tank, limit] = line.split("|");
    return { model, burn: Number(burn), tank: Number(tank), limit: Number(limit) };
  });
  const key = text => String(text || "").toLowerCase().normalize("NFD").replace(/[^a-z0-9]/g, "");
  const byModel = new Map(sheet.map(item => [key(item.model), item]));

  const info = model => byModel.get(key(model)) || null;

  // history.route: { fuel, count } gasto na mesma rota e modelo; history.model: { perHour, count } medido.
  // A estimativa de bloco do catálogo já acrescenta 30 min à duração de cruzeiro (tempos.js).
  // Calibração de 30/11/2026 (Rafael: para o MD-11 LEMD → EFHK o Preencher estimou 51 mil lb e o SimBrief, 69 mil só
  // até o corte dos motores): o "combustível utilizado" que o PilOps registra vem baixo em alguns modelos (MD-11
  // 12.650 lb/h, A380 19.500 lb/h, A320neo 2.350 lb/h, contra 17.500, 25.000 e 5.300 de referência). Por isso o
  // histórico só SOBE a previsão, nunca a deixa abaixo do consumo de referência do modelo:
  //   consumo = o maior entre a referência e o medido; viagem = o maior entre o gasto da rota e consumo × (tempo de
  //   voo + 15 min de táxi e subida quando a duração vem do PilOps); + 25 min de folga; arredondado para cima de 100 lb.
  // No caso do Rafael (200 min no histórico): 17.500 × (200 + 15 + 25)/60 = 70.000 lb, o número que ele pediu; o voo
  // queima 68.783 até o corte dos motores. Uma primeira versão com 45 min de reserva dava 75.900: "exagerado".
  const taxiMinutes = 15;
  function estimate(model, minutes, history = {}) {
    const item = info(model);
    const route = history.route?.fuel > 0 ? history.route : null;
    const measured = history.model?.perHour > 0 ? history.model : null;
    if (!item && !measured) return null;
    const timed = Number.isFinite(minutes) && minutes > 0;
    if (!route && !timed) return null;
    const burn = Math.max(item?.burn ?? 0, measured?.perHour ?? 0);
    const extraTaxi = history.timeSource === "catalog" ? 0 : taxiMinutes;
    const byTime = timed ? burn * (minutes + extraTaxi) / 60 : 0;
    const trip = Math.max(route?.fuel ?? 0, byTime);
    // Arredonda para a libra antes de subir para o cento (17.500 × 240/60 dá 70.000,000…01 na conta de ponto flutuante).
    const fuel = Math.ceil(Math.round(trip + burn * reserveMinutes / 60) / 100) * 100;
    const tank = item?.tank ?? null;
    const source = route && route.fuel >= byTime ? "route" : measured && (!item || measured.perHour > item.burn) ? "model" : "catalogue";
    // below: havia histórico, mas ele ficou abaixo da referência e não foi usado.
    const below = source === "catalogue" && Boolean(route || measured);
    return { fuel, trip: Math.round(trip), burn, tank, limit: item?.limit ?? null, overTank: tank !== null && fuel > tank,
      reserveMinutes, taxiMinutes: extraTaxi, source, below,
      count: source === "route" ? route.count : source === "model" ? measured.count : below ? (route ?? measured).count : 0 };
  }

  return { info, estimate, reserveMinutes, taxiMinutes };
})();
