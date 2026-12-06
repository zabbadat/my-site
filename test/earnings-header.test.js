// Recent earnings row shape lives in zab-balance.js. The homepage table was removed with Activate & Earn.
const fs = require("fs"), path = require("path");
const html = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");
const ZB = require("../zab-balance.js");
const R = []; const check = (n, ok) => { console.log(`${ok ? "PASS" : "FAIL"}  ${n}`); R.push(!!ok); };
check("homepage Recent earnings table is gone with the ZAB tab", html.indexOf("<h3>Recent earnings</h3>") < 0 && !/id="ztTxBody"/.test(html));
const row = ZB.txRowsHtml([{ source: "pushups", qty: 10, amount: 1 }], (x) => x);
check("row has 4 cells: source, +amount ZAB, activity text, when", (row.match(/<td>/g) || []).length === 4 && /<td>Push-ups<\/td><td>\+1/.test(row) && /<td>10 push-ups<\/td>/.test(row));
const ok = R.every(Boolean); console.log(ok ? "ALL PASS" : "SOME FAILED"); process.exit(ok ? 0 : 1);
