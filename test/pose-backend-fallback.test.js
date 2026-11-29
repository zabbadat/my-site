// Pose backend fallback (Nov 29): WebGL first (unchanged), then WebAssembly, then CPU; if none start, or the model can't load,
// the camera start fails with a reason the user can act on instead of "Camera or pose blocked.". Run: node test/pose-backend-fallback.test.js
const fs = require("fs"), path = require("path"), vm = require("vm");
const html = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");
const R = []; const check = (n, ok) => { console.log(`${ok ? "PASS" : "FAIL"}  ${n}`); R.push(!!ok); };
const between = (a, b) => { const i = html.indexOf(a); if (i < 0) throw new Error("missing " + a); const j = html.indexOf(b, i + a.length); return html.slice(i, j + b.length); };
const fnSrc = (name) => between("function " + name + "(", "\n}");
const SRC = [between("const TFJS_WASM_DIR = ", ";\n"), between("const TFJS_CPU_SRC = ", ";\n"), between("const POSE_FAIL = {", "\n};"), "let poseFail = \"\";",
  fnSrc("poseFailText"), fnSrc("poseErr"), "async " + fnSrc("pickPoseBackend"), "async " + fnSrc("loadPoseModel"), "let poseDetector = null; const MOVENET_URL = \"/models/movenet-lightning-4/model.json\";"].join("\n");
function env(ok, opts = {}) { // ok: which backends can initialize
  const log = [];
  const tf = { cur: null, factories: { webgl: 1 },
    async setBackend(n) { log.push("set:" + n); if (!this.factories[n]) return false; if (!ok[n]) return false; this.cur = n; return true; },
    getBackend() { return this.cur || "webgl"; }, async ready() { log.push("ready"); }, findBackendFactory(n) { return this.factories[n] || null; } };
  const ctx = { tf, log, console: { info() {} }, WebAssembly: opts.noWasm ? undefined : {}, window: { poseDetection: 1 },
    async loadScript(src) { log.push("load:" + src.split("/").pop()); if (opts.cdnDown) throw new Error("Failed to load " + src); if (/wasm/.test(src)) { tf.factories.wasm = 1; tf.wasm = { setWasmPaths(p) { log.push("paths:" + p); } }; } if (/cpu/.test(src)) tf.factories.cpu = 1; },
    async loadCamLibs() { if (opts.libsDown) throw new Error("Failed to load pose-detection"); },
    isNativeApp: () => false, loadTfLibs: async () => {},
    poseDetection: { movenet: { modelType: { SINGLEPOSE_LIGHTNING: "L" } }, SupportedModels: { MoveNet: "M" },
      async createDetector(m, o) { log.push("create:" + (o.modelUrl || "hub")); if (opts.modelDown) throw new Error("fetch failed"); return { estimatePoses: async () => [] }; } } };
  ctx.window.ZabPfp = null; vm.createContext(ctx); vm.runInContext(SRC + "\nthis.run = loadPoseModel; this.fail = poseFailText;", ctx); return ctx;
}
(async () => {
  let e = env({ webgl: 1 }); await e.run();
  check("WebGL works: WebGL only, no extra script, same ready() as before", e.log.join() === "set:webgl,ready,create:/models/movenet-lightning-4/model.json");
  e = env({ wasm: 1 }); await e.run();
  check("no WebGL: loads tfjs-backend-wasm 4.22.0, points it at its .wasm files, runs on wasm", e.log.includes("load:tf-backend-wasm.min.js") && e.log.includes("paths:https://cdn.jsdelivr.net/npm/@tensorflow/tfjs-backend-wasm@4.22.0/dist/") && e.tf.cur === "wasm" && e.fail() === "");
  e = env({ cpu: 1 }, { noWasm: true }); await e.run();
  check("no WebGL, no WebAssembly: CPU backend (wasm script never fetched)", e.tf.cur === "cpu" && !e.log.includes("load:tf-backend-wasm.min.js") && e.log.includes("load:tf-backend-cpu.min.js"));
  e = env({ cpu: 1 }); await e.run();
  check("wasm present but fails to start: CPU backend", e.tf.cur === "cpu");
  e = env({}); let err = null; try { await e.run(); } catch (x) { err = x; }
  check("no backend at all: rejects with zabPose 'backend' and a readable reason", err && err.zabPose === "backend" && /can't run in this browser/.test(err.message) && e.fail() === err.message);
  check("no backend: never creates a detector", !e.log.some((l) => /^create:/.test(l)));
  e = env({ webgl: 1 }, { modelDown: true }); err = null; try { await e.run(); } catch (x) { err = x; }
  check("model unreachable (self-hosted and hub): zabPose 'load', connection reason", err && err.zabPose === "load" && /Couldn't load the pose tracker/.test(err.message) && e.log.filter((l) => /^create:/.test(l)).length === 2);
  e = env({ webgl: 1 }, { libsDown: true }); err = null; try { await e.run(); } catch (x) { err = x; }
  check("pose libraries blocked (jsDelivr down): zabPose 'load'", err && err.zabPose === "load");
  e = env({ webgl: 1 }); e.window.ZabPfp = null; await e.run(); vm.runInContext("poseFail = 'old'", e); await vm.runInContext("poseDetector = null; run()", e);
  check("a later successful load clears the old reason", e.fail() === "");
  // copy wiring
  check("camErrorText passes a pose-engine reason straight through", /if \(e && e\.zabPose && e\.message\) return String\(e\.message\);/.test(fnSrc("camErrorText")));
  check("browser push / plank starts show the reason, else the old copy", (html.match(/\(typeof poseFailText === "function" && poseFailText\(\)\) \|\| "Camera or pose blocked\."/g) || []).length === 4);
  check("WebGL path still loads only tfjs-core/converter/webgl up front", /tfjs-backend-webgl@4\.22\.0/.test(between("const CAM_SCRIPTS = [", "];")) && !/wasm|backend-cpu/.test(between("const CAM_SCRIPTS = [", "];")));
  const n = R.filter(Boolean).length; console.log(`\n${n}/${R.length} passed`); if (n !== R.length) process.exit(1);
})();
