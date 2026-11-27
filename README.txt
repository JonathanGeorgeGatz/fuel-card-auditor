THE FUEL CARD AUDITOR — free giveaway from "Build It With AI" (EP36)

WHAT IT IS
A single-file web page that audits a fuel card export against your vehicle
list and prices the fills worth asking about: overfills bigger than the tank,
double fills on one card minutes apart, wrong-grade purchases, weekend fills
on weekday vehicles, and prices far off the week's own median. Everything
runs in your browser; nothing is uploaded anywhere.

FILES
  index.html        the Fuel Card Auditor (open in any browser; drop in your two
                    CSVs or press "Try the sample business")
  sample/fuel.csv       fourteen months of a FICTIONAL plumbing fleet
  sample/vehicles.csv   its eight vehicles
  v1_engine.js      draft one, bugs preserved exactly as the first prompt made it
  v2_engine.js      draft two, its four quiet policies preserved
  checker.py        the independent Python referee (run: python3 checker.py
                    vehicles.csv fuel.csv [window tol pct])
  PROMPTS.txt       the three prompts, unabridged
  prompts.html      the same prompts, readable in a browser

YOUR OWN DATA
Export transactions from your fuel card portal as CSV with these columns:
  Date,Time,Card,Driver,Vehicle,Merchant,City,Product,Gallons,PricePerGal,Amount
and a vehicle list:
  Vehicle,Name,Fuel,TankGal,WeekendOK
Dates are YYYY-MM-DD, times HH:MM, Fuel is "regular" or "diesel",
WeekendOK is "yes" or "no". Rows that don't parse are refused by name and
never totaled — the page will tell you which lines and why.

A FLAG IS A QUESTION, NOT A VERDICT
Pumps mis-post gallons, crews fill cans for small equipment, attendants key
the wrong grade. The page finds the fills worth a conversation. Have the
conversation before you believe the page.

This tool is not accounting, tax or legal advice, and the sample company
(Bellhaven Plumbing & Heating) is invented.
