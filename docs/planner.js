/*
 * © 2026 Titanocs · Vortex Airways. Todos os direitos reservados. / All rights reserved.
 * Programa de computador protegido por direito autoral (Lei 9.609/98 e Lei 9.610/98). Proibida a cópia, a reprodução
 * ou a adaptação, no todo ou em parte, sem autorização escrita do titular.
 */
"use strict";

// Ao recarregar (F5), a página abre no topo em vez de voltar para onde estava, mesmo depois de um atalho com #.
// Um link com # aberto de fora (sem ser recarga) continua indo direto à seção.
if ("scrollRestoration" in history) history.scrollRestoration = "manual";
if (location.hash && performance.getEntriesByType?.("navigation")[0]?.type === "reload")
  history.replaceState(history.state, "", location.pathname + location.search);
if (!location.hash) window.scrollTo(0, 0);

const airportSelect = document.querySelector("#airport");
const aircraftSelect = document.querySelector("#aircraft");
const results = document.querySelector("#results");
const routeTab = document.querySelector("#show-routes");
const fleetTab = document.querySelector("#show-fleet");
const planBox = document.querySelector("#plan");

// Versão completa dos admins (extensão Vortex · Admin, fora deste repositório): acrescenta a renda estimada,
// a carga sugerida oferta por oferta, o preenchimento da carga no PilOps e a sincronização por qualquer admin.
// No site público window.VortexFull não existe e nada disso aparece.
const full = window.VortexFull || null;
// Na extensão a página não mora no GitHub Pages: os dados vêm do site publicado.
const dataUrl = name => (full?.dataBase || "./") + name + "?t=" + Date.now();

// Extensão dos admins parada numa versão velha. Ela se atualiza sozinha pela pasta do OneDrive, mas em 28/11/2026 a
// do Astro ficou na 2.0.6 com a pasta já na 2.0.9, sem ninguém saber. Uma extensão parada não recebe código novo:
// só esta página, que sai sempre do site, consegue avisar. A versão vem na resposta que a ponte da própria extensão
// devolve à página (window.postMessage, pedido "status"). Suba o número quando publicar uma versão que todos os
// admins precisam ter (vortex-privado/DISTRIBUICAO.md); o teste da parte privada não deixa passar da publicada.
const adminMinimum = "2.0.21";
let adminVersion = null;
const olderThan = (version, minimum) => {
  const a = version.split(".").map(Number), b = minimum.split(".").map(Number);
  for (let i = 0; i < Math.max(a.length, b.length); i++) if ((a[i] || 0) !== (b[i] || 0)) return (a[i] || 0) < (b[i] || 0);
  return false;
};
window.addEventListener("message", event => {
  if (event.source !== window || event.origin !== location.origin || event.data?.vortexAdmin !== "resposta") return;
  const version = event.data.answer?.version;
  if (typeof version !== "string" || !/^\d+(\.\d+){1,3}$/.test(version) || version === adminVersion) return;
  adminVersion = version;
  paintAdminUpdate();
});
// A versão dos admins já pergunta o status ao abrir; este pedido próprio garante a resposta mesmo se a dela chegar
// antes deste arquivo (a resposta com outro id é ignorada por ela).
if (full) window.postMessage({ vortexAdmin: "pedido", id: "vtx-site-versao", type: "status" }, location.origin);

// Botão "Instalar extensão Vortex" no topo, só para quem está sem ela. A ponte da extensão avisa "pronta" ao entrar na
// página e responde ao "ola"; como este arquivo pode chegar depois do aviso, a página pergunta e espera um pouco antes
// de mostrar o botão. Se a resposta chegar depois, o botão some.
let extensionPresent = Boolean(full);
const installButton = document.querySelector("#instalar-extensao");
window.addEventListener("message", event => {
  if (event.source !== window || event.origin !== location.origin || event.data?.vortexAdmin !== "pronta") return;
  extensionPresent = true;
  if (installButton) installButton.hidden = true;
});
window.postMessage({ vortexAdmin: "ola" }, location.origin);
setTimeout(() => { if (installButton && !extensionPresent && !window.VortexFull) installButton.hidden = false; }, 1500);

function paintAdminUpdate() {
  let box = document.querySelector("#admin-update");
  if (!adminVersion || !olderThan(adminVersion, adminMinimum)) { box?.remove(); return; }
  if (!box) {
    box = document.createElement("aside");
    box.id = "admin-update";
    box.className = "admin-update";
    box.setAttribute("role", "alert");
    document.querySelector("main.shell")?.prepend(box);
  }
  const line = (tag, text) => { const node = document.createElement(tag); node.textContent = text; return node; };
  const steps = document.createElement("ol");
  steps.append(
    line("li", T("No Explorador de Arquivos, abra a pasta Vortex Admin do OneDrive e espere todos os arquivos ficarem com o círculo verde ✓ (botão direito na pasta › Sempre manter neste dispositivo).",
      "In File Explorer, open the Vortex Admin folder in OneDrive and wait until every file shows the green ✓ circle (right-click the folder › Always keep on this device).")),
    line("li", T("Abra a página de extensões do navegador (no Chrome: chrome://extensions) e clique em Recarregar (a seta redonda) na Vortex · Admin.",
      "Open the browser's extensions page (in Chrome: chrome://extensions) and click Reload (the round arrow) on Vortex · Admin.")),
    line("li", T("Volte aqui e aperte F5. Se continuar nesta versão, confira em Detalhes da extensão se ela foi carregada da pasta Vortex Admin do OneDrive.",
      "Come back here and press F5. If it stays on this version, check in the extension's Details that it was loaded from the Vortex Admin folder in OneDrive.")));
  box.replaceChildren(
    line("strong", T("Sua Vortex · Admin está na versão " + adminVersion + " e não se atualizou sozinha.",
      "Your Vortex · Admin is on version " + adminVersion + " and did not update by itself.")),
    line("p", T("Ela precisa ser a " + adminMinimum + " ou mais nova. Até lá, Sincronizar Vortex e as correções recentes podem falhar.",
      "It must be " + adminMinimum + " or newer. Until then, Sync Vortex and recent fixes may fail.")),
    steps);
}

// Dados da coleta no PilOps, publicados em dados.json pelo coletor local.
let fleet = [];
let routes = [];
let hubs = new Set();
let airportCodes = [];
let pilots = [];
let flightLog = [];
let flightsSince = null;
let capturedAt = null;
// Dia em que cada rota apareceu na malha ("ORIG-DEST": "AAAA-MM-DD"), gravado pela sincronização dos admins.
let routesSeen = {};
const newRouteDays = 14;
// Rota nova = apareceu nos últimos 14 dias, contados até a última sincronização (pedido do Rafael, 03/12).
function routeSeenDay(route) {
  const day = routesSeen[route.origin + "-" + route.destination];
  return typeof day === "string" && /^\d{4}-\d{2}-\d{2}$/.test(day) ? day : null;
}
function isNewRoute(route) {
  const day = routeSeenDay(route), end = Date.parse(capturedAt) || Date.now();
  return Boolean(day) && end - Date.parse(day + "T00:00:00Z") <= newRouteDays * 864e5;
}
let pilotsCapturedAt = null;
let wearAt = null; // hora da leitura de horas e ciclos da frota (alerta de manutenção)
let fuelStats = { routes: [], models: [] };
let standsData = null;
// Horários do que está PUBLICADO no site (09/12/2026). A extensão do admin pode mostrar uma coleta que ficou só no
// navegador dele; o quadro de sincronismo usa estes, para o aviso de defasado não sumir justamente para quem publica.
let publishedAt = null, publishedStandsAt = null;
const newerStamp = (a, b) => !b ? a : !a ? b : Date.parse(a) >= Date.parse(b) ? a : b;
// Reservas de avião publicadas pelos admins (reservas.json); vencidas somem sozinhas.
let reservations = [], reservationsKey = "";
let refreshingData = false;
let operationConfig = null;
let shareLegs = [];
let returnRoute = null;
let simulatedRoute = null;
let activityConfig = null;
let activityDay = null;
let monthlyArchive = [];
// Cobertura de cada rota pela frota atual (preenchida em start()).
let coverage = new Map();
// Circuitos fechados formados por rotas cadastradas (preenchidos em start()).
let circuits = [];
const ideas = { view: "circuitos", scope: "todas", limit: 12 };

const state = { origin: "", prefix: "", plan: [], tab: "routes", focus: null };

// ---------- Idioma ----------
// Português ou inglês. Ordem: ?lang= na URL, escolha salva no navegador, idioma do navegador (pt → português,
// qualquer outro → inglês). Os textos fixos da página levam a versão em inglês no atributo data-en.
const langKey = "vortex-lang";
let lang = (() => {
  const asked = new URLSearchParams(location.search).get("lang");
  if (asked === "pt" || asked === "en") return asked;
  try {
    const saved = localStorage.getItem(langKey);
    if (saved === "pt" || saved === "en") return saved;
  } catch { /* navegador sem armazenamento */ }
  return /^pt\b/i.test(navigator.language || "pt") ? "pt" : "en";
})();
const T = (pt, en) => lang === "en" ? en : pt;
const locale = () => lang === "en" ? "en-GB" : "pt-BR";
let number = new Intl.NumberFormat(locale());

const staticTexts = [...document.querySelectorAll("[data-en]")].map(node => ({ node, pt: node.innerHTML, en: node.dataset.en }));
const staticLabels = [...document.querySelectorAll("[data-en-label]")]
  .map(node => ({ node, pt: node.getAttribute("aria-label"), en: node.dataset.enLabel }));
// Dicas dos botões redondos do mapa em tela cheia (04/12/2026).
const staticTitles = [...document.querySelectorAll("[data-en-title]")]
  .map(node => ({ node, pt: node.getAttribute("title"), en: node.dataset.enTitle }));
const pageTitle = { pt: document.title, en: "Route planner | Vortex Airways" };
// No celular a caixa de informações do mapa começa fechada, para não cobrir o mapa.
try { if (matchMedia("(max-width: 670px)").matches) document.querySelector(".mapa-info")?.removeAttribute("open"); } catch { /* sem matchMedia */ }

function applyStaticTexts() {
  document.documentElement.lang = lang === "en" ? "en" : "pt-BR";
  document.title = pageTitle[lang];
  for (const item of staticTexts) item.node.innerHTML = item[lang];
  for (const item of staticLabels) item.node.setAttribute("aria-label", item[lang]);
  for (const item of staticTitles) item.node.setAttribute("title", item[lang]);
  for (const choice of document.querySelectorAll("#lang button")) {
    choice.setAttribute("aria-pressed", String(choice.dataset.lang === lang));
  }
}

// ---------- Cálculos ----------

const airportName = code => airports[code]?.name || T("Coordenadas pendentes", "Coordinates pending");
const placeName = code => airports[code]?.city || airportName(code);
// "EFHK · Helsinki (Vantaa)" quando a cidade já tem parênteses; senão "LEMD (Madrid)" (pente fino de 29/11).
const placeLabel = code => { const place = placeName(code); return place.includes("(") ? code + " · " + place : code + " (" + place + ")"; };

// Distância ortodrômica (grande círculo) em milhas náuticas.
function distance(from, to) {
  const a = airports[from];
  const b = airports[to];
  if (!a || !b) return null;
  const rad = Math.PI / 180;
  const h = Math.sin((b.lat - a.lat) * rad / 2) ** 2 +
    Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin((b.lon - a.lon) * rad / 2) ** 2;
  return 2 * 3440.065 * Math.asin(Math.sqrt(h));
}

const nm = value => value === null ? T("distância indisponível", "distance unavailable") : number.format(Math.round(value)) + " nm";

// Usa a duração concluída registrada no PilOps para a mesma rota e modelo.
function blockEstimate(miles, plane, origin, destination) {
  return VortexTimes.estimate({ miles, plane, origin, destination, performance: plane && performanceOf(plane.model), flights: flightLog });
}
const blockMinutes = (miles, plane, origin, destination) => blockEstimate(miles, plane, origin, destination).minutes;
function blockLabel(miles, plane, origin, destination) {
  const estimate = blockEstimate(miles, plane, origin, destination);
  return estimate.minutes === null ? "" : clock(estimate.minutes) + (estimate.source === "pilops"
    ? " · PilOps · " + estimate.count + (estimate.count === 1 ? T(" voo registrado", " recorded flight") : T(" voos registrados", " recorded flights")) +
      T(" · último em ", " · latest on ") + dayText(estimate.lastDate)
    : T(" · estimativa de catálogo", " · catalogue estimate"));
}
const timeBasis = summary => summary.source === "pilops" ? T("histórico do PilOps", "PilOps history") : summary.source === "mixed"
  ? T("PilOps em ", "PilOps on ") + summary.count + "/" + summary.total + T(" trechos; demais por catálogo", " legs; others from catalogue")
  : T("estimativa de catálogo", "catalogue estimate");

const clock = minutes => minutes === null ? "" :
  "≈ " + Math.floor(minutes / 60) + "h" + String(minutes % 60).padStart(2, "0");

// ok | limite | fora | sem-dados
function reach(plane, miles) {
  const performance = plane && performanceOf(plane.model);
  if (!performance || miles === null) return "sem-dados";
  if (miles > performance.range) return "fora";
  return miles > performance.range * 0.9 ? "limite" : "ok";
}

const unavailable = plane => /em uso|manuten|em voo/i.test(plane.status);

// Os estados vêm do PilOps em português; em inglês, cada parte conhecida é traduzida.
const statusEnglish = { "MANUTENÇÃO": "Maintenance", "EM USO": "In use", "FORA DA ÁREA": "Out of area", "AOG": "AOG (grounded)",
  "Sem alerta no cartão": "No alerts on card", "Atenção em motor": "Attention: engine", "Atenção em freios": "Attention: brakes",
  "Atenção em pneus": "Attention: tyres", "Degradado em motor": "Degraded: engine", "Degradado em freios": "Degraded: brakes",
  "Degradado em pneus": "Degraded: tyres" };

// ---- Alerta de manutenção (pedido do Rafael, 09/12/2026) ----
// Pelas horas de motor e ciclos de pneu e freio de cada avião, com os limites do PilOps (motor 200 h na linha aérea,
// pneus 90 ciclos, freios 70 ciclos). Amarelo: alguma peça a partir de 50% do limite (o PilOps mostra "Atenção").
// Vermelho: a partir de 80% ("Degradado"), perto de o PilOps travar o avião em AOG, ou já em AOG. Sem os números
// (coleta antiga), vale o que o cartão do PilOps diz.
const wearNames = { engine: ["motor", "engine"], tires: ["pneus", "tyres"], brakes: ["freios", "brakes"] };
const cardPart = { motor: "engine", freios: "brakes", pneus: "tires" };
function maintenanceOf(plane) {
  const flags = String(plane?.status || "").split(" · ");
  const parts = [];
  const wear = plane?.wear;
  if (wear && typeof wear === "object") {
    for (const part of ["engine", "tires", "brakes"]) {
      const used = wear[part], max = wear[part + "Max"];
      if (!Number.isFinite(used) || !(max > 0)) continue;
      const pct = used / max * 100;
      if (pct >= 50) parts.push({ part, used, max, pct, left: Math.max(0, max - used), level: pct >= 80 ? "red" : "yellow" });
    }
  } else {
    for (const flag of flags) {
      const match = /^(Atenção|Degradado) em (motor|freios|pneus)$/.exec(flag);
      if (match) parts.push({ part: cardPart[match[2]], level: match[1] === "Degradado" ? "red" : "yellow", pct: match[1] === "Degradado" ? 80 : 50 });
    }
  }
  const aog = flags.includes("AOG");
  if (!aog && !parts.length) return null;
  parts.sort((a, b) => b.pct - a.pct);
  return { level: aog || parts.some(item => item.level === "red") ? "red" : "yellow", aog, parts, worst: aog ? 100 : parts[0].pct };
}
function maintenanceText(m) {
  const one = item => {
    const [pt, en] = wearNames[item.part];
    if (!Number.isFinite(item.used)) return T(pt + (item.level === "red" ? " degradado" : " em atenção") + " no PilOps",
      en + (item.level === "red" ? " degraded" : " needs attention") + " in PilOps");
    const unit = item.part === "engine" ? " h" : T(" ciclos", " cycles");
    const amount = value => Math.round(value).toLocaleString(locale());
    return T(pt + " ", en + " ") + amount(item.used) + T(" de ", " of ") + amount(item.max) + unit + " (" + Math.round(item.pct) + "%), " +
      (item.left > 0 ? T("faltam ", "") + amount(item.left) + unit + T("", " left") : T("no limite", "at the limit"));
  };
  return [m.aog ? T("AOG: em solo no PilOps, precisa de manutenção", "AOG: grounded in PilOps, needs maintenance") : null,
    ...m.parts.map(one)].filter(Boolean).join(" · ");
}
function renderMaintenance() {
  const box = document.querySelector("#maintenance-alert");
  if (!box) return;
  const items = fleet.map(plane => ({ plane, m: maintenanceOf(plane) })).filter(item => item.m);
  box.replaceChildren();
  box.hidden = !items.length;
  if (!items.length) return;
  for (const level of ["red", "yellow"]) {
    const group = items.filter(item => item.m.level === level).sort((a, b) => b.m.worst - a.m.worst);
    if (!group.length) continue;
    const block = element("div", "maintenance-group " + level);
    block.append(element("strong", "", level === "red"
      ? T("⚠ Manutenção crítica: perto de o PilOps travar o avião (AOG)", "⚠ Critical maintenance: close to PilOps grounding the aircraft (AOG)")
      : T("⚠ Perto da manutenção", "⚠ Maintenance coming up")));
    const list = element("ul");
    for (const { plane, m } of group) {
      const row = element("li");
      row.append(button(plane.prefix, "maintenance-plane", () => focusPlane(plane)),
        " · " + plane.model + " · " + where(plane.airport) + ": " + maintenanceText(m));
      list.append(row);
    }
    block.append(list);
    box.append(block);
  }
  const stamp = wearAt && Number.isFinite(Date.parse(wearAt))
    ? new Intl.DateTimeFormat(locale(), { dateStyle: "short", timeStyle: "short", timeZone: "America/Sao_Paulo" }).format(new Date(wearAt)) : null;
  box.append(element("small", "", T("Limites do PilOps: motor 200 h (linha aérea), pneus 90 ciclos, freios 70 ciclos. Amarelo a partir de 50% do limite, vermelho a partir de 80%. ",
    "PilOps limits: engine 200 h (airliners), tyres 90 cycles, brakes 70 cycles. Yellow from 50% of the limit, red from 80%. ") +
    (stamp ? T("Horas e ciclos lidos em ", "Hours and cycles read on ") + stamp + T(" (Brasília).", " (Brasília time).")
      : T("Pelo cartão do avião no PilOps.", "From the aircraft card in PilOps."))));
}
function statusLabel(status) {
  return status.split(" · ").map(part => lang === "en" && statusEnglish[part] ? statusEnglish[part]
    : part === part.toUpperCase() ? part.charAt(0) + part.slice(1).toLowerCase() : part).join(" · ");
}

const selectedPlane = () => fleet.find(plane => plane.prefix === state.prefix);
const currentOrigin = () => state.plan.length ? state.plan.at(-1).destination : state.origin;

// ---------- Filtros ----------

// ---------- Mapa ----------

const mapContainer = document.querySelector("#map");
const map = window.L ? L.map(mapContainer, { minZoom: 1, maxZoom: 11, worldCopyJump: true, zoomSnap: 0.25 }) : null;
const connections = map && L.layerGroup().addTo(map);
const markers = map && L.layerGroup().addTo(map);
// Visão da rede (pente fino de 29/11): enquadra os aeroportos da malha, sem a faixa cinza do topo nem o oceano do sul.
// Sem malha carregada (ou malha que dá a volta ao mundo), a visão mundial de antes.
function worldView() {
  if (!map) return;
  worldMinZoom();
  const points = routes.flatMap(route => [airports[route.origin], airports[route.destination]]).filter(Boolean)
    .map(airport => [airport.lat, airport.lon]);
  const box = points.length ? VortexFleetMap.bounds(points) : null;
  if (!box || box[1][1] - box[0][1] > 300) return map.fitBounds([[-55, -177], [69, 177]], { padding: [8, 8] });
  map.fitBounds(box, { padding: [26, 26], maxZoom: 6 });
}
// O mesmo cuidado do mapa da frota: afastar até o mundo repetir lado a lado não mostra nada a mais.
function worldMinZoom() {
  const width = map?.getSize().x;
  if (!width) return;
  map.options.minZoom = Math.max(1, Math.ceil(Math.log2(width / 256) * 4) / 4);
  map.fire("zoomlevelschange");
}

// Celular (pente fino de 29/11, pesquisa do Codex): um dedo rola a página; dois dedos movem e aproximam o mapa.
// PC, com wheel (pedido do Rafael, 03/12): basta o mouse estar sobre o mapa para a roda aproximar e afastar, sem clicar.
// Só a rolagem da página que já vinha de fora e encontrou o mapa no caminho continua rolando a página, até uma pausa.
function cooperativeTouch(target, box, { wheel = false } = {}) {
  if (!target || !box) return;
  const mobile = L.Browser.mobile;
  if (!mobile && !wheel) return;
  if (!mobile) {
    const pause = 300;
    let scrolling = -Infinity;
    target.scrollWheelZoom.enable();
    window.addEventListener("wheel", event => { if (!box.contains(event.target)) scrolling = event.timeStamp; }, { capture: true, passive: true });
    // Antes do Leaflet (fase de captura): a roda que ainda é da página não chega a ele.
    box.addEventListener("wheel", event => {
      if (event.ctrlKey || event.timeStamp - scrolling > pause) return;
      scrolling = event.timeStamp;
      event.stopImmediatePropagation();
    }, { capture: true, passive: true });
    return;
  }
  const hint = element("div", "map-hint");
  hint.setAttribute("aria-hidden", "true");
  box.append(hint);
  let timer = null;
  const show = text => {
    hint.textContent = text;
    hint.classList.add("show");
    clearTimeout(timer);
    timer = setTimeout(() => hint.classList.remove("show"), 1300);
  };
  target.dragging.disable();
  box.addEventListener("touchmove", event => {
    if (event.touches.length !== 1) { hint.classList.remove("show"); return; }
    show(T("Use dois dedos para mover o mapa", "Use two fingers to move the map"));
  }, { passive: true });
}

if (map) {
  // Mapa do OpenStreetMap escurecido por filtro (classe efb-tiles), no estilo das telas de navegação de um EFB.
  // Não depende de chave de API nem de conta em serviço de mapas.
  L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    className: "efb-tiles",
    referrerPolicy: "strict-origin-when-cross-origin",
    maxZoom: 11,
  }).addTo(map);
  const zoomClass = () => {
    mapContainer.classList.toggle("efb-far", map.getZoom() < 3);
    mapContainer.classList.toggle("efb-very-far", map.getZoom() < 2);
  };
  map.on("zoomend", zoomClass);
  map.on("resize", worldMinZoom);
  cooperativeTouch(map, mapContainer);
  worldView();
  zoomClass();
} else {
  mapContainer.textContent = T("O mapa não carregou. Os filtros e as listas continuam disponíveis.",
    "The map did not load. Filters and lists are still available.");
}

// Arco de grande círculo com longitudes contínuas (podem passar de ±180), sem cortar o Pacífico.
function arc(from, to) {
  const rad = Math.PI / 180;
  const vector = ({ lat, lon }) => [Math.cos(lat * rad) * Math.cos(lon * rad),
    Math.cos(lat * rad) * Math.sin(lon * rad), Math.sin(lat * rad)];
  const a = vector(airports[from]);
  const b = vector(airports[to]);
  const angle = Math.acos(Math.min(1, Math.max(-1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2])));
  const steps = Math.min(128, Math.max(2, Math.ceil(angle / rad / 2)));
  const points = [[airports[from].lat, airports[from].lon]];
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const [wa, wb] = angle < 1e-9 ? [1 - t, t]
      : [Math.sin((1 - t) * angle) / Math.sin(angle), Math.sin(t * angle) / Math.sin(angle)];
    const [x, y, z] = a.map((value, k) => wa * value + wb * b[k]);
    let lon = Math.atan2(y, x) / rad;
    lon += Math.round((points.at(-1)[1] - lon) / 360) * 360;
    points.push([Math.atan2(z, Math.hypot(x, y)) / rad, lon]);
  }
  return points;
}

// Cópias a ±360° para que linhas e pontos apareçam em qualquer volta do mapa.
const offsets = [-360, 0, 360];
const shifted = (points, offset) => points.map(([lat, lon]) => [lat, lon + offset]);

// Paleta inspirada nas telas de navegação: ciano = utilizável, âmbar = atenção, vermelho = impeditivo,
// magenta = plano de voo, azul apagado = malha geral.
const efb = { network: "#5b8db8", ok: "#22d3ee", warn: "#fbbf24", bad: "#fb7185", plan: "#e040fb",
  focus: "#ffffff", casing: "#05080e", planCasing: "#2b0736" };

function drawArc(points, style, casing) {
  for (const offset of offsets) {
    const line = shifted(points, offset);
    if (casing) L.polyline(line, { ...casing, interactive: false, lineCap: "round", lineJoin: "round" }).addTo(connections);
    L.polyline(line, { ...style, interactive: false, lineCap: "round", lineJoin: "round" }).addTo(connections);
  }
}

// Marca um ponto ao longo do arco: seta de sentido (girada pela projeção do mapa) ou etiqueta de distância.
function markAlong(points, fraction, text, className, color, rotate) {
  const i = Math.min(points.length - 2, Math.max(0, Math.floor((points.length - 1) * fraction)));
  const [a, b] = [points[i], points[i + 1]];
  const pa = L.CRS.EPSG3857.project(L.latLng(a[0], a[1]));
  const pb = L.CRS.EPSG3857.project(L.latLng(b[0], b[1]));
  const angle = Math.atan2(-(pb.y - pa.y), pb.x - pa.x) * 180 / Math.PI;
  for (const offset of offsets) {
    const label = element("span", "", text);
    if (color) label.style.color = color;
    if (rotate) label.style.transform = "translate(-50%, -50%) rotate(" + angle.toFixed(1) + "deg)";
    L.marker([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2 + offset], {
      icon: L.divIcon({ className, html: label, iconSize: [0, 0] }), interactive: false, keyboard: false,
    }).addTo(connections);
  }
}

function routeColor(route, plane) {
  if (plane) {
    const status = reach(plane, distance(route.origin, route.destination));
    return status === "ok" ? efb.ok : status === "limite" ? efb.warn : status === "fora" ? efb.bad : efb.network;
  }
  const status = coverage.get(route)?.status;
  return status === "pronta" ? efb.ok : status === "comprar" || status === "aeroporto" ? efb.bad : status ? efb.warn : efb.network;
}

function drawMap(listed) {
  if (!map) return;
  markers.clearLayers();
  connections.clearLayers();
  const origin = currentOrigin();
  const plane = selectedPlane();
  const valid = route => airports[route.origin] && airports[route.destination];
  const samePair = (a, b) => a && b && [a.origin, a.destination].sort().join() === [b.origin, b.destination].sort().join();

  if (!origin) {
    // Visão geral: cada par de aeroportos vira uma linha só; seta apenas nas rotas de mão única.
    const pairs = new Map();
    for (const { route } of listed) {
      if (!valid(route)) continue;
      const key = [route.origin, route.destination].sort().join("-");
      const item = pairs.get(key);
      if (!item) pairs.set(key, { route, both: false });
      else if (item.route.origin !== route.origin) item.both = true;
    }
    for (const { route, both } of pairs.values()) {
      const points = arc(route.origin, route.destination);
      const focused = samePair(state.focus, route);
      const color = mapRouteColor(route.origin, route.destination);
      drawArc(points, { color, weight: focused ? 3.5 : 1.6, opacity: focused ? 1 : .72 },
        focused ? { color: efb.ok, weight: 8, opacity: .3 } : null);
      if (!both) markAlong(points, .6, "➤", "efb-arrow", color, true);
    }
  } else {
    for (const { route, miles } of listed) {
      if (!valid(route)) continue;
      const points = arc(route.origin, route.destination);
      const focused = state.focus === route;
      const color = mapRouteColor(route.origin, route.destination);
      drawArc(points, { color, weight: focused ? 3.6 : 2.6, opacity: 1 },
        { color: routeColor(route, plane), weight: focused ? 9 : 5, opacity: focused ? .65 : .45 });
      markAlong(points, .62, "➤", "efb-arrow", color, true);
      if (focused) markAlong(points, .45, nm(miles), "efb-distance", null, false);
    }
  }

  // Plano de voo: magenta com contorno, setas de sentido e distância de cada trecho.
  for (const leg of state.plan) {
    if (!valid(leg)) continue;
    const points = arc(leg.origin, leg.destination);
    drawArc(points, { color: efb.plan, weight: 4, opacity: 1 }, { color: efb.planCasing, weight: 10, opacity: .9 });
    markAlong(points, .64, "➤", "efb-arrow", efb.plan, true);
    markAlong(points, .42, nm(distance(leg.origin, leg.destination)), "efb-distance on-plan", null, false);
  }

  const network = networkAirports();
  const planStops = new Set(state.plan.flatMap(leg => [leg.origin, leg.destination]));
  const destinations = new Set(origin ? listed.map(item => item.route.destination) : []);
  for (const code of airportCodes) {
    if (!airports[code]) continue;
    const planes = fleet.filter(item => item.airport === code);
    const outside = planes.length && !network.has(code);
    const important = hubs.has(code) || code === origin || planStops.has(code) || destinations.has(code) || outside;
    const classes = ["efb-apt", hubs.has(code) ? "hub" : "", code === origin ? "origin" : "", planStops.has(code) ? "on-plan" : "",
      outside ? "alert" : "", important ? "" : "minor"].filter(Boolean).join(" ");
    const tip = element("span", "", code + " · " + airports[code].name + (planes.length ? " · " + planes.length + T(" na frota", " in fleet") : "") +
      (outside ? T(" · fora da rede", " · outside the network") : ""));
    for (const offset of offsets) {
      const icon = element("div", classes);
      icon.append(element("i"), element("b", "", code));
      if (planes.length) icon.append(element("em", "", String(planes.length)));
      L.marker([airports[code].lat, airports[code].lon + offset], {
        icon: L.divIcon({ className: "efb-apt-icon", html: icon, iconSize: [0, 0] }),
        zIndexOffset: code === origin ? 2000 : important ? 1000 : 0, keyboard: false,
      }).bindTooltip(tip, { className: "efb-tip", direction: "top", offset: [0, -10] })
        .on("click", () => chooseAirport(code)).addTo(markers);
    }
  }
}

// Enquadra a origem e os destinos visíveis, com longitudes próximas da origem.
function frame(listed) {
  if (!map) return;
  const origin = currentOrigin();
  if (!origin && !state.focus && !state.plan.length) return worldView();
  const shown = state.focus ? [state.focus] : state.plan.length ? state.plan : listed.map(item => item.route);
  const points = shown.filter(route => airports[route.origin] && airports[route.destination])
    .flatMap(route => arc(route.origin, route.destination));
  if (origin && airports[origin]) points.push([airports[origin].lat, airports[origin].lon]);
  if (!points.length) return worldView();
  const center = origin && airports[origin] ? airports[origin].lon : points[0][1];
  const near = points.map(([lat, lon]) => [lat, lon + Math.round((center - lon) / 360) * 360]);
  map.fitBounds(near, { padding: [28, 28], maxZoom: points.length > 1 ? 7 : 6 });
}

// ---------- Mapa da frota (topo) ----------
// Site aberto: os aviões em cada aeroporto na última sincronização, com a malha ao fundo. Versão dos admins: a extensão
// Vortex · Admin chama fleetLive com os voos em andamento que ela lê no PilOps a cada minuto (com o login do admin) e com
// a trilha do voo escolhido. As contas ficam em frota-mapa.js (VortexFleetMap).
const fleetMapBox = document.querySelector("#fleet-map");
// Até o zoom 14 (30/11): dá para ver o aeroporto e a pista quando o voo ao vivo chega.
const fleetMap = window.L && fleetMapBox ? L.map(fleetMapBox, { minZoom: 1, maxZoom: 14, zoomSnap: 0.25, worldCopyJump: true, scrollWheelZoom: false }) : null;
const fleetLayers = fleetMap && { routes: L.layerGroup().addTo(fleetMap), parked: L.layerGroup().addTo(fleetMap),
  path: L.layerGroup().addTo(fleetMap), live: L.layerGroup().addTo(fleetMap) };
const liveState = { enabled: false, onSelect: null, flights: [], at: null, problem: null, selected: null, track: null, follow: true,
  every: 60, retry: 60 };
const liveMarkers = new Map();
// Leitura anterior de cada voo (para a razão de subida e a velocidade sobre o solo) e o que foi medido com ela.
const liveSamples = new Map(), liveMotion = new Map();
let livePanel = null;
const fleetBaseKey = "vortex-mapa-frota";
let fleetBases = null, fleetBaseControl = null, fleetBaseLang = null, fleetFramed = false, fleetTouched = false;
const planeSvg = '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path fill="currentColor" ' +
  'd="M12 1.6c.9 0 1.5 1 1.5 2.2v5.3l7.8 4.6v2.1l-7.8-2.4v4.7l2.3 1.7v1.6L12 20.3l-3.8 1.1v-1.6l2.3-1.7v-4.7l-7.8 2.4v-2.1' +
  'l7.8-4.6V3.8c0-1.2.6-2.2 1.5-2.2z"/></svg>';
const liveClass = state => state === "IN_FLIGHT" ? "air" : state === "LANDED" ? "landed" : "ground";

if (fleetMap) {
  fleetMinZoom();
  fleetMap.fitBounds([[-55, -177], [69, 177]], { padding: [8, 8] });
  // Arrastar o mapa desliga o "Seguir o avião" (o zoom não desliga). Tocar no mapa vazio não larga o voo escolhido:
  // quem larga é o "Fechar" do painel (30/11/2026).
  fleetMap.on("dragstart", () => { if (liveState.follow && liveState.selected) setFollow(false); });
  fleetMap.on("zoomend moveend resize", () => requestAnimationFrame(declutterFleetLabels));
  // Mapa que muda de tamanho (página aberta numa janela pequena e depois maximizada, celular girado): o zoom mínimo
  // acompanha a largura, e o mapa se enquadra de novo na frota enquanto a pessoa não mexeu nele.
  fleetMap.on("resize", () => {
    fleetMinZoom();
    if (fleet.length && (!fleetFramed || !fleetTouched)) { fleetFramed = true; fleetMapFit(); }
  });
  // Tocou, arrastou, deu zoom ou usou o teclado no mapa: daí em diante o enquadramento é da pessoa (até "Toda a frota").
  // No celular, um dedo só rola a página (cooperativeTouch): não conta como mexer no mapa.
  fleetMapBox.addEventListener("pointerdown", event => { if (event.pointerType !== "touch" || !L.Browser.mobile) fleetTouched = true; }, { passive: true });
  fleetMapBox.addEventListener("touchstart", event => { if (event.touches.length > 1 || !L.Browser.mobile) fleetTouched = true; }, { passive: true });
  fleetMapBox.addEventListener("keydown", () => { fleetTouched = true; });
  // Só a roda que dá zoom chega aqui (a outra rola a página e para na captura do cooperativeTouch).
  fleetMapBox.addEventListener("wheel", () => { fleetTouched = true; }, { passive: true });
  cooperativeTouch(fleetMap, fleetMapBox, { wheel: true });
  // O Leaflet só percebe quando a janela muda de tamanho; a caixa do mapa também muda sem isso (a página termina de
  // montar, a versão dos admins move o mapa de lugar). Quem vigia é a própria caixa.
  if (typeof ResizeObserver === "function") new ResizeObserver(() => fleetMap.invalidateSize()).observe(fleetMapBox);
  fleetMap.on("baselayerchange", event => {
    const chosen = event.layer === fleetBases?.satellite ? "satelite" : "mapa";
    try { localStorage.setItem(fleetBaseKey, chosen); } catch { /* navegador sem armazenamento */ }
  });
  // Mapa escurecido (o mesmo do mapa mundial) ou satélite; a escolha fica salva neste navegador.
  fleetBases = {
    map: L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
      className: "efb-tiles", referrerPolicy: "strict-origin-when-cross-origin", maxZoom: 14,
    }),
    satellite: L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}", {
      attribution: "&copy; Esri, Maxar, Earthstar Geographics", referrerPolicy: "strict-origin-when-cross-origin", maxZoom: 14,
    }),
  };
  let saved = null;
  try { saved = localStorage.getItem(fleetBaseKey); } catch { /* navegador sem armazenamento */ }
  (saved === "satelite" ? fleetBases.satellite : fleetBases.map).addTo(fleetMap);
} else if (fleetMapBox) {
  fleetMapBox.textContent = T("O mapa não carregou. A frota e as rotas continuam nas seções abaixo.",
    "The map did not load. Fleet and routes are still in the sections below.");
}

// Área do enquadramento: os aeroportos com aviões e os voos ao vivo; o mundo inteiro, se eles ocuparem quase toda a volta.
function fleetFrame() {
  const points = [...VortexFleetMap.groups(fleet, airports).groups.map(group => [group.lat, group.lon]),
    ...liveState.flights.map(flight => [flight.lat, flight.lon])];
  const box = VortexFleetMap.bounds(points);
  return !box || box[1][1] - box[0][1] > 300 ? { area: [[-55, -177], [69, 177]], margin: 8 } : { area: box, margin: 14 };
}

// Afastar até o mundo aparecer repetido lado a lado não mostra nada a mais: o zoom mínimo é o que faz uma volta ao mundo
// (256 px no zoom 0, o dobro a cada nível) ocupar a largura toda do mapa, arredondado para cima no passo de 0,25. A
// exceção é a tela larga e baixa em que a frota só cabe inteira mais afastada: aí vale o zoom da frota, porque uma faixa
// repetida na beirada é melhor que avião fora do mapa.
function fleetMinZoom() {
  const width = fleetMap?.getSize().x;
  if (!width) return;
  const before = fleetMap.getMinZoom(), frame = fleetFrame();
  fleetMap.options.minZoom = 1;
  const min = Math.min(Math.max(1, Math.ceil(Math.log2(width / 256) * 4) / 4),
    fleetMap.getBoundsZoom(frame.area, false, L.point(frame.margin * 2, frame.margin * 2)));
  fleetMap.options.minZoom = min;
  if (min === before) return;
  // Sem o setMinZoom do Leaflet: ele aproxima com animação, e um zoom animado em andamento faz o Leaflet ignorar o
  // enquadramento pedido logo em seguida.
  fleetMap.fire("zoomlevelschange");
  const zoom = fleetMap.getZoom();
  if (zoom !== undefined && zoom < min) fleetMap.setZoom(min, { animate: false });
}

// Enquadramento automático sem animação (vale o último pedido, mesmo com a janela mudando de tamanho aos poucos); o
// botão "Toda a frota" anima.
function fleetMapFit(animate = false) {
  if (!fleetMap) return;
  // O tamanho pode ter mudado desde a criação do mapa (página ainda montando; a versão dos admins muda o mapa de lugar).
  fleetMap.invalidateSize();
  // Sem largura ou sem altura (aba em segundo plano, painel recolhido) não dá para calcular o zoom: o resultado seria o
  // mínimo, com o mundo repetido. Enquadra quando o mapa ganhar tamanho.
  const size = fleetMap.getSize();
  if (!size.x || !size.y) { fleetFramed = false; return; }
  fleetMinZoom();
  const frame = fleetFrame();
  fleetMap.fitBounds(frame.area, { padding: [frame.margin, frame.margin], maxZoom: 6, animate });
}
document.querySelector("#fleet-map-fit")?.addEventListener("click", () => {
  fleetTouched = false;
  if (liveState.follow && liveState.selected) setFollow(false);
  fleetMapFit(true);
});

// Textos que mudam entre o site aberto e a versão dos admins, e com o idioma.
function paintFleetStatus() {
  const eyebrow = document.querySelector("#fleet-map-eyebrow");
  const title = document.querySelector("#fleet-map-title");
  const tag = document.querySelector("#fleet-map-tag");
  const note = document.querySelector("#fleet-map-note");
  if (!note) return;
  const stamp = Date.parse(capturedAt);
  const when = Number.isFinite(stamp) ? new Intl.DateTimeFormat(locale(), { day: "2-digit", month: "2-digit", hour: "2-digit",
    minute: "2-digit", timeZone: "America/Sao_Paulo" }).format(stamp) : null;
  const parked = T("Nos aeroportos, os aviões da última sincronização", "At the airports, the aircraft from the last sync") +
    (when ? " (" + when + T(", Brasília)", ", Brasília time)") : "") + ".";
  if (!liveState.enabled) {
    tag.hidden = true;
    note.textContent = parked + T(" Os que estavam em uso podem já ter decolado. Toque num aeroporto para ver os aviões.",
      " Those in use may have taken off since. Tap an airport to see its aircraft.");
    return;
  }
  eyebrow.textContent = T("AO VIVO · PILOPS", "LIVE · PILOPS");
  title.textContent = T("Voos ao vivo e frota", "Live flights and fleet");
  const flying = liveState.flights.length;
  const read = Date.parse(liveState.at);
  const clock = Number.isFinite(read) ? new Intl.DateTimeFormat(locale(), { hour: "2-digit", minute: "2-digit", second: "2-digit", timeZone: "America/Sao_Paulo" }).format(read) : null;
  tag.hidden = false;
  if (liveState.problem) {
    tag.className = "tag warn";
    tag.textContent = T("ao vivo parado", "live paused");
    const code = liveState.problem.code;
    const why = code === "no-tab" || code === "no-login" || code === "auth"
      ? T("abra o PilOps neste navegador e entre na sua conta para renovar a sessão.", "open PilOps in this browser and sign in to renew the session.")
      : code === "extension" ? T("a extensão foi atualizada; recarregue esta página.", "the extension was updated; reload this page.")
      : code === "format" ? T("o PilOps respondeu num formato que esta versão da Admin não reconhece (o mapa não sabe se há voos); avise o Rafael.", "PilOps answered in a format this Admin version does not recognise (the map cannot tell whether anyone is flying); tell Rafael.")
      : code === "api" ? T("o PilOps recusou a consulta" + (liveState.problem.status ? " (" + liveState.problem.status + ")" : "") + ".", "PilOps refused the request" + (liveState.problem.status ? " (" + liveState.problem.status + ")" : "") + ".")
      : T("sem resposta do PilOps.", "no answer from PilOps.");
    note.textContent = T("Voos ao vivo: ", "Live flights: ") + why + (liveState.retry === 60 ? T(" Nova tentativa a cada minuto.", " Retrying every minute.")
      : T(" Nova tentativa em " + liveState.retry + " s.", " Retrying in " + liveState.retry + " s.")) +
      (clock ? T(" No mapa, a leitura das ", " The map shows the reading from ") + clock + "." : "") + " " + parked;
    return;
  }
  if (!clock) {
    tag.className = "tag neutral";
    tag.textContent = T("lendo o PilOps…", "reading PilOps…");
    note.textContent = T("Buscando os voos em andamento no PilOps aberto neste navegador. ", "Fetching the flights in progress from PilOps open on this browser. ") + parked;
    return;
  }
  tag.className = "tag " + (flying ? "ok" : "neutral");
  tag.textContent = flying ? plural(flying, T("voo agora", "flight now"), T("voos agora", "flights now")) : T("nenhum voo agora", "no flights now");
  note.textContent = T("Ao vivo pelo PilOps, atualizado às ", "Live from PilOps, updated at ") + clock +
    (liveState.every === 60 ? T(" (a cada minuto). ", " (every minute). ") : T(" (a cada " + liveState.every + " s). ", " (every " + liveState.every + " s). ")) +
    (flying ? T("Toque num avião ou na lista de voos para ver a trilha e o painel do voo. ", "Tap an aircraft or the flight list to see the track and the flight panel. ") : "") + parked;
}

function paintFleetLegend() {
  const legend = document.querySelector("#fleet-map-legend");
  if (!legend) return;
  const item = (className, label, style) => {
    const span = element("span");
    const mark = element("i", className);
    if (style) mark.style.cssText = style;
    span.append(mark, " ", label);
    return span;
  };
  legend.replaceChildren(
    item("sym hub", "Hub"),
    item("park-dot", T("Aviões no aeroporto (quantidade)", "Aircraft at the airport (count)")),
    item("park-dot busy", T("Em uso na sincronização", "In use at the sync")),
    ...(VortexStands.crowded(standsData).some(item => item.full === item.stands) ? [item("park-dot stand-full", T("Todas as vagas lotadas: precisa de voo saindo", "All stands full: needs flights out"))] : []),
    ...(mission.panel ? [
      item("ln", T("Nacional", "Domestic"), "--c:" + missionColors[missionTheme].nacional),
      item("ln", T("Regional (entre países do mesmo continente)", "Regional (between countries on the same continent)"), "--c:" + missionColors[missionTheme].continental),
      item("ln", T("Internacional (intercontinental)", "International (intercontinental)"), "--c:" + missionColors[missionTheme].intercontinental),
    ] : []),
    item("ln", T("Linha mais grossa: mais voos", "Thicker line: more flights"), "--c:#5b8db8;height:.32rem"),
    item("ln dashed", T("Rota sem voo", "Route with no flights") + (flightsSince ? T(" desde ", " since ") + dayText(flightsSince) : ""), "--c:#5b8db8"),
    ...(liveState.enabled ? [
      item("live-dot air", T("Em voo", "In flight")),
      item("live-dot ground", T("Embarque ou táxi", "Boarding or taxi")),
      item("live-dot landed", T("Pousou", "Landed")),
      item("live-dot picked", T("Voo escolhido (os outros ficam cinza)", "Chosen flight (the others turn grey)")),
      item("ln alt-scale", T("Trilha voada: do solo (vermelho) ao cruzeiro (verde)", "Flown track: from the ground (red) to cruise (green)")),
      item("ln rest", T("Restante até o destino", "Remaining leg")),
    ] : []));
}

// "Vagas lotadas: 2 de 3" com a hora da leitura (as vagas vêm da sincronização do dono).
function crowdedText(item) {
  return T("Vagas lotadas: ", "Full stands: ") + item.full + T(" de ", " of ") + item.stands + T(" · precisa de voo saindo daqui", " · needs flights out of here") +
    " (" + T("leitura de ", "read on ") + standsDate(standsData.capturedAt) + ")";
}
// Lotação das vagas de um aeroporto em duas barras, carga e passageiros (pedido do Rafael, 03/12): total parado ÷
// capacidade somada das vagas. Mostra qual dos dois está cheio, já que a vaga conta como lotada por qualquer um deles.
function standLoadBars(code) {
  if (!standsData) return null;
  const load = VortexStands.forRoute(standsData, { origin: code, destination: "", code: "" });
  if (!load?.atAirport) return null;
  const box = element("div", "stand-bars");
  const bar = (label, part, unit) => {
    const pct = part.value !== null && part.max ? Math.min(100, Math.round(part.value / part.max * 100)) : part.pct;
    if (pct === null || pct === undefined) return;
    const row = element("div", "stand-bar" + (pct >= 95 ? " full" : pct >= 80 ? " high" : ""));
    const track = element("span", "stand-bar-track"), fill = element("i");
    fill.style.width = Math.max(2, pct) + "%";
    track.append(fill);
    row.append(element("span", "stand-bar-label", label), track,
      element("span", "stand-bar-value", pct + "%" + (part.value !== null ? " · " + number.format(Math.round(part.value)) + unit : "")));
    box.append(row);
  };
  bar(T("Carga", "Cargo"), load.cargo, " lb");
  bar(T("Passageiros", "Passengers"), load.pax, "");
  return box.childElementCount ? box : null;
}
function crowdedPopup(item) {
  const box = element("div", "fleet-pop");
  box.append(element("strong", "", item.code + " · " + airportName(item.code)), element("p", "stand-full-text", crowdedText(item)));
  const bars = standLoadBars(item.code);
  if (bars) box.append(bars);
  return box;
}
function parkPopup(group) {
  const box = element("div", "fleet-pop");
  const crowd = VortexStands.crowded(standsData).find(item => item.code === group.code);
  box.append(element("strong", "", group.code + " · " + airportName(group.code)),
    element("p", "", plural(group.planes.length, T("aeronave", "aircraft"), T("aeronaves", "aircraft")) +
      (group.inUse ? " · " + group.inUse + T(" em uso", " in use") : "")));
  if (crowd) box.append(element("p", "stand-full-text", crowdedText(crowd)));
  const bars = standLoadBars(group.code);
  if (bars) box.append(bars);
  const list = element("ul");
  for (const plane of group.planes) {
    const line = element("li", VortexFleetMap.inUse(plane) ? "busy" : "");
    const booked = reservationOf(plane.prefix);
    line.append(element("b", "", plane.prefix), " · " + plane.model + (plane.status && plane.status !== "Sem alerta no cartão" ? " · " + statusLabel(plane.status) : "") +
      (booked ? " · " + reservationText(booked) : ""));
    list.append(line);
  }
  box.append(list);
  if (document.querySelector("#mission-inspector")) box.append(button(T("Ver conexões", "See connections"), "secondary small", () => missionAt(group.code)));
  return box;
}


const mission = {
  airport: "", route: null, scope: "", model: "", screen: "airport",
  search: document.querySelector("#mission-search"), input: document.querySelector("#mission-query"),
  names: document.querySelector("#mission-airports"), kind: document.querySelector("#mission-scope"),
  aircraft: document.querySelector("#mission-model"), panel: document.querySelector("#mission-inspector"),
  count: document.querySelector("#mission-count"), reset: document.querySelector("#mission-reset"),
};
const missionMatch = value => String(value ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase();
const missionRouteKey = route => route.origin + "-" + route.destination;
const missionPlaces = () => [...new Set([...routes.flatMap(route => [route.origin, route.destination]), ...fleet.map(plane => plane.airport)])]
  .filter(code => airports[code]).sort();
function missionRouteList() {
  if (!mission.scope && !mission.model && !mission.airport) return routes;
  return routes.filter(route => (!mission.scope || scopeOf([route.origin, route.destination]).kind === mission.scope) &&
    (!mission.model || canFly({ model: mission.model }, route.origin, route.destination)) &&
    (!mission.airport || route.origin === mission.airport || route.destination === mission.airport));
}
function paintMissionControls() {
  if (!mission.panel) return;
  const visible = missionRouteList();
  mission.count.textContent = plural(visible.length, T("trecho", "leg"), T("trechos", "legs")) + " / " + routes.length;
  const codes = missionPlaces();
  mission.names.replaceChildren(...codes.map(code => new Option(code + " · " + placeName(code), code)));
  const models = [...new Set(fleet.map(plane => plane.model))].sort();
  if (!models.includes(mission.model)) mission.model = "";
  mission.aircraft.replaceChildren(new Option(T("Toda a frota", "All aircraft"), ""), ...models.map(model => new Option(model, model)));
  mission.aircraft.value = mission.model;
  mission.kind.value = mission.scope;
  if (mission.airport && !codes.includes(mission.airport)) mission.airport = "";
  paintMissionInspector();
}
function missionDraw() {
  if (!mission.panel) return;
  drawFleetMap();
  paintMissionInspector();
  mission.count.textContent = plural(missionRouteList().length, T("trecho", "leg"), T("trechos", "legs")) + " / " + routes.length;
}
function missionAt(code) {
  if (!mission.panel || !airports[code]) return;
  mission.airport = code;
  mission.route = null;
  mission.screen = "airport";
  mission.input.value = code;
  if (fleetMap && fleetMapBox.offsetWidth) {
    fleetTouched = true;
    if (liveState.follow && liveState.selected) setFollow(false);
    const { lat, lon } = airports[code];
    fleetMap.setView([lat, lon], Math.max(fleetMap.getZoom(), 4), { animate: false });
  }
  missionDraw();
}
function missionInspect(route) {
  mission.route = missionRouteKey(route);
  mission.screen = "route";
  missionDraw();
}
function missionReset() {
  Object.assign(mission, { airport: "", route: null, scope: "", model: "", screen: "airport" });
  mission.input.value = "";
  mission.kind.value = "";
  mission.aircraft.value = "";
  drawFleetMap();
  paintMissionControls();
  fleetTouched = false;
  if (liveState.follow && liveState.selected) setFollow(false);
  fleetMapFit();
}
function selectMissionAirport(event) {
  event.preventDefault();
  const query = missionMatch(mission.input.value);
  if (!query) { missionReset(); return; }
  const codes = missionPlaces();
  const exact = codes.find(code => missionMatch(code) === query);
  const results = codes.filter(code => missionMatch([code, placeName(code), airportName(code)].join(" ")).includes(query));
  if (exact || results.length === 1) { missionAt(exact || results[0]); return; }
  mission.panel.replaceChildren(element("h3", "", T("Buscar aeroporto", "Find airport")));
  if (!results.length) { mission.panel.append(element("p", "mission-muted", T("Nenhum aeroporto da Vortex encontrado.", "No Vortex airport found."))); return; }
  const list = element("ul", "mission-links");
  for (const code of results.slice(0, 12)) {
    const item = element("li");
    item.append(button(code + " · " + placeName(code), "mission-row", () => missionAt(code)));
    list.append(item);
  }
  mission.panel.append(list);
}
function missionStation(code) {
  const box = element("div", "mission-station");
  const heading = element("div", "mission-profile-head");
  const details = element("div");
  details.append(element("b", "mission-code", code), element("h3", "", placeName(code)));
  heading.append(details);
  const weather = element("a", "mission-weather", "METAR ↗");
  weather.href = "https://aviationweather.gov/api/data/metar?ids=" + encodeURIComponent(code) + "&format=raw";
  weather.target = "_blank";
  weather.rel = "noopener noreferrer";
  weather.setAttribute("aria-label", T("Consultar METAR de ", "Get METAR for ") + code);
  heading.append(weather);
  box.append(heading, element("p", "mission-muted", airportName(code)));
  const here = fleet.filter(plane => plane.airport === code && (!mission.model || plane.model === mission.model));
  const free = here.filter(plane => !unavailable(plane) && !reservationOf(plane.prefix));
  const stats = element("div", "mission-stats");
  stats.append(element("span", "", plural(free.length, T("aeronave livre", "aircraft available"), T("aeronaves livres", "aircraft available"))));
  const stands = VortexStands.forRoute(standsData, { origin: code, code: "", destination: "" });
  if (stands?.atAirport) stats.append(element("span", "", plural(stands.atAirport, T("vaga", "stand"), T("vagas", "stands"))));
  box.append(stats);
  return box;
}
function missionConnectionList(title, rows, origin) {
  const group = element("section", "mission-connections");
  group.append(element("h4", "", title + " · " + rows.length));
  if (!rows.length) return group;
  const list = element("ul", "mission-links");
  for (const route of rows) {
    const code = route.origin === origin ? route.destination : route.origin;
    const item = element("li");
    const choose = button("", "mission-row", () => missionInspect(route));
    choose.append(element("b", "", code), element("span", "", placeName(code)), element("small", "", nm(distance(route.origin, route.destination))));
    item.append(choose);
    list.append(item);
  }
  group.append(list);
  return group;
}
function paintMissionInspector() {
  if (!mission.panel) return;
  const active = missionRouteList();
  const selected = active.find(route => missionRouteKey(route) === mission.route);
  mission.panel.replaceChildren();
  if (mission.screen === "route" && selected) {
    const { origin, destination } = selected;
    if (mission.airport) mission.panel.append(button(T("← Aeroporto", "← Airport"), "mission-back", () => missionAt(mission.airport)));
    else mission.panel.append(button(T("← Visão da malha", "← Network overview"), "mission-back", () => {
      mission.route = null; mission.screen = "airport"; missionDraw();
    }));
    mission.panel.append(element("h3", "mission-leg-title", origin + " → " + destination),
      element("p", "mission-muted", placeName(origin) + " → " + placeName(destination)));
    const cover = routeCoverage(selected);
    const modelMatch = plane => !mission.model || plane.model === mission.model;
    const ready = cover.here.filter(modelMatch), possible = cover.free.filter(modelMatch);
    const plane = ready[0] || possible[0] || null;
    const time = plane ? blockEstimate(cover.miles, plane, origin, destination).minutes : null;
    const stats = element("div", "mission-stats");
    stats.append(element("span", "", selected.code), element("span", "", nm(cover.miles)));
    if (time) stats.append(element("span", "", clock(time)));
    mission.panel.append(stats);
    const direct = isRegistered(destination, origin);
    const linked = VortexStands.routeBinding?.(standsData, selected, routes);
    mission.panel.append(element("p", "mission-status", ready.length ? T("Livre na origem · ", "Available at departure · ") + ready.map(item => item.prefix).join(", ")
      : possible.length ? T("Precisa de traslado · ", "Ferry required · ") + possible.map(item => item.prefix + " · " + item.airport).join(", ")
        : T("Sem aeronave livre compatível", "No compatible free aircraft")),
      element("p", "mission-muted", direct ? T("Retorno direto cadastrado", "Direct return registered") : T("Sem retorno direto cadastrado", "No direct return registered")),
      element("p", "mission-muted", linked === "explicit" ? T("Vaga vinculada à rota", "Stand linked to this route")
        : linked === "inferred" ? T("Vínculo da vaga inferido", "Stand link inferred")
          : T("Vaga por destino não confirmada", "Destination stand unconfirmed")));
    if (plane) mission.panel.append(button(T("Comparar cargas", "Compare loads"),
      "mission-primary", () => openLoad(selected, plane)));
    mission.panel.append(button(T("Ver próximas saídas em ", "See onward routes at ") + destination, "mission-secondary", () => missionAt(destination)));
    return;
  }
  if (mission.airport) {
    const code = mission.airport;
    mission.panel.append(missionStation(code),
      missionConnectionList(T("Partidas", "Departures"), active.filter(route => route.origin === code), code),
      missionConnectionList(T("Chegadas", "Arrivals"), active.filter(route => route.destination === code), code));
    if (!active.length) mission.panel.append(element("p", "mission-muted", T("Nenhum trecho neste aeroporto com os filtros atuais.", "No leg at this airport matches the current filters.")));
    return;
  }
  mission.panel.append(element("h3", "", T("Aeroportos da malha", "Network airports")),
    element("p", "mission-muted", T("Selecione um aeroporto para consultar conexões, frota e METAR.", "Select an airport to check connections, aircraft and METAR.")));
  const served = new Set(active.flatMap(route => [route.origin, route.destination]));
  const choices = [...new Set([...hubs, ...fleet.map(plane => plane.airport)])].filter(code => served.has(code)).slice(0, 9);
  const list = element("ul", "mission-links");
  for (const code of choices) {
    const item = element("li");
    const choose = button("", "mission-row", () => missionAt(code));
    choose.append(element("b", "", code), element("span", "", placeName(code)));
    item.append(choose);
    list.append(item);
  }
  mission.panel.append(list);
  paintMissionLeaders();
}

function paintMissionLeaders() {
  if (!mission.panel || mission.airport || (mission.screen === "route" && mission.route)) return;
  let box = mission.panel.querySelector(".mission-leaders");
  if (!box) {
    box = element("div", "mission-leaders");
    mission.panel.append(box);
  }
  const leaders = (monthlyShown?.ranking ?? []).slice(0, 3);
  const standings = element("ol", "mission-links");
  for (const pilot of leaders) {
    const row = element("li");
    const choose = button("@" + pilot.name, "pilot-link", () => openLogbook(pilot.name));
    row.append(choose, element("span", "mission-muted", pointsText(pilot.minutes)));
    standings.append(row);
  }
  const active = new Map(routes.map(route => [missionRouteKey(route), route]));
  const ranking = protectedRouteRanking();
  const best = (ranking?.routes ?? []).filter(item => item.count >= 3 && Number.isInteger(item.byHour) && active.has(missionRouteKey(item)))
    .sort((a, b) => a.byHour - b.byHour).slice(0, 3);
  const profitable = element("ol", "mission-links");
  for (const item of best) {
    const route = active.get(missionRouteKey(item));
    const row = element("li");
    const choose = button(route.origin + " → " + route.destination, "pilot-link", () => {
      missionReset();
      missionInspect(route);
    });
    row.append(choose, element("span", "mission-muted", adminRouteMoney()?.text(route) ??
      plural(item.count, T("voo pago", "paid flight"), T("voos pagos", "paid flights"))));
    profitable.append(row);
  }
  // Melhores pousos do mês (09/12/2026): média das notas de pouso do PilOps, com o melhor pouso do mês embaixo.
  const landing = VortexCommunity.landingRanking(flightLog, monthlyShown?.month ?? VortexActivity.today().slice(0, 7));
  const score = value => new Intl.NumberFormat(locale(), { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(value);
  const landers = element("ol", "mission-links");
  for (const pilot of (landing?.ranking ?? []).slice(0, 3)) {
    const row = element("li");
    row.append(button("@" + pilot.name, "pilot-link", () => openLogbook(pilot.name)),
      element("span", "mission-muted", T("média ", "average ") + score(pilot.average) + T(" · melhor ", " · best ") + score(pilot.best) +
        " · " + plural(pilot.landings, T("pouso", "landing"), T("pousos", "landings"))));
    landers.append(row);
  }
  const top = landing?.best;
  const landingBox = [element("h3", "", T("Melhores pousos do mês", "Best landings this month")),
    landers.childElementCount ? landers : element("p", "mission-muted", landing?.scored
      ? T("Aguardando pelo menos 2 pousos com nota por piloto.", "Waiting for at least 2 scored landings per pilot.")
      : T("Aguardando as notas de pouso do PilOps.", "Waiting for the PilOps landing scores.")),
    ...(top ? [element("p", "mission-muted landing-best", T("Melhor pouso: @", "Best landing: @") + top.pilot + " · " + score(top.landing) +
      " · " + top.origin + " → " + top.destination + " · " + dayText(top.date))] : []),
    element("p", "mission-muted landing-note", T("Nota de pouso do PilOps, de 0 a 100.", "PilOps landing score, 0 to 100."))];
  box.replaceChildren(
    element("h3", "", T("Ranking mensal de pilotos", "Monthly pilot ranking")),
    leaders.length ? standings : element("p", "mission-muted", T("Sem voos pontuados neste mês.", "No scored flights this month.")),
    ...landingBox,
    ...(ranking ? [element("h3", "", T("Melhores rotas por renda/hora", "Best routes by income/hour")),
      best.length ? profitable : element("p", "mission-muted", T("Aguardando pelo menos 3 voos pagos por rota.", "Waiting for at least 3 paid flights per route."))] : []));
}
const missionColors = {
  dark: { nacional: "#60dcc1", continental: "#ffc46e", intercontinental: "#b6a2ff", indefinida: "#9db4ce" },
  light: { nacional: "#087a64", continental: "#a15308", intercontinental: "#6742b5", indefinida: "#607997" },
};
const mapRouteColor = (origin, destination) => missionColors[missionTheme][scopeOf([origin, destination]).kind];
mission.search?.addEventListener("submit", selectMissionAirport);
mission.kind?.addEventListener("change", () => { mission.scope = mission.kind.value; missionDraw(); });
mission.aircraft?.addEventListener("change", () => { mission.model = mission.aircraft.value; missionDraw(); });
mission.reset?.addEventListener("click", missionReset);
const themeButton = document.querySelector("#mission-theme");
const themeKey = "vortex-tema";
let missionTheme = "dark";
try { if (localStorage.getItem(themeKey) === "light") missionTheme = "light"; } catch { /* sem armazenamento */ }
function paintMissionTheme() {
  const root = document.documentElement;
  root.dataset.vortexTheme = missionTheme;
  for (const [kind, color] of Object.entries(missionColors[missionTheme])) root.style.setProperty("--route-" + kind, color);
  const dark = missionTheme === "dark";
  themeButton?.setAttribute("aria-checked", String(dark));
  if (mission.input) mission.input.placeholder = T("Aeroporto ou cidade", "Airport or city");
}
themeButton?.addEventListener("click", () => {
  missionTheme = missionTheme === "dark" ? "light" : "dark";
  try { localStorage.setItem(themeKey, missionTheme); } catch { /* sem armazenamento */ }
  paintMissionTheme();
  drawFleetMap();
  drawMap(listedRoutes());
  paintFleetLegend();
});
paintMissionTheme();


function drawFleetMap() {
  if (!fleetMap) return;
  // Quem trocar o idioma vê os nomes das camadas no idioma novo.
  if (fleetBaseLang !== lang) {
    fleetBaseControl?.remove();
    fleetBaseControl = L.control.layers({ [T("Mapa", "Map")]: fleetBases.map, [T("Satélite", "Satellite")]: fleetBases.satellite }, null,
      { position: "topright", collapsed: true }).addTo(fleetMap);
    fleetBaseLang = lang;
  }
  fleetLayers.routes.clearLayers();
  fleetLayers.parked.clearLayers();
  // Pente fino de 29/11: a linha engrossa com os voos lidos no par (ida e volta somadas) e fica tracejada sem voo nenhum.
  const flown = pairFlights();
  const visible = missionRouteList();
  const directions = new Map(visible.map(route => [missionRouteKey(route), route]));
  for (const pair of VortexFleetMap.pairs(visible, airports)) {
    const points = arc(pair.origin, pair.destination);
    const count = flown.get([pair.origin, pair.destination].sort().join("-")) || 0;
    const style = fleetLineStyle(count);
    const outward = directions.get(pair.origin + "-" + pair.destination);
    const inward = directions.get(pair.destination + "-" + pair.origin);
    const choice = outward?.origin === mission.airport ? outward : inward?.origin === mission.airport ? inward : outward || inward;
    const active = mission.route === missionRouteKey(choice) || (inward && mission.route === missionRouteKey(inward)) ||
      (outward && mission.route === missionRouteKey(outward));
    const label = outward && inward ? pair.origin + " ⇄ " + pair.destination : choice.origin + " → " + choice.destination;
    const info = label + " · " + nm(distance(pair.origin, pair.destination)) + " · " +
      (count ? plural(count, T("voo", "flight"), T("voos", "flights")) : T("sem voo", "no flights"));
    for (const offset of offsets) {
      const line = L.polyline(shifted(points, offset), { color: active ? (missionTheme === "dark" ? "#ff8a87" : "#b93248") : mapRouteColor(pair.origin, pair.destination),
        ...style, opacity: active ? 1 : style.opacity, weight: active ? Math.max(4.6, style.weight + 1.2) : style.weight, lineCap: "round" });
      line.bindTooltip(element("span", "", info), { className: "efb-tip", sticky: true }).addTo(fleetLayers.routes);
      if (active) line.bringToFront();
      if (mission.panel) line.on("click", () => missionInspect(choice));
    }
  }
  const { groups } = VortexFleetMap.groups(fleet, airports);
  // Anel só onde todas as vagas estão cheias; as em parte cheias aparecem no toque do aeroporto.
  const crowded = new Map(VortexStands.crowded(standsData).filter(item => item.full === item.stands).map(item => [item.code, item]));
  for (const group of groups) {
    const busy = group.inUse === group.planes.length ? " busy" : group.inUse ? " some-busy" : "";
    for (const offset of offsets) {
      const icon = element("div", "fleet-park" + (hubs.has(group.code) ? " hub" : "") + busy + (crowded.has(group.code) ? " stand-full" : ""));
      icon.dataset.count = String(group.planes.length);
      icon.append(element("i"), element("b", "", group.code), element("em", "", String(group.planes.length)));
      L.marker([group.lat, group.lon + offset], {
        icon: L.divIcon({ className: "fleet-park-icon", html: icon, iconSize: [0, 0] }),
        keyboard: offset === 0, title: group.code + " · " + placeName(group.code), zIndexOffset: 500,
      }).bindPopup(() => parkPopup(group), { className: "efb-pop", maxWidth: 280 }).addTo(fleetLayers.parked);
    }
  }
  // Vaga lotada sem avião no aeroporto: só o anel vermelho, com o aviso no toque.
  for (const item of crowded.values()) {
    if (groups.some(group => group.code === item.code) || !airports[item.code]) continue;
    for (const offset of offsets) {
      const icon = element("div", "fleet-park stand-full stand-only");
      icon.append(element("i"), element("b", "", item.code));
      L.marker([airports[item.code].lat, airports[item.code].lon + offset], {
        icon: L.divIcon({ className: "fleet-park-icon", html: icon, iconSize: [0, 0] }),
        keyboard: offset === 0, title: item.code + " · " + placeName(item.code), zIndexOffset: 400,
      }).bindPopup(() => crowdedPopup(item), { className: "efb-pop", maxWidth: 280 }).addTo(fleetLayers.parked);
    }
  }
  if (mission.panel) {
    const occupied = new Set([...groups.map(group => group.code), ...crowded.keys()]);
    for (const code of new Set(visible.flatMap(route => [route.origin, route.destination]))) {
      if (occupied.has(code) || !airports[code]) continue;
      const airport = airports[code];
      for (const offset of offsets) {
        const marker = L.marker([airport.lat, airport.lon + offset], { keyboard: offset === 0, title: code + " · " + placeName(code),
          icon: L.divIcon({ className: "mission-airport-marker" + (hubs.has(code) ? " hub" : "") + (mission.airport === code ? " selected" : ""),
            html: element("i"), iconSize: [8, 8] }),
        });
        marker.on("click", () => missionAt(code)).addTo(fleetLayers.parked);
      }
    }
  }
  drawLive();
  if (!fleetFramed && groups.length) { fleetFramed = true; fleetMapFit(); }
  requestAnimationFrame(declutterFleetLabels);
}

// Voos lidos por par de aeroportos, ida e volta somadas.
function pairFlights() {
  const counts = new Map();
  for (const flight of flightLog) {
    const key = [flight.origin, flight.destination].sort().join("-");
    counts.set(key, (counts.get(key) || 0) + 1);
  }
  return counts;
}
// Três espessuras (a pesquisa do Codex de 29/11 pede poucas, para nenhuma rota dominar) e tracejado fino sem voo.
const fleetLineStyle = count => !count ? { weight: 1.1, opacity: .45, dashArray: "3 5" }
  : count < 3 ? { weight: 1.6, opacity: .6 } : count < 10 ? { weight: 2.6, opacity: .72 } : { weight: 3.8, opacity: .85 };

// Rótulos que se encostam (LPMT e LEMD, por exemplo): fica o do aeroporto com mais aviões; o outro some até o zoom
// separar os dois. O rótulo que sairia pela direita do mapa (RJTT no celular) passa para o lado esquerdo do ponto.
function declutterFleetLabels() {
  if (!fleetMap || !fleetMapBox) return;
  const box = fleetMapBox.getBoundingClientRect();
  if (!box.width) return;
  const parks = [...fleetMapBox.querySelectorAll(".fleet-park")];
  const taken = [];
  for (const park of parks) {
    park.classList.remove("quiet", "flip");
    const dot = park.querySelector("i")?.getBoundingClientRect();
    if (!dot || dot.right < box.left || dot.left > box.right || dot.bottom < box.top || dot.top > box.bottom) continue;
    taken.push({ park, rect: dot });
    const count = park.querySelector("em")?.getBoundingClientRect();
    if (count) taken.push({ park, rect: count });
  }
  const visible = new Set(taken.map(item => item.park));
  const order = parks.filter(park => visible.has(park))
    .sort((a, b) => Number(b.dataset.count) - Number(a.dataset.count) || b.classList.contains("hub") - a.classList.contains("hub"));
  const clash = (rect, park) => rect.right > box.right - 2 || rect.left < box.left + 2 ||
    taken.some(item => item.park !== park && rect.left < item.rect.right && rect.right > item.rect.left &&
      rect.top < item.rect.bottom && rect.bottom > item.rect.top);
  for (const park of order) {
    const label = park.querySelector("b");
    if (!label) continue;
    let rect = label.getBoundingClientRect();
    if (clash(rect, park)) {
      park.classList.add("flip");
      rect = label.getBoundingClientRect();
      if (clash(rect, park)) { park.classList.remove("flip"); park.classList.add("quiet"); continue; }
    }
    taken.push({ park, rect });
  }
}

function liveIcon(flight) {
  const icon = element("div", "live-plane " + liveClass(flight.state) + (flight.id === liveState.selected ? " selected" : ""));
  const plane = element("i");
  plane.innerHTML = planeSvg;
  if (flight.heading !== null) plane.style.transform = "rotate(" + flight.heading.toFixed(0) + "deg)";
  icon.append(plane);
  if (flight.pilot) icon.append(element("b", "", "@" + flight.pilot));
  return L.divIcon({ className: "live-plane-icon", html: icon, iconSize: [0, 0] });
}

// ---------- Painel do voo escolhido (só na versão dos admins) ----------
// Ideia do Astro (30/11/2026), inspirada no SimBitWorld: ao lado do mapa (embaixo dele no celular), a lista dos voos
// agora e o painel do voo escolhido: piloto com a patente, avião, progresso até o destino, fase, altitude, velocidade,
// proa, tempo de voo, o que vai a bordo, decolagem e chegada estimada (Brasília). Sem P$, nem no texto do Discord.
// 30/11 (relato do Rafael): altitude, velocidade e proa vêm do último ponto da trilha, como no cartão do PilOps (a lista
// de voos não traz); a velocidade sobre o solo e a razão, da reta dos pontos com hora (sem a Admin 2.0.28, das leituras
// seguidas). A razão não aparece mais (o PilOps não mostra): no lugar dela, a hora da decolagem. Velocidade sempre em kts.
const livePhaseText = phase => ({
  embarque: T("Embarque", "Boarding"), taxi: T("Táxi", "Taxiing"), pousou: T("Pousou", "Landed"), aberto: T("Voo aberto", "Open flight"),
  voo: T("Em voo", "In flight"), subida: T("Subindo", "Climbing"), descida: T("Descendo", "Descending"),
  aproximacao: T("Aproximação", "Approach"), cruzeiro: T("Cruzeiro", "Cruise"), nivelado: T("Nivelado", "Level"),
})[phase] || T("Em voo", "In flight");
const durationText = minutes => {
  const total = Math.round(minutes);
  return Math.floor(total / 60) + " h " + String(total % 60).padStart(2, "0") + " min";
};
const brasiliaClock = stamp => new Intl.DateTimeFormat(locale(), { hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" }).format(stamp);
const liveArrivalText = (arrival, read) => {
  const day = new Intl.DateTimeFormat(locale(), { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "America/Sao_Paulo" });
  const arrivalDay = day.format(arrival);
  if (arrivalDay === day.format(read)) return "≈ " + brasiliaClock(arrival);
  const date = new Intl.DateTimeFormat(locale(), { day: "2-digit", month: "2-digit", timeZone: "America/Sao_Paulo" }).format(arrival);
  return "≈ " + date + " · " + brasiliaClock(arrival);
};
const liveMember = flight => flight.pilot ? pilots.find(pilot => pilot.name.toLowerCase() === flight.pilot.toLowerCase()) || null : null;

function liveFacts(flight) {
  const air = flight.state === "IN_FLIGHT";
  const progress = VortexFleetMap.progress(flight, airports);
  const read = Date.parse(liveState.at);
  const fresh = at => Number.isFinite(at) && read - at >= -30000 && read - at <= 180000;
  const trackMotion = fresh(flight.telemetryAt) ? flight.motion : null;
  const polledMotion = liveMotion.get(flight.id);
  const recentPoll = fresh(polledMotion?.at) ? polledMotion : null;
  const rate = air ? trackMotion?.rate ?? recentPoll?.rate ?? null : null;
  const ground = air ? VortexFleetMap.validGroundSpeed(flight.groundSpeed, trackMotion?.ground, recentPoll?.ground) : null;
  const phase = VortexFleetMap.phase(flight, rate, progress?.remaining ?? null);
  let arrival = null;
  if (air && flight.placed && progress && Number.isFinite(read)) {
    const { total, remaining } = progress;
    const { minutes } = blockEstimate(total, { model: flight.aircraft }, flight.origin, flight.destination);
    arrival = VortexFleetMap.eta(remaining, ground, read, { total, minutes, phase,
      departed: Boolean(flight.takeoff) || ground !== null });
  }
  // Última leitura válida da trilha com mais de 3 min (revisão do Codex, 30/11): a altitude vem com a idade dela.
  const age = air && Number.isFinite(flight.telemetryAt) && Number.isFinite(read) ? (read - flight.telemetryAt) / 60000 : null;
  const old = age !== null && age > 3 ? T(" · leitura de há " + Math.round(age) + " min", " · read " + Math.round(age) + " min ago") : "";
  return {
    progress, phase, phaseText: livePhaseText(phase),
    level: air ? (flight.altitude !== null ? flightLevel(Math.max(0, flight.altitude)) + old : "") : flight.state ? T("no solo", "on the ground") : "",
    // A do PilOps (a mesma do cartão dele); sem ela, a sobre o solo medida.
    speed: !air ? "" : flight.speed ? number.format(Math.round(flight.speed)) + " kts" : ground ? number.format(Math.round(ground)) + " kts" : "",
    takeoff: flight.takeoff ? brasiliaClock(flight.takeoff) : "",
    heading: flight.heading !== null ? String(Math.round(flight.heading) % 360).padStart(3, "0") + "°" : "",
    // Tempo de voo: o do PilOps; sem ele (ou zerado), desde a decolagem lida na trilha.
    time: flight.minutes ? durationText(flight.minutes) : air && flight.takeoff && Number.isFinite(read) && read > flight.takeoff
      ? durationText((read - flight.takeoff) / 60000) : "",
    arrival: arrival !== null ? liveArrivalText(arrival, read) : "",
    waiting: air && progress && progress.remaining > 0 && !arrival,
    load: [flight.pax ? number.format(flight.pax) + " pax" : "", flight.cargo ? number.format(Math.round(flight.cargo)) + " lbs" : ""].filter(Boolean).join(" · "),
  };
}

// "Próxima perna prevista: OTHH" quando a escala tem paradas depois deste destino (VortexFleetMap.follow). "Parada
// prevista EFHK" quando há uma escala salva que não foi ligada a este voo: o destino segue o do PilOps (revisão do
// Codex, 30/11).
function nextLegText(flight, lead) {
  const later = Array.isArray(flight?.later) ? flight.later.filter(Boolean) : [];
  if (later.length) return lead + T("próxima perna prevista ", "next leg planned ") + later.join(" → ");
  return flight?.expected ? lead + T("parada prevista ", "planned stop ") + flight.expected : "";
}

function liveTip(flight) {
  const facts = liveFacts(flight);
  return [flight.pilot ? "@" + flight.pilot : T("Piloto da Vortex", "Vortex pilot"),
    (flight.origin || "?") + " → " + (flight.destination || "?") + nextLegText(flight, " · "),
    flight.state === "IN_FLIGHT" ? facts.level : facts.phaseText].filter(Boolean).join(" · ");
}

// Monta o painel uma vez, quando a extensão liga o ao vivo; o mapa e o painel passam a dividir a largura do quadro.
function mountLivePanel() {
  if (livePanel || !fleetMapBox) return;
  const layout = element("div", "fleet-live-layout");
  fleetMapBox.before(layout);
  const aside = element("aside", "fleet-live-panel");
  aside.setAttribute("aria-label", T("Voos agora", "Flights now"));
  const list = element("div", "flp-list");
  const detail = element("div", "flp-detail");
  const actions = element("div", "flp-actions");
  const followBox = element("label", "flp-follow");
  const follow = element("input");
  follow.type = "checkbox";
  follow.checked = liveState.follow;
  follow.addEventListener("change", () => setFollow(follow.checked));
  const followText = element("span");
  followBox.append(follow, followText);
  const feedback = element("p", "meta flp-feedback");
  feedback.setAttribute("role", "status");
  const copy = button("", "secondary small", () => copyText(liveDiscordText(), feedback));
  const close = button("", "secondary small", () => selectFlight(null));
  actions.append(followBox, copy, close);
  aside.append(list, detail, actions, feedback);
  layout.append(fleetMapBox, aside);
  livePanel = { list, detail, actions, follow, followText, copy, close, feedback, shown: null };
}

function paintLivePanel() {
  if (!livePanel) return;
  const { list, detail, actions, follow, followText, copy, close, feedback } = livePanel;
  const flights = [...liveState.flights].sort((a, b) => (a.pilot || "~").localeCompare(b.pilot || "~") || a.id.localeCompare(b.id));
  const chosen = flights.find(flight => flight.id === liveState.selected) || null;
  if (livePanel.shown !== (chosen?.id ?? null)) { feedback.textContent = ""; livePanel.shown = chosen?.id ?? null; }
  // A lista é refeita a cada leitura; quem estava com o foco num voo continua nele.
  const focused = list.contains(document.activeElement) ? document.activeElement.dataset.id : null;
  const title = !liveState.at ? T("Lendo o PilOps…", "Reading PilOps…") : flights.length
    ? plural(flights.length, T("voo agora", "flight now"), T("voos agora", "flights now")) : T("Nenhum voo agora", "No flights now");
  const rows = element("ul");
  for (const flight of flights) {
    const facts = liveFacts(flight);
    const picked = flight.id === liveState.selected;
    const pick = button("", "flp-item" + (picked ? " selected" : ""), () => selectFlight(picked ? null : flight.id));
    pick.dataset.id = flight.id;
    pick.setAttribute("aria-pressed", String(picked));
    pick.append(element("i", "flp-dot " + liveClass(flight.state)),
      element("b", "", flight.pilot ? "@" + flight.pilot : T("Piloto da Vortex", "Vortex pilot")),
      element("span", "", (flight.origin || "?") + " → " + (flight.destination || "?") + nextLegText(flight, " · ")),
      element("small", "", [flight.state === "IN_FLIGHT" ? facts.level : facts.phaseText,
        facts.progress ? Math.round(facts.progress.percent) + "%" : ""].filter(Boolean).join(" · ")));
    const row = element("li");
    row.append(pick);
    rows.append(row);
  }
  list.replaceChildren(element("h3", "", title), flights.length ? rows : element("p", "meta", liveState.problem
    ? T("Leitura parada: veja o aviso embaixo do mapa.", "Reading paused: see the note under the map.")
    : liveState.every === 60 ? T("O mapa confere o PilOps a cada minuto.", "The map checks PilOps every minute.")
    : T("O mapa confere o PilOps a cada " + liveState.every + " s.", "The map checks PilOps every " + liveState.every + " s.")));
  if (focused) list.querySelector('[data-id="' + focused + '"]')?.focus();
  followText.textContent = T("Seguir o avião", "Follow the aircraft");
  copy.textContent = T("Copiar para o Discord", "Copy for Discord");
  close.textContent = "✕";
  close.title = T("Fechar o painel do voo", "Close the flight panel");
  close.setAttribute("aria-label", close.title);
  follow.checked = liveState.follow;
  actions.hidden = !chosen;
  if (!chosen) {
    detail.replaceChildren(...(flights.length ? [element("p", "meta", T("Toque num voo da lista ou num avião do mapa para ver o painel dele.",
      "Tap a flight in the list or an aircraft on the map to see its panel."))] : []));
    return;
  }
  const facts = liveFacts(chosen);
  const who = element("div", "flp-who");
  const member = liveMember(chosen);
  who.append(member ? pilotLink(member.name) : element("strong", "", chosen.pilot ? "@" + chosen.pilot : T("Piloto da Vortex", "Vortex pilot")));
  const rank = member ? rankTag(member.companyMinutes) : null;
  if (rank) who.append(rank);
  const end = (code, side) => {
    const cell = element("div", "flp-end " + side);
    cell.append(element("b", "", code || "?"), element("span", "", code ? placeName(code) : ""));
    return cell;
  };
  const route = element("div", "flp-route");
  route.append(end(chosen.origin, "from"), element("i", "flp-arrow", "✈"), end(chosen.destination, "to"));
  const left = facts.progress;
  const percent = left ? left.percent : 0;
  const bar = element("div", "flp-bar");
  const fill = element("i");
  fill.style.width = percent.toFixed(1) + "%";
  bar.append(fill);
  bar.setAttribute("role", "progressbar");
  bar.setAttribute("aria-valuemin", "0");
  bar.setAttribute("aria-valuemax", "100");
  bar.setAttribute("aria-valuenow", String(Math.round(percent)));
  bar.setAttribute("aria-label", T("Progresso do voo", "Flight progress"));
  const barText = element("p", "flp-bar-text", !left ? T("Distância indisponível (aeroporto fora do cadastro).", "Distance unavailable (airport not on file).")
    : left.remaining <= 0 ? T("100% · no destino", "100% · at the destination")
    : left.remaining > left.total ? Math.round(left.percent) + "% · " + T("faltam " + nm(left.remaining), nm(left.remaining) + " left")
    : Math.round(left.percent) + "% · " + T("faltam " + nm(left.remaining) + " de " + nm(left.total), nm(left.remaining) + " left of " + nm(left.total)));
  const stats = element("dl", "flp-stats");
  for (const [label, value] of [[T("Fase", "Phase"), facts.phaseText], [T("Altitude", "Altitude"), facts.level],
    [T("Velocidade", "Speed"), facts.speed], [T("Proa", "Heading"), facts.heading],
    [T("Tempo de voo", "Flight time"), facts.time], [T("A bordo", "On board"), facts.load],
    [T("Decolagem (Brasília)", "Take-off (Brasília)"), facts.takeoff],
    [T("Chegada (Brasília)", "Arrival (Brasília)"), facts.arrival || (facts.waiting ? T("medindo…", "measuring…") : "")]]) {
    const cell = element("div");
    cell.append(element("dt", "", label), element("dd", "", value || "—"));
    stats.append(cell);
  }
  detail.replaceChildren(who,
    element("p", "flp-plane", [chosen.aircraft, chosen.registration].filter(Boolean).join(" · ") || T("Avião não informado", "Aircraft not given")),
    route, ...(chosen.later?.length ? [element("p", "flp-next", T("Próxima perna prevista: ", "Next leg planned: ") +
      chosen.later.map(code => code + (placeName(code) ? " (" + placeName(code) + ")" : "")).join(" → "))] : []),
    ...(chosen.expected ? [element("p", "flp-next", T("Parada prevista: ", "Planned stop: ") + chosen.expected +
      (placeName(chosen.expected) ? " (" + placeName(chosen.expected) + ")" : "") +
      T(". A escala salva não foi ligada a este voo, então o mapa segue o destino do PilOps.",
        ". The saved schedule is not tied to this flight, so the map follows the PilOps destination."))] : []),
    bar, barText, stats,
    ...(chosen.placed ? [] : [element("p", "meta", T("Ainda sem posição no PilOps: mostrado na origem.", "No position in PilOps yet: shown at the origin."))]));
}

// Texto para colar no Discord: quem, rota, avião, fase, nível, o que falta e a chegada. Nada de P$.
function liveDiscordText() {
  const flight = liveState.flights.find(item => item.id === liveState.selected);
  if (!flight) return "";
  const facts = liveFacts(flight);
  const left = facts.progress;
  const air = flight.state === "IN_FLIGHT";
  return [
    "✈️ " + (flight.pilot ? "@" + flight.pilot : "Vortex Airways") + " · " + (flight.origin || "?") + " → " + (flight.destination || "?"),
    flight.origin && flight.destination ? placeName(flight.origin) + " → " + placeName(flight.destination) : "",
    nextLegText(flight, "").replace(/^./, letter => letter.toUpperCase()),
    [flight.aircraft, flight.registration, facts.phaseText, air ? facts.level : "", air ? facts.speed : ""]
      .filter(Boolean).join(" · "),
    flight.state === "LANDED" ? T("Pousou em " + (flight.destination || "?") + ".", "Landed at " + (flight.destination || "?") + ".")
      : left && left.remaining > 0 ? T("Faltam " + nm(left.remaining) + " (" + Math.round(left.percent) + "% do voo)",
        nm(left.remaining) + " to go (" + Math.round(left.percent) + "% of the flight)") +
        (facts.arrival ? T(" · chegada " + facts.arrival + " (Brasília)", " · arrival " + facts.arrival + " (Brasília time)") : "") : "",
    "Vortex Airways · " + siteUrl,
  ].filter(Boolean).join("\n");
}

// "Seguir o avião" (ligado por padrão): o mapa acompanha o voo escolhido a cada leitura. Ao escolher um voo, o mapa vai
// até ele uma vez, mesmo com o seguir desligado.
function followFlight(initial = false) {
  if (!fleetMap || (!initial && !liveState.follow)) return;
  const flight = liveState.flights.find(item => item.id === liveState.selected);
  const size = fleetMap.getSize();
  if (!flight || !size.x || !size.y) return;
  fleetTouched = true;
  const center = fleetMap.getCenter();
  const spot = [flight.lat, flight.lon + Math.round((center.lng - flight.lon) / 360) * 360];
  if (initial) fleetMap.setView(spot, Math.max(fleetMap.getZoom(), 5));
  else fleetMap.panTo(spot);
}
function setFollow(on) {
  liveState.follow = Boolean(on);
  if (livePanel) livePanel.follow.checked = liveState.follow;
  followFlight();
}

function selectFlight(id) {
  if (id === liveState.selected) return;
  liveState.selected = id;
  liveState.track = null;
  drawLive();
  if (id) followFlight(true);
  liveState.onSelect?.(id);
}

// Atualiza os aviões no lugar (sem fechar o balão aberto) e tira os que saíram da lista.
function drawLive() {
  if (!fleetMap) return;
  const ids = new Set(liveState.flights.map(flight => flight.id));
  for (const [id, markers] of liveMarkers) {
    if (ids.has(id)) continue;
    for (const marker of markers) fleetLayers.live.removeLayer(marker);
    liveMarkers.delete(id);
  }
  for (const flight of liveState.flights) {
    let markers = liveMarkers.get(flight.id);
    if (!markers) {
      markers = offsets.map(() => {
        const marker = L.marker([0, 0], { keyboard: false, zIndexOffset: 3000 }).on("click", () => selectFlight(flight.id));
        // Piloto, rota e altitude ao passar o mouse; no toque, o rótulo do avião e o painel já mostram.
        if (!L.Browser.mobile) marker.bindTooltip("", { className: "efb-tip", direction: "top", offset: [0, -14] });
        return marker.addTo(fleetLayers.live);
      });
      liveMarkers.set(flight.id, markers);
    }
    const picked = flight.id === liveState.selected;
    const tip = liveTip(flight);
    markers.forEach((marker, index) => {
      marker.setLatLng([flight.lat, flight.lon + offsets[index]]);
      marker.setIcon(liveIcon(flight));
      marker.setZIndexOffset(picked ? 4000 : 3000);
      if (marker.getTooltip()) marker.setTooltipContent(element("span", "", tip));
    });
  }
  // Com um voo escolhido, ele fica vermelho e os outros cinza (style.css).
  fleetMapBox.classList.toggle("has-pick", ids.has(liveState.selected));
  drawPath();
  paintLivePanel();
}

// Escala da trilha no canto do mapa: "solo ▬ FL350" (o topo é a maior altitude até agora).
let fleetAltScale = null;
const flightLevel = feet => feet >= 10000 ? "FL" + String(Math.round(feet / 100)).padStart(3, "0")
  : number.format(Math.round(feet / 100) * 100) + " ft";
function paintAltScale(top) {
  if (!fleetMap || (!fleetAltScale && top === null)) return;
  if (!fleetAltScale) {
    fleetAltScale = L.control({ position: "bottomleft" });
    fleetAltScale.onAdd = () => L.DomUtil.create("div", "fleet-alt-scale");
    fleetAltScale.addTo(fleetMap);
  }
  const box = fleetAltScale.getContainer();
  box.hidden = top === null;
  if (top !== null) box.replaceChildren(T("solo", "ground") + " ", element("i"), " " + flightLevel(top));
}

// Voo escolhido: a trilha já voada, colorida pela altitude (vermelho no solo, amarelo na subida e na descida, verde no
// cruzeiro), e o que falta até o destino (tracejado).
function drawPath() {
  if (!fleetMap) return;
  fleetLayers.path.clearLayers();
  const flight = liveState.flights.find(item => item.id === liveState.selected);
  let top = null;
  if (flight) {
    const flown = liveState.track?.length ? liveState.track : [];
    const end = airports[flight.destination];
    const here = [flight.lat, flight.lon];
    const casing = (line, weight) => L.polyline(line, { color: "#05080e", weight, opacity: .55, interactive: false }).addTo(fleetLayers.path);
    if (flown.length > 1) {
      // A posição atual emenda a trilha, com a altitude do voo (ou, sem ela, a do último ponto).
      const last = flown.at(-1);
      const points = [...flown, [here[0], here[1] + Math.round((last[1] - here[1]) / 360) * 360, flight.altitude ?? last[2]]];
      const scale = VortexFleetMap.altitudeRuns(points);
      if (scale.measured) top = scale.top;
      for (const offset of offsets) {
        casing(shifted(points, offset), 7);
        for (const run of scale.runs) {
          L.polyline(shifted(run.points, offset), { color: VortexFleetMap.altitudeColor(run.level), weight: 4, opacity: 1,
            interactive: false, lineCap: "round", lineJoin: "round" }).addTo(fleetLayers.path);
        }
      }
    }
    if (end && flight.state !== "LANDED") {
      const rest = VortexFleetMap.greatCircle(here, [end.lat, end.lon]);
      for (const offset of offsets) {
        casing(shifted(rest, offset), 6);
        L.polyline(shifted(rest, offset), { color: "#e8f4ff", weight: 2, opacity: .8, dashArray: "6 7", interactive: false, lineCap: "round" })
          .addTo(fleetLayers.path);
      }
    }
  }
  paintAltScale(top);
}

// Chamado pela extensão dos admins (completo.js). O site aberto nunca chama.
const fleetLive = {
  // A Admin 2.0.28 em diante informa o ritmo da leitura (20 s; 10 s depois de uma falha); as anteriores liam a cada minuto.
  enable(onSelect, options) {
    liveState.enabled = true;
    liveState.onSelect = typeof onSelect === "function" ? onSelect : null;
    const seconds = value => Number.isInteger(value) && value >= 5 && value <= 600 ? value : 60;
    liveState.every = seconds(options?.every);
    liveState.retry = seconds(options?.retry ?? options?.every);
    mountLivePanel();
    paintLivePanel();
    requestAnimationFrame(() => { try { fleetMap?.invalidateSize(); } catch { /* sem mapa */ } });
    paintFleetStatus();
    paintFleetLegend();
  },
  // options.chains (Admin 2.0.28): as escalas que a Admin guardou ao colocar a carga. O destino mostrado é sempre a próxima
  // parada da escala, nunca o destino final que o PilOps informa num voo com paradas (VortexFleetMap.follow).
  flights(list, at, options) {
    // Também a escala montada neste navegador (Minha escala), pela matrícula do avião.
    const chains = [...(Array.isArray(options?.chains) ? options.chains : []), ...scaleChains()];
    liveState.flights = VortexFleetMap.follow(VortexFleetMap.flights(list, airports), { chains, routes });
    liveState.at = Number.isFinite(Date.parse(at)) ? at : new Date().toISOString();
    liveState.problem = null;
    // Razão de subida e velocidade sobre o solo (30/11, leitura a cada 20 s): cada voo guarda as leituras que mudaram nos
    // últimos 10 min, e a medida é a reta das dos últimos 3 min (VortexFleetMap.trend). Leitura repetida (o PilOps ainda
    // não atualizou o voo) não mexe na medida.
    const read = Date.parse(liveState.at);
    const current = new Set(liveState.flights.map(flight => flight.id));
    for (const flight of liveState.flights) {
      const sample = { altitude: flight.altitude, lat: flight.lat, lon: flight.lon, placed: flight.placed, at: read };
      const list = VortexFleetMap.remember(liveSamples.get(flight.id), sample);
      liveSamples.set(flight.id, list);
      if (list.at(-1) !== sample) continue;
      const measured = VortexFleetMap.trend(list, sample);
      if (measured) liveMotion.set(flight.id, { ...measured, at: read });
      else if (list.length < 2) liveMotion.delete(flight.id);
    }
    for (const id of [...liveSamples.keys()]) if (!current.has(id)) { liveSamples.delete(id); liveMotion.delete(id); }
    if (liveState.selected && !current.has(liveState.selected)) selectFlight(null);
    drawLive();
    followFlight();
    paintFleetStatus();
  },
  track(id, points) {
    if (id !== liveState.selected) return;
    liveState.track = VortexFleetMap.track(points);
    drawPath();
  },
  problem(code, status) {
    liveState.problem = { code: String(code || ""), status: Number.isInteger(status) ? status : null };
    paintFleetStatus();
  },
};

function renderFleetMap() {
  paintFleetStatus();
  paintFleetLegend();
  paintMissionControls();
  drawFleetMap();
}

// ---------- Lista ----------

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function button(label, className, action) {
  const node = element("button", className, label);
  node.type = "button";
  node.addEventListener("click", action);
  return node;
}

const reachText = () => ({
  ok: [T("Dentro do alcance", "Within range"), "ok"],
  limite: [T("No limite do alcance", "At the edge of range"), "warn"],
  fora: [T("Fora do alcance", "Out of range"), "bad"],
  "sem-dados": [T("Alcance não cadastrado", "Range not on file"), "neutral"],
});

function reachTag(plane, miles) {
  const status = reach(plane, miles);
  const performance = performanceOf(plane.model);
  const [label, tone] = reachText()[status];
  return element("span", "tag " + tone, label +
    (performance && status !== "ok" ? T(" · máx. ≈ ", " · max ≈ ") + number.format(performance.range) + " nm" : ""));
}

// Aviso de aeroporto restrito (malha.js). Com avião escolhido, só aparece quando ele passa do limite do aeroporto.
const airportPlace = review => review.name + " (" + review.airport + ")";
function airportLimitText(review) {
  const why = T(review.why[0], review.why[1]);
  if (review.limit === "X") return T(why + ", sem voo civil", why + ", no civil flights");
  if (review.proven) return T(why + "; liberado até código " + review.limit + " pelos voos já feitos", why + "; cleared up to code " + review.limit + " by flights already flown");
  return T("aceita até código " + review.limit + " (" + why + ")", "takes up to code " + review.limit + " (" + why + ")");
}
function airportWarning(route, model) {
  const review = VortexNetwork.airportReview(route, model);
  // Sem avião escolhido, aeroporto já liberado até o código F (o maior) não tem o que avisar.
  if (!review || (model && !review.code) || (!model && review.limit === "F")) return null;
  const warning = element("span", "tag warn airport-review", "⚠ " + airportPlace(review) + ": " + (review.code
    ? T(model + " (código " + review.code + ") não opera aqui; ", model + " (code " + review.code + ") does not operate here; ")
    : "") + airportLimitText(review) + ". ");
  const source = element("a", "", review.source.includes("aisweb") ? "DECEA" : "OurAirports");
  source.href = review.source;
  source.target = "_blank";
  source.rel = "noopener noreferrer";
  warning.append(source);
  return warning;
}

function appendAirportWarning(node, route, model) {
  const warning = airportWarning(route, model);
  if (warning) node.append(warning);
}

const rangeAllows = (plane, miles) => ["ok", "limite"].includes(reach(plane, miles));
const airportAllows = (plane, route) => !VortexNetwork.airportReview(route, plane.model)?.code;

function returnButton(route, plane) {
  return button(T("Planejar ida e volta", "Plan round trip"), "secondary small", () => {
    returnRoute = route;
    const picker = document.querySelector("#return-aircraft");
    picker.replaceChildren(new Option(T("Sem aeronave definida", "Aircraft not chosen"), ""));
    for (const candidate of [...fleet].sort((a, b) => (b.airport === route.origin) - (a.airport === route.origin))) {
      picker.add(new Option(candidate.prefix + " · " + candidate.model + " · " + candidate.airport +
        (unavailable(candidate) ? " · " + statusLabel(candidate.status) : ""), candidate.prefix));
    }
    const local = fleet.find(candidate => candidate.airport === route.origin && !unavailable(candidate) &&
      rangeAllows(candidate, distance(route.origin, route.destination)) && airportAllows(candidate, route));
    picker.value = (plane || local)?.prefix || "";
    renderReturnOptions();
    document.querySelector("#return-dialog").showModal();
  });
}

function renderReturnOptions() {
  if (!returnRoute) return;
  const origin = returnRoute.origin, destination = returnRoute.destination;
  const route = VortexNetwork.direct(routes, origin, destination);
  const panel = document.querySelector("#return-options");
  panel.replaceChildren();
  document.querySelector("#return-title").textContent = T("Ida e volta · ", "Round trip · ") + origin + " → " + destination;
  if (!route) {
    panel.append(element("p", "meta", T("A rota deixou de constar na última coleta.", "The route is missing from the latest sync.")));
    return;
  }
  const plane = fleet.find(candidate => candidate.prefix === document.querySelector("#return-aircraft").value);
  const allowed = (leg, miles) => !plane || rangeAllows(plane, miles) && airportAllows(plane, leg);
  const miles = distance(origin, destination);
  appendAirportWarning(panel, route, plane?.model);
  if (plane && !allowed(route, miles)) {
    panel.append(element("p", "meta", T("A ida fica fora da triagem de alcance ou porte para esta aeronave. Escolha outro modelo.",
      "The outbound leg falls outside the range or airport size screening for this aircraft. Choose another model.")));
    return;
  }
  if (!plane) panel.append(element("p", "meta", T("Selecione uma aeronave para conferir o alcance de cada trecho.",
    "Select an aircraft to check the range of each leg.")));
  else panel.append(element("p", "meta", T("A triagem usa alcance de catálogo e restrições cadastradas. Confira carga, combustível e desempenho de pista no simulador.",
    "Screening uses catalogue range and restrictions on file. Check load, fuel and runway performance in the simulator.")));
  if (plane && (plane.airport !== origin || unavailable(plane))) {
    const detail = plane.airport === origin ? statusLabel(plane.status)
      : T("Posição na última coleta: ", "Position in the last sync: ") + plane.airport +
        (unavailable(plane) ? " · " + statusLabel(plane.status) : "");
    panel.append(element("p", "meta", detail));
  }
  const { reverse, options } = VortexNetwork.returnOptions(route, routes, distance, allowed);
  if (!reverse) panel.append(element("p", "meta", T("Sem volta direta cadastrada.", "No registered direct return.")));
  else if (!options.some(option => option.kind === "direct")) panel.append(element("p", "meta",
    T("A volta direta cadastrada fica fora da triagem para esta aeronave.", "The registered direct return falls outside the screening for this aircraft.")));
  if (!options.length) {
    panel.append(element("p", "meta", T("Nenhuma opção de volta encontrada para esta seleção.",
      "No return option was found for this selection.")));
    return;
  }
  const labels = {
    direct: T("Volta direta cadastrada", "Registered direct return"),
    connection: T("Volta pela malha com conexão", "Return via the network with a connection"),
    ferry: T("Volta por traslado direto · sem carga", "Direct ferry return · no cargo"),
  };
  for (const { kind, legs } of options) {
    const card = element("div", "return-option");
    const total = legs.map(leg => distance(leg.origin, leg.destination));
    const totalMiles = total.every(value => value !== null) ? total.reduce((sum, value) => sum + value, 0) : null;
    card.append(element("strong", "", VortexNetwork.pathLabel(legs)), element("span", "meta", labels[kind] + " · " + nm(totalMiles)));
    for (const leg of legs.slice(1)) appendAirportWarning(card, leg, plane?.model);
    card.append(button(T("Montar no plano", "Build plan"), "secondary small", () => {
      const extend = state.plan.length && currentOrigin() === origin && state.prefix === (plane?.prefix || "");
      Object.assign(state, { origin: extend ? state.origin : origin, prefix: plane?.prefix || "",
        plan: extend ? [...state.plan, ...legs] : [...legs], focus: null, tab: "routes" });
      document.querySelector("#return-dialog").close();
      render();
      planBox.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }));
    panel.append(card);
  }
}

document.querySelector("#return-aircraft").addEventListener("change", renderReturnOptions);

function returnTag(route) {
  if (VortexNetwork.direct(routes, route.destination, route.origin)) {
    return element("span", "tag neutral", T("Volta direta cadastrada", "Direct return registered"));
  }
  if (routes.some(candidate => candidate.origin === route.destination)) {
    return element("span", "tag warn", T("Sem volta direta", "No direct return"));
  }
  return element("span", "tag warn", T("Sem saída cadastrada de ", "No registered departures from ") + route.destination);
}

function routeRow({ route, miles }) {
  const plane = selectedPlane();
  const row = element("li", "route-result");
  const head = element("div", "row-head");
  const focusButton = button(route.origin + " → " + route.destination, "item-heading", () => {
    state.focus = state.focus === route ? null : route;
    render(false);
    frame(listedRoutes());
  });
  focusButton.setAttribute("aria-pressed", String(state.focus === route));
  head.append(focusButton);
  if (currentOrigin()) head.append(button(T("Adicionar ao plano", "Add to plan"), "secondary small", () => addLeg(route)));
  row.append(head);
  row.append(element("span", "route-cities", placeName(route.origin) + " → " + placeName(route.destination)));
  row.append(element("span", "meta", [route.code, nm(miles),
    blockLabel(miles, plane, route.origin, route.destination)].filter(Boolean).join(" · ")));
  const tags = element("div", "tags");
  tags.append(returnTag(route));
  if (plane) {
    tags.append(reachTag(plane, miles));
  }
  row.append(tags);
  if (!plane && currentOrigin()) {
    const able = fleet.filter(item => item.airport === route.origin && !unavailable(item) &&
      ["ok", "limite"].includes(reach(item, miles)));
    row.append(element("span", "meta", able.length
      ? T("Aeronaves aqui que alcançam: ", "Aircraft here that can make it: ") + able.map(item => item.prefix + " (" + item.model + ")").join(", ")
      : T("Nenhuma aeronave disponível aqui alcança este trecho.", "No available aircraft here can fly this leg.")));
  }
  const status = coverage.get(route)?.status;
  if (!plane && status === "comprar") tags.append(element("span", "tag bad", T("Frota sem alcance para este trecho", "Leg beyond fleet range")));
  if (!plane && status === "aeroporto") tags.append(element("span", "tag bad", T("Aeroporto não comporta os aviões com alcance", "Airport can't take the aircraft in range")));
  appendAirportWarning(row, route, plane?.model);
  const actions = element("div", "plan-actions share-action");
  actions.append(...[returnButton(route, plane), simbriefAnchor(route, plane || coverage.get(route)?.here[0] || null),
    button(T("Comparar carga", "Compare load"), "secondary small", () => openLoad(route, plane)),
    button(T("Compartilhar voo", "Share flight"), "secondary small", () => openShare([route], plane))].filter(Boolean));
  row.append(actions);
  return row;
}

function fleetRow(plane) {
  const row = element("li", unavailable(plane) ? "unavailable" : "");
  row.append(button(plane.prefix + " · " + plane.model, "item-heading", () => chooseAircraft(plane.prefix)));
  const performance = performanceOf(plane.model);
  row.append(element("span", "meta", T("Local exibido: ", "Shown at: ") + plane.airport + " · Hangar: " + (plane.base || T("não informado", "not given")) +
    (performance ? T(" · alcance ≈ ", " · range ≈ ") + number.format(performance.range) + " nm" : "")));
  row.append(element("span", "tag " + (unavailable(plane) ? "bad" : /atenção|fora/i.test(plane.status) ? "warn" : "neutral"),
    statusLabel(plane.status)));
  const booked = reservationOf(plane.prefix);
  if (booked) row.append(element("span", "tag warn", reservationText(booked)));
  return row;
}

function listedRoutes() {
  const origin = currentOrigin();
  const plane = selectedPlane();
  const order = { ok: 0, limite: 1, "sem-dados": 2, fora: 3 };
  const listed = routes.filter(route => !origin || route.origin === origin)
    .map(route => ({ route, miles: distance(route.origin, route.destination) }));
  if (!origin) return listed;
  return listed.sort((a, b) => (plane ? order[reach(plane, a.miles)] - order[reach(plane, b.miles)] : 0) ||
    (a.miles ?? Infinity) - (b.miles ?? Infinity));
}

function renderPlan() {
  planBox.replaceChildren();
  planBox.hidden = state.plan.length === 0;
  if (!state.plan.length) return;
  const plane = selectedPlane();
  const legs = state.plan.map(route => ({ route, miles: distance(route.origin, route.destination) }));
  const heading = element("div", "plan-head");
  const title = element("div");
  title.append(element("p", "eyebrow", T("PLANO DE TRECHOS", "LEG PLAN")),
    element("strong", "", [state.plan[0].origin, ...state.plan.map(route => route.destination)].join(" → ")));
  const actions = element("div", "plan-actions");
  actions.append(button(T("Desfazer último", "Undo last"), "secondary small", () => {
    state.plan.pop(); state.focus = null; render();
  }), button(T("Limpar plano", "Clear plan"), "secondary small", () => {
    state.plan = []; state.focus = null; render();
  }));
  actions.append(button(T("Compartilhar plano", "Share plan"), "secondary small", () => openShare([...state.plan], plane)));
  heading.append(title, actions);
  const list = element("ol", "plan-legs");
  for (const { route, miles } of legs) {
    const item = element("li");
    item.append(element("span", "", [route.code === "Traslado" ? T("Traslado", "Ferry") : route.code,
      route.origin + " → " + route.destination, nm(miles),
      blockLabel(miles, plane, route.origin, route.destination)].filter(Boolean).join(" · ")));
    if (plane && reach(plane, miles) !== "ok") item.append(reachTag(plane, miles));
    appendAirportWarning(item, route, plane?.model);
    list.append(item);
  }
  const total = legs.reduce((sum, leg) => sum + (leg.miles ?? 0), 0);
  const times = VortexTimes.summary(legs.map(leg => blockEstimate(leg.miles, plane, leg.route.origin, leg.route.destination)));
  const totalTime = times.minutes !== null ? " · " + clock(times.minutes) + T(" de duração estimada · ", " estimated duration · ") + timeBasis(times) : "";
  planBox.append(heading, list, element("p", "meta", "Total: " + nm(total) + T(" em ", " in ") + legs.length +
    (legs.length > 1 ? T(" trechos", " legs") : T(" trecho", " leg")) +
    (plane ? totalTime : T(" · escolha uma aeronave para checar alcance e tempo", " · pick an aircraft to check range and time"))));
}

function render(moveMap = true) {
  const plane = selectedPlane();
  const origin = currentOrigin();
  const listed = listedRoutes();
  const airportFleet = fleet.filter(item => !origin || item.airport === origin);
  airportSelect.value = state.origin;
  aircraftSelect.value = state.prefix;
  document.querySelector("#selection").textContent = [plane?.prefix,
    origin && (plane || state.plan.length ? T("a partir de ", "from ") + origin : origin)].filter(Boolean).join(" ") || T("Toda a rede", "Whole network");
  let detail = origin ? airportName(origin) : T("Selecione uma origem para filtrar as partidas.", "Choose an origin to filter departures.");
  if (plane) {
    const performance = performanceOf(plane.model);
    detail = plane.model + T(" · Posição no PilOps: ", " · Position on PilOps: ") + plane.airport + " · Hangar: " + (plane.base || T("não informado", "not given")) +
      " · " + statusLabel(plane.status) + (performance
        ? T(" · Alcance ≈ ", " · Range ≈ ") + number.format(performance.range) + T(" nm, cruzeiro ≈ ", " nm, cruise ≈ ") + performance.speed + " kts"
        : T(" · Alcance não cadastrado para este modelo", " · No range on file for this model")) + ".";
    if (unavailable(plane)) detail += T(" Indisponível na última coleta.", " Unavailable at the last sync.");
    if (origin && origin !== plane.airport) detail += T(" Planejando a partir de " + origin + ", não da posição atual.",
      " Planning from " + origin + ", not from its current position.");
  }
  document.querySelector("#selection-detail").textContent = detail;
  document.querySelector("#route-count").textContent = listed.length;
  document.querySelector("#fleet-count").textContent = airportFleet.length;
  routeTab.setAttribute("aria-pressed", String(state.tab === "routes"));
  fleetTab.setAttribute("aria-pressed", String(state.tab === "fleet"));
  const rows = state.tab === "routes" ? listed.map(routeRow) : airportFleet.map(fleetRow);
  results.replaceChildren(...rows);
  if (rows.length === 0) {
    results.append(element("li", "", state.tab === "routes"
      ? T("Nenhuma rota cadastrada com partida de " + origin + ".", "No registered route departs from " + origin + ".")
      : T("Nenhuma aeronave da Vortex está em " + origin + " neste levantamento.", "No Vortex aircraft is at " + origin + " in this sync.")));
  }
  renderPlan();
  const opened = paintWorldToggle();
  drawMap(listed);
  if (moveMap || opened) frame(listed);
  renderSuggestions();
}

// Celular (pente fino de 29/11, item 17): a rede inteira já aparece no mapa da frota, no topo. O mapa mundial fica
// recolhido até a pessoa escolher uma origem, um avião, uma rota ("Ver no mapa") ou tocar em "Mostrar mapa".
const narrowScreen = window.matchMedia?.("(max-width: 760px)");
let worldOpen = false, worldWasClosed = false;
function paintWorldToggle() {
  const card = worldMapCard();
  const toggle = document.querySelector("#map-toggle");
  if (!card || !toggle) return false;
  const chosen = Boolean(state.origin || state.prefix || state.plan.length || state.focus);
  const compact = Boolean(narrowScreen?.matches) && !chosen;
  const closed = compact && !worldOpen;
  card.classList.toggle("map-closed", closed);
  toggle.hidden = !compact;
  toggle.textContent = closed ? T("Mostrar mapa", "Show map") : T("Esconder mapa", "Hide map");
  toggle.setAttribute("aria-expanded", String(!closed));
  const opened = worldWasClosed && !closed;
  worldWasClosed = closed;
  // O mapa estava sem tamanho enquanto recolhido: o Leaflet precisa medir de novo antes de enquadrar.
  if (opened) map?.invalidateSize();
  return opened;
}
document.querySelector("#map-toggle")?.addEventListener("click", () => { worldOpen = !worldOpen; render(false); });
narrowScreen?.addEventListener?.("change", () => render(false));

// ---------- Ações ----------

function chooseAirport(code) {
  Object.assign(state, { origin: code, plan: [], focus: null, tab: "routes" });
  render();
}

function chooseAircraft(prefix) {
  const plane = fleet.find(item => item.prefix === prefix);
  Object.assign(state, { prefix: plane ? prefix : "", origin: plane?.airport || state.origin,
    plan: [], focus: null, tab: "routes" });
  render();
}

function addLeg(route) {
  state.plan.push(route);
  state.focus = null;
  state.tab = "routes";
  render();
}

function reset() {
  Object.assign(state, { origin: "", prefix: "", plan: [], tab: "routes", focus: null });
  render(false);
  worldView();
}

airportSelect.addEventListener("change", () => {
  if (airportSelect.value || state.prefix) chooseAirport(airportSelect.value);
  else reset();
});
aircraftSelect.addEventListener("change", () => {
  if (aircraftSelect.value) chooseAircraft(aircraftSelect.value);
  else { state.prefix = ""; state.plan = []; render(); }
});
routeTab.addEventListener("click", () => { state.tab = "routes"; render(false); });
fleetTab.addEventListener("click", () => { state.tab = "fleet"; render(false); });
document.querySelector("#world").addEventListener("click", worldView);
document.querySelector("#reset").addEventListener("click", reset);

// Menu de seções fixo no topo, numa linha (pente fino de 29/11, item 19): marca a seção que está na tela e rola o
// menu de lado para o item dela aparecer.
(() => {
  const nav = document.querySelector(".section-nav");
  if (!nav || typeof IntersectionObserver !== "function") return;
  const links = [...nav.querySelectorAll("a[href^='#']:not(.nav-top)")];
  const targets = links.map(link => document.querySelector(link.getAttribute("href"))).filter(Boolean);
  const visible = new Map();
  const mark = () => {
    const current = targets.filter(target => visible.get(target) && !target.closest("[hidden]"))
      .sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top)[0];
    for (const link of links) {
      const on = Boolean(current) && link.getAttribute("href") === "#" + current.id;
      if (on) link.setAttribute("aria-current", "location"); else link.removeAttribute("aria-current");
      if (on && (link.offsetLeft < nav.scrollLeft || link.offsetLeft + link.offsetWidth > nav.scrollLeft + nav.clientWidth)) {
        nav.scrollTo({ left: Math.max(0, link.offsetLeft - 24), behavior: "smooth" });
      }
    }
  };
  const watcher = new IntersectionObserver(entries => {
    for (const entry of entries) visible.set(entry.target, entry.isIntersecting);
    mark();
  }, { rootMargin: "-56px 0px -55% 0px" });
  for (const target of targets) watcher.observe(target);
})();

// ---------- Aeronaves fora da rede ----------

// Rede = aeroportos de onde parte pelo menos uma rota cadastrada. Fora dela a aeronave não consegue
// voar nenhuma rota VTX sem antes fazer um traslado.
const networkAirports = () => new Set(routes.map(route => route.origin));
const isRegistered = (origin, destination) => routes.some(route => route.origin === origin && route.destination === destination);
const canFly = (plane, origin, destination) =>
  rangeAllows(plane, distance(origin, destination)) && airportAllows(plane, { origin, destination });

// Aeroportos da rede ao alcance, primeiro os que têm rota sem aeronave capaz livre na origem.
function repositionOptions(plane) {
  return [...networkAirports()].filter(code => airports[code] && code !== plane.airport).map(code => {
    const miles = distance(plane.airport, code);
    const flyable = routes.filter(route => route.origin === code && canFly(plane, route.origin, route.destination));
    const needed = flyable.filter(route => !coverage.get(route)?.here.length);
    return { code, miles, flyable, needed, minutes: blockMinutes(miles, plane, plane.airport, code) };
  }).filter(option => canFly(plane, plane.airport, option.code) && option.flyable.length)
    .sort((a, b) => (b.needed.length > 0) - (a.needed.length > 0) || a.miles - b.miles)
    .map(option => ({ ...option, hangar: option.code === plane.base }))
    .filter((option, index, all) => index < 3 || option.hangar); // as 3 melhores + o hangar da aeronave, se estiver na rede
}

function planFerry(plane, code) {
  Object.assign(state, { prefix: plane.prefix, origin: plane.airport, focus: null, tab: "routes",
    plan: [VortexNetwork.ferried(plane.airport, code)] });
  render();
  worldMapCard().scrollIntoView({ behavior: "smooth", block: "start" });
}

function pilotBadge(name, kind) {
  const warning = kind === "outside", approved = kind === "return";
  const badge = element("strong", warning ? "pilot-alert" : approved ? "pilot-approved" : "",
    (warning ? "⚠ " : approved ? "✓ " : "") + "@" + name);
  badge.classList.add("pilot-badge-link");
  badge.tabIndex = 0;
  badge.setAttribute("role", "button");
  const open = event => { event.stopPropagation(); openPilot(name); };
  badge.addEventListener("click", open);
  badge.addEventListener("keydown", event => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); open(event); } });
  badge.title = warning ? T("Voo deixou a aeronave fora da malha", "Flight left the aircraft outside the network")
    : approved ? T("Retorno à malha: aeronave trazida de volta para um aeroporto com rotas da Vortex",
      "Network return: aircraft brought back to an airport with Vortex routes")
    : T("Piloto identificado no voo registrado", "Pilot identified in the recorded flight");
  return badge;
}

function renderAlerts() {
  renderMaintenance();
  const list = document.querySelector("#alerts");
  if (!list) return;
  const network = networkAirports();
  const outside = VortexMovements.outsideAircraft(fleet, flightLog, network);
  const warnings = outside.map(({ arrival }) => arrival)
    .filter(flight => flight && VortexMovements.classify(flight, routes) === "outside")
    .map(flight => ({ flight, kind: "outside" }));
  const movements = flightLog.map(flight => ({ flight, kind: VortexMovements.classify(flight, routes) }))
    .filter(item => item.kind === "return" || item.kind === "reposition")
    .concat(warnings).sort((a, b) => b.flight.date.localeCompare(a.flight.date));

  const alert = document.querySelector("#fleet-alert");
  alert.replaceChildren();
  alert.hidden = !outside.length;
  if (!alert.hidden) {
    alert.append(button("⚠ " + [outside.length && outside.length + (outside.length > 1 ? T(" aeronaves fora da rede", " aircraft outside the network")
      : T(" aeronave fora da rede", " aircraft outside the network")),
      warnings.length && warnings.length + (warnings.length > 1 ? T(" voos deixaram aeronaves fora da rede", " flights left aircraft outside the network")
        : T(" voo deixou aeronave fora da rede", " flight left an aircraft outside the network"))]
      .filter(Boolean).join(" · ") + T(" — ver avisos", " — see alerts"), "alert-link",
      () => document.querySelector("#alerts-card").scrollIntoView({ behavior: "smooth", block: "start" })));
  }

  document.querySelector("#alerts-summary").textContent = (outside.length
    ? T(outside.length + (outside.length > 1 ? " aeronaves estão em aeroportos" : " aeronave está em aeroporto") +
      " sem nenhuma rota cadastrada de partida. Abaixo, quem levou cada uma até lá (quando o voo foi lido) e para onde reposicionar.",
      outside.length + (outside.length > 1 ? " aircraft are at airports" : " aircraft is at an airport") +
      " with no registered departing route. Below: who flew each one there (when the flight was read) and where to reposition it.")
    : T("Todas as aeronaves estão em aeroportos com rotas cadastradas de partida.", "All aircraft are at airports with registered departing routes.")) +
      T(" Retornos de aeroportos fora da malha recebem selo verde de aprovação; traslados entre aeroportos da malha são neutros. A classificação usa a malha atual e não presume intenção ou autorização do piloto.",
        " Returns from airports outside the network receive a green approval badge; ferries between network airports are neutral. Classification uses the current network and does not assume the pilot’s intent or authorization.");

  const rows = [];
  for (const { plane, arrival } of outside) {
    const row = element("li");
    const head = element("div", "row-head");
    head.append(button(plane.prefix + " · " + plane.model, "item-heading", () => chooseAircraft(plane.prefix)));
    head.append(element("span", "tag bad", T("Fora da rede em ", "Outside the network at ") + plane.airport));
    row.append(head);
    const place = airports[plane.airport];
    row.append(element("span", "meta", (place ? place.name + " · " + countryName(place.country) : plane.airport) +
      (hubs.has(plane.airport) ? T(" · hub sem rotas de partida", " · hub with no departing routes") : "") + " · " + statusLabel(plane.status) +
      (plane.base ? T(" · hangar em ", " · hangar at ") + plane.base : "")));
    const who = element("span", "meta who");
    if (arrival) {
      who.append(T("Levada até " + plane.airport + " por ", "Flown to " + plane.airport + " by "),
        pilotBadge(arrival.pilot, VortexMovements.classify(arrival, routes)),
        T(" em ", " on ") + dayText(arrival.date) + T(" (voo ", " (flight ") + arrival.origin + " → " +
        arrival.destination + (isRegistered(arrival.origin, arrival.destination) ? ")." : T(", fora das rotas cadastradas).", ", off the registered routes).")));
    } else {
      who.textContent = T("O histórico disponível do PilOps não confirma quem levou a aeronave até " + plane.airport + ".",
        "The available PilOps history does not confirm who flew the aircraft to " + plane.airport + ".");
    }
    row.append(who);
    const options = repositionOptions(plane);
    const box = element("div", "ferries");
    if (!options.length) {
      box.append(element("span", "meta", T("Nenhum aeroporto da rede ao alcance desta aeronave sem escala.",
        "No network airport is within this aircraft's range without a stop.")));
    }
    for (const option of options) {
      const line = element("div", "ferry");
      line.append(element("span", "", T("Traslado para ", "Ferry to ") + placeLabel(option.code) + " · " +
        nm(option.miles) + (option.minutes ? " · " + blockLabel(option.miles, plane, plane.airport, option.code) : "") + " · " +
        (option.needed.length ? option.needed.length + (option.needed.length > 1 ? T(" rotas sem aeronave livre ali", " routes with no free aircraft there")
          : T(" rota sem aeronave livre ali", " route with no free aircraft there"))
          : option.flyable.length + (option.flyable.length > 1 ? T(" rotas de partida", " departing routes") : T(" rota de partida", " departing route")))));
      if (option.needed.length) line.append(element("span", "tag ok", T("Necessária", "Needed")));
      if (option.hangar) line.append(element("span", "tag neutral", T("Hangar da aeronave", "Aircraft's hangar")));
      appendAirportWarning(line, { origin: plane.airport, destination: option.code }, plane.model);
      line.append(button(T("Planejar traslado", "Plan ferry"), "secondary small", () => planFerry(plane, option.code)));
      box.append(line);
    }
    row.append(box);
    rows.push(row);
  }
  for (const [kind, label, english] of [
    ["outside", "Voos associados aos avisos ativos", "Flights associated with active alerts"],
    ["return", "✓ Retornos à malha · aprovação", "✓ Network returns · approval"],
    ["reposition", "Traslados entre aeroportos da malha · sem advertência", "Ferries between network airports · no warning"],
  ]) {
    const group = movements.filter(item => item.kind === kind);
    if (!group.length) continue;
    rows.push(element("li", "group", T(label, english)));
    for (const { flight } of group) {
      const row = element("li");
      const head = element("div", "row-head");
      head.append(element("strong", "", flight.origin + " → " + flight.destination));
      if (kind === "outside") head.append(element("span", "tag bad", T("Deixou a aeronave fora da rede", "Left the aircraft outside the network")));
      else if (kind === "return") head.append(element("span", "tag ok", T("✓ Retorno à malha", "✓ Network return")));
      else head.append(element("span", "tag neutral", T("Reposicionamento na malha", "Network repositioning")));
      const details = element("span", "meta");
      details.append(dayText(flight.date) + " · ", pilotBadge(flight.pilot, kind), " · " + flight.prefix + " (" + flight.model + ") · " + nm(flight.nm));
      row.append(head, details);
      rows.push(row);
    }
  }
  if (!rows.length) rows.push(element("li", "meta", T("Nenhum aviso no momento.", "No alerts right now.")));
  list.replaceChildren(...rows);
}

// ---------- Sugestões de rotas ----------

const continentNames = {
  pt: { SA: "Sul-americana", NA: "Norte-americana", EU: "Europeia", AS: "Asiática", AF: "Africana", OC: "Oceânica", AN: "Antártica" },
  en: { SA: "South American", NA: "North American", EU: "European", AS: "Asian", AF: "African", OC: "Oceanian", AN: "Antarctic" },
};
const regionNames = {};
function countryName(code) {
  try {
    regionNames[lang] ||= new Intl.DisplayNames([locale()], { type: "region" });
    return regionNames[lang].of(code);
  } catch { return code; }
}

// nacional: um só país · continental: um só continente · intercontinental: mais de um continente.
function scopeOf(codes) {
  const places = codes.map(code => airports[code]);
  if (places.some(place => !place?.country)) return { kind: "indefinida", label: T("Sem classificação", "Unclassified") };
  const countries = new Set(places.map(place => place.country));
  const continents = new Set(places.map(place => place.continent));
  if (countries.size === 1) return { kind: "nacional", label: T("Nacional · ", "Domestic · ") + countryName([...countries][0]) };
  if (places.some(place => !place.continent)) return { kind: "indefinida", label: T("Sem classificação", "Unclassified") };
  if (continents.size === 1) return { kind: "continental", label: continentNames[lang][[...continents][0]] || "Continental" };
  return { kind: "intercontinental", label: "Intercontinental" };
}

// Para aeroportos isolados, do ponto de vista de uma companhia brasileira:
// nacional = Brasil · continental = resto da América do Sul · intercontinental = fora dela.
const airportScope = code => airports[code]?.country === "BR" ? "nacional"
  : airports[code]?.continent === "SA" ? "continental" : "intercontinental";

const flownPairs = () => {
  const counts = new Map();
  for (const flight of flightLog) {
    const key = flight.origin + "-" + flight.destination;
    counts.set(key, (counts.get(key) || 0) + 1);
  }
  return counts;
};

// Ciclos simples (sem repetir aeroporto) de 2 a 6 trechos usando só rotas cadastradas.
function findCircuits(maxLegs = 6, maxCircuits = 300) {
  const byOrigin = new Map();
  for (const route of routes) {
    if (!byOrigin.has(route.origin)) byOrigin.set(route.origin, []);
    byOrigin.get(route.origin).push(route);
  }
  const found = new Map();
  const walk = (start, legs) => {
    if (found.size >= maxCircuits) return;
    const here = legs.length ? legs.at(-1).destination : start;
    const visited = new Set([start, ...legs.map(leg => leg.destination)]);
    for (const route of byOrigin.get(here) || []) {
      if (route.destination === start && legs.length >= 1) {
        const cycle = [...legs, route];
        // Mesma sequência de aeroportos, girada, é o mesmo circuito.
        const stops = cycle.map(leg => leg.origin);
        const turn = stops.indexOf([...stops].sort()[0]);
        const key = [...stops.slice(turn), ...stops.slice(0, turn)].join("-");
        if (!found.has(key)) found.set(key, cycle);
      } else if (!visited.has(route.destination) && legs.length + 1 < maxLegs) {
        walk(start, [...legs, route]);
      }
    }
  };
  for (const start of byOrigin.keys()) walk(start, []);
  return [...found.values()].map(legs => {
    const miles = legs.map(leg => distance(leg.origin, leg.destination));
    return { legs, miles, total: miles.reduce((sum, value) => sum + (value ?? 0), 0),
      longest: Math.max(...miles.map(value => value ?? Infinity)), scope: scopeOf(legs.map(leg => leg.origin)) };
  });
}

// Gira o circuito para começar num aeroporto escolhido, num hub com aeronave pronta, ou num hub.
function circuitFrom(circuit, start) {
  const stops = circuit.legs.map(leg => leg.origin);
  const capable = fleet.filter(plane => !unavailable(plane) && ["ok", "limite"].includes(reach(plane, circuit.longest)));
  const pick = start && stops.includes(start) ? start
    : stops.find(code => hubs.has(code) && capable.some(plane => plane.airport === code)) ||
      stops.find(code => capable.some(plane => plane.airport === code)) ||
      stops.find(code => hubs.has(code)) || stops[0];
  const turn = stops.indexOf(pick);
  const legs = [...circuit.legs.slice(turn), ...circuit.legs.slice(0, turn)];
  const miles = [...circuit.miles.slice(turn), ...circuit.miles.slice(0, turn)];
  const ready = capable.filter(plane => plane.airport === pick);
  const anyCapable = fleet.filter(plane => ["ok", "limite"].includes(reach(plane, circuit.longest)));
  return { ...circuit, legs, miles, start: pick, capable, ready, anyCapable };
}

function scopeMatches(scope) {
  return ideas.scope === "todas" || scope.kind === ideas.scope;
}

function suggestionChip(kind, label, count) {
  const chip = button(label + " (" + count + ")", "chip", () => { ideas.scope = kind; ideas.limit = 12; renderSuggestions(); });
  chip.setAttribute("aria-pressed", String(ideas.scope === kind));
  return chip;
}

function circuitRow(circuit, pairs) {
  const row = element("li");
  const head = element("div", "row-head");
  head.append(element("strong", "circuit", [circuit.start, ...circuit.legs.map(leg => leg.destination)].join(" → ")));
  const plane = circuit.ready[0] || circuit.capable[0] || null;
  head.append(button(T("Montar no plano", "Build plan"), "secondary small", () => {
    Object.assign(state, { origin: circuit.start, prefix: plane?.prefix || "", plan: [...circuit.legs], focus: null, tab: "routes" });
    render();
    worldMapCard().scrollIntoView({ behavior: "smooth", block: "start" });
  }));
  row.append(head);
  const times = VortexTimes.summary(plane ? circuit.legs.map((leg, i) => blockEstimate(circuit.miles[i], plane, leg.origin, leg.destination)) : []);
  const total = times.minutes !== null
    ? clock(times.minutes) + T(" de duração estimada com ", " estimated duration with ") + plane.model + " · " + timeBasis(times) : "";
  row.append(element("span", "meta", [circuit.legs.length + T(" trechos", " legs"), nm(circuit.total),
    T("maior trecho ", "longest leg ") + nm(circuit.longest), total].filter(Boolean).join(" · ")));
  const never = circuit.legs.filter(leg => !pairs.has(leg.origin + "-" + leg.destination)).length;
  const tags = element("div", "tags");
  tags.append(element("span", "tag neutral", circuit.scope.label));
  if (circuit.ready.length) {
    tags.append(element("span", "tag ok", T("Pronta em ", "Ready at ") + circuit.start + ": " + circuit.ready.map(p => p.prefix).join(", ")));
  } else if (circuit.capable.length) {
    tags.append(element("span", "tag warn", T("Aeronave capaz em outro aeroporto: ", "Capable aircraft at another airport: ") +
      circuit.capable.slice(0, 3).map(p => p.prefix + T(" em ", " at ") + p.airport).join(", ")));
  } else if (circuit.anyCapable.length) {
    tags.append(element("span", "tag warn", T("Só com aeronave indisponível agora", "Only with an aircraft that is unavailable now")));
  } else {
    tags.append(element("span", "tag bad", T("A frota não alcança o maior trecho", "The fleet cannot fly the longest leg")));
  }
  if (never) tags.append(element("span", "tag warn", never === circuit.legs.length ? T("Nenhum trecho voado ainda", "No leg flown yet")
    : never + (never > 1 ? T(" trechos nunca voados", " legs never flown") : T(" trecho nunca voado", " leg never flown"))));
  row.append(tags);
  const restrictedLeg = circuit.legs.find(leg => VortexNetwork.airportReview(leg));
  if (restrictedLeg) appendAirportWarning(row, restrictedLeg, plane?.model);
  return row;
}

function renderSuggestions() {
  const list = document.querySelector("#ideas");
  if (!list || !routes.length) return;
  const pairs = flownPairs();
  const start = state.origin || null;
  const routeScopes = routes.map(route => ({ route, scope: scopeOf([route.origin, route.destination]) }));
  const visibleCircuits = circuits.filter(circuit => !start || circuit.legs.some(leg => leg.origin === start))
    .map(circuit => circuitFrom(circuit, start));

  // Filtros por tipo, com contagem do que a aba atual mostra.
  const scopeSource = ideas.view === "circuitos" ? visibleCircuits.map(c => c.scope)
    : ideas.view === "pilotos" ? routeScopes.filter(item => !pairs.has(item.route.origin + "-" + item.route.destination)).map(item => item.scope)
      : airportCodes.filter(code => airports[code]).map(code => ({ kind: airportScope(code) }));
  const count = kind => scopeSource.filter(scope => kind === "todas" || scope.kind === kind).length;
  document.querySelector("#idea-scopes").replaceChildren(
    suggestionChip("todas", T("Todas", "All"), count("todas")), suggestionChip("nacional", T("Nacionais", "Domestic"), count("nacional")),
    suggestionChip("continental", T("Continentais", "Continental"), count("continental")),
    suggestionChip("intercontinental", T("Intercontinentais", "Intercontinental"), count("intercontinental")));
  for (const tabButton of document.querySelectorAll("#idea-tabs button")) {
    tabButton.setAttribute("aria-pressed", String(tabButton.dataset.view === ideas.view));
  }

  const summary = document.querySelector("#ideas-summary");
  const rows = [];
  if (ideas.view === "circuitos") {
    const order = circuit => circuit.ready.length ? 0 : circuit.capable.length ? 1 : circuit.anyCapable.length ? 2 : 3;
    const shown = visibleCircuits.filter(circuit => scopeMatches(circuit.scope))
      .sort((a, b) => order(a) - order(b) || b.legs.length - a.legs.length || a.total - b.total);
    summary.textContent = T((start ? "Circuitos que começam e terminam em " + start + ". " : "Escolha um aeroporto de partida no filtro acima para ver só os circuitos que saem e voltam a ele. ") +
      shown.length + (shown.length === 1 ? " circuito fechado" : " circuitos fechados") + " com rotas já cadastradas na Vortex.",
      (start ? "Circuits that start and end at " + start + ". " : "Pick a departure airport in the filter above to see only the circuits that leave from and return to it. ") +
      shown.length + (shown.length === 1 ? " closed circuit" : " closed circuits") + " made of routes already registered at Vortex.");
    rows.push(...shown.slice(0, ideas.limit).map(circuit => circuitRow(circuit, pairs)));
    if (shown.length > ideas.limit) {
      const more = element("li", "more");
      more.append(button(T("Mostrar mais ", "Show ") + Math.min(12, shown.length - ideas.limit) + T(" de ", " more of ") + (shown.length - ideas.limit),
        "secondary small", () => { ideas.limit += 12; renderSuggestions(); }));
      rows.push(more);
    }
  } else if (ideas.view === "pilotos") {
    const order = { pronta: 0, reposicionar: 1, indisponivel: 2, comprar: 3, aeroporto: 4 };
    const waiting = routeScopes.filter(item => !pairs.has(item.route.origin + "-" + item.route.destination) && scopeMatches(item.scope))
      .map(item => ({ ...item, cover: coverage.get(item.route) }))
      .sort((a, b) => order[a.cover.status] - order[b.cover.status] || (b.cover.miles ?? 0) - (a.cover.miles ?? 0));
    summary.textContent = T("Rotas cadastradas sem nenhum voo registrado " + (flightsSince ? "desde " + dayText(flightsSince) : "nas coletas") +
      ". As de aeronave pronta na origem só esperam um piloto.",
      "Registered routes with no flight recorded " + (flightsSince ? "since " + dayText(flightsSince) : "in the syncs") +
      ". Those with an aircraft ready at the origin are just waiting for a pilot.");
    rows.push(...waiting.map(item => {
      const row = element("li");
      const head = element("div", "row-head");
      head.append(button(item.route.origin + " → " + item.route.destination, "item-heading", () => {
        Object.assign(state, { origin: item.route.origin, plan: [], focus: item.route, tab: "routes" });
        render(false);
        frame(listedRoutes());
        worldMapCard().scrollIntoView({ behavior: "smooth", block: "start" });
      }));
      const [coverLabel, coverTone] = coverageText()[item.cover.status];
      head.append(element("span", "tag " + coverTone, coverLabel));
      row.append(head, element("span", "meta", item.route.code + " · " + nm(item.cover.miles) + " · " + item.scope.label +
        (item.cover.here.length ? T(" · livre na origem: ", " · free at the origin: ") + item.cover.here.map(p => p.prefix).join(", ") : "")));
      return row;
    }));
    if (!waiting.length) rows.push(element("li", "meta", T("Todas as rotas deste tipo já têm voo registrado.", "Every route of this type already has a recorded flight.")));
  } else {
    // Movimentos = pousos + decolagens nos voos lidos.
    const moves = new Map(airportCodes.map(code => [code, 0]));
    for (const flight of flightLog) {
      for (const code of [flight.origin, flight.destination]) moves.set(code, (moves.get(code) || 0) + 1);
    }
    const items = [...moves].map(([code, total]) => ({ code, total, scope: scopeOf([code]),
      planes: fleet.filter(plane => plane.airport === code).length,
      departures: routes.filter(route => route.origin === code).length }))
      .filter(item => airports[item.code]);
    const filtered = items.filter(item => ideas.scope === "todas" || airportScope(item.code) === ideas.scope);
    const most = [...filtered].filter(item => item.total).sort((a, b) => b.total - a.total).slice(0, 6);
    const least = [...filtered].sort((a, b) => a.total - b.total || b.departures - a.departures).slice(0, 8);
    summary.textContent = T("Pousos e decolagens nos " + flightLog.length + " voos lidos" +
      (flightsSince ? " desde " + dayText(flightsSince) : "") + ". Aeroportos pouco voados são boas oportunidades de voo." +
      (ideas.scope === "nacional" ? " Filtro: aeroportos no Brasil." : ideas.scope === "continental" ? " Filtro: resto da América do Sul." :
        ideas.scope === "intercontinental" ? " Filtro: fora da América do Sul." : ""),
      "Landings and take-offs in the " + flightLog.length + " flights read" +
      (flightsSince ? " since " + dayText(flightsSince) : "") + ". Rarely flown airports are good flight opportunities." +
      (ideas.scope === "nacional" ? " Filter: airports in Brazil." : ideas.scope === "continental" ? " Filter: rest of South America." :
        ideas.scope === "intercontinental" ? " Filter: outside South America." : ""));
    const airportRow = item => {
      const row = element("li");
      const head = element("div", "row-head");
      head.append(button(item.code + " · " + placeName(item.code), "item-heading", () => chooseAirport(item.code)));
      head.append(element("span", "tag " + (item.total ? "neutral" : "warn"), item.total
        ? item.total + (item.total > 1 ? T(" movimentos", " movements") : T(" movimento", " movement")) : T("Nunca voado", "Never flown")));
      row.append(head, element("span", "meta", airportName(item.code) + " · " + countryName(airports[item.code].country) + " · " +
        item.departures + (item.departures === 1 ? T(" rota de partida", " departing route") : T(" rotas de partida", " departing routes")) + " · " +
        item.planes + (item.planes === 1 ? T(" aeronave aqui", " aircraft here") : T(" aeronaves aqui", " aircraft here"))));
      return row;
    };
    rows.push(element("li", "group", T("Mais voados", "Most flown")),
      ...(most.length ? most.map(airportRow) : [element("li", "meta", T("Nenhum voo lido ainda.", "No flights read yet."))]),
      element("li", "group", T("Menos voados", "Least flown")), ...least.map(airportRow));
  }
  list.replaceChildren(...rows);
}

for (const tabButton of document.querySelectorAll("#idea-tabs button")) {
  tabButton.addEventListener("click", () => { ideas.view = tabButton.dataset.view; ideas.limit = 12; renderSuggestions(); });
}

// ---------- Frota × rotas ----------

// comprar: nenhum modelo da frota tem alcance · indisponivel: só aeronaves em uso/manutenção alcançam ·
// reposicionar: há aeronave capaz livre, mas não na origem · pronta: há aeronave capaz livre na origem.
// Quarta revisão do Codex: capaz = alcance E aeroportos liberados para o modelo (a mesma regra do canFly); avião
// reservado não conta como livre.
// aeroporto (pente fino de 29/11): nenhum avião que caiba nos aeroportos da rota alcança a distância; comprar não
// resolve, é preciso trocar a rota.
function routeCoverage(route) {
  const miles = distance(route.origin, route.destination);
  const inRange = fleet.filter(plane => rangeAllows(plane, miles));
  const capable = inRange.filter(plane => airportAllows(plane, route));
  const blocked = inRange.filter(plane => !airportAllows(plane, route));
  const free = capable.filter(plane => !unavailable(plane) && !reservationOf(plane.prefix));
  const here = free.filter(plane => plane.airport === route.origin);
  // Modelos do PilOps que alcançam a rota e cabem nos aeroportos dela, ordenados pelo alcance e pelo nome.
  const reaching = miles === null ? [] : aircraftCatalog.filter(item => item.range >= miles);
  const options = reaching.filter(item => !VortexNetwork.airportReview(route, item.name)?.code)
    .sort((a, b) => a.range - b.range || a.name.localeCompare(b.name));
  const status = capable.length ? (!free.length ? "indisponivel" : !here.length ? "reposicionar" : "pronta")
    : reaching.length && !options.length ? "aeroporto" : "comprar";
  return { route, miles, capable, blocked, free, here, status, options };
}

// Aeroportos restritos de uma rota, para explicar o status "aeroporto".
const restrictedEnds = route => [route.origin, route.destination].map(VortexNetwork.airportRule).filter(Boolean);

const coverageText = () => ({
  aeroporto: [T("Aeroporto não comporta", "Airport can't take it"), "bad"],
  comprar: [T("Precisa comprar", "Needs a purchase"), "bad"],
  indisponivel: [T("Só com aeronave indisponível", "Only with an unavailable aircraft"), "warn"],
  reposicionar: [T("Reposicionar aeronave", "Reposition an aircraft"), "warn"],
  pronta: [T("Frota livre na origem e com alcance", "Available aircraft at origin within range"), "ok"],
});

function renderCoverage() {
  const order = { aeroporto: 0, comprar: 1, indisponivel: 2, reposicionar: 3, pronta: 4 };
  const items = [...coverage.values()].sort((a, b) => order[a.status] - order[b.status] || (b.miles ?? 0) - (a.miles ?? 0));
  const counts = items.reduce((acc, item) => (acc[item.status] = (acc[item.status] || 0) + 1, acc), {});
  document.querySelector("#coverage-summary").textContent = [
    counts.aeroporto && counts.aeroporto + (counts.aeroporto > 1 ? T(" rotas não cabem no aeroporto: precisam ser trocadas", " routes do not fit the airport: they need to be replaced")
      : T(" rota não cabe no aeroporto: precisa ser trocada", " route does not fit the airport: it needs to be replaced")),
    counts.comprar && counts.comprar + (counts.comprar > 1 ? T(" rotas precisam de aeronave que a frota não tem", " routes need an aircraft the fleet does not have")
      : T(" rota precisa de aeronave que a frota não tem", " route needs an aircraft the fleet does not have")),
    counts.indisponivel && counts.indisponivel + T(" só com aeronave em uso ou manutenção", " only with an aircraft in use or in maintenance"),
    counts.reposicionar && counts.reposicionar + T(" com aeronave capaz em outro aeroporto", " with a capable aircraft at another airport"),
    counts.pronta && counts.pronta + T(" com aeronave livre na origem e com alcance", " with an available aircraft at origin within range"),
  ].filter(Boolean).join(" · ") + ".";
  const list = document.querySelector("#coverage");
  list.replaceChildren(...items.map(item => {
    const row = element("li");
    const head = element("div", "row-head");
    head.append(button(item.route.origin + " → " + item.route.destination, "item-heading", () => {
      Object.assign(state, { origin: item.route.origin, plan: [], focus: item.route, tab: "routes" });
      render(false);
      frame(listedRoutes());
      worldMapCard().scrollIntoView({ behavior: "smooth", block: "start" });
    }));
    const [coverLabel, coverTone] = coverageText()[item.status];
    head.append(element("span", "tag " + coverTone, coverLabel));
    row.append(head, element("span", "meta", item.route.code + " · " + nm(item.miles)));
    const models = list => [...new Set(list.map(plane => plane.model))].join(", ");
    let detail;
    if (item.status === "aeroporto") {
      const ends = restrictedEnds(item.route);
      detail = T("Os aviões que fazem " + nm(item.miles) + " não cabem nos aeroportos desta rota. ", "The aircraft that can fly " + nm(item.miles) + " do not fit this route's airports. ") +
        ends.map(rule => airportPlace(rule) + ": " + airportLimitText(rule)).join("; ") +
        T(". Comprar avião não resolve: troque a rota por uma que caiba no aeroporto.", ". Buying an aircraft won't help: replace it with a route that fits the airport.") +
        (item.blocked.length ? T(" Na frota, alcançam mas não operam aqui: ", " In the fleet, in range but not allowed here: ") + models(item.blocked) + "." : "");
    } else if (item.status === "comprar") {
      const models = item.options.slice(0, 5).map(option => option.name);
      detail = models.length
        ? T("Nenhum modelo da frota pode fazer esta rota. No PilOps, alcançam e cabem nos aeroportos: ", "No model in the fleet can fly this route. On PilOps, these have the range and fit the airports: ") +
          models.join(", ") + (item.options.length > 5 ? T(" e mais ", " and ") + (item.options.length - 5) + T(" modelos", " more models") : "") + "." +
          (item.blocked.length ? T(" Os da frota que alcançam (", " The fleet aircraft in range (") + [...new Set(item.blocked.map(plane => plane.model))].join(", ") +
            T(") não operam nos aeroportos desta rota.", ") are not allowed at this route's airports.") : "")
        : T("Nenhum modelo do catálogo do PilOps tem esse alcance sem escala.", "No model in the PilOps catalogue has that range non-stop.");
    } else if (item.status === "indisponivel") {
      detail = T("Alcançam, mas estão indisponíveis agora: ", "They can make it, but are unavailable now: ") +
        item.capable.map(p => p.prefix + " (" + statusLabel(p.status).toLowerCase() + ")").join(", ") + ".";
    } else if (item.status === "reposicionar") {
      detail = T("Capazes e livres em outros aeroportos: ", "Capable and free at other airports: ") +
        item.free.map(p => p.prefix + T(" em ", " at ") + p.airport).join(", ") + T(". Modelos: ", ". Models: ") + models(item.free) + ".";
    } else {
      detail = T("Livres em ", "Free at ") + item.route.origin + ": " + item.here.map(p => p.prefix + " (" + p.model + ")").join(", ") + ".";
    }
    row.append(element("span", "meta", detail));
    const reference = item.here[0] || item.free[0] || item.capable[0];
    if (item.status !== "aeroporto") appendAirportWarning(row, item.route, reference?.model);
    const actions = element("div", "plan-actions share-action");
    actions.append(returnButton(item.route, selectedPlane()));
    row.append(actions);
    return row;
  }));
}

// ---------- Simulação de novas rotas ----------

function renderSimulation() {
  const result = document.querySelector("#simulation-result");
  const status = document.querySelector("#simulation-status");
  result.replaceChildren();
  status.textContent = "";
  if (!simulatedRoute) return;
  if (!routes.length) {
    status.textContent = T("Aguarde o carregamento da malha.", "Wait for the network to load.");
    return;
  }
  const route = simulatedRoute;
  const { origin, destination } = route;
  if (!/^[A-Z0-9]{3,5}$/.test(origin) || !/^[A-Z0-9]{3,5}$/.test(destination) ||
      !Object.hasOwn(airports, origin) || !Object.hasOwn(airports, destination) || origin === destination) {
    status.textContent = T("Informe dois códigos de aeroporto conhecidos e diferentes.",
      "Enter two different, known airport codes.");
    return;
  }
  const registered = VortexNetwork.direct(routes, origin, destination);
  const reverse = VortexNetwork.direct(routes, destination, origin);
  const miles = distance(origin, destination);
  status.textContent = origin + " → " + destination + " · " + nm(miles) + " · " +
    (registered ? T("Já cadastrada: ", "Already registered: ") + registered.code : T("Rota proposta", "Proposed route"));
  result.append(element("p", "meta", reverse
    ? T("Volta direta cadastrada: ", "Registered direct return: ") + reverse.code
    : T("Sem volta direta cadastrada.", "No registered direct return.")));
  appendAirportWarning(result, route);

  const circuits = VortexNetwork.newCircuits(route, routes, distance);
  result.append(element("h3", "", registered
    ? T("Circuitos com esta rota", "Circuits using this route")
    : T("Circuitos que esta ligação fecha", "Circuits this link would close")));
  if (!circuits.length) result.append(element("p", "meta",
    T("Nenhum retorno à origem pelas rotas atuais.", "No path back to the origin using current routes.")));
  else {
    const list = element("ul");
    for (const legs of circuits) {
      const total = legs.reduce((sum, leg) => sum + distance(leg.origin, leg.destination), 0);
      const row = element("li", "", VortexNetwork.pathLabel(legs) + " · " + nm(total));
      const restrictedLeg = legs.find(leg => VortexNetwork.airportReview(leg));
      if (restrictedLeg && !VortexNetwork.airportReview(route)) appendAirportWarning(row, restrictedLeg);
      list.append(row);
    }
    result.append(list);
  }

  const capable = fleet.filter(plane => rangeAllows(plane, miles));
  result.append(element("h3", "", T("Modelos da frota com alcance", "Fleet models within range")));
  if (!capable.length) result.append(element("p", "meta",
    T("Nenhum modelo tem alcance cadastrado suficiente.", "No fleet model has sufficient range on file.")));
  else {
    const list = element("ul");
    for (const model of [...new Set(capable.map(plane => plane.model))].sort((a, b) => a.localeCompare(b, locale()))) {
      const row = element("li", "", model);
      if (VortexNetwork.airportReview(route, model)?.code) appendAirportWarning(row, route, model);
      list.append(row);
    }
    result.append(list);
  }

  const free = capable.filter(plane => !unavailable(plane) && airportAllows(plane, route));
  const here = free.filter(plane => plane.airport === origin);
  const formatPlane = plane => plane.prefix + " · " + plane.model;
  result.append(element("h3", "", T("Disponibilidade na última coleta", "Availability in the last sync")));
  if (here.length) {
    result.append(element("p", "meta", T("Livres na origem: ", "Available at departure: ") + here.map(formatPlane).join(", ")));
  } else {
    result.append(element("p", "meta", T("Nenhuma aeronave livre na origem tem alcance e atende às restrições de porte cadastradas.",
      "No available aircraft at departure is both within range and free of a listed airport size restriction.")));
  }
  const ferries = free.filter(plane => plane.airport !== origin).map(plane => ({
    plane, miles: distance(plane.airport, origin), leg: VortexNetwork.ferried(plane.airport, origin),
  })).filter(item => rangeAllows(item.plane, item.miles) && airportAllows(item.plane, item.leg))
    .sort((a, b) => a.miles - b.miles).slice(0, 3);
  if (ferries.length) {
    result.append(element("h3", "", T("Opções de reposicionamento direto", "Direct repositioning options")));
    const list = element("ul");
    for (const { plane, miles: ferryMiles, leg } of ferries) {
      const row = element("li", "", formatPlane(plane) + " · " + leg.origin + " → " + origin + " · " + nm(ferryMiles));
      appendAirportWarning(row, leg, plane.model);
      list.append(row);
    }
    result.append(list);
  } else if (!here.length && free.length) {
    result.append(element("p", "meta", T("As aeronaves livres em outros aeroportos precisam de escala ou revisão de compatibilidade.",
      "Available aircraft at other airports need a stop or a compatibility review.")));
  }
  result.append(element("p", "meta", T("Distâncias em linha direta. A triagem usa alcance de catálogo e restrições cadastradas. Confira carga, combustível e desempenho de pista no simulador.",
    "Great-circle distances. Screening uses catalogue range and the restrictions on file. Check load, fuel and runway performance in the simulator.")));
}

const simulationForm = document.querySelector("#simulation-form");
simulationForm.addEventListener("submit", event => {
  event.preventDefault();
  const origin = document.querySelector("#simulation-origin").value.trim().toUpperCase();
  const destination = document.querySelector("#simulation-destination").value.trim().toUpperCase();
  simulatedRoute = { origin, destination };
  if (Object.hasOwn(airports, origin) && Object.hasOwn(airports, destination)) return renderSimulation();
  // Aeroporto fora da malha: busca o cadastro mundial (item 21 do pente fino) e confere de novo.
  document.querySelector("#simulation-status").textContent = T("Buscando o cadastro mundial de aeroportos…", "Loading the world airport list…");
  loadAllAirports().then(renderSimulation, renderSimulation);
});
// Quem começa a digitar no simulador já recebe o cadastro mundial, para a conferência não esperar.
simulationForm.addEventListener("focusin", () => { loadAllAirports().catch(() => {}); }, { once: true });
simulationForm.addEventListener("input", () => {
  if (!simulatedRoute) return;
  simulatedRoute = null;
  renderSimulation();
});

// ---------- Comparação local de cargas e rotas ----------

const loadForm = document.querySelector("#load-form");
const loadInput = name => document.querySelector("#load-" + name);
const loadScenarios = new Map();
const loadPair = route => route.origin + " → " + route.destination;
const loadRoute = () => routes.find(route => VortexOperation.pair(route) === loadInput("route").value);
const loadPlane = () => fleet.find(plane => plane.prefix === loadInput("plane").value);
const loadNumber = name => loadInput(name).value === "" ? null : loadInput(name).valueAsNumber;
const loadMoney = value => "P$ " + number.format(Math.round(value * 100) / 100);
const kgPerPound = 0.45359237;
const loadUnit = () => loadInput("unit").value;
const fromPounds = pounds => loadUnit() === "kg" ? pounds * kgPerPound : pounds;
const toPounds = value => loadUnit() === "kg" ? value / kgPerPound : value;
const weightText = pounds => number.format(Math.round(fromPounds(pounds))) + " " + loadUnit();

// O limite combinado (combustível + carga) de cada modelo vem da ficha; se o piloto digitar outro, ele fica
// guardado em libras, só neste aparelho.
const limitKey = "vortex-limites-v1";
function savedLimits() {
  try { return JSON.parse(localStorage.getItem(limitKey) || "{}") || {}; } catch { return {}; }
}
// O que o piloto digitou vale primeiro; senão, o limite do Mercado de Aeronaves do PilOps na ficha.
const knownLimit = model => {
  const value = savedLimits()[model];
  return Number.isFinite(value) && value > 0 ? value : VortexFuel.info(model)?.limit ?? null;
};
// Devolve true quando o valor difere da ficha e ficou guardado; igual à ficha, apaga o valor próprio.
function rememberLimit(model, pounds) {
  const limits = savedLimits(), official = VortexFuel.info(model)?.limit;
  const own = !official || Math.abs(pounds - official) > 1;
  if (own) limits[model] = Math.round(pounds); else delete limits[model];
  try { localStorage.setItem(limitKey, JSON.stringify(limits)); } catch { /* sem armazenamento */ }
  return own;
}

const sameLeg = (item, route, model) => item.origin === route.origin && item.destination === route.destination &&
  (model === undefined || item.model === model);

// Combustível previsto (ver combustivel.js): pelo peso e tempo no MD-11, A330 e 787-10; nos demais, o maior entre o que a Vortex gastou nesta rota, o
// consumo medido do modelo e o de referência por hora. O bloco do catálogo já inclui tempo fora do cruzeiro.
function planFuel(model, route, minutes, timeSource) {
  return VortexFuel.estimate(model, minutes, {
    route: fuelStats.routes.find(item => sameLeg(item, route, model)),
    model: fuelStats.models.find(item => item.model === model),
    timeSource,
  });
}
const flightCount = count => count + (count === 1 ? T(" voo", " flight") : T(" voos", " flights"));
function fuelNote(fuel) {
  if (!fuel) return T("modelo sem ficha", "no fuel sheet");
  const basis = fuel.source === "route" ? T("gasto nesta rota · ", "burnt on this route · ") + flightCount(fuel.count)
    : fuel.source === "weight" ? fuel.overTakeoff ? T("com todos os passageiros passa da decolagem máxima do avião real", "with all passengers it exceeds the real aircraft's maximum takeoff weight")
      : T("só passageiros no simulador; com a carga toda, até ", "passengers only in the simulator; with all the cargo, up to ") + weightText(fuel.fullFuel)
    : fuel.source === "model" ? T("consumo do modelo · ", "model's burn · ") + flightCount(fuel.count)
      : fuel.below ? T("consumo de referência · o histórico (" + flightCount(fuel.count) + ") ficou abaixo dele", "reference burn · the history (" +
        flightCount(fuel.count) + ") came out lower")
      : T("catálogo · modelo ainda não voou", "catalogue · model not flown yet");
  return fuel.tank ? basis + T(" · tanque ", " · tank ") + weightText(fuel.tank) : basis;
}

function fleetLoadRows(route) {
  const miles = distance(route.origin, route.destination);
  const rows = fleet.map(plane => {
    const time = blockEstimate(miles, plane, route.origin, route.destination);
    const fuel = planFuel(plane.model, route, time.minutes, time.source);
    const problems = [];
    if (unavailable(plane)) problems.push(statusLabel(plane.status));
    if (!rangeAllows(plane, miles)) problems.push(T("Fora do alcance", "Out of range"));
    if (!airportAllows(plane, route)) problems.push(T("Aeroporto restrito", "Airport restriction"));
    if (fuel?.overTank) problems.push(T("Combustível acima do tanque", "Fuel above tank capacity"));
    return { plane, time, fuel, limit: knownLimit(plane.model), problems, here: plane.airport === route.origin };
  });
  // A versão completa acrescenta a renda de cada avião e ordena pela renda por hora.
  if (full) return full.fleetRows(rows, route, miles);
  return rows.sort((a, b) => (a.problems.length > 0) - (b.problems.length > 0) || b.here - a.here ||
    (a.time.minutes ?? Infinity) - (b.time.minutes ?? Infinity) || a.plane.prefix.localeCompare(b.plane.prefix));
}

function renderLoadFleet() {
  const box = loadInput("fleet");
  const route = loadRoute();
  box.replaceChildren();
  box.hidden = !route || !fleet.length;
  if (box.hidden) return;
  box.append(element("h3", "", T("Toda a frota em ", "Whole fleet on ") + loadPair(route)),
    element("p", "meta", full ? full.fleetIntro() : T("Aeronaves na origem primeiro. Tempo: mediana dos voos da Vortex (ou catálogo). Combustível previsto: no MD-11, A330 e 787-10, pelo peso do avião com os passageiros e pelo tempo; nos outros, consumo de referência × (tempo + 15 min de táxi e subida). Mais 1,5% de folga, no mínimo 1.000 lb (sem alternado, para levar o máximo de carga); o histórico da Vortex só entra quando gastou mais. Para projetar o lucro, use o cálculo abaixo com as ofertas do PilOps.",
    "Aircraft at the departure first. Time: median of Vortex flights (or catalogue). Planned fuel: on the MD-11, A330 and 787-10, from the aircraft weight with passengers and the time; on the others, reference burn × (time + 15 min for taxi and climb). Plus a 1.5% margin, at least 1,000 lb (no alternate, to carry the most load); Vortex history only counts when it burnt more. To project the profit, use the calculator below with the PilOps offers.")));
  full?.fleetNotes(box);
  const stands = VortexStands.forRoute(standsData, route);
  box.append(element("p", "meta stands-line", standsLine(route, stands)));
  const list = element("ol", "load-fleet-list");
  const chosen = loadInput("plane").value;
  fleetLoadRows(route).forEach((row, index) => {
    const item = element("li", "load-fleet-row" + (row.problems.length ? " blocked" : "") + (row.plane.prefix === chosen ? " chosen" : ""));
    const head = element("div", "row-head");
    head.append(element("strong", "", row.plane.prefix + " · " + row.plane.model));
    head.append(button(T("Usar no cálculo", "Use in calculator"), "secondary small", () => chooseLoadPlane(row.plane)));
    const tags = element("div", "load-fleet-tags");
    full?.fleetTags(row, index, tags);
    tags.append(element("span", "tag " + (row.here ? "ok" : "neutral"), row.here ? T("Na origem", "At departure")
      : T("Em ", "At ") + row.plane.airport + T(" · precisa de traslado", " · needs a ferry")));
    const booked = reservationOf(row.plane.prefix);
    if (booked) tags.append(element("span", "tag warn", reservationText(booked)));
    for (const problem of row.problems) tags.append(element("span", "tag bad", problem));
    const metrics = element("div", "load-fleet-metrics");
    const metric = (value, label, note) => {
      const box = element("div");
      box.append(element("strong", "", value), element("span", "meta", label));
      if (note) box.append(element("small", "", note));
      metrics.append(box);
    };
    metric(row.time.minutes ? clock(row.time.minutes) : "—", T("Tempo", "Time"),
      row.time.source === "pilops" ? T("histórico · ", "history · ") + row.time.count : row.time.minutes ? T("catálogo", "catalogue") : "");
    metric(row.fuel ? weightText(row.fuel.fuel) : "—", T("Combustível previsto", "Planned fuel"),
      fuelNote(row.fuel));
    full?.fleetMetrics(row, metric);
    const seats = catalogEntry(row.plane.model)?.pax ?? null;
    const taken = VortexStands.fill(stands, { seats, room: row.limit && row.fuel ? row.limit - row.fuel.fuel : null });
    if (taken && (taken.seats !== null || taken.cargo !== null)) {
      metric(taken.seats !== null ? taken.seats + "/" + seats : "—", T("Assentos pelas vagas", "Seats from stands"),
        taken.cargo !== null ? T("carga ", "cargo ") + weightText(taken.cargo) + T(" de ", " of ") +
          weightText(Math.max(row.limit - row.fuel.fuel, 0)) + T(" livres", " free") : "");
    }
    item.append(head, tags, metrics);
    list.append(item);
  });
  box.append(list);
}

// ---- Reservas de avião (publicadas pelos admins da Vortex) ----
// Devolve true quando as reservas em vigor mudaram (chegou, saiu ou venceu uma), para redesenhar.
// Logo depois de uma reserva feita na página dos admins, o site ainda pode servir a versão de antes: por até 5 minutos
// ela não apaga a mais nova (quarta revisão do Codex).
let reservationsPin = null;
const reservationsPinned = data => Boolean(reservationsPin) && Date.now() < reservationsPin.until &&
  !(Date.parse(data?.updatedAt) >= Date.parse(reservationsPin.updatedAt));
async function loadReservations() {
  try {
    const response = await fetch(dataUrl("reservas.json"), { cache: "no-store" });
    if (response.ok) {
      const data = await response.json();
      if (!reservationsPinned(data)) { reservations = VortexReservations.read(data); reservationsPin = null; }
    } else if (response.status === 404 && !reservationsPinned(null)) reservations = [];
  } catch { /* Mantém as reservas que já estavam na página. */ }
  return reservationsChanged();
}
function reservationsChanged() {
  const key = JSON.stringify(VortexReservations.active(reservations));
  if (key === reservationsKey) return false;
  reservationsKey = key;
  return true;
}
// A versão dos admins publica uma reserva e já mostra na página, sem esperar o site.
function applyReservations(items, updatedAt) {
  reservations = VortexReservations.read({ version: 1, items });
  if (typeof updatedAt === "string" && Number.isFinite(Date.parse(updatedAt))) reservationsPin = { updatedAt, until: Date.now() + 5 * 60000 };
  reservationsChanged();
  paintAll();
}
const reservationOf = prefix => VortexReservations.of(reservations, prefix);
function reservationText(item) {
  const until = new Date(item.until);
  const sameDay = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(until) ===
    new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
  const when = new Intl.DateTimeFormat(locale(), { ...(sameDay ? {} : { day: "2-digit", month: "2-digit" }), hour: "2-digit", minute: "2-digit",
    timeZone: "America/Sao_Paulo" }).format(until);
  return T("Reservado para @", "Reserved for @") + item.pilot + T(" até ", " until ") + when + (item.note ? " · " + item.note : "");
}
function renderReservations() {
  const box = document.querySelector("#fleet-reservations");
  if (!box) return;
  const active = VortexReservations.active(reservations);
  box.hidden = !active.length;
  box.replaceChildren();
  if (!active.length) return;
  box.append(element("strong", "", T("Reservas: ", "Reservations: ")),
    active.map(item => item.prefix + " · " + reservationText(item)).join(" | "));
}

// ---- Vagas (carga e passageiros), sincronizadas pelo dono da Vortex ----
const standsExtension = "oglmhhogefghbcegjiahbhbgkpfffgcn";

async function loadStands() {
  try {
    const response = await fetch(dataUrl("vagas.json"), { cache: "no-store" });
    if (!response.ok) return false;
    // O ritmo guardado à parte (04/12): sem ele, as vagas aparecem do mesmo jeito.
    const saved = await fetch(dataUrl("vagas-ritmo.json"), { cache: "no-store" }).then(answer => answer.ok ? answer.json() : null).catch(() => null);
    const data = VortexStands.read(await response.json(), saved);
    // O horário publicado vale mesmo quando a coleta local do admin (mais nova) continua na tela.
    if (data) {
      const before = publishedStandsAt;
      publishedStandsAt = newerStamp(publishedStandsAt, data.capturedAt);
      if (before !== publishedStandsAt && standsData) renderSyncStatus();
    }
    // Logo após sincronizar, o site pode ainda servir a versão anterior: a mais nova fica.
    if (!data || (standsData && Date.parse(data.capturedAt) <= Date.parse(standsData.capturedAt))) return false;
    standsData = data;
    return true;
  } catch { return false; }
}

const standsDate = iso => new Intl.DateTimeFormat(locale(), { dateStyle: lang === "en" ? "medium" : "short",
  timeStyle: "short", timeZone: "America/Sao_Paulo" }).format(new Date(iso));

function standsLine(route, summary) {
  if (!standsData) return T("Vagas: ainda não sincronizadas pelo dono da Vortex. Com elas, aparece aqui quanto de carga e de passageiros há na origem.",
    "Stands: not synced yet by the Vortex owner. Once synced, the cargo and passengers waiting at the departure show here.");
  if (!summary.count) return T("Vagas: a Vortex não tem vaga em ", "Stands: Vortex has no stand at ") + route.origin + ".";
  const amount = (part, format) => part.value !== null ? format(part.value) + (part.max ? T(" de ", " of ") + format(part.max) : "")
    : part.pct !== null ? part.pct + T("% em média", "% on average") : "—";
  const people = value => number.format(Math.floor(value));
  const full = summary.cargo.full + summary.pax.full;
  return T("Vagas em ", "Stands at ") + route.origin + ": " + summary.count + (summary.count === 1 ? T(" vaga", " stand") : T(" vagas", " stands")) +
    (summary.basis === "route" ? T(" ligadas a esta rota", " linked to this route") : "") + " · " +
    T("carga ", "cargo ") + amount(summary.cargo, weightText) + " · " + amount(summary.pax, people) + T(" passageiros", " passengers") +
    (full ? " · " + full + T(" barras lotadas", " full bars") : "") + " · " + T("sincronizado em ", "synced on ") + standsDate(standsData.capturedAt) + ".";
}

function renderStandsStatus() {
  const status = document.querySelector("#stands-status");
  status.textContent = standsData
    ? T("Vagas sincronizadas pelo dono da Vortex em ", "Stands synced by the Vortex owner on ") + standsDate(standsData.capturedAt) +
      " · " + standsData.stands.length + T(" vagas.", " stands.")
    : T("Vagas ainda não sincronizadas. Só o dono da Vortex vê a carga e os passageiros de cada vaga no PilOps.",
      "Stands not synced yet. Only the Vortex owner sees each stand's cargo and passengers in PilOps.");
  renderSyncStatus();
}

function askStandsExtension(message, timeout) {
  return askExtension(standsExtension, message, timeout);
}

function askExtension(id, message, timeout) {
  return new Promise((resolve, reject) => {
    const runtime = window.chrome?.runtime;
    if (!runtime?.sendMessage) { reject(new Error("missing")); return; }
    const timer = setTimeout(() => reject(new Error("timeout")), timeout);
    try {
      runtime.sendMessage(id, message, response => {
        clearTimeout(timer);
        if (runtime.lastError || !response) reject(new Error("missing"));
        else resolve(response);
      });
    } catch {
      clearTimeout(timer);
      reject(new Error("missing"));
    }
  });
}

function standsInstallHelp(feedback) {
  const link = (href, text) => { const node = element("a", "", text); node.href = href; node.target = "_blank"; node.rel = "noopener"; return node; };
  feedback.replaceChildren(
    T("Este botão é do dono da Vortex e precisa da extensão Vortex · Dono no Chrome dele. ", "This button is for the Vortex owner and needs the Vortex · Owner extension in their Chrome. "),
    link("./extensao-vagas.zip", T("Baixar a extensão", "Download the extension")),
    T(", extrair, abrir chrome://extensions, ligar o Modo do desenvolvedor, clicar em Carregar sem compactação e escolher a pasta vortex-dono. ",
      ", unzip it, open chrome://extensions, turn on Developer mode, click Load unpacked and choose the vortex-dono folder. "),
    link("https://github.com/vortexairways/vortex-planejador#dono-da-vortex-frota-ao-vivo-voos-e-vagas", T("Passo a passo", "Step by step")), ".");
}

async function syncStands() {
  const feedback = document.querySelector("#owner-feedback");
  const trigger = document.querySelector("#owner-sync");
  trigger.disabled = true;
  feedback.textContent = T("Procurando a extensão Vortex · Dono…", "Looking for the Vortex · Owner extension…");
  try {
    const status = await askStandsExtension({ type: "ping" }, 4000);
    feedback.textContent = status.token
      ? T("Lendo a Vortex no PilOps numa aba em segundo plano (cerca de um minuto)…", "Reading Vortex in PilOps in a background tab (about a minute)…")
      : T("A extensão ainda não tem o token do GitHub: abra as opções dela (clique no ícone) e cole o token.",
        "The extension has no GitHub token yet: open its options (click its icon) and paste the token.");
    if (!status.token) return;
    const result = await askStandsExtension({ type: "sync" }, 240000);
    if (result.ok) {
      if (result.vagas) standsData = VortexStands.read(result.vagas) || standsData;
      // Vagas novas com a frota no mesmo horário: o mapa também redesenha (revisão do Codex, 03/12, caso RJTT).
      if (!applyData(result.dados)) { renderStandsStatus(); renderLoadReference(); renderFleetMap(); }
      feedback.textContent = T("Pronto. ", "Done. ") + result.message +
        T(" Os outros pilotos veem em 1 a 2 minutos.", " Other pilots see it in 1 to 2 minutes.");
    } else {
      feedback.textContent = result.message || T("A extensão não conseguiu sincronizar.", "The extension could not sync.");
    }
  } catch (error) {
    if (error.message === "timeout") feedback.textContent = T("A extensão não respondeu a tempo. Confira se o PilOps está logado neste Chrome e tente de novo.",
      "The extension did not answer in time. Check that PilOps is signed in on this Chrome and try again.");
    else standsInstallHelp(feedback);
  } finally {
    trigger.disabled = false;
  }
}
document.querySelector("#owner-sync").addEventListener("click", () => { void (full ? full.sync() : syncStands()); });
// Pente fino de 29/11: o botão do dono só aparece para quem tem a extensão do Dono (a Admin leva o botão para o topo
// dela). Para instalar a extensão do zero, o endereço com ?dono mostra o botão.
if (!full) {
  const showOwnerSync = () => { const box = document.querySelector(".owner-sync"); if (box) box.hidden = false; };
  if (new URLSearchParams(location.search).has("dono")) showOwnerSync();
  else askStandsExtension({ type: "ping" }, 2500).then(showOwnerSync, () => {});
}

function chooseLoadPlane(plane) {
  loadInput("plane").value = plane.prefix;
  applyLoadPlane();
  renderLoadReference();
  const target = loadInput("limit");
  target.closest("fieldset").scrollIntoView({ behavior: "smooth", block: "start" });
  target.focus({ preventScroll: true });
}

function loadContext(route, plane) {
  const miles = distance(route.origin, route.destination);
  const estimate = blockEstimate(miles, plane, route.origin, route.destination);
  const local = plane.airport === route.origin && !unavailable(plane);
  const time = blockLabel(miles, plane, route.origin, route.destination);
  return { estimate, text: [nm(miles), time,
    T("Posição na coleta: ", "Position at last sync: ") + plane.airport,
    local ? "" : T("Aeronave fora da origem ou indisponível na coleta.", "Aircraft away from departure or unavailable at the last sync."),
    rangeAllows(plane, miles) ? "" : T("Revisar alcance para este trecho.", "Review range for this leg."),
  ].filter(Boolean).join(" · ") };
}

function renderLoadReference() {
  const route = loadRoute(), plane = loadPlane();
  const reference = loadInput("reference");
  reference.replaceChildren();
  renderLoadFleet();
  if (!route || !plane) return;
  reference.append(loadContext(route, plane).text);
  appendAirportWarning(reference, route, plane.model);
}

function renderLoadSelectors() {
  for (const [name, hint, options] of [
    ["route", T("Escolha a rota", "Choose route"), routes.map(route =>
      new Option(loadPair(route) + " · " + route.code, VortexOperation.pair(route)))],
    ["plane", T("Escolha a aeronave", "Choose aircraft"), fleet.map(plane =>
      new Option(plane.prefix + " · " + plane.model + " · " + plane.airport, plane.prefix))],
  ]) {
    const select = loadInput(name), current = select.value;
    select.replaceChildren(new Option(hint, ""), ...options);
    if (options.some(option => option.value === current)) select.value = current;
  }
  renderLoadReference();
}

// Preenche o que já se sabe da aeronave: limite lembrado, tanque da ficha, combustível previsto pelo histórico, assentos do catálogo.
const loadField = pounds => pounds === null || pounds === undefined ? "" : String(Math.round(fromPounds(pounds)));
function applyLoadPlane() {
  const plane = loadPlane();
  loadInput("limit").value = loadField(plane ? knownLimit(plane.model) : null);
  loadInput("tank").value = loadField(plane ? VortexFuel.info(plane.model)?.tank : null);
  applyLoadFuel();
  loadInput("seats").value = plane ? catalogEntry(plane.model)?.pax ?? "" : "";
}
function applyLoadFuel() {
  const plane = loadPlane(), route = loadRoute();
  if (!plane || !route) return void (loadInput("fuel").value = "");
  const miles = distance(route.origin, route.destination);
  const time = blockEstimate(miles, plane, route.origin, route.destination);
  loadInput("fuel").value = loadField(planFuel(plane.model, route, time.minutes, time.source)?.fuel);
}

function openLoad(route, plane) {
  const candidate = plane || coverage.get(route)?.here.find(aircraft => airportAllows(aircraft, route));
  loadInput("route").value = VortexOperation.pair(route);
  if (candidate && candidate.prefix !== loadInput("plane").value) {
    loadInput("plane").value = candidate.prefix;
    applyLoadPlane();
  } else applyLoadFuel();
  renderLoadReference();
  document.querySelector("#load-card").scrollIntoView({ block: "start" });
  loadInput("route").focus({ preventScroll: true });
}

function renderLoadResults() {
  const list = loadInput("comparison");
  list.replaceChildren();
  loadInput("results").hidden = !loadScenarios.size;
  // Com custos, vale o líquido por hora; sem custos, o bruto por hora (depois dos cenários com líquido).
  const rank = value => value ?? -Infinity;
  const sorted = [...loadScenarios].sort(([, a], [, b]) => (b.perHour !== null) - (a.perHour !== null) ||
    rank(b.perHour ?? b.grossPerHour) - rank(a.perHour ?? a.grossPerHour) || rank(b.net ?? b.gross) - rank(a.net ?? a.gross));
  // Os dois grupos não se comparam entre si: um aviso separa os cenários sem líquido por hora (revisão do Codex, 28/11).
  const withNet = sorted.some(([, scenario]) => scenario.perHour !== null);
  const bestGross = sorted.reduce((best, [, scenario]) => Math.max(best, scenario.gross), 0);
  const bestHourly = [true, false].map(net => sorted.filter(([, scenario]) => (scenario.perHour !== null) === net)
    .reduce((best, [, scenario]) => Math.max(best, (net ? scenario.perHour : scenario.grossPerHour) ?? 0), 0));
  const relative = (value, maximum) => value !== null && maximum > 0 ? number.format(Math.round(value / maximum * 100)) + "%" : "—";
  let grossShown = false;
  for (const [key, scenario] of sorted) {
    if (withNet && scenario.perHour === null && !grossShown) {
      grossShown = true;
      list.append(element("p", "meta load-group", T("Abaixo, cenários sem custos ou sem duração: ordenados pelo bruto, à parte dos de cima (não dá para comparar bruto com líquido).",
        "Below, scenarios without costs or duration: ranked by gross, apart from the ones above (gross and net don't compare).")));
    }
    const { items, gross, net, unit, minutes, source, route, plane } = scenario;
    const perHour = scenario.perHour ?? scenario.grossPerHour;
    const card = element("article", "load-result");
    const head = element("div", "row-head");
    head.append(element("strong", "", loadPair(route) + " · " + plane.prefix),
      button(T("Retirar", "Remove"), "secondary small", () => {
        loadScenarios.delete(key);
        renderLoadResults();
      }));
    card.append(head);
    appendAirportWarning(card, route, plane.model);
    const stats = element("div", "load-metrics");
    const hasNetHour = scenario.perHour !== null;
    for (const [value, label] of [[relative(gross, bestGross), T("Do melhor bruto entre os cenários", "Of best gross across scenarios")],
      [relative(net, gross), T("Margem líquida do voo", "Net flight margin")],
      [relative(perHour, bestHourly[hasNetHour ? 0 : 1]), hasNetHour ? T("Do melhor líquido por hora", "Of best net per hour") :
        T("Do melhor bruto por hora do grupo", "Of best gross per hour in this group")]]) {
      const metric = element("div");
      metric.append(element("strong", "", value), element("span", "meta", label));
      stats.append(metric);
    }
    card.append(stats);
    const time = source === "manual" ? T("duração informada", "entered duration") : timeBasis({ source });
    card.append(element("p", "meta", minutes ? clock(minutes) + " · " + time : T("Duração indisponível", "Duration unavailable")));
    if (net === null) card.append(element("p", "meta", T("Informe os custos para comparar o resultado líquido.", "Enter costs to compare net results.")));
    card.append(element("p", "meta", T("Lotes selecionados: ", "Lots selected: ") + items.length + "/" + scenario.offered +
      T(" · Peso livre: ", " · Weight left: ") + number.format(scenario.remainingWeight) + " " + unit +
      T(" · Assentos livres: ", " · Seats left: ") + scenario.remainingSeats));
    if (scenario.format === "pilops" && (scenario.ignored || scenario.blocked)) card.append(element("p", "meta",
      T("Fora da conta: ", "Left out: ") + [scenario.ignored ? scenario.ignored + (scenario.ignored === 1 ? T(" oferta para outro destino", " offer to another destination") : T(" ofertas para outro destino", " offers to other destinations")) : "",
        scenario.blocked ? scenario.blocked + (scenario.blocked === 1 ? T(" bloqueada para este avião", " blocked for this aircraft") : T(" bloqueadas para este avião", " blocked for this aircraft")) : ""].filter(Boolean).join(" · ")));
    if (items.length && full) card.append(full.scenarioFill(scenario));
    if (!scenario.exhaustive) card.append(element("p", "meta", T("Melhor combinação encontrada dentro do limite de cálculo.",
      "Best combination found within the search limit.")));
    list.append(card);
  }
}

loadInput("route").addEventListener("change", () => { applyLoadFuel(); renderLoadReference(); });
loadInput("plane").addEventListener("change", () => { applyLoadPlane(); renderLoadReference(); });
// Trocar a unidade converte os pesos já digitados; lotes sem unidade seguem a escolhida, e "LBS"/"KG" são convertidos.
let loadUnitShown = "lb";
loadInput("unit").addEventListener("change", () => {
  const next = loadUnit();
  if (next === loadUnitShown) return;
  const factor = next === "kg" ? kgPerPound : 1 / kgPerPound;
  for (const key of ["limit", "fuel", "tank", "weight"]) {
    const value = loadNumber(key);
    if (Number.isFinite(value)) loadInput(key).value = String(Math.round(value * factor * 1000) / 1000);
  }
  loadUnitShown = next;
  renderLoadFleet();
});
let loadLotsTimer = null;
loadInput("lots").addEventListener("input", () => {
  clearTimeout(loadLotsTimer);
  loadLotsTimer = setTimeout(renderLoadFleet, 350);
});
loadInput("reset").addEventListener("click", () => {
  loadForm.reset();
  loadUnitShown = "lb";
  loadInput("feedback").textContent = "";
  renderLoadReference();
});
loadForm.addEventListener("submit", event => {
  event.preventDefault();
  const route = loadRoute(), plane = loadPlane();
  if (!route || !plane) return;
  const { estimate } = loadContext(route, plane);
  const manualMinutes = loadNumber("time");
  const minutes = manualMinutes ?? estimate.minutes;
  const unit = loadInput("unit").value;
  const scenario = VortexLoad.simulate({ minutes, limit: loadNumber("limit"), tank: loadNumber("tank"),
    fuel: loadNumber("fuel"), seatLimit: loadNumber("seats"), loadedWeight: loadNumber("weight") ?? 0,
    loadedSeats: loadNumber("occupied") ?? 0, loadedPayout: loadNumber("payout") ?? 0,
    costs: loadNumber("cost"), text: loadInput("lots").value, unit, destination: route.destination });
  const feedback = loadInput("feedback");
  const errors = {
    "lot-limit": T("Use até 200 lotes por cenário.", "Use up to 200 lots per scenario."),
    "lot-format": T("Revise a linha ", "Check line ") + scenario.line + T(" do campo de lotes.", " in the lots field."),
    tank: T("O combustível planejado supera a capacidade do tanque.", "Planned fuel exceeds tank capacity."),
    seats: T("Os assentos ocupados superam o limite da aeronave.", "Occupied seats exceed the aircraft limit."),
    weight: T("O peso a bordo e o combustível já superam o limite combinado.", "Onboard weight and fuel already exceed the combined limit."),
  };
  feedback.classList.toggle("load-error", Boolean(scenario.error));
  if (scenario.error) {
    feedback.textContent = errors[scenario.error];
    return;
  }
  const source = manualMinutes ? "manual" : estimate.source;
  const key = VortexOperation.pair(route) + "|" + plane.prefix;
  loadScenarios.set(key, { ...scenario, source, minutes, route, plane, unit });
  const ownLimit = rememberLimit(plane.model, toPounds(loadNumber("limit")));
  feedback.textContent = T("Cenário calculado para ", "Scenario calculated for ") + loadPair(route) + (ownLimit
    ? T(". O limite que você digitou para o ", ". The limit you entered for the ") + plane.model + T(" ficou guardado neste aparelho.", " is saved on this device.")
    : ".");
  renderLoadResults();
  renderLoadFleet();
});

// ---------- Ranking de pilotos ----------

const hoursText = minutes => Math.floor(minutes / 60) + "h" + String(minutes % 60).padStart(2, "0");
const dayText = iso => !iso ? "—" : lang === "en"
  ? new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(iso + "T12:00:00Z"))
  : iso.split("-").reverse().join("/");
const ranking = { key: "points", desc: true };
const rankingStartText = () => dayText(VortexCommunity.hoursRankingStart);
const pointsText = points => number.format(points) + " pts";

function pilotStats(flights = flightLog) {
  const registered = new Set(routes.map(route => route.origin + "-" + route.destination));
  const rows = new Map(pilots.map(p => [p.name, { ...p, flights: 0, minutes: 0, nm: 0, vtx: new Set(), last: null, member: true }]));
  for (const flight of flights) {
    if (!rows.has(flight.pilot)) {
      rows.set(flight.pilot, { name: flight.pilot, role: null, level: null, totalMinutes: null, companyMinutes: null,
        joined: null, flights: 0, minutes: 0, nm: 0, vtx: new Set(), last: null, member: false });
    }
    const row = rows.get(flight.pilot);
    row.flights++;
    row.minutes += flight.minutes;
    row.nm += flight.nm;
    const pair = flight.origin + "-" + flight.destination;
    if (registered.has(pair)) row.vtx.add(pair);
    if (!row.last || flight.date > row.last) row.last = flight.date;
  }
  return [...rows.values()].map(row => ({ ...row, vtxCount: row.vtx.size }));
}

function hoursRankingRows(today) {
  return pilotStats(VortexCommunity.hoursRankingFlights(flightLog, today))
    .sort(VortexCommunity.compareHoursRanking)
    .map((row, index) => ({ ...row, points: row.minutes, position: index + 1 }));
}

const rankingColumns = () => [
  ["name", T("Piloto", "Pilot")],
  ["points", T("Pontos", "Points")],
  ["minutes", T("Horas no ranking", "Ranking hours")],
  ["flights", T("Voos pontuados", "Scored flights")],
  ["cycleFlights", T("Voos na janela de 30 dias*", "Flights in the 30-day window*")],
  ["nm", T("Distância", "Distance")],
  ["vtxCount", T("Rotas VTX", "VTX routes")],
  ["last", T("Último voo pontuado", "Last scored flight")],
];

function renderRanking() {
  const table = document.querySelector("#ranking");
  const currentDay = VortexActivity.today();
  activityDay = currentDay;
  const window = VortexActivity.period(activityConfig, currentDay);
  const cycleCounts = VortexActivity.counts(window, flightLog, currentDay);
  renderActivity(window, cycleCounts);
  const rows = hoursRankingRows(currentDay).map(row => ({ ...row,
    cycleFlights: row.member && window?.active ? cycleCounts.get(row.name) || 0 : null,
  })).sort((a, b) => {
    const [x, y] = [a[ranking.key], b[ranking.key]];
    const result = typeof x === "string" || typeof y === "string"
      ? String(x ?? "").localeCompare(String(y ?? ""), locale())
      : (x ?? -1) - (y ?? -1);
    return (ranking.desc ? -result : result) || a.position - b.position;
  });
  const head = element("tr");
  const columns = rankingColumns();
  for (const [key, title] of columns) {
    const th = element("th");
    th.setAttribute("scope", "col");
    th.setAttribute("aria-sort", ranking.key === key ? (ranking.desc ? "descending" : "ascending") : "none");
    th.append(button(title + (ranking.key === key ? (ranking.desc ? " ↓" : " ↑") : ""), "sort", () => {
      Object.assign(ranking, ranking.key === key ? { desc: !ranking.desc } : { key, desc: key !== "name" });
      renderRanking();
    }));
    head.append(th);
  }
  const body = rows.map(row => {
    const tr = element("tr", row.member ? "" : "former");
    const name = element("td");
    const pilotButton = button("@" + row.name, "pilot-link", () => openPilot(row.name));
    pilotButton.setAttribute("aria-haspopup", "dialog");
    pilotButton.title = T("Ver o cartão do piloto", "Open the pilot card");
    name.append(element("span", "rank", String(row.position)), pilotButton);
    if (row.role) name.append(element("span", "tag neutral", row.role));
    const patente = rankTag(row.companyMinutes);
    if (patente) name.append(patente);
    const chips = badgeChips(row.name);
    if (chips) name.append(chips);
    if (!row.member) name.append(element("span", "tag warn", T("fora do painel", "not on the roster")));
    const activityCell = element("td", row.cycleFlights === 0 ? "activity-zero" : "");
    if (row.cycleFlights === null) activityCell.textContent = "—";
    else activityCell.append(element("strong", "", number.format(row.cycleFlights)), element("span", "tag " + (row.cycleFlights ? "ok" : "bad"),
      row.cycleFlights ? T("Ativo na janela", "Active this window") : T("Nenhum voo registrado", "No flights recorded")));
    tr.append(name,
      element("td", "", pointsText(row.points)),
      element("td", "", hoursText(row.minutes)),
      element("td", "", number.format(row.flights)), activityCell,
      element("td", "", row.flights ? nm(row.nm) : "—"),
      element("td", "", row.flights ? String(row.vtxCount) : "—"),
      element("td", "", dayText(row.last)));
    // No celular a coluna da ordem pode ficar fora da tela: o valor dela aparece também embaixo do nome.
    const keyIndex = columns.findIndex(([key]) => key === ranking.key);
    if (keyIndex > 0) {
      const cell = tr.children[keyIndex];
      name.append(element("span", "rank-key", columns[keyIndex][1].replace("*", "") + ": " + (cell.querySelector("strong") ?? cell).textContent));
    }
    return tr;
  });
  rankingShown = { rows: rows.filter(row => row.member), sortTitle: columns.find(([key]) => key === ranking.key)?.[1].replace("*", "") ?? "" };
  const sortTitle = columns.find(([key]) => key === ranking.key)?.[1].replace("*", "") ?? "";
  document.querySelector("#ranking-order").textContent = T("Ordem: " + sortTitle + (ranking.key === "name" ? "" : ranking.desc ? ", do maior para o menor" : ", do menor para o maior") +
    ". Toque no título de uma coluna para mudar.", "Order: " + sortTitle + (ranking.key === "name" ? "" : ranking.desc ? ", highest first" : ", lowest first") +
    ". Tap a column title to change it.");
  const thead = element("thead");
  thead.append(head);
  const tbody = element("tbody");
  tbody.append(...body);
  table.replaceChildren(thead, tbody);

  document.querySelector("#ranking-note").textContent =
    T("O ranking começa em ", "The ranking starts on ") + rankingStartText() +
    T(", data da primeira publicação do planejador. 1 minuto de voo vale 1 ponto. O histórico coletado é parcial. * A janela de 30 dias usa o próprio período.",
      ", when the planner was first published. One flight minute is worth one point. The collected history is partial. * The 30-day window has its own dates.");
  const pilotsStamp = pilotsCapturedAt && Number.isFinite(Date.parse(pilotsCapturedAt))
    ? new Intl.DateTimeFormat(locale(), { dateStyle: "short", timeStyle: "short", timeZone: "America/Sao_Paulo" }).format(new Date(pilotsCapturedAt))
    : null;
  document.querySelector("#ranking-note").append(document.createTextNode(pilotsStamp
    ? T(" Cadastro de pilotos lido em ", " Pilot roster read on ") + pilotsStamp + T(" (Brasília).", " (Brasília time).")
    : T(" Data da leitura do cadastro de pilotos indisponível.", " Pilot roster read time unavailable.")));

}

function renderActivity(window, counts) {
  const period = document.querySelector("#activity-period");
  const summary = document.querySelector("#activity-summary");
  const note = document.querySelector("#activity-note");
  summary.replaceChildren();
  if (!window) {
    period.textContent = T("Contador indisponível. Confira a configuração da janela.", "Counter unavailable. Check the window configuration.");
    note.textContent = "";
    return;
  }
  period.textContent = dayText(window.start) + " → " + dayText(window.end) +
    T(" · próxima janela: ", " · next window: ") + dayText(window.next) + T(" · datas de Brasília", " · Brasília dates");
  const active = pilots.filter(pilot => counts.get(pilot.name) > 0).length;
  if (window.active) {
    for (const [value, label, zero] of [[active, T("Pilotos com voo na janela", "Pilots with a flight this window"), false],
      [pilots.length - active, T("Pilotos sem voo registrado", "Pilots with no recorded flights"), pilots.length > active],
      [window.daysRemaining, T("Dias restantes, incluindo hoje", "Days left, including today"), false]]) {
      const tile = element("div", "stat" + (zero ? " activity-summary-zero" : ""));
      tile.append(element("strong", "", String(value)), element("span", "", label));
      summary.append(tile);
    }
  }
  note.textContent = T("Contador independente do desafio semanal: conta os voos concluídos lidos no histórico da companhia nesta janela. Vermelho somente com zero; um voo registrado retira o alerta. A contagem zera automaticamente a cada 30 dias. Fechar a janela com zero pode levar à exclusão, por decisão da administração. Os dados são parciais e dependem da sincronização; confirme o histórico e a data de ingresso antes de decidir.",
    "Independent of the weekly challenge: counts completed flights read from the company history in this window. Red only at zero; one recorded flight clears the alert. Counts reset automatically every 30 days. Finishing the window with zero may lead to removal at the administration’s discretion. Data is partial and depends on sync; verify the history and join date before deciding.");
}

// Pente fino de 29/11, item 21: a página abre com os aeroportos da malha (aeroportos-rede.js, 3 KB) e só busca o
// cadastro mundial (aeroportos.js, 250 KB comprimido) quando precisa: versão dos admins, link compartilhado, simulador
// de rota ou aeroporto dos dados que não está no arquivo pequeno.
let allAirports = null;
function loadAllAirports() {
  allAirports ??= new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "./aeroportos.js?v=4";
    script.onload = () => resolve(true);
    script.onerror = () => { allAirports = null; script.remove(); reject(new Error("aeroportos.js")); };
    document.head.append(script);
  });
  return allAirports;
}
const missingAirports = () => [...hubs, ...fleet.flatMap(plane => [plane.airport, plane.base]),
  ...routes.flatMap(route => [route.origin, route.destination]), ...flightLog.flatMap(flight => [flight.origin, flight.destination])]
  .some(code => code && !Object.hasOwn(airports, code));

async function start() {
  applyStaticTexts();
  try { localStorage.removeItem("vortex-simbrief-v1"); } catch { /* Limpa a integração descontinuada sem afetar a página. */ }
  document.querySelector("#snapshot-time").textContent = T("Carregando dados da Vortex…", "Loading Vortex data…");
  document.querySelector("#snapshot-note").textContent = T("A frota e as rotas vêm da última coleta no PilOps.",
    "Fleet and routes come from the last PilOps sync.");
  let data;
  try {
    // O parâmetro evita a cópia em cache do GitHub Pages e traz sempre a coleta mais recente.
    const response = await fetch(dataUrl("dados.json"), { cache: "no-store" });
    if (!response.ok) throw new Error();
    data = await response.json();
  } catch {
    document.querySelector("#snapshot-time").textContent = T("Não foi possível carregar os dados da Vortex.", "Could not load the Vortex data.");
    document.querySelector("#snapshot-note").textContent = T("Confira a conexão e recarregue a página.", "Check your connection and reload the page.");
    return;
  }
  fleet = data.fleet;
  routes = data.routes;
  hubs = new Set(data.hubs);
  pilots = data.pilots || [];
  flightLog = data.flights || [];
  VortexNetwork.setFlown(flightLog);
  flightsSince = data.flightsSince || null;
  routesSeen = data.routesSeen && typeof data.routesSeen === "object" ? data.routesSeen : {};
  capturedAt = data.capturedAt || null;
  publishedAt = newerStamp(publishedAt, capturedAt);
  pilotsCapturedAt = data.pilotsCapturedAt || null;
  wearAt = data.wearAt || null;
  fuelStats = data.fuelStats || { routes: [], models: [] };
  // Ao vivo mais rápido (30/11): o cadastro mundial de aeroportos (650 KB, só para admins ou link compartilhado) e os
  // demais arquivos descem juntos, não um depois do outro; o ao vivo dos admins liga assim que tudo chega.
  const world = full || missingAirports() || new URLSearchParams(location.search).has("legs")
    ? loadAllAirports().catch(() => { /* Sem o cadastro mundial, valem os aeroportos da malha. */ }) : null;
  await Promise.all([world, (async () => {
    try {
      const response = await fetch(dataUrl("operacao.json"), { cache: "no-store" });
      if (response.ok) operationConfig = VortexOperation.read(await response.json(), routes);
    } catch { /* A operação é opcional; mapa, frota e demais seções continuam disponíveis. */ }
  })(), (async () => {
    try {
      const response = await fetch(dataUrl("evento.json"), { cache: "no-store" });
      if (response.ok) eventConfig = await response.json();
    } catch { /* Sem voo em grupo marcado, o quadro fica escondido. */ }
  })(), (async () => {
    try {
      const response = await fetch(dataUrl("atividade.json"), { cache: "no-store" });
      if (response.ok) activityConfig = VortexActivity.read(await response.json());
    } catch { /* Sem configuração válida, não se atribui alerta de inatividade. */ }
  })(), loadStands(), loadReservations(), loadMonthlyArchive()]);
  coverage = new Map(routes.map(route => [route, routeCoverage(route)]));
  // Só entram no filtro e no mapa os aeroportos que a Vortex usa: posição da frota, rotas e hubs.
  airportCodes = [...new Set([
    ...hubs, ...fleet.map(plane => plane.airport),
    ...routes.flatMap(route => [route.origin, route.destination]),
  ])].filter(Boolean).sort();

  paintTotals();
  const shared = new URLSearchParams(location.search);
  const from = shared.get("from"), to = shared.get("to");
  const sharedPlan = VortexNetwork.readSharedPlan(shared.get("legs"), routes, from, to, code => Object.hasOwn(airports, code));
  const sharedRoute = sharedPlan?.[0] || VortexNetwork.direct(routes, from, to);
  if (sharedRoute) {
    state.origin = sharedRoute.origin;
    state.focus = sharedRoute;
    state.prefix = fleet.some(plane => plane.prefix === shared.get("aircraft")) ? shared.get("aircraft") : "";
    if (sharedPlan && (sharedPlan.length > 1 || sharedRoute.code === "Traslado")) {
      state.plan = sharedPlan;
      state.focus = null;
    }
  }
  paintAll();
  full?.start();
}

function renderSnapshotStatus() {
  const stamp = Date.parse(publishedAt || capturedAt);
  const time = document.querySelector("#snapshot-time");
  const note = document.querySelector("#snapshot-note");
  const age = document.querySelector("#snapshot-age");
  const known = Number.isFinite(stamp);
  age.hidden = !known;
  if (!known) {
    time.textContent = T("Coleta com horário desconhecido", "Sync time unknown");
    note.textContent = T("Confira a posição da frota e as vagas diretamente no PilOps.",
      "Check fleet positions and slots directly in PilOps.");
    return;
  }
  const date = new Intl.DateTimeFormat(locale(), {
    dateStyle: lang === "en" ? "medium" : "short", timeStyle: "short", timeZone: "America/Sao_Paulo",
  }).format(stamp);
  const minutes = Math.max(0, Math.floor((Date.now() - stamp) / 60000));
  const hours = Math.floor(minutes / 60);
  const stale = hours >= 24;
  age.className = "tag " + (stale ? "warn" : "neutral");
  age.textContent = syncAge(stamp);
  time.textContent = date + T(" (Brasília)", " (Brasília time)");
  renderSyncStatus();
  note.textContent = stale
    ? T("Coleta de 24 horas ou mais. Confira as posições da frota, a carga e os passageiros no PilOps antes de voar.",
      "This sync is at least 24 hours old. Check fleet positions, cargo and passengers in PilOps before flying.")
    : T("Dados da última sincronização manual. Confira a disponibilidade atual de aeronaves, carga e passageiros no PilOps.",
      "Data from the last manual sync. Check current aircraft, cargo and passenger availability in PilOps.");
}

// Sincronismo defasado (09/12/2026): em 07/12 a sincronização do admin parou 36 horas sem ninguém notar. O quadro da
// coleta mostra as duas (pilotos e admin) e, se uma passar de syncStaleHours, aparece o alerta nela e no topo da página.
const syncStaleHours = 6;
function syncAge(stamp) {
  const minutes = Math.max(0, Math.floor((Date.now() - stamp) / 60000));
  const hours = Math.floor(minutes / 60);
  return new Intl.RelativeTimeFormat(locale(), { numeric: "auto" }).format(hours ? -hours : -minutes, hours ? "hour" : "minute");
}
const syncIsStale = stamp => Number.isFinite(stamp) && Date.now() - stamp >= syncStaleHours * 3600000;
function renderSyncStatus() {
  const staleText = T("⚠ Defasado · requer atualização do dono", "⚠ Out of date · needs the owner to update");
  const pilotsStamp = Date.parse(publishedAt || capturedAt);
  const pilotsStale = syncIsStale(pilotsStamp);
  // Coleta mais nova só neste navegador (admin sem publicar): avisa, em vez de esconder o atraso do site.
  const localOnly = Date.parse(capturedAt) - pilotsStamp > 60000;
  let localTag = document.querySelector("#snapshot-local");
  if (!localTag) {
    localTag = element("span", "tag warn");
    localTag.id = "snapshot-local";
    document.querySelector("#snapshot-stale")?.after(localTag);
  }
  localTag.hidden = !localOnly;
  localTag.textContent = localOnly ? T("⚠ Coleta de ", "⚠ Collection from ") + standsDate(capturedAt) +
    T(" só neste navegador, não publicada", " only in this browser, not published") : "";
  const pilotsTag = document.querySelector("#snapshot-stale");
  pilotsTag.hidden = !pilotsStale;
  pilotsTag.textContent = staleText;

  const adminRow = document.querySelector("#admin-sync");
  const adminIso = publishedStandsAt || standsData?.capturedAt;
  const adminStamp = Date.parse(adminIso);
  const adminKnown = Number.isFinite(adminStamp);
  const adminStale = adminKnown && syncIsStale(adminStamp);
  adminRow.hidden = !adminKnown;
  if (adminKnown) {
    document.querySelector("#admin-sync-time").textContent = standsDate(adminIso) + T(" (Brasília)", " (Brasília time)");
    const age = document.querySelector("#admin-sync-age");
    age.textContent = syncAge(adminStamp);
    age.className = "tag " + (adminStale ? "warn" : "neutral");
    const tag = document.querySelector("#admin-sync-stale");
    tag.hidden = !adminStale;
    tag.textContent = staleText;
  }

  const alert = document.querySelector("#sync-alert");
  if (!alert) return;
  const which = pilotsStale && adminStale ? T("Sincronismos dos pilotos e do admin defasados", "Pilots' and admin sync out of date")
    : adminStale ? T("Sincronismo do admin defasado", "Admin sync out of date")
    : pilotsStale ? T("Sincronismo dos pilotos defasado", "Pilots' sync out of date") : "";
  alert.hidden = !which;
  alert.textContent = which ? "⚠ " + which : "";
  alert.title = which ? T("Requer atualização do dono. Clique para ver os horários.", "Needs the owner to update. Click to see the times.") : "";
}
document.querySelector("#sync-alert")?.addEventListener("click", () =>
  document.querySelector(".sync-status")?.scrollIntoView({ behavior: "smooth", block: "center" }));
// A idade muda com o tempo: confere de novo a cada 5 minutos, mesmo sem nova coleta.
setInterval(() => { if (fleet.length) renderSnapshotStatus(); }, 300000);

// Tudo o que depende do idioma: textos fixos, cabeçalho da coleta, listas dos filtros e todas as seções.
function paintAll() {
  applyStaticTexts();
  paintMissionTheme();
  if (!fleet.length) return;
  renderSnapshotStatus();
  paintTotals();
  renderFleetMap();
  renderReservations();

  airportSelect.replaceChildren(new Option(T("Todos os aeroportos", "All airports"), ""));
  const simulationAirports = document.querySelector("#simulation-airports");
  simulationAirports.replaceChildren();
  for (const code of airportCodes) {
    const planes = fleet.filter(plane => plane.airport === code).length;
    const departures = routes.filter(route => route.origin === code).length;
    const counts = [planes && planes + (planes > 1 ? T(" aeronaves", " aircraft") : T(" aeronave", " aircraft")),
      departures && departures + (departures > 1 ? T(" rotas", " routes") : T(" rota", " route"))].filter(Boolean).join(" · ");
    airportSelect.add(new Option(code + " · " + airportName(code) + (counts ? " — " + counts : ""), code));
    simulationAirports.append(new Option(airportName(code), code));
  }
  aircraftSelect.replaceChildren(new Option(T("Toda a frota", "Whole fleet"), ""));
  for (const plane of [...fleet].sort((a, b) => a.prefix.localeCompare(b.prefix))) {
    aircraftSelect.add(new Option(plane.prefix + " · " + plane.model +
      (unavailable(plane) ? " (" + statusLabel(plane.status).toLowerCase() + ")" : ""), plane.prefix));
  }
  circuits = findCircuits();
  computeCommunity();
  render(false);
  renderCoverage();
  renderAlerts();
  renderRanking();
  renderRealloc();
  renderRevenue();
  renderRouteBoard();
  renderScale();
  renderOperation();
  renderMonthlyRanking();
  renderGroupEvent();
  renderUpcoming();
  renderRecap();
  renderAchievements();
  renderRanksLegend();
  renderSimulation();
  renderStandsStatus();
  renderLoadSelectors();
  renderLoadResults();
  paintAdminUpdate();
  full?.paint();
}

function setLanguage(next) {
  if (next === lang) return;
  lang = next;
  try { localStorage.setItem(langKey, lang); } catch { /* navegador sem armazenamento */ }
  number = new Intl.NumberFormat(locale());
  const url = new URL(location.href);
  if (url.searchParams.has("lang")) { url.searchParams.set("lang", lang); history.replaceState(null, "", url); }
  paintAll();
}

for (const choice of document.querySelectorAll("#lang button")) {
  choice.addEventListener("click", () => setLanguage(choice.dataset.lang));
}

// ---------- Realocação de aeronaves ----------
// Para cada aeronave: quanto ela voou nos voos lidos e o que fazer com ela agora. Uma aeronave parada vai
// para onde há rota sem aeronave livre capaz (de preferência voando uma rota VTX no caminho); duas aeronaves
// não são mandadas para cobrir as mesmas rotas; as mais usadas recebem uma substituta parada.

const realloc = { view: "acoes", filter: "todas" };
const daysBetween = (from, to) => Math.round((Date.parse(to + "T12:00:00Z") - Date.parse(from + "T12:00:00Z")) / 86_400_000);
const referenceDay = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" })
  .format(capturedAt ? new Date(capturedAt) : new Date());
const agoText = days => days <= 0 ? T("hoje", "today") : days === 1 ? T("ontem", "yesterday")
  : T("há " + days + " dias", days + " days ago");
const where = placeLabel;
const plural = (count, one, many) => count + " " + (count === 1 ? one : many);
const flyableFrom = (plane, code) => routes.filter(route => route.origin === code && canFly(plane, route.origin, route.destination));
const legText = route => route.code + " " + route.origin + " → " + route.destination;
const blockText = (miles, plane, origin, destination) => nm(miles) + (blockLabel(miles, plane, origin, destination) ?
  ", " + blockLabel(miles, plane, origin, destination) : "");

const activityLevels = () => ({
  parada: [T("Parada", "Idle"), "bad"],
  pouco: [T("Pouco usada", "Little used"), "warn"],
  ativa: [T("Ativa", "Active"), "ok"],
  muito: [T("Muito usada", "Heavily used"), "hot"],
  indisponivel: [T("Indisponível", "Unavailable"), "neutral"],
});

const reallocKinds = () => ({
  realocar: { title: T("Precisam ser realocadas", "Need relocating"), hint: T("levar para onde falta aeronave", "take them where an aircraft is missing") },
  voar: { title: T("Prontas para voar", "Ready to fly"), hint: T("já estão no lugar certo: só falta piloto", "already in the right place: just need a pilot") },
  revezar: { title: T("Muito usadas", "Heavily used"), hint: T("dividir os voos com uma aeronave parada", "share the flying with an idle aircraft") },
  ok: { title: T("Em boa rotação", "In good rotation"), hint: T("voando normalmente: nada a fazer", "flying normally: nothing to do") },
  indisponivel: { title: T("Indisponíveis", "Unavailable"), hint: T("em uso ou em manutenção agora", "in use or in maintenance now") },
});

function fleetActivity() {
  const today = referenceDay();
  // "Muito usada": pelo menos 3 voos e o dobro da média de voos por aeronave no período.
  const busyLine = Math.max(3, Math.ceil(2 * flightLog.length / Math.max(1, fleet.length)));
  return fleet.map(plane => {
    const flights = flightLog.filter(flight => flight.prefix === plane.prefix).sort((a, b) => b.date.localeCompare(a.date));
    const last = flights[0] || null;
    const idleDays = last ? daysBetween(last.date, today) : null;
    const level = unavailable(plane) ? "indisponivel" : !flights.length ? "parada" : idleDays >= 3 ? "pouco"
      : flights.length >= busyLine ? "muito" : "ativa";
    return { plane, flights, last, idleDays, level, minutes: flights.reduce((sum, flight) => sum + flight.minutes, 0),
      longest: Math.max(0, ...flights.map(flight => flight.nm)) };
  });
}

const lastFlightText = item => item.last
  ? T("último voo ", "last flight ") + agoText(item.idleDays) + " (" + dayText(item.last.date) + T(") por @", ") by @") + item.last.pilot + ", " +
    item.last.origin + " → " + item.last.destination
  : T("nenhum voo registrado", "no flight recorded") + (flightsSince ? T(" desde ", " since ") + dayText(flightsSince) : "");

function reallocCards() {
  const items = fleetActivity();
  const network = networkAirports();
  const pairs = flownPairs();
  const claimed = new Set();   // rotas que já ganharam uma aeronave nesta rodada de sugestões
  const assigned = new Set();  // aeronaves que já receberam um destino
  const freeAt = code => fleet.filter(plane => plane.airport === code && !unavailable(plane));
  const cards = [];

  // 1. Paradas e fora da rede: primeiro as que estão fora da rede, depois as paradas há mais tempo.
  const idle = items.filter(item => item.level === "parada" || item.level === "pouco" ||
    (item.level !== "indisponivel" && !network.has(item.plane.airport)))
    .sort((a, b) => network.has(a.plane.airport) - network.has(b.plane.airport) || (b.idleDays ?? 999) - (a.idleDays ?? 999));
  for (const item of idle) {
    const { plane } = item;
    const outside = !network.has(plane.airport);
    const here = flyableFrom(plane, plane.airport);
    const departures = routes.filter(route => route.origin === plane.airport).length;
    const crowd = freeAt(plane.airport).length;
    const surplus = !outside && crowd > departures;
    const targets = [...network].filter(code => code !== plane.airport && airports[code]).map(code => ({
      code, miles: distance(plane.airport, code), direct: canFly(plane, plane.airport, code),
      via: routes.find(route => route.origin === plane.airport && route.destination === code && canFly(plane, route.origin, route.destination)) || null,
      needs: routes.filter(route => route.origin === code && !claimed.has(route) && coverage.get(route)?.status === "reposicionar" &&
        canFly(plane, route.origin, route.destination)),
    })).filter(target => target.needs.length && (target.via || target.direct))
      .sort((a, b) => b.needs.length - a.needs.length || Boolean(b.via) - Boolean(a.via) || a.miles - b.miles);

    const why = outside ? T("Ela está em " + where(plane.airport) + ", onde nenhuma rota da Vortex começa.",
      "It is at " + where(plane.airport) + ", where no Vortex route starts.")
      : !here.length ? T("Nenhuma rota que sai de " + plane.airport + " está ao alcance deste modelo.",
        "No route departing " + plane.airport + " is within this model's range.")
        : surplus ? T("Há " + crowd + " aeronaves livres em " + plane.airport + " para só " + plural(departures, "rota", "rotas") + " de partida.",
          "There are " + crowd + " free aircraft at " + plane.airport + " for only " + plural(departures, "departing route", "departing routes") + ".")
          : "";

    if (outside || !here.length || (surplus && targets.length)) {
      let target = targets[0];
      let fallback = null;
      if (!target) fallback = repositionOptions(plane)[0] || null;
      const code = target?.code || fallback?.code;
      if (!code) {
        cards.push({ kind: "realocar", item, action: T("Planeje um traslado com escala: nenhum aeroporto da rede está ao alcance sem parar.",
          "Plan a ferry with a stop: no network airport is within range non-stop."),
          why, button: [T("Abrir no mapa", "Open on map"), () => focusPlane(plane)] });
        continue;
      }
      assigned.add(plane.prefix);
      const via = target?.via || null;
      const leg = blockText(distance(plane.airport, code), plane, plane.airport, code);
      const action = via
        ? T("Voe a rota " + legText(via) + " (" + leg + "). Ela já deixa a aeronave em " + where(code) + ".",
          "Fly route " + legText(via) + " (" + leg + "). It leaves the aircraft at " + where(code) + ".")
        : T("Faça um traslado até " + where(code) + " (" + leg + ").", "Ferry it to " + where(code) + " (" + leg + ").");
      let reason;
      if (target) {
        target.needs.forEach(route => claimed.add(route));
        const listed = target.needs.slice(0, 3).map(route => route.origin + " → " + route.destination).join(", ");
        const extra = target.needs.length > 3 ? T(" e mais ", " and ") + (target.needs.length - 3) + T("", " more") : "";
        reason = T("Em " + code + ", " + (target.needs.length > 1 ? target.needs.length + " rotas esperam" : "1 rota espera") +
          " uma aeronave que ela alcança: " + listed + extra + ".",
          "At " + code + ", " + (target.needs.length > 1 ? target.needs.length + " routes are waiting" : "1 route is waiting") +
          " for an aircraft that can fly them: " + listed + extra + ".");
      } else {
        reason = T("De " + code + " saem " + plural(fallback.flyable.length, "rota que ela alcança", "rotas que ela alcança") + ".",
          code + " has " + plural(fallback.flyable.length, "departing route", "departing routes") + " within its range.");
      }
      cards.push({ kind: "realocar", item, action, why: [why, reason].filter(Boolean).join(" "), hangar: code === plane.base,
        route: via || VortexNetwork.ferried(plane.airport, code),
        button: [T("Ver no mapa", "Show on map"), () => via ? showPlan(plane, [via]) : planFerry(plane, code)] });
      continue;
    }

    // Tem rota daqui: sugere a melhor, priorizando rota nunca voada e destino onde falta aeronave.
    const needAirports = new Set(routes.filter(route => coverage.get(route)?.status === "reposicionar").map(route => route.origin));
    // Rota já sugerida para outra aeronave vai para o fim da fila.
    const score = route => (claimed.has(route) ? -10 : 0) + (pairs.has(route.origin + "-" + route.destination) ? 0 : 2) +
      (needAirports.has(route.destination) ? 1 : 0);
    const best = [...here].sort((a, b) => score(b) - score(a) ||
      (distance(a.origin, a.destination) ?? 0) - (distance(b.origin, b.destination) ?? 0));
    const route = best[0];
    claimed.add(route);
    const notes = [];
    if (!pairs.has(route.origin + "-" + route.destination)) notes.push(T("Essa rota ainda não tem voo registrado.", "This route has no recorded flight yet."));
    if (needAirports.has(route.destination)) notes.push(T("E ela chega a " + route.destination + ", onde falta aeronave para outras rotas.",
      "And it lands at " + route.destination + ", where other routes are missing an aircraft."));
    cards.push({ kind: "voar", item, route,
      action: T("Voe a rota ", "Fly route ") + legText(route) + " (" + blockText(distance(route.origin, route.destination), plane, route.origin, route.destination) + ").",
      why: [T((item.level === "parada" ? "Está parada" : "Está sem voar " + agoText(item.idleDays)) + " em " + where(plane.airport) +
        ", que tem rota ao alcance dela.",
        (item.level === "parada" ? "It is idle at " : "Its last flight was " + agoText(item.idleDays) + " and it sits at ") + where(plane.airport) +
        ", which has a route within its range."), ...notes].join(" "),
      others: best.slice(1, 4).map(other => other.origin + " → " + other.destination),
      button: [T("Ver no mapa", "Show on map"), () => showPlan(plane, [route])] });
  }

  // 2. Muito usadas: indica uma substituta parada que alcança as mesmas distâncias.
  const spare = items.filter(item => (item.level === "parada" || item.level === "pouco") && network.has(item.plane.airport) &&
    !assigned.has(item.plane.prefix));
  const usedSubs = new Set();
  for (const item of items.filter(entry => entry.level === "muito" && !idle.includes(entry))) {
    const { plane } = item;
    // Cada substituta é indicada para uma aeronave só, enquanto houver outras opções.
    const subs = spare.filter(other => ["ok", "limite"].includes(reach(other.plane, item.longest)))
      .sort((a, b) => usedSubs.has(a.plane.prefix) - usedSubs.has(b.plane.prefix) ||
        (b.plane.airport === plane.airport) - (a.plane.airport === plane.airport) ||
        (b.plane.model === plane.model) - (a.plane.model === plane.model) ||
        (distance(plane.airport, a.plane.airport) ?? Infinity) - (distance(plane.airport, b.plane.airport) ?? Infinity));
    const sub = subs[0]?.plane;
    if (sub) usedSubs.add(sub.prefix);
    const share = T("Fez " + item.flights.length + " dos " + flightLog.length + " voos lidos (" + hoursText(item.minutes) + " de voo).",
      "Flew " + item.flights.length + " of the " + flightLog.length + " flights read (" + hoursText(item.minutes) + " in the air).");
    cards.push({ kind: "revezar", item,
      action: sub
        ? T("Ofereça o próximo voo para a " + sub.prefix + " (" + sub.model + ", " +
          (sub.airport === plane.airport ? "parada no mesmo aeroporto, " + sub.airport : "parada em " + where(sub.airport)) + ").",
          "Give the next flight to " + sub.prefix + " (" + sub.model + ", " +
          (sub.airport === plane.airport ? "idle at the same airport, " + sub.airport : "idle at " + where(sub.airport)) + ").")
        : T("Siga usando, mas acompanhe o desgaste no PilOps: não há aeronave parada que cubra as mesmas distâncias.",
          "Keep using it, but watch its wear on PilOps: no idle aircraft covers the same distances."),
      why: share + (sub ? T(" Dividir os voos espalha o desgaste e deixa a frota inteira em uso.",
        " Sharing the flying spreads the wear and keeps the whole fleet in use.") : ""),
      button: sub ? [T("Ver a substituta", "Show the substitute"), () => focusPlane(sub)] : [T("Abrir no mapa", "Open on map"), () => focusPlane(plane)] });
  }

  for (const item of items.filter(entry => entry.level === "ativa" && !idle.includes(entry))) {
    cards.push({ kind: "ok", item, action: T("está voando normalmente, nada a fazer.", "flying normally, nothing to do."), why: "",
      button: [T("Abrir no mapa", "Open on map"), () => focusPlane(item.plane)] });
  }
  for (const item of items.filter(entry => entry.level === "indisponivel")) {
    cards.push({ kind: "indisponivel", item,
      action: /manuten/i.test(item.plane.status)
        ? T("em manutenção. Volta às sugestões quando sair.", "in maintenance. It comes back to the suggestions when it is out.")
        : T("em uso por um piloto agora. Volta às sugestões quando pousar.", "in use by a pilot right now. It comes back to the suggestions after landing."),
      why: "", button: null });
  }
  return { cards, items };
}

function focusPlane(plane) {
  chooseAircraft(plane.prefix);
  worldMapCard().scrollIntoView({ behavior: "smooth", block: "start" });
}

function showPlan(plane, legs) {
  Object.assign(state, { prefix: plane.prefix, origin: plane.airport, focus: null, tab: "routes", plan: [...legs] });
  render();
  worldMapCard().scrollIntoView({ behavior: "smooth", block: "start" });
}

function reallocRow(card) {
  const { plane } = card.item;
  const row = element("li", "realloc-item kind-" + card.kind);
  const head = element("div", "row-head");
  head.append(button(plane.prefix + " · " + plane.model, "item-heading", () => focusPlane(plane)));
  const tags = element("div", "tags");
  const [levelLabel, levelTone] = activityLevels()[card.item.level];
  tags.append(element("span", "tag " + levelTone, levelLabel));
  if (card.hangar) tags.append(element("span", "tag neutral", T("Volta ao hangar", "Back to its hangar")));
  const maintenance = maintenanceOf(plane);
  if (maintenance) tags.append(element("span", "tag " + (maintenance.level === "red" ? "bad" : "warn"),
    maintenance.level === "red" ? T("Manutenção crítica", "Critical maintenance") : T("Perto da manutenção", "Maintenance soon")));
  head.append(tags);
  row.append(head);
  row.append(element("span", "meta", T("Agora em ", "Now at ") + where(plane.airport) + " · hangar " + (plane.base || T("não informado", "not given")) +
    " · " + lastFlightText(card.item)));
  const action = element("p", "todo");
  action.append(element("strong", "", card.kind === "ok" || card.kind === "indisponivel" ? T("Situação: ", "Status: ") : T("O que fazer: ", "What to do: ")),
    card.action);
  row.append(action);
  if (card.route) appendAirportWarning(row, card.route, plane.model);
  if (card.why) row.append(element("p", "why", T("Por quê: ", "Why: ") + card.why));
  if (card.others?.length) row.append(element("span", "meta", T("Outras rotas daqui ao alcance: ", "Other routes from here within range: ") +
    card.others.join(", ") + "."));
  if (card.button) {
    const actions = element("div", "plan-actions");
    actions.append(button(card.button[0], "secondary small", card.button[1]));
    row.append(actions);
  }
  return row;
}

function renderRealloc() {
  const list = document.querySelector("#realloc");
  if (!list || !fleet.length) return;
  const { cards, items } = reallocCards();
  const kinds = reallocKinds();
  const levels = activityLevels();
  const order = Object.keys(kinds);

  // Contadores que também servem de filtro.
  const stats = document.querySelector("#realloc-stats");
  stats.replaceChildren(...order.map(kind => {
    const count = cards.filter(card => card.kind === kind).length;
    const tile = button("", "stat stat-" + kind, () => {
      realloc.filter = realloc.filter === kind ? "todas" : kind;
      realloc.view = "acoes";
      renderRealloc();
    });
    tile.setAttribute("aria-pressed", String(realloc.filter === kind));
    tile.append(element("strong", "", String(count)), element("span", "", kinds[kind].title),
      element("small", "", kinds[kind].hint));
    return tile;
  }));
  for (const tab of document.querySelectorAll("#realloc-tabs button")) {
    tab.setAttribute("aria-pressed", String(tab.dataset.view === realloc.view));
  }

  const days = flightsSince ? daysBetween(flightsSince, referenceDay()) + 1 : 0;
  const period = flightsSince ? T(" desde ", " since ") + dayText(flightsSince) + " (" + plural(days, T("dia", "day"), T("dias", "days")) + ")" : "";
  const summary = document.querySelector("#realloc-summary");
  const rows = [];
  if (realloc.view === "acoes") {
    summary.textContent = T("Sugestões calculadas com a posição de cada aeronave na última coleta e os " + flightLog.length +
      " voos lidos" + period + ". Os grupos de cima são os mais urgentes. Elas são recalculadas a cada sincronização.",
      "Suggestions based on each aircraft's position in the last sync and the " + flightLog.length +
      " flights read" + period + ". The groups at the top are the most urgent. They are recalculated with every sync.") +
      (realloc.filter !== "todas" ? T(" Filtro: ", " Filter: ") + kinds[realloc.filter].title.toLowerCase() +
        T(" (clique de novo no quadro para ver tudo).", " (click the box again to see everything).") : "");
    for (const kind of order) {
      if (realloc.filter !== "todas" && realloc.filter !== kind) continue;
      const group = cards.filter(card => card.kind === kind);
      if (!group.length) continue;
      rows.push(element("li", "group", kinds[kind].title + " · " + kinds[kind].hint));
      rows.push(...group.map(reallocRow));
    }
    if (!rows.length) rows.push(element("li", "meta", T("Nenhuma aeronave neste grupo agora.", "No aircraft in this group right now.")));
  } else {
    summary.textContent = T("Voos de cada aeronave" + period + ", da mais usada para a menos usada. O PilOps mostra só os 10 voos " +
      "mais recentes da companhia, então a contagem cresce a cada sincronização.",
      "Flights per aircraft" + period + ", from most to least used. PilOps only shows the company's 10 most recent " +
      "flights, so the count grows with every sync.");
    const sorted = [...items].sort((a, b) => b.flights.length - a.flights.length || b.minutes - a.minutes ||
      a.plane.prefix.localeCompare(b.plane.prefix));
    const max = Math.max(1, ...sorted.map(item => item.flights.length));
    for (const item of sorted) {
      const row = element("li", "activity");
      const head = element("div", "row-head");
      head.append(button(item.plane.prefix + " · " + item.plane.model, "item-heading", () => focusPlane(item.plane)));
      const [label, tone] = levels[item.level];
      head.append(element("span", "tag " + tone, label));
      const flightsText = plural(item.flights.length, T("voo", "flight"), T("voos", "flights"));
      const bar = element("div", "bar");
      bar.setAttribute("role", "img");
      bar.setAttribute("aria-label", flightsText);
      const fill = element("i", "fill-" + item.level);
      fill.style.width = (item.flights.length / max * 100) + "%";
      bar.append(fill);
      row.append(head, bar, element("span", "meta", (item.flights.length
        ? flightsText + " · " + hoursText(item.minutes) + T(" de voo · ", " flown · ")
        : "") + lastFlightText(item) + T(" · agora em ", " · now at ") + item.plane.airport));
      rows.push(row);
    }
  }
  list.replaceChildren(...rows);
}

for (const tab of document.querySelectorAll("#realloc-tabs button")) {
  tab.addEventListener("click", () => { realloc.view = tab.dataset.view; renderRealloc(); });
}

// ---------- Variações percentuais de receita ----------
// Os valores financeiros são processados no coletor local. O arquivo público só contém variações.
const percent = value => (value > 0 ? "+" : value < 0 ? "−" : "") +
  new Intl.NumberFormat(locale(), { maximumFractionDigits: 1 }).format(Math.abs(value * 100)) + "%";
const revenueStates = () => ({
  queda: [T("Queda de 10% ou mais", "Drop of 10% or more"), "bad"],
  recuperada: [T("Queda anterior, recuperada", "Earlier drop, recovered"), "warn"],
  alta: [T("Alta de 10% ou mais", "Rise of 10% or more"), "ok"],
  estavel: [T("Estável", "Stable"), "neutral"],
});
function revenueRow(group) {
  const row = element("li", "revenue-item state-" + group.state);
  const head = element("div", "row-head");
  head.append(element("strong", "circuit", group.origin + " → " + group.destination + " · " + group.model));
  const [label, tone] = revenueStates()[group.state];
  head.append(element("span", "tag " + tone, label));
  row.append(head, element("p", "why", percent(group.change) + T(" em relação à referência dos voos anteriores.",
    " against the reference from earlier flights.")), element("span", "meta", group.count +
    T(" voos comparáveis · último: ", " comparable flights · last: ") + dayText(group.lastDate)));
  return row;
}
const revenueShown = 5;
let revenueOpen = false;
function renderRevenue() {
  const list = document.querySelector("#revenue");
  if (!list) return;
  const revenueMonitor = full?.revenueIndicators?.() ?? null;
  document.querySelector("#revenue-card").hidden = !revenueMonitor;
  document.querySelector("#nav-revenue").hidden = !revenueMonitor;
  if (!revenueMonitor) {
    list.replaceChildren();
    document.querySelector("#revenue-alert").hidden = true;
    return;
  }
  const groups = revenueMonitor.groups || [];
  const compared = groups.filter(group => group.state !== "unico" && Number.isFinite(group.change));
  const count = key => compared.filter(group => group.state === key).length;
  const drops = compared.filter(group => group.state === "queda");
  const tile = (value, title, hint, kind) => {
    const box = element("div", "stat stat-" + kind);
    box.append(element("strong", "", String(value)), element("span", "", title), element("small", "", hint));
    return box;
  };
  document.querySelector("#revenue-stats").replaceChildren(
    tile(count("queda"), T("Rotas com queda", "Routes with a drop"), T("10% ou mais abaixo", "10% or more lower"), "queda"),
    tile(count("alta"), T("Rotas com alta", "Routes with a rise"), T("10% ou mais acima", "10% or more higher"), "alta"),
    tile(count("estavel") + count("recuperada"), T("Rotas estáveis", "Stable routes"), T("dentro da variação normal", "within normal variation"), "estavel"),
    tile(groups.length - compared.length, T("Aguardando 2º voo", "Waiting for a 2nd flight"), T("mesma rota e mesmo modelo", "same route and aircraft model"), "unico"));
  document.querySelector("#revenue-summary").textContent = T(
    "Somente variações percentuais. " + revenueMonitor.readCount + " voos analisados; " + compared.length + " combinações de rota e modelo com comparação. Os percentuais são atualizados a cada sincronização manual.",
    "Percentage changes only. " + revenueMonitor.readCount + " flights analysed; " + compared.length + " comparable route and aircraft combinations. Percentages are updated with each manual sync.");
  const order = { queda: 0, recuperada: 1, alta: 2, estavel: 3 };
  const rows = [...compared].sort((a, b) => order[a.state] - order[b.state] || a.change - b.change).map(revenueRow);
  if (!rows.length) rows.push(element("li", "meta", T("Aguardando dois voos comparáveis na mesma rota e modelo.", "Waiting for two comparable flights on the same route and aircraft model.")));
  // Pente fino de 29/11: a lista mostra as 5 primeiras (quedas antes) e um botão para ver todas.
  if (rows.length > revenueShown + 1 && !revenueOpen) {
    const more = element("li", "more");
    more.append(button(T("Ver todas (", "See all (") + rows.length + ")", "secondary small board-more", () => { revenueOpen = true; renderRevenue(); }));
    rows.splice(revenueShown, rows.length, more);
  }
  list.replaceChildren(...rows);
  const banner = document.querySelector("#revenue-alert");
  banner.replaceChildren(); banner.hidden = !drops.length;
  if (drops.length) banner.append(button(T("⚠ Queda de 10% ou mais em ", "⚠ Drop of 10% or more on ") +
    plural(drops.length, T("rota", "route"), T("rotas", "routes")) + T(" — ver percentuais", " — see percentages"), "alert-link", () => document.querySelector("#revenue-card").scrollIntoView({ behavior: "smooth", block: "start" })));
}

// ---------- Rotas em destaque (pedido do Rafael, 29/11/2026) ----------
// Três colunas: rotas cadastradas ainda sem voo (em destaque), as mais rentáveis e as mais voadas. Das rentáveis o site
// aberto só tem a ORDEM (profitRanking, montada na sincronização com a chave a partir dos últimos 10 voos pagos de cada
// rota), nunca o P$. Na versão dos admins, a extensão entrega os valores por window.vortexRouteBoard.
const board = { sort: "hora", open: {} };
const boardShown = 6;
const worldMapCard = () => document.querySelector("#map")?.closest(".map-card") ?? document.querySelector(".map-card");
function adminRouteMoney() {
  try { return full && window.vortexRouteBoard && typeof window.vortexRouteBoard.text === "function" ? window.vortexRouteBoard : null; } catch { return null; }
}
const hasProtectedFinance = () => Boolean(typeof full?.revenueIndicators === "function" ? full.revenueIndicators() : adminRouteMoney()?.ranking?.());
function protectedRouteRanking() {
  try { return hasProtectedFinance() ? adminRouteMoney()?.ranking?.() ?? null : null; } catch { return null; }
}
function showRouteOnMap(route) {
  // Na versão dos admins em modo foco o mapa mundial fica escondido: a extensão leva a rota ao preenchimento.
  try { if (adminRouteMoney()?.open?.(route)) return; } catch { /* segue para o mapa */ }
  Object.assign(state, { origin: route.origin, plan: [], focus: route, tab: "routes" });
  render(false);
  frame(listedRoutes());
  worldMapCard().scrollIntoView({ behavior: "smooth", block: "start" });
}
// Voos lidos por rota: quantos, o último e os modelos.
function flightsByPair() {
  const pairs = new Map();
  for (const flight of flightLog) {
    const key = flight.origin + "-" + flight.destination;
    if (!pairs.has(key)) pairs.set(key, { count: 0, last: null, models: new Set(), pilots: new Set() });
    const item = pairs.get(key);
    item.count += 1;
    if (flight.pilot) item.pilots.add(flight.pilot);
    if (flight.date && (!item.last || flight.date > item.last)) item.last = flight.date;
    if (flight.model) item.models.add(flight.model);
  }
  return pairs;
}
const boardCover = () => ({
  pronta: [T("Avião livre na origem", "Free aircraft at origin"), "ok"],
  reposicionar: [T("Precisa levar um avião", "Needs an aircraft moved"), "warn"],
  indisponivel: [T("Avião indisponível", "Aircraft unavailable"), "warn"],
  comprar: [T("Nenhum avião alcança", "No aircraft in range"), "bad"],
  aeroporto: [T("Aeroporto não comporta", "Airport can't take it"), "bad"],
  revisao: [T("Rota em revisão", "Route under review"), "neutral"],
});
// Pente fino de 29/11: rota cadastrada que não faz sentido voar (curta demais, base militar sem voo ou aeroporto que
// não comporta os aviões com alcance) não vira convite em "Ainda sem voo"; vai para o fim, marcada "em revisão".
function routeProblem(route, cover) {
  if (cover.status === "aeroporto") return T("o aeroporto não comporta os aviões com alcance", "the airport can't take the aircraft in range");
  if (Number.isFinite(cover.miles) && cover.miles < 50) return T("só " + nm(cover.miles) + " entre os aeroportos", "only " + nm(cover.miles) + " between the airports");
  const closed = restrictedEnds(route).find(rule => rule.limit === "X");
  if (closed) return airportPlace(closed) + T(" é ", " is a ") + T(closed.why[0], closed.why[1]);
  return null;
}
function boardRow(route, { rank = null, tag = null, lines = [], money = null, fresh = false, review = false, bar = null } = {}) {
  const row = element("li", fresh ? "fresh" : review ? "review" : "");
  const head = element("div", "row-head");
  const title = element("div", "board-title");
  if (rank) title.append(element("span", "board-rank", T(rank + "º", "#" + rank)));
  title.append(button(route.origin + " → " + route.destination, "item-heading", () => showRouteOnMap(route)));
  head.append(title);
  if (tag) head.append(element("span", "tag " + tag[1], tag[0]));
  if (isNewRoute(route)) {
    const badge = element("span", "tag board-new", T("Nova", "New"));
    badge.title = T("Cadastrada em ", "Added on ") + dayText(routeSeenDay(route));
    head.append(badge);
  }
  row.append(head);
  if (bar !== null) {
    const track = element("div", "bar");
    const fill = element("i");
    fill.style.width = Math.max(2, bar * 100) + "%";
    track.append(fill);
    row.append(track);
  }
  for (const line of lines.filter(Boolean)) {
    const span = element("span", "meta");
    if (Array.isArray(line)) span.append(...line); else span.textContent = line;
    row.append(span);
  }
  if (money) row.append(element("span", "board-money", money));
  return row;
}
function boardColumn(key, className, title, count, rows, empty, extra = null) {
  const column = element("div", "board-col " + className);
  const heading = element("h3");
  heading.append(element("span", "", title), element("small", "", String(count)));
  column.append(heading);
  if (extra) column.append(extra);
  const list = element("ul", "list");
  const open = board.open[key];
  list.append(...(rows.length ? (open ? rows : rows.slice(0, boardShown)) : [element("li", "meta", empty)]));
  column.append(list);
  if (rows.length > boardShown) {
    column.append(button(open ? T("Mostrar menos", "Show fewer") : T("Ver todas (", "See all (") + rows.length + ")", "secondary small board-more",
      () => { board.open[key] = !open; renderRouteBoard(); }));
  }
  return column;
}
function renderRouteBoard() {
  const grid = document.querySelector("#board");
  if (!grid || !routes.length) return;
  const money = hasProtectedFinance() ? adminRouteMoney() : null;
  const flown = flightsByPair();
  const seen = new Set();
  const registered = routes.filter(route => {
    const key = route.origin + "-" + route.destination;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  const modelsText = item => item && item.models.size ? [...item.models].sort().join(", ") : null;
  const since = flightsSince ? T(" desde ", " since ") + dayText(flightsSince) : "";

  // Ainda sem voo: as de avião livre na origem primeiro; as rotas em revisão no fim.
  const order = { pronta: 0, reposicionar: 1, indisponivel: 2, comprar: 3, aeroporto: 4 };
  const fresh = registered.filter(route => !flown.has(route.origin + "-" + route.destination))
    .map(route => { const cover = coverage.get(route) ?? routeCoverage(route); return { route, cover, problem: routeProblem(route, cover) }; })
    .sort((a, b) => Number(!!a.problem) - Number(!!b.problem) || Number(isNewRoute(b.route)) - Number(isNewRoute(a.route)) ||
      order[a.cover.status] - order[b.cover.status] || (b.cover.miles ?? 0) - (a.cover.miles ?? 0));
  const freshRows = fresh.map(({ route, cover, problem }) => boardRow(route, { fresh: !problem, review: !!problem,
    tag: boardCover()[problem ? "revisao" : cover.status],
    lines: [route.code + " · " + nm(cover.miles) + " · " + scopeOf([route.origin, route.destination]).label,
      problem ? T("Motivo: ", "Reason: ") + problem + "." :
        cover.here.length ? T("Livre na origem: ", "Free at the origin: ") + cover.here.map(plane => plane.prefix).join(", ") : null],
    money: money?.estimate?.(route) ?? null }));

  // Mais rentáveis: a ordem da extensão dos admins (mesmo histórico, mais nova) ou a publicada.
  const ranking = protectedRouteRanking();
  const place = board.sort === "voo" ? "byFlight" : "byHour";
  // Pente fino de 29/11: com 1 ou 2 voos pagos a ordem é fraca; essas rotas vão para o fim, sem posição e apagadas.
  const solid = entry => (entry.item.count || 0) >= 3;
  const ranked = (ranking?.routes || []).map(item => ({ item, route: registered.find(route => route.origin === item.origin && route.destination === item.destination) }))
    .filter(entry => entry.route && Number.isInteger(entry.item[place]))
    .sort((a, b) => Number(solid(b)) - Number(solid(a)) || a.item[place] - b.item[place]);
  const profitRows = ranked.map(({ item, route }, index) => boardRow(route, { rank: solid({ item }) ? index + 1 : null, review: !solid({ item }),
    tag: solid({ item }) ? [plural(item.count, T("voo pago", "paid flight"), T("voos pagos", "paid flights")), "neutral"]
      : [T("amostra pequena · ", "small sample · ") + plural(item.count, T("voo pago", "paid flight"), T("voos pagos", "paid flights")), "warn"],
    lines: [[modelsText(flown.get(route.origin + "-" + route.destination)), item.lastDate ? T("último pago em ", "last paid on ") + dayText(item.lastDate) : null]
      .filter(Boolean).join(" · ")],
    money: money?.text(route) ?? null }));
  const sorter = element("div", "chips board-sort");
  sorter.setAttribute("role", "group");
  sorter.setAttribute("aria-label", T("Ordem das rentáveis", "Profit order"));
  for (const [value, label] of [["hora", T("Por hora de voo", "Per flight hour")], ["voo", T("Por voo", "Per flight")]]) {
    const chip = button(label, "chip", () => { board.sort = value; renderRouteBoard(); });
    chip.setAttribute("aria-pressed", String(board.sort === value));
    sorter.append(chip);
  }
  const profitHead = element("div", "board-note");
  profitHead.append(sorter, element("p", "meta", T("Pela mediana dos últimos 10 voos pagos de cada rota, com qualquer avião. O site mostra só a ordem, sem valores. Rotas com menos de 3 voos pagos ficam no fim, sem posição.",
    "By the median of each route's last 10 paid flights, with any aircraft. The site shows only the order, no values. Routes with fewer than 3 paid flights sit at the end, unranked.")));

  // Mais voadas: voos lidos (pagos e traslados) em cada rota cadastrada.
  const busy = registered.map(route => ({ route, item: flown.get(route.origin + "-" + route.destination) })).filter(entry => entry.item)
    .sort((a, b) => b.item.count - a.item.count || String(b.item.last).localeCompare(String(a.item.last)) ||
      (a.route.origin + a.route.destination).localeCompare(b.route.origin + b.route.destination));
  const most = busy[0]?.item.count || 1;
  const flownRows = busy.map(({ route, item }, index) => boardRow(route, { rank: index + 1,
    tag: [plural(item.count, T("voo", "flight"), T("voos", "flights")), "neutral"], bar: item.count / most,
    lines: [[modelsText(item), item.last ? T("último em ", "last on ") + dayText(item.last) : null].filter(Boolean).join(" · "),
      item.pilots.size ? [T("Pilotos: ", "Pilots: "), ...pilotLinks([...item.pilots].sort((a, b) => a.localeCompare(b)))] : null],
    money: money?.text(route) ?? null }));

  let clickHint = null;
  try { clickHint = money?.clickHint?.() ?? null; } catch { clickHint = null; }
  const added = registered.filter(isNewRoute).length;
  const addedText = added ? T(" " + added + (added === 1 ? " nova" : " novas") + " nos últimos " + newRouteDays + " dias (etiqueta Nova).",
    " " + added + " new in the last " + newRouteDays + " days (New tag).") : "";
  const boardNote = money?.summaryNote?.() ?? (ranking ? T(" 100% por voo equivale à mediana da rota de referência. O índice por hora usa a mesma base.", " 100% per flight equals the reference route's median. The hourly index uses the same base.") : "");
  document.querySelector("#board-summary").textContent = T(
    registered.length + " rotas cadastradas: " + (registered.length - fresh.length) + " já voadas e " + fresh.length + " ainda sem nenhum voo" + since +
    "." + addedText + " " + (clickHint ?? "Clique numa rota para vê-la no mapa.") + boardNote,
    registered.length + " registered routes: " + (registered.length - fresh.length) + " already flown and " + fresh.length + " with no flight yet" + since +
    "." + addedText + " " + (clickHint ?? "Click a route to see it on the map.") + boardNote);
  renderDailyRoute(new Set(ranked.filter(solid).slice(0, 10).map(entry => pairKey(entry.route))));
  renderStarterRoutes();
  grid.replaceChildren(
    boardColumn("fresh", "fresh", T("Ainda sem voo", "Not flown yet"), fresh.length, freshRows,
      T("Todas as rotas cadastradas já tiveram voo.", "Every registered route has been flown.")),
    ...(ranking ? [boardColumn("profit", "profit", T("Mais rentáveis", "Most profitable"), ranked.length, profitRows,
      T("Aguardando voos pagos no histórico.", "Waiting for paid flights in the history."), profitHead)] : []),
    boardColumn("flown", "flown", T("Mais voadas", "Most flown"), busy.length, flownRows,
      T("Nenhum voo registrado" + since + ".", "No flight recorded" + since + ".")));
}

// ---------- Operação da semana e compartilhamento ----------

async function loadMonthlyArchive() {
  try {
    const response = await fetch(dataUrl("podios-mensais.json"), { cache: "no-store" });
    if (!response.ok) return false;
    const archive = VortexCommunity.monthlyPodiums(await response.json(), VortexActivity.today());
    if (!archive || JSON.stringify(monthlyArchive) === JSON.stringify(archive)) return false;
    monthlyArchive = archive;
    return true;
  } catch { return false; }
}

async function refreshData() {
  if (!fleet.length || refreshingData || document.hidden || document.querySelector("dialog[open]")) return;
  refreshingData = true;
  try {
    if (await loadStands()) { renderStandsStatus(); renderLoadReference(); renderFleetMap(); full?.paint(); }
    // As reservas valem mesmo quando o dados.json falha (quarta revisão do Codex).
    const [booked, newPodiums] = await Promise.all([loadReservations(), loadMonthlyArchive()]);
    let applied = false;
    try {
      const response = await fetch(dataUrl("dados.json"), { cache: "no-store" });
      if (response.ok) {
        const published = await response.json();
        if (Number.isFinite(Date.parse(published?.capturedAt))) publishedAt = newerStamp(publishedAt, published.capturedAt);
        applied = applyData(published);
        if (!applied) renderSnapshotStatus();
      }
    } catch { /* Mantém a coleta anterior, seu horário e o aviso de dados antigos. */ }
    if (!applied && (booked || newPodiums)) paintAll();
  } catch { /* Idem. */ }
  finally { refreshingData = false; }
}

// Aplica uma coleta mais nova que a da página (do site ou devolvida pela extensão do dono).
function applyData(data) {
  if (!Array.isArray(data?.fleet) || !data.fleet.length || !Array.isArray(data.routes) || !Array.isArray(data.hubs) ||
      !Number.isFinite(Date.parse(data.capturedAt)) || Date.parse(data.capturedAt) <= Date.parse(capturedAt)) return false;
  fleet = data.fleet; routes = data.routes; hubs = new Set(data.hubs);
  pilots = data.pilots || []; flightLog = data.flights || []; flightsSince = data.flightsSince || null;
  routesSeen = data.routesSeen && typeof data.routesSeen === "object" ? data.routesSeen : {};
  VortexNetwork.setFlown(flightLog);
  capturedAt = data.capturedAt; pilotsCapturedAt = data.pilotsCapturedAt || null; wearAt = data.wearAt || null;
  fuelStats = data.fuelStats || { routes: [], models: [] };
  const currentRoute = old => routes.find(route => VortexOperation.pair(route) === VortexOperation.pair(old));
  const plan = [];
  for (const route of state.plan) {
    const leg = route.code === "Traslado" ? route : currentRoute(route);
    if (!leg) break;
    plan.push(leg);
  }
  state.plan = plan;
  state.focus = state.focus ? currentRoute(state.focus) || null : null;
  if (!fleet.some(plane => plane.prefix === state.prefix)) state.prefix = "";
  coverage = new Map(routes.map(route => [route, routeCoverage(route)]));
  airportCodes = [...new Set([...hubs, ...fleet.map(plane => plane.airport), ...routes.flatMap(route => [route.origin, route.destination])])].filter(Boolean).sort();
  if (!airportCodes.includes(state.origin)) state.origin = "";
  if (operationConfig) operationConfig = VortexOperation.read(operationConfig, routes);
  paintTotals();
  paintAll();
  // Aeroporto novo na malha que o arquivo pequeno não tem: pinta de novo com o cadastro mundial.
  if (missingAirports()) loadAllAirports().then(() => {
    coverage = new Map(routes.map(route => [route, routeCoverage(route)]));
    paintAll();
  }, () => {});
  return true;
}

function renderOperation() {
  const title = document.querySelector("#operation-title");
  const period = document.querySelector("#operation-period");
  const path = document.querySelector("#operation-path");
  const stats = document.querySelector("#operation-stats");
  const cards = document.querySelector("#operation-routes");
  const phase = document.querySelector("#operation-phase");
  const legs = document.querySelector("#operation-legs");
  stats.replaceChildren();
  cards.replaceChildren();
  path.hidden = true;
  path.textContent = "";
  if (!operationConfig) {
    legs.hidden = true;
    phase.hidden = true;
    title.textContent = T("Nenhum desafio oficial agora", "No official challenge right now");
    period.textContent = T("Enquanto a administração não define um, vale a sugestão automática abaixo.", "Until the administration sets one, the automatic suggestion below applies.");
    renderWeeklySuggestion(true);
    return;
  }
  const operation = operationConfig;
  const challenge = VortexOperation.progress(operation, flightLog);
  const { completed } = challenge;
  const today = VortexActivity.today();
  const active = today >= operation.start && today <= operation.end;
  phase.hidden = false;
  phase.className = "tag " + (active ? "ok" : "neutral");
  phase.textContent = active ? T("Em andamento", "In progress") : today < operation.start
    ? T("Agendado", "Scheduled") : T("Encerrado", "Finished");
  if (legs.hidden) legs.open = active;
  legs.hidden = false;
  title.textContent = operation.title[lang];
  period.textContent = dayText(operation.start) + " → " + dayText(operation.end) + T(" · horário de Brasília", " · Brasília time");
  if (operation.routes.length > 1 && operation.routes.every((item, index) => item.route &&
      (!index || operation.routes[index - 1].destination === item.origin))) {
    path.textContent = [operation.routes[0].origin, ...operation.routes.map(item => item.destination)].join(" → ");
    path.hidden = false;
  }
  for (const [value, label] of [[completed.length + " / " + operation.goal, T("Meta de voos do desafio", "Challenge flight target")],
    [challenge.ranking.length, T("Pilotos no desafio", "Pilots in the challenge")],
    [new Set(completed.map(VortexOperation.pair)).size + " / " + operation.routes.length, T("Rotas do desafio realizadas", "Challenge routes flown")]]) {
    const tile = element("div", "stat");
    tile.append(element("strong", "", String(value)), element("span", "", label));
    stats.append(tile);
  }
  for (const [index, item] of operation.routes.entries()) {
    const card = element("article", "operation-route");
    card.append(element("h3", "", (index + 1) + ". " + item.origin + " → " + item.destination));
    const route = item.route;
    if (!route) {
      card.append(element("p", "meta", T("Rota fora da malha atual. A administração deve revisar a seleção.",
        "Route outside the current network. The administration should review the selection.")));
      cards.append(card);
      continue;
    }
    const available = coverage.get(route);
    const reference = available.here[0] || available.capable[0];
    const minutes = blockMinutes(available.miles, reference, route.origin, route.destination);
    const tags = element("div", "tags");
    const [label, tone] = coverageText()[available.status];
    tags.append(element("span", "tag " + tone, label), returnTag(route));
    card.append(element("p", "meta", route.code + " · " + nm(available.miles)), tags);
    if (minutes !== null) card.append(element("p", "meta", blockLabel(available.miles, reference, route.origin, route.destination) + T(" · referência ", " · reference ") + reference.model));
    appendAirportWarning(card, route, reference?.model);
    card.append(element("p", "meta", T("Voos lidos no período: ", "Flights read in the period: ") +
      completed.filter(flight => VortexOperation.pair(flight) === VortexOperation.pair(route)).length));
    const actions = element("div", "plan-actions");
    actions.append(button(T("Ver rota", "View route"), "secondary small", () => {
      Object.assign(state, { origin: route.origin, prefix: "", plan: [], focus: route, tab: "routes" });
      render(false);
      frame([available]);
      worldMapCard().scrollIntoView({ behavior: "smooth", block: "start" });
    }), ...[returnButton(route, selectedPlane()), simbriefAnchor(route, selectedPlane() || available.here[0] || reference),
      button(T("Compartilhar meu voo", "Share my flight"), "secondary small", () => openShare([route], available.here[0]))].filter(Boolean));
    card.append(actions);
    cards.append(card);
  }
  // Pente fino de 29/11: desafio encerrado vira um resumo de duas linhas, sem números e trechos em destaque.
  const finished = today > operation.end;
  document.querySelector("#operation-card").classList.toggle("finished", finished);
  renderWeeklySuggestion(!active);
  if (finished) {
    legs.hidden = true;
    path.hidden = true;
    title.textContent = T("Último desafio: ", "Last challenge: ") + operation.title[lang];
    period.textContent = T("Encerrado em " + dayText(operation.end) + " · " + completed.length + " de " + operation.goal +
      " voos da meta. Nenhum desafio ativo agora: a administração define o próximo.",
      "Ended on " + dayText(operation.end) + " · " + completed.length + " of " + operation.goal +
      " target flights. No active challenge now: the administration picks the next one.");
    const finishers = VortexCommunity.challengeFinishers(operation, flightLog);
    period.append(" ", ...(finishers.length
      ? [T("Completaram todas as pernas: ", "Completed every leg: "), ...pilotLinks(finishers), "."]
      : [T("Ninguém completou todas as pernas.", "Nobody completed every leg.")]));
  }
}

function renderMonthlyRanking(today = VortexActivity.today()) {
  monthlyShown = VortexCommunity.monthlyRanking(flightLog, today);
  paintMissionLeaders();
  const ranking = monthlyShown?.ranking ?? [];
  document.querySelector("#monthly-image").hidden = !ranking.length;
  document.querySelector("#monthly-period").textContent = monthlyShown
    ? dayText(monthlyShown.start) + " → " + dayText(monthlyShown.end) + T(" · datas de Brasília", " · Brasília dates")
    : T("A primeira edição começa em ", "The first edition starts in ") + recapLabel(VortexCommunity.firstMonthlyRanking) + ".";
  const standings = document.querySelector("#monthly-standings");
  standings.replaceChildren();
  if (ranking.length) {
    const table = element("table", "monthly-ranking");
    const head = element("tr");
    for (const text of [T("Posição", "Place"), T("Piloto", "Pilot"), T("Pontos", "Points"), T("Horas", "Hours"), T("Voos", "Flights")]) {
      const th = element("th", "", text);
      th.scope = "col";
      head.append(th);
    }
    const thead = element("thead");
    thead.append(head);
    const tbody = element("tbody");
    for (const pilot of ranking) {
      const row = element("tr");
      const nameCell = element("td");
      nameCell.append(pilotLink(pilot.name));
      row.append(element("td", "", String(pilot.position)), nameCell, element("td", "", pointsText(pilot.minutes)),
        element("td", "", hoursText(pilot.minutes)), element("td", "", number.format(pilot.flights)));
      tbody.append(row);
    }
    table.append(thead, tbody);
    standings.append(table);
  } else if (monthlyShown) standings.append(element("p", "meta", T("Nenhum voo pontuado na coleta deste mês.", "No scored flights in this month's sync.")));
  document.querySelector("#monthly-podiums").hidden = !monthlyArchive.length;
  document.querySelector("#monthly-podium-list").replaceChildren(...monthlyArchive.flatMap(({ month, podium }) => podium.map(pilot => {
    const item = element("li");
    const known = pilots.some(row => row.name === pilot.name) || flightLog.some(flight => flight.pilot === pilot.name);
    item.append(badgeIcon(VortexCommunity.monthBadgeIds[pilot.position - 1]),
      known ? pilotLink(pilot.name) : element("strong", "", "@" + pilot.name),
      element("span", "meta", recapLabel(month) + " · " + pointsText(pilot.minutes) + " · " + hoursText(pilot.minutes)));
    return item;
  })));
  document.querySelector("#monthly-note").textContent = T(
    "Cada minuto concluído e sincronizado vale 1 ponto, incluindo traslados. No empate, valem mais voos e depois a ordem alfabética. A classificação do mês é parcial. Os selos permanentes aparecem após a publicação do pódio.",
    "Every completed and synced minute earns one point, including ferry flights. More flights and then alphabetical order break ties. Standings are provisional. Permanent badges appear after the podium is published.");
}

function openShare(legs, preferredPlane) {
  shareLegs = legs;
  const picker = document.querySelector("#share-aircraft");
  picker.replaceChildren(new Option(T("Sem aeronave definida", "Aircraft not chosen"), ""));
  for (const plane of fleet) picker.add(new Option(plane.prefix + " · " + plane.model + " · " + plane.airport + " · " + statusLabel(plane.status), plane.prefix));
  picker.value = preferredPlane?.prefix || "";
  document.querySelector("#share-status").value = "today";
  document.querySelector("#share-feedback").textContent = "";
  updateShare();
  document.querySelector("#share-dialog").showModal();
}

function updateShare() {
  if (!shareLegs.length) return;
  const plane = fleet.find(item => item.prefix === document.querySelector("#share-aircraft").value);
  const distances = shareLegs.map(leg => distance(leg.origin, leg.destination));
  const times = VortexTimes.summary(shareLegs.map((leg, index) => blockEstimate(distances[index], plane, leg.origin, leg.destination)));
  const url = new URL("https://vortexairways.github.io/vortex-planejador/");
  url.searchParams.set("from", shareLegs[0].origin);
  url.searchParams.set("to", shareLegs[0].destination);
  if (plane) url.searchParams.set("aircraft", plane.prefix);
  if (shareLegs.length > 1 || shareLegs[0].code === "Traslado") {
    url.searchParams.set("legs", shareLegs.map(leg => (leg.code === "Traslado" ? "F:" : "") + VortexOperation.pair(leg)).join(","));
  }
  url.hash = "map-title";
  document.querySelector("#share-message").value = VortexOperation.share({ legs: shareLegs, plane,
    pilot: document.querySelector("#share-pilot").value, status: document.querySelector("#share-status").value,
    minutes: times.minutes, timeSource: times.source, pilopsLegs: times.count,
    miles: distances.every(value => value !== null) ? distances.reduce((sum, value) => sum + value, 0) : null,
    url: url.href });
  shareFeedback();
}

function shareFeedback() {
  const length = document.querySelector("#share-message").value.length;
  document.querySelector("#share-copy").disabled = !length || length > 2000;
  document.querySelector("#share-feedback").textContent = length > 2000
    ? T("O Discord aceita até 2.000 caracteres. Encurte o texto para copiar.", "Discord accepts up to 2,000 characters. Shorten the text to copy it.")
    : T("Mensagem pronta para copiar e publicar no grupo.", "Message ready to copy and post to the group.");
}

for (const id of ["share-pilot", "share-aircraft", "share-status"]) document.getElementById(id).addEventListener("input", updateShare);
document.querySelector("#share-message").addEventListener("input", shareFeedback);
document.querySelector("#share-copy").addEventListener("click", async () => {
  const message = document.querySelector("#share-message");
  const feedback = document.querySelector("#share-feedback");
  try {
    await navigator.clipboard.writeText(message.value);
    feedback.textContent = T("Copiado! Abra o Discord da Vortex e cole no canal desejado.", "Copied! Open the Vortex Discord and paste into your chosen channel.");
  } catch {
    message.focus();
    message.select();
    feedback.textContent = T("Selecionei o texto. Use Ctrl+C para copiar e cole no Discord.", "The text is selected. Use Ctrl+C to copy and paste it into Discord.");
  }
});

// ---------- Comunidade: patentes, selos, cartão do piloto, rota do dia, sugestão da semana, retrospectiva e voo em grupo ----------
// Ideias 22 a 29 do pente fino de 29/11/2026, com a pesquisa do Codex no Reddit (mesma data). Regras em comunidade.js.
// Nada aqui mostra P$: das rentáveis só entra a ordem, como no quadro de destaques.
const siteUrl = "https://vortexairways.github.io/vortex-planejador/";
const discordUrl = "https://discord.com/channels/1567263892584005743/1567263893485658144";
let eventConfig = null, groupEvent = null, badgeMap = new Map(), recapMonth = null;
let achievementRows = new Map(), achievementPilot = "", signedPilot = null;
const logbookKey = "vortex-piloto-livro";
let logbookChoice = null;
try { logbookChoice = localStorage.getItem(logbookKey); } catch { /* usa a sessão da página */ }

function updateLogbookPilot(nickname) {
  signedPilot = typeof nickname === "string" ? nickname.replace(/^@/, "").trim() : null;
  renderAchievements();
}

function openLogbook(name) {
  if (name) {
    logbookChoice = name;
    try { localStorage.setItem(logbookKey, name); } catch { /* usa a sessão da página */ }
  } else {
    logbookChoice = null;
    try { localStorage.removeItem(logbookKey); } catch { /* usa a sessão da página */ }
  }
  renderAchievements();
  if (location.hash === "#achievements-card") document.querySelector("#achievements-title")?.scrollIntoView({ block: "start" });
  else location.hash = "achievements-card";
}
const pairKey = item => item.origin + "-" + item.destination;
const uniqueRoutes = () => {
  const seen = new Set();
  return routes.filter(route => !seen.has(pairKey(route)) && seen.add(pairKey(route)));
};

function computeCommunity() {
  groupEvent = eventConfig ? VortexCommunity.readEvent(eventConfig, routes) : null;
  const today = VortexActivity.today(), monthlyStart = VortexCommunity.firstMonthlyRanking + "-01";
  const winners = VortexCommunity.weeklyWinners(flightLog, routes, today < monthlyStart ? today : monthlyStart, flightsSince);
  badgeMap = VortexCommunity.badges(flightLog, routes, { operation: operationConfig, winners, podiums: monthlyArchive, event: groupEvent });
  achievementRows = VortexCommunity.achievementProgress(flightLog, today);
}

function achievementLabel(row) {
  if (row.metric === "minutes") return hoursText(Math.min(row.goal, row.value)) + " / " + hoursText(row.goal);
  const labels = { flights: T("voos concluídos", "completed flights"), routes: T("rotas pagas diferentes", "distinct paid routes"),
    airports: T("aeroportos diferentes", "distinct airports"), long: T("voo de 2.500 nm ou mais", "flight of 2,500 nm or more"),
    short: T("voos de até 750 nm", "flights of up to 750 nm") };
  return Math.min(row.goal, row.value) + " / " + row.goal + " " + labels[row.metric];
}

function achievementMeter(value, total, label) {
  const bar = document.createElement("progress");
  bar.max = total;
  bar.value = value;
  bar.setAttribute("aria-label", label);
  return bar;
}

function renderAchievements() {
  const select = document.querySelector("#achievements-pilot");
  if (!select) return;
  const names = [...new Set([...pilots.map(pilot => pilot.name), ...achievementRows.keys()])].sort((a, b) => a.localeCompare(b, locale()));
  const matches = signedPilot ? pilots.filter(pilot => pilot.name.toLowerCase() === signedPilot.toLowerCase()) : [];
  const myPilot = matches.length === 1 ? matches[0].name : null;
  achievementPilot = names.includes(logbookChoice) ? logbookChoice : myPilot ?? names.find(name => achievementRows.has(name)) ?? names[0] ?? "";
  const selection = [T("Escolha um piloto", "Choose a pilot"), ...names].join("\n");
  if (select.dataset.selection !== selection) {
    select.replaceChildren(new Option(T("Escolha um piloto", "Choose a pilot"), ""), ...names.map(name => new Option("@" + name, name)));
    select.dataset.selection = selection;
  }
  select.value = achievementPilot;
  const me = document.querySelector("#logbook-me");
  me.hidden = !myPilot;
  me.textContent = T("Meu Livro · @", "My Logbook · @") + (myPilot ?? "");
  const profile = document.querySelector("#logbook-profile");
  const current = achievementPilot ? hoursRankingRows(VortexActivity.today()).find(row => row.name === achievementPilot) : null;
  profile.hidden = !current;
  if (current) {
    const rank = VortexCommunity.rankOf(current.minutes);
    profile.replaceChildren(rankTag(current.minutes), " · ", pointsText(current.minutes), " · ", hoursText(current.minutes), " · ",
      plural(current.flights, T("voo pontuado", "scored flight"), T("voos pontuados", "scored flights")));
    if (rank?.next) profile.append(" · " + T("Faltam ", "Next rank in ") + hoursText(Math.ceil(rank.toNext)));
  }
  const progressBox = document.querySelector("#achievements-progress"), list = document.querySelector("#achievements-list");
  const rows = achievementPilot ? achievementRows.get(achievementPilot) ?? VortexCommunity.achievements.map(entry => ({ ...entry, value: 0 })) : [];
  const earned = rows.filter(row => row.date).length;
  const summary = earned + " / " + rows.length + T(" conquistas desbloqueadas", " achievements unlocked");
  if (rows.length) progressBox.replaceChildren(element("strong", "", summary), achievementMeter(earned, rows.length, summary),
    element("p", "meta", T("Voos registrados desde ", "Flights recorded since ") + rankingStartText() + "."));
  else progressBox.replaceChildren(element("p", "meta", T("Escolha um piloto para consultar o progresso.", "Choose a pilot to view progress.")));
  const legacy = VortexCommunity.sortedBadges(badgeMap.get(achievementPilot)).map(({ id, detail }) => {
    const item = element("li", "achievement-earned");
    const texts = element("div");
    texts.append(element("strong", "", badgeInfo(id)[1]), element("span", "meta", badgeDetail(id, detail)));
    item.append(badgeIcon(id), texts);
    return item;
  });
  list.replaceChildren(...legacy, ...rows.map(row => {
    const name = T(row.pt, row.en), progress = achievementLabel(row);
    const item = element("li", row.date ? "achievement-earned" : "achievement-locked");
    const icon = element("span", "achievement-icon", row.icon);
    icon.setAttribute("aria-hidden", "true");
    const details = element("div");
    details.append(element("strong", "", name), element("span", "meta", row.date ? T("Desbloqueada em ", "Unlocked on ") + dayText(row.date) : progress));
    if (!row.date) details.append(achievementMeter(row.value, row.goal, name + " · " + progress));
    item.append(icon, details);
    return item;
  }));
  full?.paintLogbook?.(achievementPilot);
  const feed = [...achievementRows].flatMap(([pilot, items]) => items.filter(row => row.date).map(row => ({ pilot, row })))
    .sort((a, b) => b.row.date.localeCompare(a.row.date) || a.pilot.localeCompare(b.pilot, locale()) || a.row.id.localeCompare(b.row.id));
  document.querySelector("#achievements-feed").replaceChildren(...(feed.length ? feed.slice(0, 12).map(({ pilot, row }) => {
    const item = element("li");
    const name = button("@" + pilot, "pilot-link", () => openPilot(pilot));
    item.append(element("time", "meta", dayText(row.date)), name, element("span", "", T(row.pt, row.en)));
    item.firstElementChild.dateTime = row.date;
    return item;
  }) : [element("li", "meta", T("As primeiras conquistas aparecem após a sincronização dos voos.", "The first achievements appear once flights are synced."))]));
}

document.querySelector("#achievements-pilot")?.addEventListener("change", event => {
  openLogbook(event.target.value);
});
document.querySelector("#logbook-me")?.addEventListener("click", () => openLogbook(null));

// SimBrief já preenchido (ideia 26): origem, destino, tipo e matrícula do avião, número do voo. Login e plano com o piloto.
function simbriefAnchor(route, plane) {
  const url = VortexCommunity.simbriefUrl(route, plane);
  if (!url) return null;
  const link = element("a", "secondary small simbrief-link", T("Gerar no SimBrief ↗", "Open in SimBrief ↗"));
  link.href = url;
  link.target = "_blank";
  link.rel = "noopener noreferrer";
  const type = VortexCommunity.simbriefType(plane?.model);
  link.title = plane && type
    ? T("Abre o despacho do SimBrief com a rota, o tipo " + type + " e a matrícula " + plane.prefix + ". O login e o plano ficam com você.",
      "Opens SimBrief dispatch with the route, type " + type + " and registration " + plane.prefix + ". Login and plan stay with you.")
    : T("Abre o despacho do SimBrief com a rota. Escolha o avião lá.", "Opens SimBrief dispatch with the route. Choose the aircraft there.");
  return link;
}

// Patentes (ideia 23): listras douradas como as dos uniformes, de 1 (Cadete) a 4 (Comandante Sênior).
function rankTag(minutes) {
  const rank = VortexCommunity.rankOf(minutes);
  if (!rank) return null;
  const tag = element("span", "patente patente-" + rank.stripes);
  const stripes = element("span", "listras");
  stripes.setAttribute("aria-hidden", "true");
  for (let i = 0; i < rank.stripes; i++) stripes.append(element("i"));
  tag.append(stripes, element("span", "", rank[lang]));
  tag.title = T("Patente pelas horas na Vortex", "Rank by hours at Vortex");
  return tag;
}
function renderRanksLegend() {
  const box = document.querySelector("#ranks-legend");
  if (!box) return;
  box.replaceChildren(element("strong", "", T("Patentes", "Ranks")), document.createTextNode(T(" pelas horas da companhia registradas no PilOps: ", " by company hours recorded in PilOps: ")));
  VortexCommunity.ranks.forEach((rank, index) => {
    const next = VortexCommunity.ranks[index + 1];
    box.append(rankTag(rank.min), document.createTextNode(" " + (next ? rank.min / 60 + "–" + next.min / 60 + " h · "
      : T(rank.min / 60 + " h ou mais. ", rank.min / 60 + " h or more. "))));
  });
  box.append(document.createTextNode(T("Toque no nome de um piloto para conferir os pontos de cada voo.",
    "Tap a pilot's name to check how many points each flight earned.")));
}

// Selos (ideia 24): poucos no ranking, todos no cartão do piloto (com o que falta para ganhar).
const sinceText = () => flightsSince ? dayText(flightsSince) : T("o início do histórico", "the start of the history");
const badgeInfo = id => ({
  "mes-ouro": ["🥇", T("Ouro do mês", "Monthly gold"), T("Ficar em 1º no pódio oficial do mês.", "Finish first on the official monthly podium.")],
  "mes-prata": ["🥈", T("Prata do mês", "Monthly silver"), T("Ficar em 2º no pódio oficial do mês.", "Finish second on the official monthly podium.")],
  "mes-bronze": ["🥉", T("Bronze do mês", "Monthly bronze"), T("Ficar em 3º no pódio oficial do mês.", "Finish third on the official monthly podium.")],
  campeao: ["★", T("Campeão da semana", "Weekly champion"), T("Fechar uma semana (segunda a domingo) em 1º no ranking semanal.",
    "Finish a week (Monday to Sunday) first in the weekly ranking.")],
  desafio: ["✓", T("Desafio concluído", "Challenge completed"), T("Voar todas as rotas de um desafio oficial dentro do prazo.",
    "Fly every route of an official challenge within its dates.")],
  grupo: ["⇉", T("Na mesma rota", "Same route"), T("Voar a rota do voo em grupo no dia do evento.", "Fly the group-flight route on the event day.")],
  desbravador: ["⚑", T("Desbravador", "Trailblazer"), T("Ser o primeiro a voar uma rota da Vortex desde " + sinceText() + ", quando começa o histórico lido.",
    "Be the first to fly a Vortex route since " + sinceText() + ", when the history read begins.")],
  explorador: ["◈", T("Explorador", "Explorer"), T("Voar 3 rotas diferentes da Vortex.", "Fly 3 different Vortex routes.")],
  primeiro: ["1º", T("Primeiro voo", "First flight"), T("Concluir um voo lido pelo planejador.", "Complete a flight read by the planner.")],
})[id];
function badgeDetail(id, detail) {
  if (VortexCommunity.monthBadgeIds.includes(id)) return detail.map(month => recapLabel(month)).join(" · ");
  if (id === "campeao") return (detail.length === 1 ? T("semana de ", "week of ") : T("semanas de ", "weeks of ")) + detail.map(dayText).join(", ");
  if (id === "desafio") return detail?.[lang] || detail?.pt || "";
  if (id === "grupo") return T("voo em grupo de ", "group flight on ") + dayText(detail);
  if (id === "desbravador") return plural(detail.length, T("rota aberta", "route opened"), T("rotas abertas", "routes opened")) + ": " +
    detail.slice(0, 6).join(", ") + (detail.length > 6 ? T(" e mais " + (detail.length - 6), " and " + (detail.length - 6) + " more") : "");
  if (id === "explorador") return plural(detail, T("rota diferente", "different route"), T("rotas diferentes", "different routes"));
  if (id === "primeiro") return T("em ", "on ") + dayText(detail);
  return "";
}
function badgeIcon(id) {
  const [icon, title] = badgeInfo(id);
  const chip = element("span", "selo selo-" + id, icon);
  chip.setAttribute("role", "img");
  chip.setAttribute("aria-label", title);
  chip.title = title;
  return chip;
}
function badgeChips(name, most = 3) {
  const list = VortexCommunity.sortedBadges(badgeMap.get(name));
  if (!list.length) return null;
  const box = element("span", "selos");
  box.append(...list.slice(0, most).map(item => badgeIcon(item.id)));
  if (list.length > most) box.append(element("span", "selo selo-mais", "+" + (list.length - most)));
  return box;
}

// Cartão do piloto (ideia 22): patente, números desde o início do histórico, selos, mapa das rotas e últimos voos.
let pilotMap = null, pilotLayer = null;
// Nome de piloto clicável em qualquer lista (ranking semanal, campeões, mais voadas, desafio, voo em grupo...).
function pilotLink(name) {
  const link = button("@" + name, "pilot-link inline", event => { event?.stopPropagation?.(); openPilot(name); });
  link.setAttribute("aria-haspopup", "dialog");
  link.title = T("Ver o cartão do piloto", "Open the pilot card");
  return link;
}
function pilotLinks(names, separator = ", ") {
  return names.flatMap((name, index) => index ? [separator, pilotLink(name)] : [pilotLink(name)]);
}
function openPilot(name) {
  const dialog = document.querySelector("#pilot-dialog");
  const row = pilotStats().find(item => item.name === name);
  if (!dialog || !row) return;
  const flights = flightLog.filter(flight => flight.pilot === name && flight.minutes > 0)
    .sort((a, b) => b.date.localeCompare(a.date));
  const scored = new Set(VortexCommunity.hoursRankingFlights(flights, VortexActivity.today()));
  const score = [...scored].reduce((sum, flight) => sum + flight.minutes, 0);
  const head = document.querySelector("#pilot-head");
  const title = element("h2", "", "@" + name);
  title.id = "pilot-title";
  const tags = element("div", "tags");
  const patente = rankTag(row.companyMinutes);
  if (patente) tags.append(patente);
  if (row.role) tags.append(element("span", "tag neutral", row.role));
  if (!row.member) tags.append(element("span", "tag warn", T("fora do painel", "not on the roster")));
  head.replaceChildren(title, tags);
  const rank = VortexCommunity.rankOf(row.companyMinutes);
  if (rank) {
    if (row.joined) head.append(element("p", "meta", T("Na Vortex desde ", "At Vortex since ") + dayText(row.joined)));
    const track = element("div", "bar rank-bar");
    const fill = element("i");
    fill.style.width = Math.max(2, Math.min(1, rank.progress) * 100) + "%";
    track.append(fill);
    head.append(track, element("p", "meta", rank.next
      ? T("Faltam " + hoursText(Math.ceil(rank.toNext)) + " para " + rank.next.pt + ".", hoursText(Math.ceil(rank.toNext)) + " to go for " + rank.next.en + ".")
      : T("Patente mais alta da Vortex.", "Highest Vortex rank.")));
  }
  const visited = new Set(flights.flatMap(flight => [flight.origin, flight.destination]));
  const stats = document.querySelector("#pilot-stats");
  stats.replaceChildren();
  for (const [value, label] of [[pointsText(score), T("Pontuação no ranking", "Ranking score")],
    [hoursText(score), T("Horas no ranking", "Ranking hours")], [number.format(scored.size), T("Voos pontuados", "Scored flights")],
    [flights.length ? number.format(Math.round(row.nm)) + " nm" : "—", T("Distância", "Distance")],
    [String(row.vtxCount), T("Rotas VTX diferentes", "Different VTX routes")], [String(visited.size), T("Aeroportos", "Airports")]]) {
    const tile = element("div", "stat");
    tile.append(element("strong", "", value), element("span", "", label));
    stats.append(tile);
  }
  const earned = badgeMap.get(name);
  document.querySelector("#pilot-badges").replaceChildren(...VortexCommunity.badgeOrder.map(id => {
    const [, title, how] = badgeInfo(id);
    const has = Boolean(earned?.has(id));
    const item = element("li", has ? "earned" : "locked");
    const icon = badgeIcon(id);
    icon.removeAttribute("role");
    icon.setAttribute("aria-hidden", "true");
    const text = element("div");
    text.append(element("strong", "", title + (has ? "" : T(" · ainda não", " · not yet"))), element("span", "meta", has ? badgeDetail(id, earned.get(id)) : how));
    item.append(icon, text);
    return item;
  }));
  Object.assign(pilotLog, { name, family: "", airport: "" });
  renderPilotLog(flights, scored);
  document.querySelector("#pilot-note").textContent = T("O diário mostra os voos que o planejador conseguiu ler desde ",
    "The logbook shows flights collected by the planner since ") + sinceText() + ". " +
    T("Para o ranking, cada minuto concluído vale 1 ponto a partir de ", "For the ranking, every completed minute is worth one point starting on ") +
    rankingStartText() + ".";
  if (!dialog.open) dialog.showModal();
  drawPilotMap(flights);
}
function drawPilotMap(flights) {
  const box = document.querySelector("#pilot-map");
  const known = flights.filter(flight => airports[flight.origin] && airports[flight.destination]);
  box.hidden = !window.L || !known.length;
  if (box.hidden) return;
  if (!pilotMap) {
    pilotMap = L.map(box, { minZoom: 1, maxZoom: 9, zoomSnap: 0.25, worldCopyJump: true, scrollWheelZoom: false });
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
      className: "efb-tiles", referrerPolicy: "strict-origin-when-cross-origin", maxZoom: 9,
    }).addTo(pilotMap);
    pilotLayer = L.layerGroup().addTo(pilotMap);
    cooperativeTouch(pilotMap, box, { wheel: true });
  }
  pilotMap.invalidateSize();
  pilotLayer.clearLayers();
  const counts = new Map();
  for (const flight of known) {
    const key = [flight.origin, flight.destination].sort().join("-");
    counts.set(key, (counts.get(key) || 0) + 1);
  }
  const points = [];
  for (const [key, count] of counts) {
    const [from, to] = key.split("-");
    const line = arc(from, to);
    points.push(...line);
    for (const offset of offsets) {
      L.polyline(shifted(line, offset), { color: mapRouteColor(from, to), weight: count < 3 ? 1.8 : count < 10 ? 2.8 : 3.8, opacity: .85,
        interactive: false, lineCap: "round" }).addTo(pilotLayer);
    }
  }
  for (const code of new Set(known.flatMap(flight => [flight.origin, flight.destination]))) {
    for (const offset of offsets) {
      L.circleMarker([airports[code].lat, airports[code].lon + offset], { radius: 4, color: "#05080e", weight: 1.5,
        fillColor: "#ffffff", fillOpacity: 1 }).bindTooltip(element("span", "", placeLabel(code))).addTo(pilotLayer);
    }
  }
  const frame = VortexFleetMap.bounds(points);
  if (frame) pilotMap.fitBounds(frame, { padding: [18, 18], maxZoom: 6 });
}

// ---------- Minha escala (30/11, "Escala e diário") ----------
// O piloto diz quem é, quanto tempo tem, a família que prefere e se quer voltar à base; o site sugere um voo avulso,
// uma ida e volta ou 2 a 4 pernas com o mesmo avião livre na origem (posição da última coleta). Depois, "Continuar"
// mostra a próxima perna, confere as feitas pelos voos lidos do PilOps (VortexScale.progress) e avisa se o avião
// planejado não está onde a perna começa. Guardada só neste navegador (vortex-escala-v1); o link leva só os
// aeroportos. Nada de P$.
const scaleKey = "vortex-escala-v1", scalePilotKey = "vortex-escala-piloto";
const scaleState = { form: null, suggestions: null, dropping: false, shared: undefined, feedback: "" };
let scaleMemory = null;
function readScale() {
  try {
    const raw = localStorage.getItem(scaleKey);
    return raw ? VortexScale.read(JSON.parse(raw), isRegistered) : null;
  } catch { return scaleMemory; }
}
function writeScale(scale) {
  scaleMemory = scale;
  try { if (scale) localStorage.setItem(scaleKey, JSON.stringify(scale)); else localStorage.removeItem(scaleKey); } catch { /* fica na memória */ }
}
// A escala do piloto vai para o mapa ao vivo: o destino mostrado segue a escala, não o PilOps (VortexFleetMap.follow).
function scaleChains() {
  const scale = readScale();
  return scale?.prefix ? [{ prefix: scale.prefix, legs: [scale.legs[0].origin, ...scale.legs.map(leg => leg.destination)] }] : [];
}
function sharedScale() {
  if (scaleState.shared === undefined) {
    let value = null;
    try { value = new URLSearchParams(location.search).get("escala"); } catch { /* sem endereço */ }
    scaleState.shared = value ? VortexScale.decode(value, isRegistered) : null;
  }
  return scaleState.shared;
}
function dropSharedScale() {
  scaleState.shared = null;
  try {
    const url = new URL(location.href);
    url.searchParams.delete("escala");
    history.replaceState(null, "", url);
  } catch { /* sem endereço */ }
}
const scaleKinds = () => ({ avulso: T("Voo avulso", "Single flight"), idaevolta: T("Ida e volta", "Round trip"),
  sequencia: T("Sequência", "Sequence") });
const scaleKindText = legs => {
  const kind = VortexScale.kindOf(legs);
  return kind === "sequencia" ? T("Sequência de " + legs.length + " pernas", "Sequence of " + legs.length + " legs") : scaleKinds()[kind];
};
const scaleChain = legs => [legs[0].origin, ...legs.map(leg => leg.destination)].join(" → ");
const scaleHours = minutes => minutes > 0 ? "≈ " + hoursText(Math.round(minutes)) : "";
const scaleFamilies = () => [...new Set(fleet.map(plane => VortexScale.family(plane.model)).filter(Boolean))].sort((a, b) => a.localeCompare(b));
function scaleSyncText() {
  const stamp = Date.parse(capturedAt);
  if (!Number.isFinite(stamp)) return T("horário desconhecido", "unknown time");
  const part = options => new Intl.DateTimeFormat(locale(), { ...options, timeZone: "America/Sao_Paulo" }).format(stamp);
  return part({ day: "2-digit", month: "2-digit" }) + T(" às ", " at ") + part({ hour: "2-digit", minute: "2-digit" }) + T(", hora de Brasília", ", Brasília time");
}
// Avião livre para este piloto: nem em uso, nem em manutenção, nem reservado para outro.
function scaleFree(plane, pilot) {
  if (unavailable(plane)) return false;
  const reserved = reservationOf(plane.prefix);
  return !reserved || (pilot && reserved.pilot.toLowerCase() === pilot.toLowerCase());
}
function scalePilotFlights(pilot) {
  return pilot ? flightLog.filter(flight => flight.pilot.toLowerCase() === pilot.toLowerCase() && flight.minutes > 0) : [];
}
function scaleLegMinutes(plane, origin, destination) {
  const minutes = blockMinutes(distance(origin, destination), plane, origin, destination);
  return Number.isFinite(minutes) && minutes > 0 ? minutes : null;
}
function scaleDefaults() {
  let pilot = "";
  try { pilot = localStorage.getItem(scalePilotKey) || ""; } catch { /* sem armazenamento */ }
  if (!pilotStats().some(row => row.name === pilot)) pilot = "";
  return { pilot, hours: 4, ground: 30, origin: scaleLastStop(pilot), family: "", home: false, short: false };
}
// Onde o piloto parou (destino do voo mais recente), se houver avião livre lá.
function scaleLastStop(pilot) {
  const last = scalePilotFlights(pilot).sort((a, b) => b.date.localeCompare(a.date))[0];
  return last && fleet.some(plane => plane.airport === last.destination && scaleFree(plane, pilot)) ? last.destination : "";
}
function scaleSuggest(form) {
  const pilot = form.pilot;
  const mine = scalePilotFlights(pilot);
  const flown = flownPairs();
  const memo = new Map();
  const next = (plane, code) => {
    const key = plane.model + "|" + code;
    if (!memo.has(key)) {
      memo.set(key, flyableFrom(plane, code).map(route => ({ origin: route.origin, destination: route.destination,
        minutes: scaleLegMinutes(plane, route.origin, route.destination), fresh: !flown.has(route.origin + "-" + route.destination),
        binding: form.short ? VortexStands.routeBinding(standsData, route, routes) : null }))
        .filter(leg => leg.minutes !== null));
    }
    return memo.get(key);
  };
  const seen = new Set(), starts = [];
  for (const plane of [...fleet].sort((a, b) => a.prefix.localeCompare(b.prefix))) {
    if (!plane.airport || !scaleFree(plane, pilot) || (form.origin && plane.airport !== form.origin)) continue;
    const key = plane.model + "|" + plane.airport;
    if (seen.has(key)) continue;
    seen.add(key);
    starts.push({ plane, origin: plane.airport });
  }
  const last = mine.sort((a, b) => b.date.localeCompare(a.date))[0]?.destination || "";
  return VortexScale.suggest({ starts, next, limit: form.hours * 60, ground: form.ground ?? 30, home: form.home, prefer: form.family,
    known: VortexScale.familyStats(mine).map(item => item.family), last, count: 6, short: form.short,
    estimate: form.short && full?.scaleEstimate ? full.scaleEstimate() : null });
}
function adoptScale(pilot, plane, legs) {
  const since = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
  // Voos do piloto já lidos desde hoje não contam como pernas desta escala (o PilOps só informa o dia do voo).
  const seen = scalePilotFlights(pilot).filter(flight => flight.date >= since).map(VortexScale.flightKey).slice(0, 40);
  const scale = { v: 1, pilot, since, ...(seen.length ? { seen } : {}), prefix: plane?.prefix || "", model: plane?.model || "",
    legs: legs.map(leg => ({ origin: leg.origin, destination: leg.destination })) };
  writeScale(scale);
  try { localStorage.setItem(scalePilotKey, pilot); } catch { /* sem armazenamento */ }
  Object.assign(scaleState, { suggestions: null, dropping: false, feedback: "" });
  renderScale();
  document.querySelector("#scale-card")?.scrollIntoView({ behavior: "smooth", block: "start" });
}
// Avião livre na origem que faz todas as pernas, primeiro o da família preferida ou das que o piloto voa.
function scalePlaneFor(legs, pilot, prefer = "") {
  const known = new Set(VortexScale.familyStats(scalePilotFlights(pilot)).map(item => item.family));
  return fleet.filter(plane => plane.airport === legs[0].origin && scaleFree(plane, pilot) &&
    legs.every(leg => canFly(plane, leg.origin, leg.destination)))
    .sort((a, b) => {
      const rank = plane => { const family = VortexScale.family(plane.model); return family === prefer ? 0 : known.has(family) ? 1 : 2; };
      return rank(a) - rank(b) || a.prefix.localeCompare(b.prefix);
    });
}
function scaleField(label, control) {
  const field = element("label", "scale-field");
  field.append(element("span", "", label), control);
  return field;
}
function scalePilotSelect(value, onChange) {
  const select = element("select");
  select.add(new Option(T("Escolha seu nome", "Choose your name"), ""));
  for (const row of pilotStats().filter(row => row.member).sort((a, b) => a.name.localeCompare(b.name))) select.add(new Option("@" + row.name, row.name));
  select.value = value;
  select.addEventListener("change", () => onChange(select.value));
  return select;
}
function renderScaleForm(body) {
  const form = scaleState.form ||= scaleDefaults();
  const changed = patch => { Object.assign(form, patch); scaleState.suggestions = null; renderScale(); };
  const grid = element("div", "scale-form");
  const pilot = scalePilotSelect(form.pilot, value => changed({ pilot: value, origin: scaleLastStop(value) || form.origin }));
  const hours = element("select");
  for (const value of [1, 1.5, 2, 3, 4, 5, 6, 8, 10, 12, 14, 15, 16]) hours.add(new Option(value === 1.5 ? "1h30" : value + " h", String(value)));
  hours.value = String(form.hours);
  hours.addEventListener("change", () => changed({ hours: Number(hours.value) }));
  // Tempo em solo em cada parada (revisão do Codex, 30/11): entra na conta do tempo disponível, que é limite rígido.
  const ground = element("select");
  for (const value of [15, 30, 45, 60]) ground.add(new Option(value + " min", String(value)));
  ground.value = String(form.ground ?? 30);
  ground.addEventListener("change", () => changed({ ground: Number(ground.value) }));
  const origin = element("select");
  origin.add(new Option(T("Onde houver avião livre", "Wherever a free aircraft is"), ""));
  const free = new Map();
  for (const plane of fleet) if (plane.airport && scaleFree(plane, form.pilot)) free.set(plane.airport, (free.get(plane.airport) || 0) + 1);
  const stop = scaleLastStop(form.pilot);
  for (const code of [...free.keys()].sort()) {
    origin.add(new Option(code + " · " + placeName(code) + " — " + plural(free.get(code), T("livre", "free"), T("livres", "free")) +
      (code === stop ? T(" · onde você parou", " · where you stopped") : ""), code));
  }
  origin.value = free.has(form.origin) ? form.origin : "";
  origin.addEventListener("change", () => changed({ origin: origin.value }));
  const family = element("select");
  family.add(new Option(T("Qualquer família", "Any family"), ""));
  const known = new Set(VortexScale.familyStats(scalePilotFlights(form.pilot)).map(item => item.family));
  for (const name of scaleFamilies()) family.add(new Option(name + (known.has(name) ? T(" · você já voa", " · you fly it") : ""), name));
  family.value = form.family;
  family.addEventListener("change", () => changed({ family: family.value }));
  const home = element("input");
  home.type = "checkbox";
  home.checked = form.home;
  home.addEventListener("change", () => changed({ home: home.checked }));
  const homeField = element("label", "scale-check");
  homeField.append(home, element("span", "", T("Terminar onde comecei", "Finish where I started")));
  const short = element("input");
  short.type = "checkbox";
  short.checked = form.short;
  short.addEventListener("change", () => changed({ short: short.checked }));
  const shortField = element("label", "scale-check");
  shortField.append(short, element("span", "", T("Blocos de pernas curtas", "Short-leg blocks")));
  grid.append(scaleField(T("Piloto", "Pilot"), pilot), scaleField(T("Tempo disponível", "Time available"), hours),
    scaleField(T("Solo entre pernas", "Ground time between legs"), ground), scaleField(T("Começar em", "Start at"), origin), scaleField(T("Família de avião", "Aircraft family"), family), homeField, shortField,
    button(T("Sugerir escalas", "Suggest rosters"), "primary", () => { scaleState.suggestions = scaleSuggest(form); renderScale(); }));
  body.append(grid, element("p", "meta", T("Aviões livres pela última coleta (" + scaleSyncText() + "). A escala cabe no tempo disponível contando o solo em cada parada. A família só ordena as sugestões: nenhuma fica proibida.",
    "Free aircraft from the last sync (" + scaleSyncText() + "). The roster fits the time available counting the ground time at each stop. The family only orders the suggestions: none is ruled out.")));
  if (form.short) body.append(element("p", "meta", T("De 2 a 5 pernas de até 3h30, com vaga ligada a cada trecho ou inferida quando houver uma única vaga e uma única saída. Confira as ofertas antes de carregar.",
    "Two to five legs up to 3h30 each, with a stand linked to each leg or inferred from one stand and one route out. Check offers before loading.")));
  if (!scaleState.suggestions) return;
  if (!scaleState.suggestions.length) {
    const message = form.short ? T("Nenhum bloco com vaga identificável em cada trecho cabe nesses filtros. Tente mais tempo ou outro aeroporto.",
      "No block with an identifiable stand for every leg fits these filters. Try more time or another airport.")
      : T("Nada cabe nesse tempo com os aviões livres. Tente mais tempo, outro aeroporto ou sem terminar onde começou.",
        "Nothing fits that time with the free aircraft. Try more time, another airport or not finishing where you started.");
    body.append(element("p", "scale-empty", message));
    return;
  }
  const list = element("ol", "scale-options");
  for (const item of scaleState.suggestions) {
    const row = element("li", "scale-option");
    const head = element("div", "scale-option-head");
    head.append(element("span", "tag " + (item.kind === "sequencia" ? "hot" : item.kind === "idaevolta" ? "ok" : "neutral"), scaleKindText(item.legs)),
      element("strong", "", scaleChain(item.legs)), element("span", "scale-time", scaleHours(item.total ?? item.minutes)));
    const family = VortexScale.family(item.plane.model);
    const plane = element("p", "meta", item.plane.prefix + " · " + item.plane.model + T(" em ", " at ") + item.origin +
      (form.family && family === form.family ? T(" · família escolhida", " · chosen family") : known.has(family) ? T(" · família que você voa", " · a family you fly") : ""));
    const legs = element("p", "meta scale-legs", item.legs.map(leg => leg.origin + " → " + leg.destination + " " + scaleHours(leg.minutes) +
      (leg.fresh ? T(" (rota ainda sem voo)", " (route not flown yet)") : "")).join(" · "));
    // Voo, solo e folga separados: o total nunca passa do tempo disponível.
    const spare = Math.max(0, Math.round(item.spare ?? 0));
    const time = element("p", "meta", T("Voo ", "Flying ") + scaleHours(item.minutes) +
      (item.ground ? T(" · solo nas paradas ", " · ground at stops ") + hoursText(item.ground) : "") +
      T(" · folga ", " · spare ") + (spare ? hoursText(spare) : "0 min"));
    const actions = element("div", "scale-actions");
    const take = button(T("Assumir esta escala", "Take this roster"), "primary small", () => adoptScale(form.pilot, item.plane, item.legs));
    take.disabled = !form.pilot;
    if (!form.pilot) take.title = T("Escolha seu nome para acompanhar as pernas pelo PilOps.", "Choose your name to track the legs through PilOps.");
    actions.append(take, button(T("Ver no mapa", "Show on map"), "secondary small", () => showPlan(item.plane, scaleRoutes(item.legs))));
    row.append(head, plane, legs, time);
    if (form.short) {
      if (!item.circuit) row.append(element("p", "meta", T("O avião termina em ", "The aircraft finishes at ") + item.legs.at(-1).destination + "."));
      const inferred = item.legs.filter(leg => leg.binding === "inferred").map(leg => leg.origin + " → " + leg.destination);
      if (inferred.length) row.append(element("p", "meta", T("Vínculo inferido em ", "Stand link inferred for ") + inferred.join(" · ")));
      full?.scaleIncome?.(row, item);
    }
    row.append(actions);
    list.append(row);
  }
  body.append(list);
  if (!form.pilot) body.append(element("p", "meta", T("Escolha seu nome acima para assumir uma escala.", "Choose your name above to take a roster.")));
}
const scaleRoutes = legs => legs.map(leg => routes.find(route => route.origin === leg.origin && route.destination === leg.destination)).filter(Boolean);
function renderSharedScale(body, legs) {
  const box = element("div", "scale-shared");
  const pilotValue = scaleState.form?.pilot || scaleDefaults().pilot;
  let chosen = pilotValue;
  const planes = () => scalePlaneFor(legs, chosen);
  const minutes = () => { const plane = planes()[0]; return plane ? legs.reduce((sum, leg) => sum + (scaleLegMinutes(plane, leg.origin, leg.destination) || 0), 0) : 0; };
  box.append(element("p", "eyebrow", T("ESCALA COMPARTILHADA", "SHARED ROSTER")),
    element("strong", "", scaleKindText(legs) + " · " + scaleChain(legs) + (minutes() ? " · " + scaleHours(minutes()) : "")));
  const plane = planes()[0];
  box.append(element("p", "meta", plane ? T("Avião livre em " + legs[0].origin + " para todas as pernas: " + plane.prefix + " · " + plane.model + " (última coleta, " + scaleSyncText() + ").",
    "Free aircraft at " + legs[0].origin + " for every leg: " + plane.prefix + " · " + plane.model + " (last sync, " + scaleSyncText() + ").")
    : T("Nenhum avião livre em " + legs[0].origin + " faz todas as pernas na última coleta. Dá para assumir e trocar o avião depois.",
      "No free aircraft at " + legs[0].origin + " flies every leg in the last sync. You can take it and change the aircraft later.")));
  const actions = element("div", "scale-actions");
  const take = button(T("Assumir esta escala", "Take this roster"), "primary small", () => { adoptScale(chosen, planes()[0] || null, legs); dropSharedScale(); renderScale(); });
  take.disabled = !chosen;
  const select = scalePilotSelect(chosen, value => { chosen = value; take.disabled = !value; });
  actions.append(scaleField(T("Piloto", "Pilot"), select), take);
  if (plane) actions.append(button(T("Ver no mapa", "Show on map"), "secondary small", () => showPlan(plane, scaleRoutes(legs))));
  actions.append(button(T("Ignorar", "Dismiss"), "secondary small", () => { dropSharedScale(); renderScale(); }));
  box.append(actions);
  body.append(box);
}
function renderSavedScale(body, scale) {
  const status = VortexScale.progress(scale, flightLog);
  const tag = document.querySelector("#scale-tag");
  tag.hidden = false;
  tag.className = "tag " + (status.complete ? "ok" : "neutral");
  tag.textContent = status.complete ? T("Concluída", "Complete") : status.next < 0 ? T("Confirme " + status.likely, "Confirm " + status.likely)
    : T(status.done + " de " + status.total + " pernas", status.done + " of " + status.total + " legs");
  const plane = fleet.find(item => item.prefix === scale.prefix) || null;
  const planeLike = plane || (scale.model ? { prefix: scale.prefix, model: scale.model } : null);
  const head = element("div", "scale-head");
  head.append(pilotLink(scale.pilot), element("span", "meta", scaleKindText(scale.legs) + " · " + scaleChain(scale.legs) + T(" · montada em ", " · built on ") + dayText(scale.since) +
    (scale.prefix ? " · " + scale.prefix + (scale.model ? " (" + scale.model + ")" : "") : "")));
  const bar = element("div", "bar scale-bar");
  const fill = element("i");
  fill.style.width = Math.max(3, status.done / Math.max(1, status.total) * 100) + "%";
  bar.append(fill);
  const list = element("ol", "scale-legs-list");
  status.legs.forEach((leg, index) => {
    const item = element("li", "scale-leg " + (index === status.next ? "next" : leg.status));
    const minutes = leg.flight?.minutes || (planeLike ? scaleLegMinutes(planeLike, leg.origin, leg.destination) : null);
    item.append(element("b", "", leg.status === "todo" ? (index === status.next ? "▶" : String(index + 1)) : leg.status === "provavel" ? "?" : "✓"),
      element("strong", "", leg.origin + " → " + leg.destination),
      element("span", "meta", leg.status === "pilops" ? T("voada em ", "flown on ") + dayText(leg.flight.date) + " · " + hoursText(leg.flight.minutes) + " · PilOps"
        : leg.status === "provavel" ? T("voada em ", "flown on ") + dayText(leg.flight.date) + " · " + hoursText(leg.flight.minutes) +
          T(" · mesmo dia da perna anterior: confirme a ordem", " · same day as the previous leg: confirm the order")
        : leg.status === "manual" ? T("marcada à mão · esperando o PilOps", "marked by hand · waiting for PilOps")
          : (index === status.next ? T("próxima · ", "next · ") : "") + (minutes ? scaleHours(minutes) : "") +
            (leg.offline ? T(" · rota fora da malha", " · route no longer in the network") : "")));
    list.append(item);
  });
  body.append(head, bar, list);
  const actions = element("div", "scale-actions");
  // O PilOps só dá o dia: pernas voadas no mesmo dia da anterior esperam o piloto confirmar a ordem (revisão do Codex, 30/11).
  if (status.likely) {
    const check = element("div", "scale-next");
    const one = status.likely === 1;
    check.append(element("p", "meta", T("O PilOps só informa o dia do voo. " + (one ? "A perna marcada com ? foi voada" : "As pernas marcadas com ? foram voadas") +
      " no mesmo dia da anterior; confirme se foi nessa ordem.", "PilOps only gives the flight day. " + (one ? "The leg marked ? was flown" : "The legs marked ? were flown") +
      " on the same day as the previous one; confirm they were in this order.")));
    const confirm = element("div", "scale-actions");
    confirm.append(button(T("Confirmar a ordem", "Confirm the order"), "secondary small", () => {
      const likely = new Set(status.legs.map((leg, index) => leg.status === "provavel" ? index : -1));
      writeScale({ ...scale, legs: scale.legs.map((leg, index) => likely.has(index) ? { ...leg, manual: true } : leg) });
      renderScale();
    }));
    check.append(confirm);
    body.append(check);
  }
  if (status.complete) {
    body.append(element("p", "scale-done", T("Escala concluída! " + plural(status.total, "perna", "pernas") + (status.minutes ? " · " + hoursText(status.minutes) + " no PilOps" : "") + ".",
      "Roster complete! " + plural(status.total, "leg", "legs") + (status.minutes ? " · " + hoursText(status.minutes) + " in PilOps" : "") + ".")));
  } else if (status.next >= 0) {
    const next = status.legs[status.next];
    const box = element("div", "scale-next");
    box.append(element("p", "eyebrow", T("PRÓXIMA PERNA", "NEXT LEG")), element("strong", "", next.origin + " → " + next.destination + " · " +
      placeName(next.origin) + " → " + placeName(next.destination)));
    // Rota desativada depois de montada a escala: a escala fica, o aviso é só nesta perna (revisão do Codex, 30/11).
    if (next.offline) box.append(element("p", "scale-warn", T("Esta rota não está mais na malha da Vortex. Se já voou, marque como feita; senão, monte outra escala.",
      "This route is no longer in the Vortex network. If you already flew it, mark it as flown; otherwise build a new roster.")));
    const doneOrigins = new Set(status.legs.slice(0, status.next).map(leg => leg.origin));
    const route = routes.find(item => item.origin === next.origin && item.destination === next.destination) || { origin: next.origin, destination: next.destination };
    const free = plane && plane.airport === next.origin && scaleFree(plane, scale.pilot);
    if (free) {
      box.append(element("p", "scale-ok", T(plane.prefix + " está em " + next.origin + ", livre, na última coleta (" + scaleSyncText() + ").",
        plane.prefix + " is at " + next.origin + ", free, in the last sync (" + scaleSyncText() + ").")));
    } else if (plane && doneOrigins.has(plane.airport)) {
      box.append(element("p", "meta", T("Na última coleta (" + scaleSyncText() + ") o " + plane.prefix + " ainda estava em " + plane.airport + ", antes das pernas já feitas. Confira no PilOps: ele deve estar em " + next.origin + ".",
        "In the last sync (" + scaleSyncText() + ") " + plane.prefix + " was still at " + plane.airport + ", before the legs already flown. Check PilOps: it should be at " + next.origin + ".")));
    } else {
      box.append(element("p", "scale-warn", plane
        ? T("O " + plane.prefix + " não está livre em " + next.origin + ": na última coleta (" + scaleSyncText() + ") estava em " + plane.airport + (unavailable(plane) ? " · " + statusLabel(plane.status).toLowerCase() : "") + ".",
          plane.prefix + " is not free at " + next.origin + ": in the last sync (" + scaleSyncText() + ") it was at " + plane.airport + (unavailable(plane) ? " · " + statusLabel(plane.status).toLowerCase() : "") + ".")
        : T("O avião da escala não está mais na frota.", "The roster aircraft is no longer in the fleet.")));
      const rest = status.legs.slice(status.next).filter(leg => leg.status === "todo");
      const others = scalePlaneFor(rest, scale.pilot, VortexScale.family(scale.model)).slice(0, 3);
      const fallback = others.length ? others : scalePlaneFor([next], scale.pilot, VortexScale.family(scale.model)).slice(0, 3);
      if (fallback.length) {
        const swap = element("div", "scale-actions");
        swap.append(element("span", "meta", others.length ? T("Livres em " + next.origin + " para o resto da escala:", "Free at " + next.origin + " for the rest of the roster:")
          : T("Livres em " + next.origin + " só para esta perna:", "Free at " + next.origin + " for this leg only:")));
        for (const option of fallback) {
          swap.append(button(T("Usar ", "Use ") + option.prefix + " · " + option.model, "secondary small", () => {
            writeScale({ ...scale, prefix: option.prefix, model: option.model });
            renderScale();
          }));
        }
        box.append(swap);
      } else {
        box.append(element("p", "meta", T("Nenhum avião livre em " + next.origin + " faz esta perna na última coleta. Veja Realocação ou Buscar partida.",
          "No free aircraft at " + next.origin + " flies this leg in the last sync. See Relocation or Find a departure.")));
      }
    }
    const flyWith = free ? plane : planeLike;
    const legActions = element("div", "scale-actions");
    const simbrief = simbriefAnchor(route, flyWith);
    if (simbrief) legActions.append(simbrief);
    if (free) legActions.append(button(T("Ver no mapa", "Show on map"), "secondary small", () => showPlan(plane, scaleRoutes(status.legs.slice(status.next)))));
    legActions.append(button(T("Marcar como feita", "Mark as flown"), "secondary small", () => {
      const legs = scale.legs.map((leg, index) => index === status.next ? { ...leg, manual: true } : leg);
      writeScale({ ...scale, legs });
      renderScale();
    }));
    box.append(legActions);
    body.append(box);
  }
  const manual = scale.legs.some(leg => leg.manual);
  if (manual) {
    actions.append(button(T("Desmarcar as feitas à mão", "Unmark hand-marked legs"), "secondary small", () => {
      writeScale({ ...scale, legs: scale.legs.map(({ manual: ignored, ...leg }) => leg) });
      renderScale();
    }));
  }
  actions.append(button(T("Copiar link da escala", "Copy roster link"), "secondary small", () =>
    copyLink(siteUrl + "?escala=" + VortexScale.encode(scale.legs), feedback)));
  actions.append(button(scaleState.dropping ? T("Confirmar: apagar a escala", "Confirm: delete the roster") : status.complete ? T("Montar nova escala", "Build a new roster") : T("Apagar escala", "Delete roster"),
    scaleState.dropping ? "secondary small danger" : "secondary small", () => {
      if (!scaleState.dropping && !status.complete) { scaleState.dropping = true; renderScale(); return; }
      writeScale(null);
      Object.assign(scaleState, { dropping: false, suggestions: null, form: { ...(scaleState.form || scaleDefaults()), pilot: scale.pilot, origin: scaleLastStop(scale.pilot) } });
      renderScale();
    }));
  const feedback = element("p", "meta", "");
  feedback.setAttribute("role", "status");
  body.append(actions, feedback, element("p", "meta", T("As pernas contam quando o voo aparece nos voos lidos do PilOps (mesma rota, a partir do dia em que a escala foi montada). Posição dos aviões: última coleta, " + scaleSyncText() + ".",
    "Legs count when the flight shows up in the flights read from PilOps (same route, from the day the roster was built). Aircraft positions: last sync, " + scaleSyncText() + ".")));
}
async function copyLink(text, feedback) {
  try {
    await navigator.clipboard.writeText(text);
    feedback.textContent = T("Link copiado. Quem abrir vê só os aeroportos das pernas.", "Link copied. Whoever opens it sees only the leg airports.");
  } catch {
    feedback.textContent = T("Não deu para copiar sozinho. Link: ", "Could not copy automatically. Link: ") + text;
  }
}
function renderScale() {
  const body = document.querySelector("#scale-body");
  if (!body || !fleet.length) return;
  const tag = document.querySelector("#scale-tag");
  tag.hidden = true;
  body.replaceChildren();
  const shared = sharedScale();
  const scale = readScale();
  if (shared && (!scale || VortexScale.encode(scale.legs) !== VortexScale.encode(shared))) renderSharedScale(body, shared);
  if (scale) renderSavedScale(body, scale);
  else renderScaleForm(body);
}

// Diário de bordo (30/11, "Escala e diário"): todos os voos lidos do piloto, filtro por família (horas e voos em cada
// uma) e por aeroporto, e a escala dele guardada neste navegador.
const pilotLog = { name: "", family: "", airport: "" };
function renderPilotLog(flights, scored) {
  const tools = document.querySelector("#pilot-log-tools");
  const list = document.querySelector("#pilot-flights");
  if (!list) return;
  const parts = [];
  const scale = readScale();
  if (scale && scale.pilot.toLowerCase() === pilotLog.name.toLowerCase()) {
    const status = VortexScale.progress(scale, flightLog);
    const next = status.legs[status.next];
    const line = element("div", "pilot-scale");
    line.append(element("strong", "", T("Escala: ", "Roster: ") + scaleChain(scale.legs)),
      element("span", "meta", status.complete ? T("concluída", "complete")
        : !next ? T("confirme a ordem das pernas do mesmo dia", "confirm the order of the same-day legs")
        : T(status.done + " de " + status.total + " pernas · próxima " + next.origin + " → " + next.destination,
          status.done + " of " + status.total + " legs · next " + next.origin + " → " + next.destination)),
      button(T("Ver escala", "Open roster"), "secondary small", () => {
        document.querySelector("#pilot-dialog")?.close();
        document.querySelector("#scale-card")?.scrollIntoView({ behavior: "smooth", block: "start" });
      }));
    parts.push(line);
  }
  const stats = VortexScale.familyStats(flights);
  if (stats.length) {
    const chips = element("div", "chips pilot-families");
    for (const item of stats) {
      const chip = button(item.family + " · " + plural(item.flights, T("voo", "flight"), T("voos", "flights")) + " · " + hoursText(item.minutes), "chip", () => {
        pilotLog.family = pilotLog.family === item.family ? "" : item.family;
        renderPilotLog(flights, scored);
      });
      chip.setAttribute("aria-pressed", String(pilotLog.family === item.family));
      chip.title = item.models.join(", ");
      chips.append(chip);
    }
    parts.push(chips);
  }
  const visited = [...new Set(flights.flatMap(flight => [flight.origin, flight.destination]))].sort();
  if (visited.length > 2) {
    const select = element("select");
    select.add(new Option(T("Todos os aeroportos", "All airports"), ""));
    for (const code of visited) select.add(new Option(code + " · " + placeName(code), code));
    select.value = pilotLog.airport;
    select.addEventListener("change", () => { pilotLog.airport = select.value; renderPilotLog(flights, scored); document.querySelector("#pilot-log-tools select")?.focus(); });
    const field = element("label", "pilot-log-filter");
    field.append(element("span", "", T("Aeroporto", "Airport")), select);
    parts.push(field);
  }
  const shown = flights.filter(flight => (!pilotLog.family || VortexScale.family(flight.model) === pilotLog.family) &&
    (!pilotLog.airport || flight.origin === pilotLog.airport || flight.destination === pilotLog.airport));
  const filtered = Boolean(pilotLog.family || pilotLog.airport);
  if (flights.length) {
    const score = shown.reduce((sum, flight) => sum + (scored.has(flight) ? flight.minutes : 0), 0);
    parts.push(element("p", "meta", (filtered ? T(shown.length + " de " + flights.length + " voos", shown.length + " of " + flights.length + " flights")
      : plural(flights.length, T("voo", "flight"), T("voos", "flights"))) + " · " + pointsText(score) +
      T(" no ranking · do mais recente ao mais antigo", " in the ranking · newest first")));
  }
  tools?.replaceChildren(...parts);
  list.replaceChildren(...(shown.length ? shown.map(flight => {
    const item = element("li");
    const credit = scored.has(flight) ? "+" + pointsText(flight.minutes) : T("0 pts · fora da pontuação", "0 pts · not scored");
    item.append(element("strong", "", flight.origin + " → " + flight.destination),
      element("span", "meta", [dayText(flight.date), flight.model, flight.prefix, hoursText(flight.minutes), flight.paid ? null : T("traslado", "ferry"), credit].filter(Boolean).join(" · ")));
    return item;
  }) : [element("li", "meta", flights.length ? T("Nenhum voo com esse filtro.", "No flight with this filter.")
    : T("Nenhum voo lido desde ", "No flight read since ") + sinceText() + ".")]));
}

// Rota do dia (ideia 29): avião livre na origem e sem problema de cadastro; primeiro as ainda sem voo (até ontem),
// depois as mais rentáveis com amostra boa (só a ordem), depois qualquer uma pronta. A mesma para todos no dia.
function renderDailyRoute(profitable) {
  const box = document.querySelector("#daily-route");
  if (!box) return;
  const today = VortexActivity.today();
  const before = new Set(flightLog.filter(flight => flight.date < today).map(pairKey));
  const entries = uniqueRoutes().map(route => {
    const cover = coverage.get(route) ?? routeCoverage(route);
    return { route, cover, ready: cover.status === "pronta", problem: routeProblem(route, cover), fresh: !before.has(pairKey(route)),
      profitable: profitable.has(pairKey(route)) };
  });
  const chosen = VortexCommunity.dailyRoute(entries, today);
  dailyShown = chosen ? chosen.route : null;
  box.hidden = !chosen;
  box.replaceChildren();
  if (!chosen) return;
  const { route, cover } = chosen;
  const plane = cover.here[0];
  const why = {
    fresh: [T("Ainda sem voo: quem voar primeiro ganha o selo Desbravador.", "Not flown yet: whoever flies it first earns the Trailblazer badge."), "ok"],
    profit: [T("Entre as mais rentáveis da Vortex.", "Among the most profitable Vortex routes."), "neutral"],
    ready: [T("Avião livre na origem, pronto para voar.", "Free aircraft at the origin, ready to fly."), "neutral"],
  }[chosen.kind];
  const text = element("div", "daily-text");
  text.append(element("p", "eyebrow", T("ROTA DO DIA · ", "ROUTE OF THE DAY · ") + dayText(today)));
  const title = element("h3", "daily-title");
  title.append(button(route.origin + " → " + route.destination, "item-heading", () => showRouteOnMap(route)));
  text.append(title, element("p", "route-cities", placeName(route.origin) + " → " + placeName(route.destination)),
    element("p", "meta", [route.code, nm(cover.miles), blockLabel(cover.miles, plane, route.origin, route.destination)].filter(Boolean).join(" · ")),
    element("p", "meta", T("Livre na origem: ", "Free at the origin: ") + cover.here.slice(0, 4).map(item => item.prefix + " (" + item.model + ")").join(", ") +
      (cover.here.length > 4 ? "…" : "")));
  const side = element("div", "daily-side");
  const actions = element("div", "plan-actions");
  actions.append(...[button(T("Ver no mapa", "Show on map"), "secondary small", () => showRouteOnMap(route)), simbriefAnchor(route, plane),
    button(T("Compartilhar voo", "Share flight"), "secondary small", () => openShare([route], plane))].filter(Boolean));
  side.append(element("span", "tag " + why[1], why[0]), actions);
  box.append(text, side);
}

// "Comece por aqui" (sugestão 4 de 29/11): até 3 voos curtos com avião livre na origem, para quem está chegando.
let dailyShown = null, starterShown = [], suggestionShown = null;
function renderStarterRoutes() {
  const box = document.querySelector("#starter-routes");
  if (!box) return;
  const entries = uniqueRoutes().map(route => {
    const cover = coverage.get(route) ?? routeCoverage(route);
    const plane = cover.here[0] || null;
    const minutes = plane && Number.isFinite(cover.miles) ? blockEstimate(cover.miles, plane, route.origin, route.destination).minutes ?? null : null;
    return { route, cover, plane, minutes, ready: cover.status === "pronta", problem: routeProblem(route, cover) };
  });
  starterShown = VortexCommunity.starterRoutes(entries);
  box.hidden = !starterShown.length;
  box.replaceChildren();
  if (!starterShown.length) return;
  box.append(element("p", "eyebrow", T("COMECE POR AQUI · PARA QUEM ESTÁ CHEGANDO", "START HERE · FOR NEW PILOTS")),
    element("p", "meta", T("Voos curtos com avião livre na origem. O primeiro voo concluído dá o selo 1º Primeiro voo; com 10 h na Vortex a patente vira Primeiro Oficial.",
      "Short flights with a free aircraft at the origin. Your first completed flight earns the 1st First flight badge; 10 h at Vortex makes you a First Officer.")));
  const list = element("ul", "starter-list");
  for (const { route, cover, plane, minutes } of starterShown) {
    const item = element("li");
    item.append(button(route.origin + " → " + route.destination, "item-heading", () => showRouteOnMap(route)),
      element("p", "meta", [clock(minutes), nm(cover.miles), plane.prefix + " (" + plane.model + ")"].filter(Boolean).join(" · ")));
    const simbrief = simbriefAnchor(route, plane);
    if (simbrief) item.append(simbrief);
    list.append(item);
  }
  box.append(list);
}

// Post da semana para o Discord (sugestão 5 de 29/11): sem P$, pode ir no canal dos pilotos. A versão dos admins mostra
// o texto pronto e os botões das imagens; segunda-feira ele já fala da semana que acabou de fechar.
const shiftDay = (iso, days) => new Date(Date.parse(iso + "T12:00:00Z") + days * 86_400_000).toISOString().slice(0, 10);
function previousWeek(today = VortexActivity.today()) {
  return VortexOperation.weekWindow(shiftDay(VortexOperation.weekWindow(today).start, -1));
}
function weeklyPostText(today = VortexActivity.today()) {
  const short = iso => iso.slice(8, 10) + "/" + iso.slice(5, 7);
  const week = VortexOperation.weekWindow(today), last = previousWeek(today);
  const { ranking } = VortexOperation.weekly(last, flightLog, routes);
  const leg = route => route.origin + " → " + route.destination;
  const lines = ["**Vortex Airways · semana de " + short(week.start) + " a " + short(week.end) + "**", ""];
  if (ranking.length) {
    const top = ranking.filter(item => item.rank === 1);
    lines.push("🏆 Semana passada (" + short(last.start) + "–" + short(last.end) + "): " + top.map(item => "@" + item.name).join(", ") +
      " (" + top[0].flights + (top[0].flights === 1 ? " voo" : " voos") + " em " + top[0].routes + (top[0].routes === 1 ? " rota" : " rotas") + ")");
    const rest = ranking.filter(item => item.rank > 1).slice(0, 4);
    if (rest.length) lines.push("Pódio: " + rest.map(item => item.rank + "º @" + item.name + " (" + item.flights + ")").join(" · "));
  } else lines.push("🏆 Semana passada sem voo pago nas rotas da Vortex. Esta é a sua chance!");
  const operation = operationConfig && today >= operationConfig.start && today <= operationConfig.end ? operationConfig : null;
  if (operation) lines.push("🎯 Desafio da semana: " + operation.title.pt + " · " + operation.routes.map(leg).join(", ") + " (até " + short(operation.end) + ")");
  else if (suggestionShown) lines.push("🎯 Sugestão da semana: " + [suggestionShown.legs[0].route.origin, ...suggestionShown.legs.map(item => item.route.destination)].join(" → "));
  if (dailyShown) lines.push("✈️ Rota do dia (" + short(today) + "): " + leg(dailyShown));
  if (groupEvent && !groupEvent.past) lines.push("👥 Voo em grupo: " + groupEvent.title.pt + " · " + new Intl.DateTimeFormat("pt-BR", { weekday: "long", day: "2-digit",
    month: "2-digit", hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" }).format(new Date(groupEvent.start)) + " (Brasília) · " + groupEvent.origin + " → " + groupEvent.destination);
  if (starterShown.length) lines.push("🆕 Chegou agora? Comece por: " + starterShown.map(item => leg(item.route) + (item.minutes ? " (" + clock(item.minutes).replace("≈ ", "≈") + ")" : "")).join(", "));
  lines.push("", "Planejador: " + siteUrl);
  return lines.join(String.fromCharCode(10));
}

// Sugestão automática da semana (ideia 25), quando não há desafio oficial em andamento. Escolha estável na semana:
// só depende de a rota não ter voo antes da segunda-feira, de não estar em revisão e de a frota alcançá-la.
function renderWeeklySuggestion(show) {
  const box = document.querySelector("#weekly-suggestion");
  box.replaceChildren();
  box.hidden = !show;
  suggestionShown = null;
  if (!show) return;
  const week = VortexOperation.weekWindow(VortexActivity.today());
  const before = new Set(flightLog.filter(flight => flight.date < week.start).map(pairKey));
  const entries = uniqueRoutes().map(route => {
    const cover = coverage.get(route) ?? routeCoverage(route);
    return { route, cover, ready: ["pronta", "reposicionar", "indisponivel"].includes(cover.status), movable: false,
      problem: routeProblem(route, cover), fresh: !before.has(pairKey(route)) };
  });
  const suggestion = VortexCommunity.weeklySuggestion(entries, week.start);
  suggestionShown = suggestion;
  if (!suggestion) { box.hidden = true; return; }
  const heading = element("div", "suggestion-head");
  heading.append(element("h3", "", T("Sugestão da semana", "Suggestion of the week")), element("span", "tag neutral", T("automática", "automatic")));
  box.append(heading, element("p", "meta", dayText(week.start) + " → " + dayText(week.end) +
    T(" · escolhida pelo planejador entre rotas sem voo e sem problema de cadastro. A administração pode publicar um desafio oficial no lugar.",
      " · picked by the planner among routes with no flight and no registration issue. The administration can publish an official challenge instead.")));
  const cards = element("div", "operation-routes");
  suggestion.legs.forEach(({ route, cover }, index) => {
    const card = element("article", "operation-route");
    card.append(element("h3", "", (index + 1) + ". " + route.origin + " → " + route.destination),
      element("p", "meta", [route.code, nm(cover.miles), placeName(route.origin) + " → " + placeName(route.destination)].join(" · ")));
    const [label, tone] = coverageText()[cover.status];
    const tags = element("div", "tags");
    tags.append(element("span", "tag " + tone, label));
    card.append(tags);
    const plane = cover.here[0] || cover.free[0] || cover.capable[0];
    const actions = element("div", "plan-actions");
    actions.append(...[button(T("Ver rota", "View route"), "secondary small", () => showRouteOnMap(route)), simbriefAnchor(route, plane),
      button(T("Compartilhar meu voo", "Share my flight"), "secondary small", () => openShare([route], cover.here[0]))].filter(Boolean));
    card.append(actions);
    cards.append(card);
  });
  box.append(cards);
  // Só aparece quem já voou alguma perna nesta semana (pesquisa do Codex: sem expor quem não participou).
  const progress = VortexCommunity.suggestionProgress(suggestion, flightLog, week);
  const progressLine = element("p", "meta");
  if (progress.length) {
    progressLine.append(T("Nesta semana: ", "This week: "));
    progress.forEach((item, index) => progressLine.append(...(index ? [" · "] : []), pilotLink(item.name),
      " " + item.legs + "/" + suggestion.legs.length + (item.complete ? " ✓" : "")));
  } else progressLine.textContent = T("Ninguém voou estas pernas nesta semana ainda.", "Nobody has flown these legs this week yet.");
  box.append(progressLine);
}

// Retrospectiva do mês (ideia 27): totais, rota do mês e piloto do mês, com texto para o Discord e imagem.
const recapLabel = (month, language = lang) => {
  const text = new Intl.DateTimeFormat(language === "en" ? "en-GB" : "pt-BR", { month: "long", year: "numeric", timeZone: "UTC" })
    .format(new Date(month + "-15T12:00:00Z"));
  return text.charAt(0).toUpperCase() + text.slice(1);
};
function currentRecap() {
  const months = VortexCommunity.months(flightLog);
  if (!months.includes(recapMonth)) recapMonth = months[0] || null;
  return recapMonth ? VortexCommunity.monthRecap(flightLog, recapMonth, VortexActivity.today()) : null;
}
function renderRecap() {
  const card = document.querySelector("#recap-card");
  if (!card) return;
  const recap = currentRecap();
  card.hidden = !recap;
  if (!recap) return;
  const chips = document.querySelector("#recap-months");
  chips.replaceChildren(...VortexCommunity.months(flightLog).slice(0, 6).map(month => {
    const chip = button(recapLabel(month), "chip", () => { recapMonth = month; renderRecap(); });
    chip.setAttribute("aria-pressed", String(month === recap.month));
    return chip;
  }));
  const startsLate = flightsSince && flightsSince.slice(0, 7) === recap.month && flightsSince.slice(8) !== "01";
  document.querySelector("#recap-period").textContent = (recap.partial
    ? T("Mês em andamento: conta os voos lidos até a última sincronização.", "Month in progress: counts the flights read up to the last sync.")
    : T("Mês fechado.", "Closed month.")) + (startsLate ? T(" O histórico lido começa em " + dayText(flightsSince) + ".", " The history read starts on " + dayText(flightsSince) + ".") : "");
  const stats = document.querySelector("#recap-stats");
  stats.replaceChildren();
  for (const [value, label] of [[number.format(recap.flights), T("Voos", "Flights")], [hoursText(recap.minutes), T("Horas de voo", "Flight hours")],
    [number.format(Math.round(recap.nm)) + " nm", T("Distância", "Distance")], [String(recap.airports.length), T("Aeroportos", "Airports")],
    [String(recap.pilots), T("Pilotos com voo", "Pilots who flew")]]) {
    const tile = element("div", "stat");
    tile.append(element("strong", "", value), element("span", "", label));
    stats.append(tile);
  }
  const highlights = document.querySelector("#recap-highlights");
  highlights.replaceChildren();
  if (recap.topRoute) {
    const box = element("div", "recap-highlight");
    const route = routes.find(item => item.origin === recap.topRoute.origin && item.destination === recap.topRoute.destination);
    box.append(element("span", "eyebrow", T("ROTA DO MÊS", "ROUTE OF THE MONTH")),
      route ? button(recap.topRoute.origin + " → " + recap.topRoute.destination, "item-heading", () => showRouteOnMap(route))
        : element("strong", "", recap.topRoute.origin + " → " + recap.topRoute.destination),
      element("span", "meta", placeName(recap.topRoute.origin) + " → " + placeName(recap.topRoute.destination) + " · " +
        plural(recap.topRoute.count, T("voo", "flight"), T("voos", "flights"))));
    highlights.append(box);
  }
  if (recap.topPilot) {
    const box = element("div", "recap-highlight");
    const pilot = pilots.find(item => item.name === recap.topPilot.name);
    const name = button("@" + recap.topPilot.name, "pilot-link", () => openPilot(recap.topPilot.name));
    name.setAttribute("aria-haspopup", "dialog");
    box.append(element("span", "eyebrow", T("PILOTO DO MÊS", "PILOT OF THE MONTH")), name);
    const patente = rankTag(pilot?.companyMinutes);
    box.append(element("span", "meta", plural(recap.topPilot.flights, T("voo", "flight"), T("voos", "flights")) + " · " + hoursText(recap.topPilot.minutes)));
    if (patente) box.append(patente);
    highlights.append(box);
  }
}
function recapText(recap) {
  const lines = language => {
    const count = new Intl.NumberFormat(language === "en" ? "en-GB" : "pt-BR");
    const pt = language !== "en";
    return [
      "📅 " + (pt ? "Retrospectiva Vortex · " : "Vortex month in review · ") + recapLabel(recap.month, language) + (recap.partial ? (pt ? " (parcial)" : " (so far)") : ""),
      "✈️ " + count.format(recap.flights) + (pt ? " voos · " : " flights · ") + hoursText(recap.minutes) + (pt ? " de voo · " : " flown · ") + count.format(Math.round(recap.nm)) + " nm",
      "🌍 " + recap.airports.length + (pt ? " aeroportos · " : " airports · ") + recap.pilots + (pt ? " pilotos com voo" : " pilots flying"),
      recap.topRoute && "🏆 " + (pt ? "Rota do mês: " : "Route of the month: ") + recap.topRoute.origin + " → " + recap.topRoute.destination +
        " (" + recap.topRoute.count + (pt ? " voos)" : " flights)"),
      recap.topPilot && "⭐ " + (pt ? "Piloto do mês: @" : "Pilot of the month: @") + recap.topPilot.name + " (" + recap.topPilot.flights + (pt ? " voos)" : " flights)"),
    ].filter(Boolean);
  };
  return [...lines("pt"), "", ...lines("en"), "", "Planejador / Planner · " + siteUrl].join("\n");
}
async function copyText(text, feedback) {
  try {
    await navigator.clipboard.writeText(text);
    feedback.textContent = T("Copiado! Abra o Discord da Vortex e cole no canal.", "Copied! Open the Vortex Discord and paste it into the channel.");
  } catch {
    feedback.textContent = T("Não deu para copiar sozinho. Texto:\n", "Could not copy automatically. Text:\n") + text;
  }
}
async function recapImage(recap) {
  const canvas = document.createElement("canvas");
  canvas.width = 1200;
  canvas.height = 630;
  const ctx = canvas.getContext("2d");
  const sky = ctx.createLinearGradient(0, 0, 1200, 630);
  sky.addColorStop(0, "#050b24");
  sky.addColorStop(1, "#0f2350");
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, 1200, 630);
  const font = (weight, size) => weight + " " + size + "px system-ui, 'Segoe UI', Roboto, sans-serif";
  const logo = await new Promise(resolve => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => resolve(null);
    image.src = "./img/logo-192.webp";
  });
  if (logo) ctx.drawImage(logo, 64, 48, 96, 96);
  ctx.fillStyle = "#8fb3e8";
  ctx.font = font(600, 22);
  ctx.fillText("VORTEX AIRWAYS · " + T("RETROSPECTIVA", "MONTH IN REVIEW"), 184, 84);
  ctx.fillStyle = "#ffffff";
  ctx.font = font(700, 52);
  ctx.fillText(recapLabel(recap.month) + (recap.partial ? T(" (parcial)", " (so far)") : ""), 184, 138);
  const tiles = [[number.format(recap.flights), T("voos", "flights")], [hoursText(recap.minutes), T("de voo", "flown")],
    [number.format(Math.round(recap.nm)), "nm"], [String(recap.airports.length), T("aeroportos", "airports")]];
  tiles.forEach(([value, label], index) => {
    const x = 64 + index * 272;
    ctx.fillStyle = "#ffffff14";
    ctx.fillRect(x, 196, 248, 150);
    ctx.fillStyle = "#22d3ee";
    ctx.font = font(700, 50);
    ctx.fillText(value, x + 22, 270);
    ctx.fillStyle = "#c7d5ea";
    ctx.font = font(500, 24);
    ctx.fillText(label, x + 22, 314);
  });
  ctx.font = font(600, 22);
  const best = [recap.topRoute && [T("ROTA DO MÊS", "ROUTE OF THE MONTH"), recap.topRoute.origin + " → " + recap.topRoute.destination,
    plural(recap.topRoute.count, T("voo", "flight"), T("voos", "flights"))],
  recap.topPilot && [T("PILOTO DO MÊS", "PILOT OF THE MONTH"), "@" + recap.topPilot.name, plural(recap.topPilot.flights, T("voo", "flight"), T("voos", "flights"))]].filter(Boolean);
  best.forEach(([label, value, note], index) => {
    const x = 64 + index * 544;
    ctx.fillStyle = "#fbbf24";
    ctx.font = font(700, 20);
    ctx.fillText(label, x, 412);
    ctx.fillStyle = "#ffffff";
    ctx.font = font(700, 40);
    ctx.fillText(value, x, 462);
    ctx.fillStyle = "#c7d5ea";
    ctx.font = font(500, 22);
    ctx.fillText(note, x, 498);
  });
  ctx.fillStyle = "#6f86a8";
  ctx.font = font(500, 20);
  ctx.fillText(siteUrl.replace("https://", "") + " · " + recap.pilots + T(" pilotos com voo", " pilots flying"), 64, 586);
  const blob = await new Promise(resolve => canvas.toBlob(resolve, "image/png"));
  if (!blob) throw new Error("png");
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = "vortex-retrospectiva-" + recap.month + ".png";
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(link.href), 10000);
}
document.querySelector("#recap-copy")?.addEventListener("click", () => {
  const recap = currentRecap();
  if (recap) copyText(recapText(recap), document.querySelector("#recap-feedback"));
});
document.querySelector("#recap-image")?.addEventListener("click", async () => {
  const recap = currentRecap();
  const feedback = document.querySelector("#recap-feedback");
  if (!recap) return;
  try {
    await recapImage(recap);
    feedback.textContent = T("Imagem salva nos downloads. Dá para postar no Discord junto com o texto.", "Image saved to your downloads. You can post it on Discord with the text.");
  } catch {
    feedback.textContent = T("O navegador não deixou gerar a imagem. Use o texto.", "The browser did not allow the image. Use the text.");
  }
});

// Ranking como imagem (pedido do Rafael, 30/11): mesmo visual da retrospectiva, para postar no Discord.
let rankingShown = null, monthlyShown = null;
function canvasLogo() {
  return new Promise(resolve => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => resolve(null);
    image.src = "./img/logo-192.webp";
  });
}
async function saveCanvas(canvas, fileName) {
  const blob = await new Promise(resolve => canvas.toBlob(resolve, "image/png"));
  if (!blob) throw new Error("png");
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = fileName;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(link.href), 10000);
}
// columns: [{ title, width, align }]; rows: [{ cells: [texto...], tag?: texto da patente }]
async function tableImage({ eyebrow, title, subtitle, columns, rows, footer, fileName }) {
  const rowHeight = 46, top = 228;
  const canvas = document.createElement("canvas");
  canvas.width = 1200;
  canvas.height = Math.max(630, top + 52 + rows.length * rowHeight + 90);
  const ctx = canvas.getContext("2d");
  const sky = ctx.createLinearGradient(0, 0, 1200, canvas.height);
  sky.addColorStop(0, "#050b24");
  sky.addColorStop(1, "#0f2350");
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, 1200, canvas.height);
  const font = (weight, size) => weight + " " + size + "px system-ui, 'Segoe UI', Roboto, sans-serif";
  const logo = await canvasLogo();
  if (logo) ctx.drawImage(logo, 64, 48, 96, 96);
  ctx.fillStyle = "#8fb3e8";
  ctx.font = font(600, 22);
  ctx.fillText("VORTEX AIRWAYS · " + eyebrow, 184, 84);
  ctx.fillStyle = "#ffffff";
  ctx.font = font(700, 50);
  ctx.fillText(title, 184, 136);
  ctx.fillStyle = "#c7d5ea";
  ctx.font = font(500, 22);
  ctx.fillText(subtitle, 184, 172, 952);
  // Cabeçalho da tabela.
  let x = 64;
  const starts = columns.map(column => { const start = x; x += column.width; return start; });
  ctx.font = font(700, 18);
  ctx.fillStyle = "#fbbf24";
  columns.forEach((column, index) => {
    ctx.textAlign = column.align === "right" ? "right" : "left";
    ctx.fillText(column.title.toUpperCase(), column.align === "right" ? starts[index] + column.width - 12 : starts[index],
      top + 20, column.width - 20);
  });
  rows.forEach((row, rowIndex) => {
    const y = top + 52 + rowIndex * rowHeight;
    if (rowIndex % 2 === 0) { ctx.fillStyle = "#ffffff0d"; ctx.fillRect(48, y - 31, 1104, rowHeight); }
    row.cells.forEach((cell, index) => {
      const column = columns[index];
      ctx.textAlign = column.align === "right" ? "right" : "left";
      ctx.fillStyle = index === 0 ? (rowIndex < 3 ? "#fbbf24" : "#8fb3e8") : index === 1 ? "#ffffff" : "#dce7f7";
      ctx.font = font(index <= 1 ? 700 : 500, index === 1 ? 24 : 22);
      const left = column.align === "right" ? starts[index] + column.width - 12 : starts[index];
      if (index === 1 && row.tag) {
        const nameFont = ctx.font;
        ctx.font = font(600, 16);
        const tagWidth = Math.min(ctx.measureText(row.tag).width, (column.width - 26) / 2);
        ctx.font = nameFont;
        const nameWidth = Math.min(ctx.measureText(String(cell)).width, column.width - 26 - tagWidth);
        ctx.fillText(String(cell), left, y, nameWidth);
        ctx.font = font(600, 16);
        ctx.fillStyle = "#fbbf24";
        ctx.textAlign = "left";
        ctx.fillText(row.tag, left + nameWidth + 14, y - 2, tagWidth);
      } else ctx.fillText(String(cell), left, y, column.width - 20);
    });
  });
  ctx.textAlign = "left";
  ctx.fillStyle = "#6f86a8";
  ctx.font = font(500, 20);
  ctx.fillText(footer, 64, canvas.height - 40, 1072);
  await saveCanvas(canvas, fileName);
}
async function rankingImage() {
  const shown = rankingShown;
  if (!shown?.rows.length) throw new Error("vazio");
  const rows = shown.rows.slice(0, 15).map(row => ({
    cells: [row.position + "º", "@" + row.name, number.format(row.points), hoursText(row.minutes), number.format(row.flights),
      row.flights ? String(row.vtxCount) : "—"],
    tag: VortexCommunity.rankOf(row.companyMinutes)?.[lang === "en" ? "en" : "pt"] ?? "" }));
  const today = VortexActivity.today();
  await tableImage({ eyebrow: T("RANKING DOS PILOTOS", "PILOT RANKING"), title: T("Ranking da Vortex", "Vortex ranking"),
    subtitle: dayText(today) + " · " + T("ordem: ", "order: ") + shown.sortTitle + (shown.rows.length > 15 ? T(" · 15 primeiros", " · top 15") : ""),
    columns: [{ title: "#", width: 48 }, { title: T("Piloto", "Pilot"), width: 314 },
      { title: T("Pontos", "Points"), width: 135, align: "right" },
      { title: T("Horas no ranking", "Ranking hours"), width: 201, align: "right" },
      { title: T("Voos pontuados", "Scored flights"), width: 186, align: "right" },
      { title: T("Rotas VTX", "VTX routes"), width: 138, align: "right" }],
    rows, footer: T("Desde ", "Since ") + rankingStartText() + T(" · 1 minuto = 1 ponto · Histórico parcial", " · 1 minute = 1 point · Partial history"),
    fileName: "vortex-ranking-" + today + ".png" });
}
// A extensão Admin ainda usa esta imagem para o fechamento operacional da semana.
async function weeklyImage(period = VortexOperation.weekWindow(VortexActivity.today())) {
  const shown = { period, ranking: VortexOperation.weekly(period, flightLog, routes).ranking };
  if (!shown?.ranking.length) throw new Error("vazio");
  const rows = shown.ranking.slice(0, 15).map(pilot => {
    const stats = pilotStats().find(item => item.name === pilot.name);
    return { cells: [pilot.rank + "º", "@" + pilot.name, String(pilot.flights), String(pilot.routes)],
      tag: VortexCommunity.rankOf(stats?.companyMinutes ?? null)?.[lang === "en" ? "en" : "pt"] ?? "" };
  });
  await tableImage({ eyebrow: T("RANKING SEMANAL", "WEEKLY RANKING"), title: T("Ranking da semana", "Weekly ranking"),
    subtitle: dayText(shown.period.start) + " → " + dayText(shown.period.end) + T(" · voos pagos nas rotas da Vortex", " · paid flights on Vortex routes"),
    columns: [{ title: "#", width: 70 }, { title: T("Piloto", "Pilot"), width: 640 }, { title: T("Voos", "Flights"), width: 180, align: "right" },
      { title: T("Rotas diferentes", "Different routes"), width: 182, align: "right" }],
    rows, footer: siteUrl.replace("https://", ""), fileName: "vortex-ranking-semanal-" + shown.period.start + ".png" });
}
async function monthlyImage() {
  const shown = monthlyShown;
  if (!shown?.ranking.length) throw new Error("vazio");
  const rows = shown.ranking.slice(0, 15).map(pilot => ({ cells: [pilot.position + "º", "@" + pilot.name,
    number.format(pilot.minutes), hoursText(pilot.minutes), number.format(pilot.flights)] }));
  await tableImage({ eyebrow: T("RANKING MENSAL", "MONTHLY RANKING"), title: T("Ranking do mês", "Monthly ranking"),
    subtitle: dayText(shown.start) + " → " + dayText(shown.end) + T(" · Brasília", " · Brasília time"),
    columns: [{ title: "#", width: 70 }, { title: T("Piloto", "Pilot"), width: 440 },
      { title: T("Pontos", "Points"), width: 150, align: "right" }, { title: T("Horas", "Hours"), width: 140, align: "right" },
      { title: T("Voos", "Flights"), width: 135, align: "right" }],
    rows, footer: T("1 minuto = 1 ponto · Classificação parcial", "1 minute = 1 point · Provisional standings"),
    fileName: "vortex-ranking-mensal-" + shown.month + ".png" });
}
for (const [buttonId, feedbackId, make] of [["#ranking-image", "#ranking-feedback", rankingImage], ["#monthly-image", "#monthly-feedback", monthlyImage]]) {
  document.querySelector(buttonId)?.addEventListener("click", async () => {
    const feedback = document.querySelector(feedbackId);
    try {
      await make();
      feedback.textContent = T("Imagem salva nos downloads. Dá para postar no Discord.", "Image saved to your downloads. You can post it on Discord.");
    } catch {
      feedback.textContent = T("O navegador não deixou gerar a imagem.", "The browser did not allow the image.");
    }
  });
}

// Voo em grupo (ideia 28): docs/evento.json, publicado pela versão dos admins. Cada piloto faz o próprio voo na mesma janela.
function eventText(event) {
  const start = new Date(event.start);
  const local = language => new Intl.DateTimeFormat(language, { weekday: "long", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit",
    timeZone: "America/Sao_Paulo" }).format(start);
  const utc = new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", timeZone: "UTC" }).format(start);
  const miles = distance(event.origin, event.destination);
  const leg = event.origin + " → " + event.destination + (event.route ? " · " + event.route.code : "") + (miles ? " · " + Math.round(miles) + " nm" : "");
  const simbrief = VortexCommunity.simbriefUrl(event.route || { origin: event.origin, destination: event.destination });
  return ["🛫 Voo em grupo da Vortex: " + event.title.pt, "📅 " + local("pt-BR") + " (Brasília) · " + utc + " UTC", "🗺️ " + leg,
    event.aircraft && "✈️ Avião sugerido: " + event.aircraft, event.note?.pt,
    "Cada piloto faz o próprio voo no PilOps, na mesma janela. Quem voar a rota no dia ganha o selo Na mesma rota.", "",
    "🛫 Vortex group flight: " + event.title.en, "📅 " + local("en-GB") + " (Brasília time) · " + utc + " UTC", "🗺️ " + leg,
    event.aircraft && "✈️ Suggested aircraft: " + event.aircraft, event.note?.en,
    "Each pilot flies their own flight on PilOps, in the same window. Fly the route that day to earn the Same route badge.", "",
    simbrief && "SimBrief · " + simbrief, "Planejador / Planner · " + siteUrl].filter(line => typeof line === "string").join("\n");
}
// A versão dos admins publica o voo em grupo e o mostra na hora, sem esperar o site atualizar (docs/evento.json).
function applyEvent(config) {
  eventConfig = config && typeof config === "object" ? config : null;
  computeCommunity();
  paintAll();
}
function renderGroupEvent() {
  const card = document.querySelector("#group-card");
  if (!card) return;
  const event = eventConfig ? VortexCommunity.readEvent(eventConfig, routes) : null;
  card.hidden = !event;
  const nav = document.querySelector("#nav-group");
  if (nav) nav.hidden = !event;
  if (!event) return;
  const start = Date.parse(event.start);
  const days = daysBetween(VortexActivity.today(), event.day);
  const phase = document.querySelector("#group-phase");
  phase.className = "tag " + (event.phase === "agora" ? "ok" : event.phase === "proximo" ? "warn" : "neutral");
  phase.textContent = event.phase === "agora" ? T("Acontecendo agora", "Happening now") : event.phase === "encerrado" ? T("Encerrado", "Finished")
    : days <= 0 ? T("Hoje", "Today") : days === 1 ? T("Amanhã", "Tomorrow") : T("Em " + days + " dias", "In " + days + " days");
  const body = document.querySelector("#group-body");
  body.replaceChildren(element("h3", "", event.title[lang]));
  const when = new Intl.DateTimeFormat(locale(), { weekday: "long", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit",
    timeZone: "America/Sao_Paulo" }).format(start);
  const utc = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "UTC" }).format(start);
  body.append(element("p", "group-when", when.charAt(0).toUpperCase() + when.slice(1) + T(" (Brasília) · ", " (Brasília time) · ") + utc + " UTC"));
  const route = event.route || { origin: event.origin, destination: event.destination, code: "" };
  const cover = event.route ? coverage.get(event.route) ?? routeCoverage(event.route) : null;
  const miles = distance(event.origin, event.destination);
  const leg = element("p", "group-route");
  leg.append(event.route ? button(event.origin + " → " + event.destination, "item-heading", () => showRouteOnMap(event.route))
    : element("strong", "", event.origin + " → " + event.destination));
  body.append(leg, element("p", "route-cities", placeName(event.origin) + " → " + placeName(event.destination)),
    element("p", "meta", [route.code, nm(miles), blockLabel(miles, cover?.here[0], event.origin, event.destination)].filter(Boolean).join(" · ")));
  if (event.aircraft) body.append(element("p", "meta", T("Avião sugerido: ", "Suggested aircraft: ") + event.aircraft));
  if (!event.route) body.append(element("p", "meta", T("Rota fora da malha atual da Vortex: o voo não conta como rota VTX.",
    "Route outside the current Vortex network: the flight does not count as a VTX route.")));
  if (event.note) body.append(element("p", "", event.note[lang]));
  if (cover && !event.past) body.append(element("p", "meta", (cover.here.length
    ? T("Livre na origem agora: ", "Free at the origin now: ") + cover.here.map(plane => plane.prefix + " (" + plane.model + ")").join(", ") + ". "
    : T("Nenhum avião da Vortex livre na origem agora. ", "No free Vortex aircraft at the origin right now. ")) +
    T("Cada piloto faz o próprio voo, com um avião livre na origem ou levado antes.", "Each pilot flies their own flight, with an aircraft free at the origin or moved there beforehand.")));
  if (event.past) {
    const who = VortexCommunity.eventPilots(event, flightLog);
    const whoLine = element("p", "meta");
    if (who.length) whoLine.append(T("Voaram a rota no dia: ", "Flew the route that day: "), ...pilotLinks(who), T(" (selo Na mesma rota).", " (Same route badge)."));
    else whoLine.textContent = T("Nenhum voo dessa rota lido no dia do evento.", "No flight on this route read on the event day.");
    body.append(whoLine);
  }
  const feedback = element("p", "meta");
  feedback.setAttribute("role", "status");
  const actions = element("div", "plan-actions");
  const discord = element("a", "secondary small", T("Abrir Discord da Vortex", "Open Vortex Discord"));
  discord.href = discordUrl;
  discord.target = "_blank";
  discord.rel = "noopener noreferrer";
  actions.append(...[simbriefAnchor(route, cover?.here[0]), button(T("Copiar anúncio (PT + EN)", "Copy announcement (PT + EN)"), "secondary small",
    () => copyText(eventText(event), feedback)), discord].filter(Boolean));
  body.append(actions, feedback);
}

// ---------- Números do topo e próximos eventos (site aberto; ideia do Astro, 30/11/2026) ----------
// Ao lado de aeronaves, rotas e hubs: os pilotos da Vortex, os voos lidos no histórico do PilOps (desde o começo da
// leitura) e a soma das horas de todos os pilotos na Vortex, os mesmos números do ranking. Sem P$.
function paintTotals() {
  const set = (id, value) => { const node = document.querySelector(id); if (node) node.textContent = String(value); };
  set("#total-fleet", fleet.length);
  set("#total-routes", routes.length);
  set("#total-hubs", [...hubs].filter(code => routes.some(route => route.origin === code || route.destination === code)).length);
  set("#total-pilots", pilots.length ? number.format(pilots.length) : "–");
  set("#total-flights", number.format(flightLog.length));
  const minutes = pilots.reduce((sum, pilot) => sum + (Number.isFinite(pilot.companyMinutes) ? pilot.companyMinutes : 0), 0);
  set("#total-hours", pilots.length ? number.format(Math.round(minutes / 60)) : "–");
  const since = flightsSince ? (lang === "en"
    ? new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(flightsSince + "T12:00:00Z"))
    : flightsSince.slice(8, 10) + "/" + flightsSince.slice(5, 7)) : null;
  set("#total-flights-label", since ? T("Voos desde ", "Flights since ") + since : T("Voos lidos", "Flights read"));
  const tip = (id, text) => { const node = document.querySelector(id)?.parentElement; if (node) node.title = text; };
  tip("#total-flights", T("Voos da Vortex lidos no histórico do PilOps", "Vortex flights read from the PilOps history") +
    (flightsSince ? T(" desde ", " since ") + dayText(flightsSince) : ""));
  tip("#total-hours", T("Soma das horas de todos os pilotos na Vortex, pelo PilOps", "Sum of all pilots' hours at Vortex, from PilOps"));
}

// Próximos eventos embaixo do mapa da frota: o voo em grupo marcado e o desafio (o oficial ou, sem ele, a sugestão
// automática da semana), com atalho para o quadro de cada um. O Discord fica sempre à mão.
function renderUpcoming() {
  const box = document.querySelector("#fleet-events");
  if (!box) return;
  const today = VortexActivity.today();
  const chip = (href, icon, kind, title, line) => {
    const link = element("a", "fleet-event");
    link.href = href;
    const text = element("span");
    text.append(element("small", "", kind), element("b", "", title), element("em", "", line));
    link.append(element("i", "", icon), text);
    return link;
  };
  const items = [];
  const event = eventConfig ? VortexCommunity.readEvent(eventConfig, routes) : null;
  if (event && !event.past) {
    const days = daysBetween(today, event.day);
    const when = event.phase === "agora" ? T("acontecendo agora", "happening now") : days <= 0 ? T("hoje", "today")
      : days === 1 ? T("amanhã", "tomorrow") : T("em " + days + " dias", "in " + days + " days");
    const hour = new Intl.DateTimeFormat(locale(), { weekday: "short", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit",
      timeZone: "America/Sao_Paulo" }).format(Date.parse(event.start));
    items.push(chip("#group-card", "👥", T("Voo em grupo · ", "Group flight · ") + when, event.title[lang],
      hour + T(" (Brasília) · ", " (Brasília time) · ") + event.origin + " → " + event.destination));
  }
  const operation = operationConfig;
  if (operation && today <= operation.end) {
    const active = today >= operation.start;
    const done = VortexOperation.progress(operation, flightLog).completed.length;
    items.push(chip("#operation-card", "🏁", T("Desafio · ", "Challenge · ") + (active ? T("em andamento", "in progress") : T("agendado", "scheduled")),
      operation.title[lang], active ? T("até ", "until ") + dayText(operation.end) + " · " + done + " / " + operation.goal + T(" voos da meta", " target flights")
        : T("começa em ", "starts on ") + dayText(operation.start)));
  } else if (suggestionShown) {
    const week = VortexOperation.weekWindow(today);
    const legs = suggestionShown.legs;
    items.push(chip("#operation-card", "🎯", T("Sugestão da semana · automática", "Suggestion of the week · automatic"),
      [legs[0].route.origin, ...legs.map(item => item.route.destination)].join(" → "),
      T("até ", "until ") + dayText(week.end) + T(" · rotas ainda sem voo", " · routes not flown yet")));
  }
  const discord = element("a", "", T("Discord da Vortex ↗", "Vortex Discord ↗"));
  discord.href = discordUrl;
  discord.target = "_blank";
  discord.rel = "noopener noreferrer";
  const note = element("p", "meta fleet-events-note");
  note.append(items.length ? T("Combinados e avisos no ", "Plans and notices on the ")
    : T("Nenhum evento marcado agora. Os admins anunciam os próximos no ", "No events scheduled right now. The admins announce the next ones on the "),
    discord, ".");
  box.replaceChildren(element("h3", "", T("Próximos eventos", "Upcoming events")), ...items, note);
  box.hidden = false;
}

// Atualiza os períodos dos rankings quando muda o dia em Brasília.
function refreshActivityDay() {
  const today = VortexActivity.today();
  if (activityDay && activityDay !== today) {
    computeCommunity();
    renderRanking();
    renderRouteBoard();
    renderOperation();
    renderMonthlyRanking(today);
    renderRecap();
    renderAchievements();
  }
}
function updatePage() {
  if (document.hidden || !fleet.length) return;
  renderSnapshotStatus();
  refreshActivityDay();
  renderGroupEvent();
  renderUpcoming();
  void refreshData();
}
setInterval(updatePage, 60000);
document.addEventListener("visibilitychange", updatePage);

start();
