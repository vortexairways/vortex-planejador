/*
 * © 2026 Titanocs · Vortex Airways. Todos os direitos reservados. / All rights reserved.
 * Programa de computador protegido por direito autoral (Lei 9.609/98 e Lei 9.610/98). Proibida a cópia, a reprodução
 * ou a adaptação, no todo ou em parte, sem autorização escrita do titular.
 */
"use strict";

// Ficha dos modelos da frota da Vortex, em libras (lb).
// Limite combinado (combustível + carga + passageiros) e capacidade do tanque: Mercado de Aeronaves do
// PilOps, lido em 27/11/2026 e conferido em 24/12/2026. O consumo vem primeiro do histórico da Vortex (combustível utilizado nos voos,
// publicado em fuelStats); o lb/h de catálogo abaixo só vale para modelo que ainda não voou. O abastecimento
// real é decidido no planejamento do voo (PilOps/MSFS), com vento, altitude e alternado.
const VortexFuel = (() => {
  // Regra do combustível da Vortex (02/12/2026, pedido do Rafael): o que o voo queima, táxi + viagem, mais uma folga de
  // 1,5% dessa queima, no mínimo 1.000 lb. Sem alternado nem reserva final: no PilOps não há espera nem desvio, e o foco
  // é levar o máximo de carga. Vale para o plano do SimBrief e para esta estimativa. Até 02/12 a folga era de 25 min de
  // voo; reserveMinutes fica em 0 só para a Admin antiga.
  const reserveMinutes = 0;
  const margin = burn => Math.max(1000, Math.round(burn * 0.015));
  // Modelo | consumo de catálogo lb/h | tanque no PilOps | limite combinado no PilOps
  // A400M: pela ficha da OCCAR, 10 t de carga a menos dão 1.000 nm a mais, ou 10 kg/nm; a 420 kt, 9.300 lb/h.
  const sheet = `Airbus A220-300|4600|38565|67250
Airbus A320neo|5300|42145|76414
Airbus A321|6200|47100|97691
Boeing 737 MAX|5300|45694|85640
Embraer E195|4800|29100|50563
Boeing 727 Freighter|10500|70920|107744
Boeing 707-320C|15000|160000|178500
Airbus A330|12800|172013|233021
Airbus A400M|9300|111000|142199
Boeing 787-10 Dreamliner|12500|223646|258773
Douglas MD-11|17500|256900|361323
Boeing 747-8|21500|426109|501700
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
  //   consumo = o maior entre a referência e o medido; queima = o maior entre o gasto da rota e consumo × (tempo de
  //   voo + 15 min de táxi e subida quando a duração vem do PilOps); total = queima + folga (1,5%, no mínimo 1.000 lb).
  // A estimativa vale o que vale o tempo de voo; com o plano do SimBrief importado na Admin, vale o plano.
  const taxiMinutes = 15;

  // Conta por peso e tempo (03/12/2026, Rafael: RJTT → KRDU no MD-11 saía com 212 mil lb e o plano pedia 195 mil). O avião
  // gasta por hora conforme o peso que leva, e fica mais leve no caminho; um consumo fixo por hora erra nos dois sentidos.
  // viagem = peso de pouso × (e^(rate × minutos + climb) − 1); táxi à parte. Calibrada com planos do SimBrief.
  // Modelo | rate por minuto | climb | táxi | vazio | passageiros (230 lb cada) | combustível no pouso | zero combustível máx. | decolagem máx.
  // O peso é o do plano que o "Planejar no SimBrief" abre: todos os passageiros e nenhuma carga no porão. Com a carga
  // toda também no simulador, o gasto é maior: fullFuel. Modelo fora desta lista segue no consumo por hora.
  const profiles = new Map(`Douglas MD-11|0.000584|0.005|2000|269177|381|15000|430000|630500
Airbus A330|0.000474|0.006|1200|280655|335|14000|386000|513700
Boeing 787-10 Dreamliner|0.000444|0.003|1100|301227|390|10000|425000|560000`.split("\n").map(line => {
    const [model, rate, climb, taxi, empty, seats, landing, maxZero, maxTakeoff] = line.split("|");
    return [key(model), { rate: Number(rate), climb: Number(climb), taxi: Number(taxi), empty: Number(empty),
      seats: Number(seats), landing: Number(landing), maxZero: Number(maxZero), maxTakeoff: Number(maxTakeoff) }];
  }));
  function burnByWeight(profile, minutes) {
    const growth = Math.exp(profile.rate * minutes + profile.climb);
    const burnFor = weight => Math.round(weight * (growth - 1) + profile.taxi);
    const full = Math.min(profile.maxZero + profile.landing, profile.maxTakeoff / growth);
    // O peso com todos os passageiros não é cortado: quando não cabe na decolagem máxima, a conta continua com ele e
    // avisa (overTakeoff). Cortar escondia combustível acima do tanque (revisão do Codex, 03/12).
    const light = profile.empty + profile.seats * 230 + profile.landing;
    return { light: burnFor(light), full: burnFor(Math.max(full, light)), overTakeoff: light * growth > profile.maxTakeoff };
  }
  function estimate(model, minutes, history = {}) {
    const item = info(model);
    const route = history.route?.fuel > 0 ? history.route : null;
    const measured = history.model?.perHour > 0 ? history.model : null;
    if (!item && !measured) return null;
    const timed = Number.isFinite(minutes) && minutes > 0;
    if (!route && !timed) return null;
    // burn: consumo por hora de referência, usado também na autonomia do modelo.
    const burn = Math.max(item?.burn ?? 0, measured?.perHour ?? 0);
    const profile = timed ? profiles.get(key(model)) : null;
    if (profile) {
      const weighed = burnByWeight(profile, minutes);
      const byRoute = route !== null && route.fuel > weighed.light;
      const burnt = Math.round(byRoute ? route.fuel : weighed.light), fuel = burnt + margin(burnt);
      const heavy = Math.max(burnt, weighed.full);
      return { fuel, trip: burnt, margin: fuel - burnt, burn, tank: item.tank, limit: item.limit, overTank: fuel > item.tank,
        reserveMinutes, taxiMinutes: 0, source: byRoute ? "route" : "weight", below: false, count: byRoute ? route.count : 0,
        fullFuel: heavy + margin(heavy), overTakeoff: weighed.overTakeoff };
    }
    const extraTaxi = history.timeSource === "catalog" ? 0 : taxiMinutes;
    const byTime = timed ? burn * (minutes + extraTaxi) / 60 : 0;
    const trip = Math.max(route?.fuel ?? 0, byTime);
    const burnt = Math.round(trip), fuel = burnt + margin(burnt);
    const tank = item?.tank ?? null;
    const source = route && route.fuel >= byTime ? "route" : measured && (!item || measured.perHour > item.burn) ? "model" : "catalogue";
    // below: havia histórico, mas ele ficou abaixo da referência e não foi usado.
    const below = source === "catalogue" && Boolean(route || measured);
    return { fuel, trip: burnt, margin: fuel - burnt, burn, tank, limit: item?.limit ?? null, overTank: tank !== null && fuel > tank,
      reserveMinutes, taxiMinutes: extraTaxi, source, below,
      count: source === "route" ? route.count : source === "model" ? measured.count : below ? (route ?? measured).count : 0 };
  }

  return { info, estimate, margin, reserveMinutes, taxiMinutes };
})();
