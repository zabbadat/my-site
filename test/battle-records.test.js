// On-screen record lines: Gyatt Limbo Squat Battles, Plank Battles, Push Press TUT Set.
const fs = require("fs"), path = require("path");
const read = (f) => fs.readFileSync(path.join(__dirname, "..", f), "utf8");
const html = read("index.html");
const L = require("../limbo-battle.js"), PB = require("../plank-battle.js"), PR = require("../zab-pr.js");
const R = []; const check = (n, ok, why) => { console.log(`${ok ? "PASS" : "FAIL"}  ${n}${ok || why == null ? "" : " :: " + why}`); R.push(!!ok); };
const slice = (id) => { const i = html.search(new RegExp('<section id="' + id + '"[^>]*>')); return html.slice(i, html.indexOf("</section>", i) + 10); };
const limbo = slice("limbobattles"), battles = slice("battles"), push = slice("push");

check("limbo placeholder is the exact visible text", /id="glbRecordVal">No record yet — be the first\.</.test(limbo) && /id="glbRecordLabel">Record to beat</.test(limbo) && /id="glbRecordNew">New record!</.test(limbo));
check("plank placeholder is the exact visible text", /id="battleRecordVal">No record yet — be the first\.</.test(battles) && /id="battleRecordLabel">Record to beat</.test(battles) && /id="battleRecordNew">New record!</.test(battles));
check("push TUT placeholder is the exact visible text in #push", /id="pushTutRecordLine"[^>]*>No record yet — be the first\.</.test(push) && /id="modeLongBtn"/.test(push));
check("limbo format / pick", L.recordText(L.bestHold([{ status: "done", players: { u: { holdMs: 61500, name: "Kit" } } }])) === "1:01.5 Kit");
check("plank format / pick requires verified done hold", PB.recordText(PB.bestHold([{ status: "done", players: { u: { name: "Kit", result: { holdMs: 61500, verified: true } } } }])) === "1:01.5 Kit"
  && PB.bestHold([{ status: "done", players: { u: { name: "Kit", result: { holdMs: 61500, verified: false } } } }]) == null);
check("TUT your-record format is m:ss", PR.yourRecordLine(0) === "No record yet — be the first." && PR.yourRecordLine(60000) === "Your record: 1:00" && PR.fmtClock(75000) === "1:15");
check("page loaders query limboBattles and battles with status==done only (no orderBy index)",
  /fetchDoneRooms\("limboBattles", 200\)/.test(html) && /fetchDoneRooms\("battles", 200\)/.test(html)
  && /function fetchDoneRooms/.test(html) && /where\("status", "==", "done"\), limit\(limitN \|\| 200\)/.test(html)
  && !/orderBy\("bestHoldMs"\)/.test(html));
check("cards dim while live and show New record after a beaten hold", /classList\.toggle\("is-dim", !!live\)/.test(html) && /classList\.toggle\("is-new", !!isNew && !live\)/.test(html)
  && /pushTutJustBeat/.test(html) && /el\.textContent = RECORD_NEW/.test(html));

const bad = R.filter((x) => !x).length; console.log(`\n${R.length - bad}/${R.length} passed`); process.exit(bad ? 1 : 0);
