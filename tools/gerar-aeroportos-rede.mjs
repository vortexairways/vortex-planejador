/*
 * © 2026 Titanocs · Vortex Airways. Todos os direitos reservados. / All rights reserved.
 * Programa de computador protegido por direito autoral (Lei 9.609/98 e Lei 9.610/98). Proibida a cópia, a reprodução
 * ou a adaptação, no todo ou em parte, sem autorização escrita do titular.
 */
// Gera docs/aeroportos-rede.js: só os aeroportos que aparecem nos dados do site (malha, frota, voos, hubs, desafio,
// reservas e vagas), tirados do cadastro mundial docs/aeroportos.js. A página abre com este arquivo pequeno e só busca
// o cadastro mundial quando precisa (simulador, versão dos admins, link compartilhado ou aeroporto novo nos dados).
// Pente fino de 29/11/2026, item 21. Uso: node tools/gerar-aeroportos-rede.mjs (rodar de novo quando a malha crescer).
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import vm from "node:vm";

const docs = new URL("../docs/", import.meta.url);
const context = { airports: {} };
vm.runInNewContext(readFileSync(new URL("aeroportos.js", docs), "utf8"), context);
const catalog = context.airports;
// O PilOps ainda usa códigos que a OACI já trocou: valem as coordenadas do atual, que vai junto para o METAR e o SimBrief.
// A mesma lista está em preencher-pilops.js, da extensão (o painel do PilOps não lê este cadastro).
const renamed = { FVHA: "FVRG" };
const placeOf = code => catalog[renamed[code] ?? code];
const codes = new Set();
for (const file of readdirSync(docs).filter(name => name.endsWith(".json"))) {
  for (const [code] of readFileSync(new URL(file, docs), "utf8").matchAll(/\b[A-Z0-9]{4}\b/g)) if (placeOf(code)) codes.add(code);
}
const body = [...codes].sort().map(code => {
  const a = placeOf(code);
  return [code, a.lat, a.lon, a.name, a.city, a.country, a.continent, ...(renamed[code] ? [renamed[code]] : [])].join("|");
}).join("\n");
writeFileSync(new URL("aeroportos-rede.js", docs),
  "// Aeroportos dos dados da Vortex (gerado por tools/gerar-aeroportos-rede.mjs a partir de aeroportos.js, OurAirports,\n" +
  "// domínio público). O cadastro mundial (aeroportos.js) completa este objeto quando a página precisa dele.\n" +
  "// Código | Latitude | Longitude | Nome | Cidade | País (ISO) | Continente (SA, NA, EU, AS, AF, OC, AN) | Código atual, se mudou\n" +
  "const airports = Object.fromEntries(" + JSON.stringify(body) + String.raw`.split("\n").map(line => {` + "\n" +
  '  const [code, lat, lon, name, city, country, continent, current] = line.split("|");\n' +
  "  return [code, { lat: Number(lat), lon: Number(lon), name, city, country, continent, ...(current ? { current } : {}) }];\n" +
  "}));\n");
console.log(codes.size + " aeroportos da malha gravados.");
