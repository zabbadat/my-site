const fs=require('fs'),path=require('path'),assert=require('assert');
const html=fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8');
assert(/<section id="steps">/.test(html),'Step Equity homepage section is restored as a standalone section');
assert(/id="dailyWalkBtn"/.test(html) && /id="userDash"/.test(html) && /id="stepAllBoardTitle"/.test(html),'walk controls, dashboard, and scoreboards are in the section');
assert(!/<section id="play-and-earn">/.test(html) && !/<section id="zab"/.test(html) && !/<section id="washerbattle"/.test(html),'the rest of Activate & Earn stays gone');
assert(html.indexOf('<section id="plank">') < html.indexOf('<section id="steps">') && html.indexOf('<section id="steps">') < html.indexOf('<section id="battles-hub">'),'Step Equity sits after Plank House and before Battles');
assert(/id="playEarn10k"/.test(html) && /id="miniDash"/.test(html),'10K strip and mini dashboard remain after the nav');
assert(/function paintPlayEarn10k/.test(html) && /DS\.bindForegroundEvents\(window, daily, dailyFg\.run\)/.test(html),'daily step logic and 10K paint remain');
console.log('PASS step-equity layout (standalone Step Equity restored, Activate & Earn stays gone)');
