#!/usr/bin/env python3
"""EP36 referee — independent Python implementation of the Fuel Card Auditor law.
Reads vehicles.csv + fuel.csv, prints the full result as JSON (all money in cents).
Usage: checker.py vehicles.csv fuel.csv [window_hours overfill_tol outlier_pct]
Law (same clauses the page's engine implements — rebuilt separately to referee it):
  - 11 exact columns; positive 2dp decimals; real calendar dates; known vehicles;
    anything else is refused by name and never totaled.
  - now = latest accepted date (no machine clock).
  - F1 OVERFILL  gallons > tank * (1+tol%)
  - F2 RAPID     same card, consecutive accepted fills <= window hours apart,
                 combined gallons > first fill's vehicle tank -> both rows
  - F3 GRADE     diesel vehicle must buy Diesel; regular vehicle must buy Unleaded
  - F4 OFFDAY    Sat/Sun fill on a WeekendOK=no vehicle
  - F5 OUTLIER   unit price > (1+pct%) * median of same-product accepted prices
                 in the same ISO week and its two neighbors (pool >= 3, else
                 file-wide same-product pool)
  - questioned dollars = sum of amounts of rows with >= 1 flag (counted once)
  - banner: refused rows > 10% of data rows -> UNTRUSTED (no totals published)
"""
import sys, csv, json, re, datetime as dt

D2 = re.compile(r"^\d+(\.\d{1,2})?$")
TIME_RE = re.compile(r"^([01]\d|2[0-3]):[0-5]\d$")
DATE_RE = re.compile(r"^\d{4}-\d{2}-\d{2}$")
PRODUCTS = {"Unleaded", "Midgrade", "Premium", "Diesel"}

def cents(s):  # "3.61" -> 361 ; validated by D2 first
    if "." in s:
        a, b = s.split(".")
        return int(a) * 100 + int(b.ljust(2, "0"))
    return int(s) * 100

def iso_week_key(d):
    y, w, _ = d.isocalendar()
    return f"{y}-W{w:02d}"

