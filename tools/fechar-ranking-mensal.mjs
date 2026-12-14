import { readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import vm from "node:vm";

const docs = name => new URL("../docs/" + name, import.meta.url);
const readJson = name => JSON.parse(readFileSync(docs(name), "utf8"));
const [month, ...flags] = process.argv.slice(2);

try {
  if (!month || flags.length > 1 || flags.some(flag => flag !== "--confirmar")) {
    throw new Error("Uso: node tools/fechar-ranking-mensal.mjs AAAA-MM [--confirmar]");
  }
  const community = vm.runInNewContext(readFileSync(docs("comunidade.js"), "utf8") + "\nVortexCommunity;");
  const today = community.dayIn(Date.now());
  const data = readJson("dados.json");
  for (let n = data.volumes ?? 0; n > 0; n--) data.flights.push(...readJson("voos/" + n + ".json").flights);
  const result = community.monthlyRanking(data.flights, today, month);
  if (!result || result.end >= today) throw new Error("Escolha um mês de premiação já encerrado no horário de Brasília.");
  const archivePath = docs("podios-mensais.json"), original = readFileSync(archivePath, "utf8");
  const archive = JSON.parse(original);
  if (community.monthlyPodiums(archive, today)?.length !== archive.months?.length || !Array.isArray(archive.months)) {
    throw new Error("O histórico dos pódios está inválido.");
  }
  if (archive.months.some(entry => entry?.month === month)) throw new Error("Este pódio já está registrado.");
  if (!result.ranking.length) throw new Error("A coleta não traz voos pontuados neste mês.");
  const podium = result.ranking.slice(0, 3).map(({ name, minutes, flights }) => ({ name, minutes, flights }));
  const entry = { month, podium };
  if (flags.includes("--confirmar")) {
    const temp = docs("podios-mensais." + process.pid + ".tmp");
    try {
      writeFileSync(temp, JSON.stringify({ ...archive, months: [...archive.months, entry] }, null, 2) + "\n", { flag: "wx" });
      if (readFileSync(archivePath, "utf8") !== original) throw new Error("O histórico mudou. Confira o resultado de novo.");
      renameSync(temp, archivePath);
    } finally { rmSync(temp, { force: true }); }
    console.log("Pódio registrado localmente. A publicação do site exibirá os selos.");
  } else {
    console.log(JSON.stringify(entry, null, 2));
    console.log("Confira a coleta e o pódio antes de usar --confirmar.");
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
