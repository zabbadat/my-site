const G = require("../get-set.js"), fs = require("fs"), path = require("path");
let pass = 0, fail = 0;
function check(n, ok) { console.log((ok ? "PASS " : "FAIL ") + n); ok ? pass++ : fail++; }
const html = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");
check("one site-wide voice: relaxed rate 0.85-0.9, default pitch, no chosen voice; plank uses the same", G.VOICE.rate >= 0.85 && G.VOICE.rate <= 0.9 && !("pitch" in G.VOICE) && !("voice" in G.VOICE) && G.PLANK_VOICE === G.VOICE);
check("plank countdown is 1.2 s per step, ending on Hold at 3.6 s", JSON.stringify(G.PLANK_STEPS.map((s) => s[0])) === "[0,1200,2400,3600]" && G.PLANK_STEPS[3][2] === "hold");
check("plank counts: One, two, three, hold; digits 1 2 3 then hold on screen", G.PLANK_STEPS.map((s) => s[1]).join(" ") === "One two three hold" && G.PLANK_STEPS.map((s) => s[2]).join(" ") === "1 2 3 hold");
global.window = { speechSynthesis: { speaking: true, pending: false, cancelled: 0, spoken: [], cancel() { this.cancelled++; }, speak(u) { this.spoken.push(u); if (u.onend) setTimeout(() => u.onend(), 0); } }, SpeechSynthesisUtterance: function (t) { this.text = t; } };
check("plank (Dec 2): no spoken count in the page; the plank start speaks through the queued plank voice", !/PLANK_STEPS/.test(html.slice(html.indexOf("let plankCueSeq = 0"), html.indexOf("function plankOutlineSet"))) && /function speakPlankStart\(\) \{\s*const GS = window\.ZabbadatGetSet; if \(!\(GS && GS\.plankSpeak\)\) return;/.test(html));
check("plank coaching lines are spoken with the plank voice, queued", /kind === "plank" && G && G\.PLANK_VOICE \? \{ queue: true \}/.test(html));
check("push-up / TUT go-cue timings", JSON.stringify(G.STEPS.map((s) => s[0])) === "[0,4000,5200,6400,7600]");
window.speechSynthesis.spoken = []; G.interruptSpeak("5"); G.makeGoCountdown({ schedule: () => {} }).run(() => {});
check("push-up / TUT / battle cues use the same voice rate", window.speechSynthesis.spoken.length >= 1 && window.speechSynthesis.spoken.every((x) => x.rate === G.VOICE.rate && x.pitch === undefined));
check("plank (Dec 2): no lead-in timer before a count; the clock starts on detected proper form", !/plankLeadUntil|PLANK_LEAD_MS/.test(html));
check("no speech code outside get-set.js picks a voice", !/\.voice\s*=/.test(html + fs.readFileSync(path.join(__dirname, "..", "get-set.js"), "utf8")));
(async () => {
  const ss = window.speechSynthesis, before = ss.spoken.length, cancels = ss.cancelled;
  await G.enqueueSpeak("Go");
  const u = ss.spoken.find((x, i) => i >= before && x.text === "Go") || ss.spoken[before];
  check("plankSpeak / enqueueSpeak never cancels, uses the shared rate 0.88", ss.cancelled === cancels && u && u.text === "Go" && u.rate === 0.88 && u.pitch === undefined && u.voice === undefined);
  console.log(`\n${pass} passed, ${fail} failed`); if (fail) process.exit(1);
})().catch((e) => { console.log("FAIL  " + e); process.exit(1); });
