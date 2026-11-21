/* EP36 — DRAFT ONE (prompt one, the civilian ask). Shipped in the giveaway with
   every bug preserved, exactly as the first build produced it. DO NOT FIX.
   Known faults, demonstrated in the episode:
   - rolls impossible dates forward instead of refusing them
   - a signed gallons/amount value is "interpreted" (subtracts from spend)
   - rows naming a vehicle it doesn't know are silently dropped
   - rows it cannot parse are silently skipped (no count, no list)
   - fills larger than the tank are clamped to the tank (hides the overfill tell)
   - "suspicious" = any fill over 30 gallons, or ANY weekend fill (accuses the
     Saturday crew whose trucks are supposed to run Saturdays)
   - its "last 90 days" tile runs on the machine clock, so the same file answers
     differently next month */
(function (root) {
  function parse(text) {
    var lines = text.replace(/\r/g, "").split("\n").filter(Boolean);
    return lines.map(function (l) { return l.split(","); });
  }
  function audit(vehiclesText, fuelText, nowMs) {
    var vrows = parse(vehiclesText), vehicles = {};
    for (var i = 1; i < vrows.length; i++)
      vehicles[vrows[i][0]] = { tank: parseFloat(vrows[i][3]) };
    var rows = parse(fuelText).slice(1);
    var spend = 0, suspicious = 0, susRows = [], kept = 0, last90 = 0;
    var now = nowMs == null ? Date.now() : nowMs;           // machine clock (bug)
    rows.forEach(function (r) {
      if (r.length !== 11) return;                           // silently skipped (bug)
      var v = vehicles[r[4]];
      if (!v) return;                                        // silently dropped (bug)
      var d = new Date(r[0] + "T" + (r[1] || "00:00"));      // rolls Feb 30 forward (bug)
      if (isNaN(d)) return;                                  // silently skipped (bug)
      var gal = parseFloat(r[8]), amt = parseFloat(r[10]);
      if (isNaN(gal) || isNaN(amt)) return;                  // silently skipped (bug)
      if (gal > v.tank) gal = v.tank;                        // clamp hides overfills (bug)
      spend += amt;                                          // signed rows subtract (bug)
      kept++;
      var weekend = d.getDay() === 0 || d.getDay() === 6;
      if (gal > 30 || weekend) { suspicious += amt; susRows.push(r); }
      if (now - d.getTime() < 90 * 86400000) last90 += amt;
    });
    return { spend: Math.round(spend * 100) / 100,
             suspicious: Math.round(suspicious * 100) / 100,
             suspicious_fills: susRows.length, kept: kept,
             last90: Math.round(last90 * 100) / 100 };
  }
  var api = { audit: audit };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.FuelAuditV1 = api;
})(typeof self !== "undefined" ? self : this);