def run(vehicles_path, fuel_path, window_hours=8, overfill_tol=0, outlier_pct=25):
    vehicles = {}
    with open(vehicles_path, newline="") as f:
        r = csv.reader(f)
        next(r)
        for row in r:
            vid, name, fuel, tank, wk = row
            vehicles[vid] = {"fuel": fuel, "tank_h": int(round(float(tank) * 100)),
                             "weekend_ok": wk == "yes"}

    raw = list(csv.reader(open(fuel_path, newline="")))
    header, data = raw[0], raw[1:]
    accepted, refused = [], []
    for idx, row in enumerate(data, start=2):   # 1-based file line numbers (header = line 1)
        why = None
        if len(row) != 11:
            why = "wrong column count"
        else:
            date_s, time_s, card, driver, vid, merch, city, prod, gal_s, price_s, amt_s = row
            if not DATE_RE.match(date_s): why = "bad date"
            else:
                try: d = dt.date(*map(int, date_s.split("-")))
                except ValueError: why = "impossible date"
            if why is None and not TIME_RE.match(time_s): why = "bad time"
            if why is None and prod not in PRODUCTS: why = "unknown product"
            if why is None and not D2.match(gal_s): why = "gallons not a positive number"
            if why is None and not D2.match(price_s): why = "price not a positive number"
            if why is None and not D2.match(amt_s): why = "amount not a positive number"
            if why is None and vid not in vehicles: why = f"unknown vehicle {vid}"
            if why is None and cents(gal_s) == 0: why = "zero gallons"
        if why:
            refused.append({"line": idx, "why": why})
            continue
        accepted.append({
            "line": idx, "date": date_s, "time": time_s, "card": card, "driver": driver,
            "vehicle": vid, "merchant": merch, "city": city, "product": prod,
            "gal_h": cents(gal_s), "price_c": cents(price_s), "amt_c": cents(amt_s),
            "ts": (dt.date(*map(int, date_s.split("-"))) - dt.date(2000, 1, 1)).days * 86400
                  + int(time_s[:2]) * 3600 + int(time_s[3:]) * 60,
            "dow": dt.date(*map(int, date_s.split("-"))).weekday(),
            "week": iso_week_key(dt.date(*map(int, date_s.split("-")))),
            "flags": [],
        })

    total_rows = len(data)
    untrusted = total_rows > 0 and refused and len(refused) * 100 > total_rows * 10

    # F1 overfill
    for t in accepted:
        tank_h = vehicles[t["vehicle"]]["tank_h"]
        if t["gal_h"] * 100 > tank_h * (100 + overfill_tol):
            t["flags"].append("OVERFILL")

    # F2 rapid: per card, consecutive accepted fills (file order breaks ties)
    by_card = {}
    for i, t in enumerate(accepted):
        by_card.setdefault(t["card"], []).append((t["ts"], i, t))
    for card, lst in by_card.items():
        lst.sort(key=lambda x: (x[0], x[1]))
        for (ts1, _, a), (ts2, _, b) in zip(lst, lst[1:]):
            if ts2 - ts1 <= window_hours * 3600:
                tank_h = vehicles[a["vehicle"]]["tank_h"]
                if a["gal_h"] + b["gal_h"] > tank_h:
                    for t in (a, b):
                        if "RAPID" not in t["flags"]: t["flags"].append("RAPID")

    # F3 grade
    for t in accepted:
        vf = vehicles[t["vehicle"]]["fuel"]
        ok = (t["product"] == "Diesel") if vf == "diesel" else (t["product"] == "Unleaded")
        if not ok: t["flags"].append("GRADE")

    # F4 off-day
    for t in accepted:
        if t["dow"] >= 5 and not vehicles[t["vehicle"]]["weekend_ok"]:
            t["flags"].append("OFFDAY")

    # F5 outlier: same product, same ISO week +/- one week (>=3) else file-wide pool
    week_pool, prod_pool = {}, {}
    for t in accepted:
        week_pool.setdefault((t["week"], t["product"]), []).append(t["price_c"])
        prod_pool.setdefault(t["product"], []).append(t["price_c"])
    def m2(pool):
        s = sorted(pool); n = len(s)
        return s[n // 2] * 2 if n % 2 else s[n // 2 - 1] + s[n // 2]
    for t in accepted:
        d = dt.date(*map(int, t["date"].split("-")))
        pool = []
        for off in (-7, 0, 7):
            pool += week_pool.get((iso_week_key(d + dt.timedelta(days=off)), t["product"]), [])
        if len(pool) < 3: pool = prod_pool[t["product"]]
        if t["price_c"] * 2 * 100 > m2(pool) * (100 + outlier_pct):
            t["flags"].append("OUTLIER")

    flagged = [t for t in accepted if t["flags"]]
    questioned_c = sum(t["amt_c"] for t in flagged)
    spend_c = sum(t["amt_c"] for t in accepted)
    by_flag = {}
    for t in flagged:
        for f in t["flags"]: by_flag[f] = by_flag.get(f, 0) + 1
    cards = {}
    for t in accepted:
        c = cards.setdefault(t["card"], {"fills": 0, "spend_c": 0, "flagged": 0, "questioned_c": 0})
        c["fills"] += 1; c["spend_c"] += t["amt_c"]
        if t["flags"]: c["flagged"] += 1; c["questioned_c"] += t["amt_c"]
    months = {}
    for t in flagged:
        months[t["date"][:7]] = months.get(t["date"][:7], 0) + t["amt_c"]

    return {
        "settings": {"window_hours": window_hours, "overfill_tol": overfill_tol,
                     "outlier_pct": outlier_pct},
        "total_rows": total_rows, "accepted": len(accepted), "refused": len(refused),
        "refusals": refused, "untrusted": untrusted,
        "now": max((t["date"] for t in accepted), default=None),
        "first": min((t["date"] for t in accepted), default=None),
        "spend_c": spend_c, "questioned_c": questioned_c,
        "flagged_rows": len(flagged), "by_flag": by_flag,
        "cards": {k: cards[k] for k in sorted(cards)},
        "months": {k: months[k] for k in sorted(months)},
        "flagged_lines": sorted([t["line"], sorted(t["flags"])] for t in flagged),
    }

if __name__ == "__main__":
    v, f = sys.argv[1], sys.argv[2]
    args = [int(x) for x in sys.argv[3:6]] if len(sys.argv) > 3 else []
    print(json.dumps(run(v, f, *args), indent=1))
