/* EP36 — DRAFT TWO (prompt two, the law). Shipped in the giveaway with its four
   quiet policies preserved, exactly as the second build produced it. DO NOT FIX.
   It accepts every clause of the law and wears it convincingly — and decides
   four things the law never said, all caught by the Python referee:
   - rapid refills are only compared within the same CALENDAR DAY, so a pair at
     23:41 and 05:52 is never seen together
   - when one card fills two different vehicles, the combined-gallons test uses
     the LARGER tank ("benefit of the doubt"), so the floater card walks
   - Midgrade on a regular vehicle is "close enough" and not a grade flag
   - a price outlier is measured against the file-wide median for that product,
     so fourteen months of a rising diesel market read as a cheating driver */
(function (root) {
  var D2 = /^\d+(\.\d{1,2})?$/;
  var TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
  var DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
  var PRODUCTS = { Unleaded: 1, Midgrade: 1, Premium: 1, Diesel: 1 };
  function cents(s) {
    if (s.indexOf(".") >= 0) { var p = s.split(".");
      return parseInt(p[0], 10) * 100 + parseInt((p[1] + "00").slice(0, 2), 10); }
    return parseInt(s, 10) * 100;
  }
  function realDate(y, m, d) {
    if (m < 1 || m > 12 || d < 1) return false;
    var dim = [31, (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0 ? 29 : 28,
               31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
    return d <= dim[m - 1];
  }
  function parse(text) {
    return text.replace(/\r/g, "").split("\n").filter(Boolean)
      .map(function (l) { return l.split(","); });
  }
  function audit(vehiclesText, fuelText, settings) {
    settings = settings || {};
    var windowHours = settings.window_hours == null ? 8 : settings.window_hours;
    var tol = settings.overfill_tol == null ? 0 : settings.overfill_tol;
    var pct = settings.outlier_pct == null ? 25 : settings.outlier_pct;
    var vrows = parse(vehiclesText), vehicles = {};
    for (var i = 1; i < vrows.length; i++) {
      var v = vrows[i];
      vehicles[v[0]] = { fuel: v[2], tank_h: Math.round(parseFloat(v[3]) * 100),
                         weekend_ok: v[4] === "yes" };
    }
    var data = parse(fuelText).slice(1);
    var accepted = [], refused = [];
    for (var r = 0; r < data.length; r++) {
      var row = data[r], line = r + 2, why = null, y, mo, dy;
      if (row.length !== 11) why = "wrong column count";
      else {
        if (!DATE_RE.test(row[0])) why = "bad date";
        else { y = +row[0].slice(0, 4); mo = +row[0].slice(5, 7); dy = +row[0].slice(8, 10);
               if (!realDate(y, mo, dy)) why = "impossible date"; }
        if (!why && !TIME_RE.test(row[1])) why = "bad time";
        if (!why && !PRODUCTS[row[7]]) why = "unknown product";
        if (!why && (!D2.test(row[8]) || !D2.test(row[9]) || !D2.test(row[10])))
          why = "not a positive number";
        if (!why && !vehicles[row[4]]) why = "unknown vehicle " + row[4];
      }
      if (why) { refused.push({ line: line, why: why }); continue; }
      accepted.push({ line: line, date: row[0], time: row[1], card: row[2],
        vehicle: row[4], product: row[7], gal_h: cents(row[8]),
        price_c: cents(row[9]), amt_c: cents(row[10]),
        dow: (new Date(Date.UTC(y, mo - 1, dy)).getUTCDay() + 6) % 7,
        mins: (+row[1].slice(0, 2)) * 60 + (+row[1].slice(3)), flags: [] });
    }
    accepted.forEach(function (t) {
      if (t.gal_h * 100 > vehicles[t.vehicle].tank_h * (100 + tol)) t.flags.push("OVERFILL");
    });
    // rapid — same calendar day only (quiet policy #1), larger tank (#2)
    var byCardDay = {};
    accepted.forEach(function (t) {
      var k = t.card + "|" + t.date;
      (byCardDay[k] = byCardDay[k] || []).push(t);
    });
    Object.keys(byCardDay).forEach(function (k) {
      var lst = byCardDay[k].sort(function (a, b) { return a.mins - b.mins; });
      for (var i = 0; i + 1 < lst.length; i++) {
        var a = lst[i], b = lst[i + 1];
        if ((b.mins - a.mins) <= windowHours * 60) {
          var tank = Math.max(vehicles[a.vehicle].tank_h, vehicles[b.vehicle].tank_h);
          if (a.gal_h + b.gal_h > tank) {
            if (a.flags.indexOf("RAPID") < 0) a.flags.push("RAPID");
            if (b.flags.indexOf("RAPID") < 0) b.flags.push("RAPID");
          }
        }
      }
    });
    accepted.forEach(function (t) {
      var vf = vehicles[t.vehicle].fuel;
      var ok = vf === "diesel" ? t.product === "Diesel"
                               : (t.product === "Unleaded" || t.product === "Midgrade"); // #3
      if (!ok) t.flags.push("GRADE");
      if (t.dow >= 5 && !vehicles[t.vehicle].weekend_ok) t.flags.push("OFFDAY");
    });
    // outlier — file-wide product median (quiet policy #4)
    var pools = {};
    accepted.forEach(function (t) { (pools[t.product] = pools[t.product] || []).push(t.price_c); });
    function m2(pool) { var s = pool.slice().sort(function (a, b) { return a - b; });
      var n = s.length; return n % 2 ? s[(n - 1) / 2] * 2 : s[n / 2 - 1] + s[n / 2]; }
    accepted.forEach(function (t) {
      if (t.price_c * 2 * 100 > m2(pools[t.product]) * (100 + pct)) t.flags.push("OUTLIER");
    });
    var flagged = accepted.filter(function (t) { return t.flags.length; });
    var questioned = 0, byFlag = {}, cards = {};
    flagged.forEach(function (t) {
      questioned += t.amt_c;
      t.flags.forEach(function (f) { byFlag[f] = (byFlag[f] || 0) + 1; });
    });
    accepted.forEach(function (t) {
      var c = cards[t.card] = cards[t.card] || { flagged: 0, questioned_c: 0 };
      if (t.flags.length) { c.flagged++; c.questioned_c += t.amt_c; }
    });
    return { accepted: accepted.length, refused: refused.length, refusals: refused,
             questioned_c: questioned, flagged_rows: flagged.length, by_flag: byFlag,
             cards: cards,
             flagged_lines: flagged.map(function (t) { return [t.line, t.flags.slice().sort()]; })
               .sort(function (a, b) { return a[0] - b[0]; }) };
  }
  var api = { audit: audit };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.FuelAuditV2 = api;
})(typeof self !== "undefined" ? self : this);
