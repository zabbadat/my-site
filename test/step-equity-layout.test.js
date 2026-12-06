const fs=require('fs'),path=require('path'),assert=require('assert');
const html=fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8');
assert(!/<section id="steps"/.test(html),'Step Equity homepage section is gone');
assert(!/id="dailyWalkBtn"/.test(html) && !/id="userDash"/.test(html) && !/id="stepAllBoardTitle"/.test(html),'walk controls, dashboard, and scoreboards left with the section');
assert(/id="playEarn10k"/.test(html) && /id="miniDash"/.test(html),'10K strip and mini dashboard remain after the nav');
assert(/function paintPlayEarn10k/.test(html) && /DS\.bindForegroundEvents\(window, daily, dailyFg\.run\)/.test(html),'daily step logic and 10K paint remain');
console.log('PASS step-equity layout (Activate & Earn / Steps removed)');
