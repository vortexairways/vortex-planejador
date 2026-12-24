/*
 * © 2026 Titanocs · Vortex Airways. Todos os direitos reservados. / All rights reserved.
 * Programa de computador protegido por direito autoral (Lei 9.609/98 e Lei 9.610/98). Proibida a cópia, a reprodução
 * ou a adaptação, no todo ou em parte, sem autorização escrita do titular.
 */
"use strict";

// Mapa da frota, no topo do planejador (28/11/2026). No site aberto: os aviões em cada aeroporto na última
// sincronização e a malha ao fundo. Na versão dos admins (extensão Vortex · Admin), o mesmo mapa recebe os voos
// em andamento, lidos no PilOps (a cada 20 s desde 30/11) com o login do admin; o site aberto não tem esse login.
// Aqui ficam só as contas, sem Leaflet (testadas em tools/frota-mapa.test.mjs); o desenho fica no planner.js.
const VortexFleetMap = (() => {
  const text = (value, max) => typeof value === "string" ? value.trim().slice(0, max) : "";
  const finite = value => typeof value === "number" && Number.isFinite(value) ? value : null;
  const code = value => { const upper = text(value, 8).toUpperCase(); return /^[A-Z0-9]{3,4}$/.test(upper) ? upper : ""; };
  const inUse = plane => /em uso|in use/i.test(String(plane?.status || ""));
  const states = new Set(["BOARDING", "TAXING", "IN_FLIGHT", "LANDED"]);

  // Aviões agrupados por aeroporto, na ordem dos prefixos. Aeroporto sem coordenada fica de fora e é contado.
  function groups(fleet, airports) {
    const byAirport = new Map();
    let missing = 0;
    for (const plane of Array.isArray(fleet) ? fleet : []) {
      const where = code(plane?.airport);
      const place = where && airports?.[where];
      if (!place || !Number.isFinite(place.lat) || !Number.isFinite(place.lon)) { missing++; continue; }
      if (!byAirport.has(where)) byAirport.set(where, { code: where, lat: place.lat, lon: place.lon, planes: [], inUse: 0 });
      const group = byAirport.get(where);
      group.planes.push(plane);
      if (inUse(plane)) group.inUse++;
    }
    const list = [...byAirport.values()];
    for (const group of list) group.planes.sort((a, b) => String(a.prefix).localeCompare(String(b.prefix)));
    list.sort((a, b) => b.planes.length - a.planes.length || a.code.localeCompare(b.code));
    return { groups: list, missing };
  }

  // Pares de aeroportos da malha (ida e volta viram uma linha só), só com os dois aeroportos no mapa.
  function pairs(routes, airports) {
    const seen = new Map();
    for (const route of Array.isArray(routes) ? routes : []) {
      const from = code(route?.origin), to = code(route?.destination);
      if (!from || !to || from === to || !airports?.[from] || !airports?.[to]) continue;
      const key = [from, to].sort().join("-");
      if (!seen.has(key)) seen.set(key, { origin: from, destination: to });
    }
    return [...seen.values()];
  }

  // Voos ao vivo entregues pela extensão dos admins. A página confere de novo cada campo: só entra o que for do
  // tipo e da faixa esperados. Sem posição, o voo fica no aeroporto de origem (embarque e táxi), se ele for conhecido.
  function flights(list, airports) {
    const out = [];
    for (const item of Array.isArray(list) ? list.slice(0, 200) : []) {
      const id = text(item?.id, 64);
      if (!/^[\w-]{1,64}$/.test(id)) continue;
      let lat = finite(item.lat), lon = finite(item.lon);
      const origin = code(item.origin), destination = code(item.destination);
      const placed = lat !== null && lon !== null && Math.abs(lat) <= 90 && Math.abs(lon) <= 180 && !(lat === 0 && lon === 0);
      if (!placed) {
        const start = airports?.[origin];
        if (!start) continue;
        [lat, lon] = [start.lat, start.lon];
      }
      const state = text(item.state, 20).toUpperCase();
      // Telemetria pela trilha (Admin 2.0.28, 30/11): o PilOps não manda altitude, velocidade nem proa na lista de voos;
      // a extensão junta o último ponto da trilha, os pontos dos últimos 10 min com a hora de cada um e a decolagem.
      const tele = item.telemetry && typeof item.telemetry === "object" ? item.telemetry : null;
      const stamp = value => { const ms = typeof value === "string" ? Date.parse(value) : NaN; return Number.isFinite(ms) ? ms : null; };
      const recent = [];
      for (const point of Array.isArray(tele?.recent) ? tele.recent.slice(-40) : []) {
        if (!Array.isArray(point)) continue;
        const [at, pointLat, pointLon, pointAltitude] = [0, 1, 2, 3].map(index => finite(point[index]));
        if (at === null || pointLat === null || pointLon === null || Math.abs(pointLat) > 90 || Math.abs(pointLon) > 180 ||
          (pointLat === 0 && pointLon === 0) || (recent.length && at <= recent.at(-1).at)) continue;
        recent.push({ at, lat: pointLat, lon: pointLon, altitude: pointAltitude, placed: true });
      }
      const heading = finite(item.heading) ?? finite(tele?.heading);
      const positive = value => { const number = finite(value); return number !== null && number >= 0 ? number : null; };
      out.push({
        id, lat, lon, placed, origin, destination,
        pilot: text(item.pilot, 40), aircraft: text(item.aircraft, 60), registration: text(item.registration, 12),
        state: states.has(state) ? state : "", heading: heading === null ? null : ((heading % 360) + 360) % 360,
        altitude: finite(item.altitude) ?? finite(tele?.altitude), speed: positive(item.speed) ?? positive(tele?.speed),
        groundSpeed: positive(item.groundSpeed),
        cargo: positive(item.cargo), pax: positive(item.pax), minutes: positive(item.minutes),
        takeoff: stamp(tele?.takeoff), telemetryAt: stamp(tele?.at), trail: track(tele?.trail),
        // Razão e velocidade sobre o solo pela reta dos pontos com hora (a mesma conta das leituras guardadas).
        motion: recent.length >= 2 ? trend(recent, recent.at(-1)) : null,
      });
    }
    return out;
  }

  // Trilha de um voo: [lat, lon, altitude em pés ou null] válidos, com as longitudes contínuas (o traço não corta
  // o mapa ao passar de ±180°). No máximo 2000 pontos, sempre com o primeiro e o último.
  function track(points) {
    const valid = (Array.isArray(points) ? points : []).filter(point => Array.isArray(point) &&
      finite(point[0]) !== null && finite(point[1]) !== null && Math.abs(point[0]) <= 90 && Math.abs(point[1]) <= 180 &&
      !(point[0] === 0 && point[1] === 0));
    const step = Math.max(1, Math.ceil(valid.length / 2000));
    const kept = valid.filter((_, index) => index % step === 0);
    if (valid.length && kept.at(-1) !== valid.at(-1)) kept.push(valid.at(-1));
    const out = [];
    for (const [lat, raw, altitude] of kept) {
      let lon = raw;
      if (out.length) lon += Math.round((out.at(-1)[1] - lon) / 360) * 360;
      const feet = finite(altitude);
      out.push([lat, lon, feet !== null && feet > -2000 && feet < 70000 ? feet : null]);
    }
    return out;
  }

  // Cor da trilha: vermelho no solo, amarelo no meio da subida, verde-claro no cruzeiro.
  // Solo = a altitude do começo do voo; topo = a maior altitude até agora, ao menos 10.000 pés acima (30.000 enquanto o
  // avião sobe: o cruzeiro ainda não chegou, e a ponta da subida sairia verde).
  // A subida cabe em umas 120 milhas e, num voo longo, quase tudo sairia verde. Por isso a cor abre aos poucos: em cada ponto vale
  // a média da altitude nos 75% de trilha antes dele ou, na descida, depois dele (a menor das duas).
  // Devolve o topo (para a legenda) e os trechos de mesma cor (24 degraus, de 0 a 12), cada um emendado no seguinte.
  function altitudeRuns(points, climbing = false) {
    const list = (Array.isArray(points) ? points : []).filter(point => finite(point?.[0]) !== null && finite(point?.[1]) !== null);
    const heights = list.map(point => finite(point[2])).filter(value => value !== null);
    const base = heights.length ? heights[0] : 0;
    const top = Math.max(base + (climbing ? 30000 : 10000), ...heights);
    const scale = { base, top, measured: heights.length > 1, runs: [] };
    if (list.length < 2) return scale;
    if (!heights.length) return { ...scale, runs: [{ level: -1, points: list.map(([lat, lon]) => [lat, lon]) }] };
    const total = list.reduce((sum, point, i) => i ? sum + miles(list[i - 1], point) : 0, 0) || 1, span = total * .75;
    // Pedaços de até 1/80 da trilha: com poucos pontos lidos, a cor também muda sem saltos. area = soma da altitude até ali.
    const path = [], add = (lat, lon, at, height) => {
      const last = path.at(-1);
      path.push({ point: [lat, lon], at, height, area: last ? last.area + (at - last.at) * (height + last.height) / 2 : 0 });
    };
    let height = 0;
    list.forEach((point, i) => {
      const before = list[i - 1], feet = finite(point[2]);
      const next = feet === null ? height : Math.max(0, Math.min(1, (feet - base) / (top - base)));
      if (!i) add(point[0], point[1], 0, next);
      else {
        const long = miles(before, point), from = path.at(-1).at, pieces = Math.max(1, Math.ceil(long / total * 80));
        for (let k = 1; k <= pieces; k++) add(before[0] + (point[0] - before[0]) * k / pieces, before[1] + (point[1] - before[1]) * k / pieces,
          from + long * k / pieces, height + (next - height) * k / pieces);
      }
      height = next;
    });
    const end = path.at(-1);
    const areaAt = at => {
      if (at <= 0) return 0;
      if (at >= end.at) return end.area + (at - end.at) * end.height;
      let low = 0, high = path.length - 1;
      while (high - low > 1) { const middle = (low + high) >> 1; if (path[middle].at <= at) low = middle; else high = middle; }
      return path[low].area + (path[high].area - path[low].area) * (at - path[low].at) / (path[high].at - path[low].at || 1);
    };
    const level = item => Math.round(24 * Math.min(item.area - areaAt(item.at - span), areaAt(item.at + span) - item.area) / span) / 2;
    let start = 0, color = level(path[0]);
    for (let i = 1; i < path.length; i++) {
      const next = level(path[i]);
      if (i < path.length - 1 && next === color) continue;
      scale.runs.push({ level: color, points: path.slice(start, i + 1).map(item => item.point) });
      start = i;
      color = next;
    }
    return scale;
  }
  const altitudeColor = level => level < 0 ? "#c9d4e0"
    : "hsl(" + Math.round(level < 6 ? 4 + 46 * level / 6 : 50 + 75 * (level - 6) / 6) + ", " + Math.round(88 - 16 * level / 12) + "%, " +
      Math.round(57 + 9 * level / 12) + "%)";

  // Sem a trilha lida (extensão até a 2.0.91 ou PilOps atrasado): o arco desde a origem, com a subida nas primeiras 120 nm.
  function guessTrail(from, flight) {
    const here = [flight.lat, flight.lon];
    return greatCircle(from, here, Math.min(1, 120 / Math.max(1, miles(from, here)))).map((point, index) =>
      [...point, flight.altitude === null ? null : Math.min(1, index / 12) * flight.altitude]);
  }

  // Enquadramento inicial: aviões e voos, com as longitudes perto da primeira. Nada para mostrar: null (visão mundial).
  function bounds(points) {
    const list = (Array.isArray(points) ? points : []).filter(point => finite(point?.[0]) !== null && finite(point?.[1]) !== null);
    if (!list.length) return null;
    const center = list[0][1];
    const near = list.map(([lat, lon]) => [lat, lon + Math.round((center - lon) / 360) * 360]);
    const lats = near.map(point => point[0]), lons = near.map(point => point[1]);
    return [[Math.min(...lats), Math.min(...lons)], [Math.max(...lats), Math.max(...lons)]];
  }

  // Arco de grande círculo entre dois pontos [lat, lon], com longitudes contínuas; o primeiro ponto é o de partida.
  // ramp: a fração inicial do arco que sai em 12 passos curtos (a subida de guessTrail).
  function greatCircle(from, to, ramp = 0) {
    const rad = Math.PI / 180;
    const vector = ([lat, lon]) => [Math.cos(lat * rad) * Math.cos(lon * rad), Math.cos(lat * rad) * Math.sin(lon * rad), Math.sin(lat * rad)];
    const a = vector(from), b = vector(to);
    const angle = Math.acos(Math.min(1, Math.max(-1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2])));
    const steps = Math.min(128, Math.max(2, Math.ceil(angle / rad / 2)));
    const points = [[from[0], from[1]]];
    const stops = Array.from({ length: steps }, (_, i) => (i + 1) / steps).filter(t => t > ramp);
    if (ramp) stops.unshift(...Array.from({ length: 12 }, (_, i) => ramp * (i + 1) / 12));
    for (const t of stops) {
      const [wa, wb] = angle < 1e-9 ? [1 - t, t] : [Math.sin((1 - t) * angle) / Math.sin(angle), Math.sin(t * angle) / Math.sin(angle)];
      const [x, y, z] = a.map((value, k) => wa * value + wb * b[k]);
      let lon = Math.atan2(y, x) / rad;
      lon += Math.round((points.at(-1)[1] - lon) / 360) * 360;
      points.push([Math.atan2(z, Math.hypot(x, y)) / rad, lon]);
    }
    return points;
  }

  // ---- Painel do voo escolhido (versão dos admins, 30/11/2026; ideia do Astro inspirada no SimBitWorld) ----

  // Progresso pela distância: total entre os aeroportos, quanto falta da posição atual e a porcentagem feita (0 a 100).
  // Sem um dos aeroportos, null. Pousado = 100%; sem posição ainda (embarque na origem), 0%. No solo antes de decolar, o
  // que falta nunca passa do total (o portão fica a algumas centenas de metros do ponto do aeroporto).
  function progress(flight, airports) {
    const known = place => place && Number.isFinite(place.lat) && Number.isFinite(place.lon);
    const start = airports?.[flight?.origin], end = airports?.[flight?.destination];
    if (!known(start) || !known(end) || flight.origin === flight.destination) return null;
    const total = miles([start.lat, start.lon], [end.lat, end.lon]);
    if (!(total > 1)) return null;
    if (flight.state === "LANDED") return { total, remaining: 0, percent: 100 };
    const far = flight.placed ? miles([flight.lat, flight.lon], [end.lat, end.lon]) : total;
    const remaining = flight.state === "IN_FLIGHT" ? far : Math.min(far, total);
    return { total, remaining, percent: Math.max(0, Math.min(100, (1 - remaining / total) * 100)) };
  }

  // Duas leituras seguidas do mesmo voo ({ altitude, lat, lon, placed, at em ms }): razão de subida ou descida em pés por
  // minuto (de 50 em 50) e velocidade sobre o solo em nós, pela distância andada. O PilOps não manda nenhuma das duas.
  // Só com leituras entre 20 s e 10 min de distância; o que não der para medir fica null. Acima de 800 nós sobre o solo é
  // salto de posição (o PilOps reposicionou o voo), não velocidade.
  function motion(before, now) {
    if (!before || !now) return null;
    const seconds = (now.at - before.at) / 1000;
    if (!(seconds >= 20 && seconds <= 600)) return null;
    const from = finite(before.altitude), to = finite(now.altitude);
    const rate = from !== null && to !== null ? Math.round((to - from) / seconds * 60 / 50) * 50 || 0 : null;
    const moved = before.placed && now.placed ? miles([before.lat, before.lon], [now.lat, now.lon]) / seconds * 3600 : null;
    return { rate, ground: moved !== null && moved < 800 ? Math.round(moved) : null };
  }

  // Ao vivo a cada 20 s (pedido do Rafael, 30/11): cada voo guarda só as leituras que mudaram de posição ou de altitude
  // nos últimos 10 min (no máximo 40). Leitura igual à anterior (o PilOps ainda não atualizou o voo) não entra.
  function remember(list, sample) {
    const kept = (Array.isArray(list) ? list : []).filter(item => sample.at - item.at >= 0 && sample.at - item.at <= 600000);
    const last = kept.at(-1);
    if (last && last.lat === sample.lat && last.lon === sample.lon && last.altitude === sample.altitude) return kept;
    kept.push(sample);
    return kept.slice(-40);
  }

  // Razão e velocidade sobre o solo pelas leituras guardadas: uma reta (mínimos quadrados) sobre as dos últimos 3 min,
  // que dilui o atraso de cada leitura (o PilOps atualiza o voo num ritmo e a página lê em outro; na simulação de 30/11,
  // erro médio de 1 a 3% contra 4 a 5% comparando com uma leitura só). Com menos de 3 leituras ou menos de 40 s entre a
  // primeira e esta, a conta simples (motion) contra a mais recente com 20 s ou mais; sem nenhuma, null.
  function trend(list, now) {
    const all = Array.isArray(list) ? list : [];
    const kept = all.filter(item => item !== now && now.at - item.at > 0 && now.at - item.at <= 180000).concat(now);
    if (kept.length < 3 || now.at - kept[0].at < 40000) {
      const older = all.filter(item => item !== now && now.at - item.at >= 20000 && now.at - item.at <= 600000);
      return motion(older.at(-1) || null, now);
    }
    const times = kept.map(item => (item.at - kept[0].at) / 1000);
    const slope = values => {
      const mt = times.reduce((sum, value) => sum + value, 0) / times.length;
      const mv = values.reduce((sum, value) => sum + value, 0) / values.length;
      const spread = times.reduce((sum, value) => sum + (value - mt) ** 2, 0);
      return spread > 0 ? times.reduce((sum, value, index) => sum + (value - mt) * (values[index] - mv), 0) / spread : null;
    };
    const climb = kept.every(item => finite(item.altitude) !== null) ? slope(kept.map(item => item.altitude)) : null;
    const first = kept[0];
    const run = kept.every(item => item.placed) ? slope(kept.map(item => miles([first.lat, first.lon], [item.lat, item.lon]))) : null;
    const knots = run !== null ? run * 3600 : null;
    return { rate: climb !== null ? Math.round(climb * 60 / 50) * 50 || 0 : null,
      ground: knots !== null && knots >= 0 && knots < 800 ? Math.round(knots) : null };
  }

  // Fase do voo: as do PilOps no solo; no ar, pela razão medida (acima de +300 ft/min sobe, abaixo de -300 desce, e a
  // menos de 40 nm do destino a descida vira aproximação). Nivelado a 10.000 pés ou mais é cruzeiro.
  function phase(flight, rate, remaining) {
    const state = flight?.state;
    if (state === "BOARDING") return "embarque";
    if (state === "TAXING") return "taxi";
    if (state === "LANDED") return "pousou";
    if (state !== "IN_FLIGHT") return "aberto";
    if (!Number.isFinite(rate)) return "voo";
    if (rate > 300) return "subida";
    if (rate < -300) return Number.isFinite(remaining) && remaining < 40 ? "aproximacao" : "descida";
    return (finite(flight.altitude) ?? 0) >= 10000 ? "cruzeiro" : "nivelado";
  }

  const validGroundSpeed = (...speeds) => speeds.find(speed => Number.isFinite(speed) && speed > 60 && speed < 800) ?? null;

  // Até a aproximação, a chegada parte do tempo esperado para a rota e o modelo. Em cruzeiro, a velocidade
  // recente sobre o solo ajusta a previsão quando é compatível com essa referência. Entre 240 e 120 nm do destino a
  // velocidade medida entra aos poucos (fora da subida), para a chegada não saltar ao cruzar 120 nm (Codex, 03/12).
  // Calibragem de 10/12/2026 (relato do Astro: no início do voo a chegada saía tarde demais e só acertava em cruzeiro).
  // O tempo esperado da rota inclui uma parte fixa (táxi, subida e descida mais lentas): ~30 min, a mesma do catálogo,
  // até 40% do tempo. A referência de velocidade passa a ser só a do trecho percorrido (distância / tempo sem a parte
  // fixa), e a parte de saída (metade da fixa) só entra enquanto o avião não decolou. Antes, logo depois da decolagem,
  // a conta somava o tempo inteiro da rota de novo, com o táxi e a subida que já tinham passado.
  function eta(remaining, speed, now, { total, minutes, phase, departed = true } = {}) {
    if (!Number.isFinite(remaining) || remaining < 0 || !Number.isFinite(now)) return null;
    const fixed = minutes > 0 ? Math.min(30, minutes * 0.4) : 0;
    const reference = total > 0 && minutes > 0 ? validGroundSpeed(total / (minutes - fixed) * 60) : null;
    const ground = validGroundSpeed(speed);
    const compatible = reference !== null && ground >= reference * 0.65 && ground <= reference * 1.5;
    if (ground === null && reference === null) return null;
    const share = ground === null ? 0
      : reference === null || remaining <= 120 || phase === "cruzeiro" && compatible ? 1
        : phase === "subida" ? 0 : Math.max(0, (240 - remaining) / 120);
    const hours = (share > 0 ? share / ground : 0) + (share < 1 ? (1 - share) / reference : 0);
    const departure = !departed && ground === null ? fixed / 2 * 60000 : 0;
    return now + remaining * hours * 3600000 + departure;
  }

  // A escala manda, não o PilOps (30/11): num voo com paradas o PilOps informa o destino final (LEMD → OTHH) enquanto a
  // perna em andamento vai a EFHK. Destino = a próxima parada da escala; as seguintes ficam em "later" ("próxima perna
  // prevista") e o que o PilOps disse em "reported". Fontes, nesta ordem:
  //  1. a cadeia que a Admin guardou ao colocar a carga ({ prefix, legs, next, flightId }), pela matrícula e pela origem.
  //     Ela só manda no voo em que a carga foi colocada (flightId = número do voo no PilOps; revisão do Codex, 30/11):
  //     uma escala velha da mesma matrícula não pode pôr uma parada num voo direto. Sem esse vínculo (escala de outro
  //     voo, de uma Admin anterior à 2.0.30 ou a Minha escala), o destino continua o do PilOps e a parada da escala vai
  //     em "expected" ("parada prevista"), a não ser que origem → destino do PilOps nem seja rota da malha;
  //  2. sem cadeia: se origem → destino não é rota da malha, o caminho mais curto pelas rotas (até 4 pernas), quando
  //     todos os caminhos mais curtos começam pela mesma parada.
  // Destino que não aparece depois da origem na cadeia (escala velha ou outra) fica como o PilOps mandou.
  function follow(list, options) {
    const chains = [];
    for (const chain of Array.isArray(options?.chains) ? options.chains.slice(0, 50) : []) {
      const prefix = text(chain?.prefix, 12).toUpperCase();
      const legs = Array.isArray(chain?.legs) ? chain.legs.slice(0, 6).map(code) : [];
      if (!prefix || legs.length < 2 || legs.some(item => !item)) continue;
      const flightId = typeof chain.flightId === "string" && /^[\w-]{1,64}$/.test(chain.flightId) ? chain.flightId : null;
      chains.push({ prefix, legs, next: Number.isInteger(chain.next) ? chain.next : null, flightId });
    }
    const outgoing = new Map(), direct = new Set();
    for (const route of Array.isArray(options?.routes) ? options.routes : []) {
      const from = code(route?.origin), to = code(route?.destination);
      if (!from || !to || from === to) continue;
      if (!outgoing.has(from)) outgoing.set(from, new Set());
      outgoing.get(from).add(to);
      direct.add(from + "-" + to);
    }
    // Caminhos mais curtos de from até to (largura primeiro, no máximo 4 pernas e 40 caminhos).
    const shortest = (from, to) => {
      let layer = [[from]];
      for (let depth = 0; depth < 4 && layer.length; depth++) {
        const found = [], next = [];
        for (const path of layer) {
          for (const stop of outgoing.get(path.at(-1)) || []) {
            if (path.includes(stop)) continue;
            if (stop === to) found.push([...path, stop]);
            else if (next.length < 400) next.push([...path, stop]);
          }
        }
        if (found.length) return found.slice(0, 40);
        layer = next;
      }
      return [];
    };
    return (Array.isArray(list) ? list : []).map(flight => {
      const { origin, destination } = flight || {};
      if (!origin || !destination || origin === destination) return flight;
      const registration = text(flight.registration, 12).toUpperCase();
      // O PilOps diz uma perna que nem existe na malha: o avião certamente para antes.
      const notDirect = outgoing.size > 0 && !direct.has(origin + "-" + destination);
      let loose = null;
      for (const chain of chains) {
        if (chain.prefix !== registration) continue;
        const fits = index => chain.legs[index] === origin && chain.legs.indexOf(destination, index + 1) > index;
        let at = chain.next !== null && fits(chain.next - 1) ? chain.next - 1 : -1;
        for (let index = 0; at < 0 && index < chain.legs.length - 1; index++) if (fits(index)) at = index;
        if (at < 0) continue;
        const stop = chain.legs[at + 1], later = chain.legs.slice(at + 2);
        const bound = chain.flightId !== null && chain.flightId === String(flight.id ?? "");
        if (bound || stop === destination) return { ...flight, destination: stop, later, reported: stop === destination ? "" : destination };
        loose ??= { stop, later };
      }
      if (loose) {
        return notDirect ? { ...flight, destination: loose.stop, later: loose.later, reported: destination } : { ...flight, expected: loose.stop };
      }
      if (!notDirect) return flight;
      const paths = shortest(origin, destination);
      if (!paths.length || new Set(paths.map(path => path[1])).size !== 1) return flight;
      const same = paths.every(path => path.join() === paths[0].join());
      return { ...flight, destination: paths[0][1], later: same ? paths[0].slice(2) : [destination], reported: destination };
    });
  }

  // Distância em milhas náuticas entre dois pontos [lat, lon].
  function miles(from, to) {
    const rad = Math.PI / 180;
    const dLat = (to[0] - from[0]) * rad, dLon = (to[1] - from[1]) * rad;
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(from[0] * rad) * Math.cos(to[0] * rad) * Math.sin(dLon / 2) ** 2;
    return 3440.065 * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
  }

  return { groups, pairs, flights, follow, track, altitudeRuns, altitudeColor, guessTrail, bounds, greatCircle, miles, inUse, progress, motion,
    remember, trend, phase, validGroundSpeed, eta };
})();
