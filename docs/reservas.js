// Reservas de avião publicadas pelos admins da Vortex (docs/reservas.json, gravado pela extensão Vortex · Admin).
// Cada reserva: avião (prefixo), piloto, até quando (data e hora ISO) e uma nota curta. Vencida, some sozinha.
const VortexReservations = (() => {
  const valid = item => item && typeof item.prefix === "string" && /^[A-Z0-9-]{2,12}$/.test(item.prefix) &&
    typeof item.pilot === "string" && item.pilot.length > 0 && item.pilot.length <= 40 &&
    typeof item.until === "string" && Number.isFinite(Date.parse(item.until));
  function read(data) {
    if (!data || data.version !== 1 || !Array.isArray(data.items)) return [];
    return data.items.filter(valid).map(item => ({ prefix: item.prefix, pilot: item.pilot, until: item.until,
      note: typeof item.note === "string" ? item.note.slice(0, 60) : "" }));
  }
  const active = (items, now = Date.now()) => (items || []).filter(item => Date.parse(item.until) > now)
    .sort((a, b) => Date.parse(a.until) - Date.parse(b.until) || a.prefix.localeCompare(b.prefix));
  const of = (items, prefix, now = Date.now()) => active(items, now).find(item => item.prefix === prefix) ?? null;
  return { read, active, of };
})();
