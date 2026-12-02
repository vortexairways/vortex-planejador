/*
 * © 2026 Titanocs · Vortex Airways. Todos os direitos reservados. / All rights reserved.
 * Programa de computador protegido por direito autoral (Lei 9.609/98 e Lei 9.610/98). Proibida a cópia, a reprodução
 * ou a adaptação, no todo ou em parte, sem autorização escrita do titular.
 */
// Reservas de avião publicadas pelos admins da Vortex (docs/reservas.json, gravado pela extensão Vortex · Admin).
// Cada reserva: avião (prefixo), piloto, até quando (data e hora ISO), uma nota curta e quando foi gravada (at). Vencida,
// some sozinha.
// Quarta revisão do Codex: as mesmas regras da extensão (servico.js, currentReservations; um teste da parte privada
// confere as duas): refaz cada reserva só com os campos conhecidos, tira o @ do piloto e deixa uma por avião (a
// gravada por último). O "at" volta para a extensão: cancelar ou trocar só vale sobre a reserva que a página mostra.
const VortexReservations = (() => {
  const cleanText = (value, most) => String(value ?? "").trim().replace(/[\u0000-\u001f<>]/g, "").slice(0, most);
  const stamp = at => typeof at === "string" && Number.isFinite(Date.parse(at)) ? Date.parse(at) : null;
  // now (opcional): descarta as vencidas já na leitura, como a extensão faz ao gravar.
  function read(data, now = null) {
    if (!data || data.version !== 1 || !Array.isArray(data.items)) return [];
    const byPlane = new Map();
    for (const item of data.items) {
      if (!item || typeof item.prefix !== "string" || !/^[A-Z0-9-]{2,12}$/.test(item.prefix) || typeof item.pilot !== "string") continue;
      const pilot = cleanText(item.pilot.replace(/^\s*@+/, ""), 40), until = Date.parse(item.until);
      if (!pilot || !Number.isFinite(until) || (now !== null && until <= now)) continue;
      const at = stamp(item.at);
      const clean = { prefix: item.prefix, pilot, until: new Date(until).toISOString(),
        note: typeof item.note === "string" ? cleanText(item.note, 60) : "", at: at === null ? null : new Date(at).toISOString() };
      const before = byPlane.get(item.prefix);
      if (!before || (at ?? -Infinity) >= (stamp(before.at) ?? -Infinity)) byPlane.set(item.prefix, clean);
    }
    return [...byPlane.values()];
  }
  const active = (items, now = Date.now()) => (items || []).filter(item => Date.parse(item.until) > now)
    .sort((a, b) => Date.parse(a.until) - Date.parse(b.until) || a.prefix.localeCompare(b.prefix));
  const of = (items, prefix, now = Date.now()) => active(items, now).find(item => item.prefix === prefix) ?? null;
  return { read, active, of };
})();
