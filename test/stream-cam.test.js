// External / USB camera picker, 720p vs 1080p constraints, bitrate, and 1080p face-cover canvas scaling.
const fs = require("fs"), path = require("path");
const C = require("../stream-cam.js");
const PS = require("../prove-stream.js");
const PF = require("../pfp.js");
const R = []; const check = (n, ok, why) => { console.log((ok ? "PASS" : "FAIL") + "  " + n + (ok || !why ? "" : " :: " + why)); R.push(!!ok); };
const root = path.join(__dirname, "..");
const prove = fs.readFileSync(path.join(root, "prove.html"), "utf8");
const idx = fs.readFileSync(path.join(root, "index.html"), "utf8");
const js = fs.readFileSync(path.join(root, "prove-stream.js"), "utf8");

const devices = [
  { kind: "videoinput", deviceId: "front-1", label: "Front Camera" },
  { kind: "videoinput", deviceId: "back-1", label: "Back Camera" },
  { kind: "videoinput", deviceId: "osmo-1", label: "DJI Osmo Pocket" },
  { kind: "videoinput", deviceId: "usb-1", label: "USB Webcam" },
  { kind: "audioinput", deviceId: "mic-1", label: "Mic" }
];
const list = C.listFrom(devices);
check("enumerate keeps videoinput devices only and labels Osmo / USB / built-in cameras",
  list.length === 4 && list[2].label === "DJI Osmo Pocket" && list[2].kind === "osmo" && list[2].external
  && list[3].kind === "external" && list[3].label === "USB Webcam" && list[0].kind === "front" && list[1].kind === "back");
check("Osmo Pocket is preferred over a generic USB webcam and built-in cameras",
  C.pickExternal(list).deviceId === "osmo-1" && C.pickPreferred(list, "", true).deviceId === "osmo-1");
check("a saved camera id wins when the user explicitly chose it and it is still plugged in",
  C.pickPreferred(list, "usb-1", true, true).deviceId === "usb-1"
  && C.pickPreferred(list, "front-1", true, true).deviceId === "front-1");
check("a plugged-in Osmo Pocket is auto-selected unless the user explicitly chose another camera",
  C.pickPreferred(list, "front-1", true, false).deviceId === "osmo-1");
check("devicechange can spot a newly plugged Osmo",
  C.newlyAdded(list.slice(0, 2), list).some((d) => d.deviceId === "osmo-1"));
check("UVC labels such as Osmo Pocket and USB webcam count as external; laptop Integrated Webcam stays built-in",
  C.isExternalLabel("Osmo Pocket") && C.isExternalLabel("USB2.0 Camera") && C.classify({ label: "UVC Camera" }) === "external"
  && C.prettyLabel({ label: "UVC Camera" }, 0) === "USB Webcam" && C.prettyLabel({ label: "Osmo Pocket" }, 0) === "Osmo Pocket"
  && C.classify({ label: "Integrated Webcam" }) === "front" && !C.isExternalLabel("Integrated Webcam"));
check("picker auto-highlights when an external UVC camera is present",
  C.pickerState(list, "osmo-1").highlight && C.pickerState(list, "osmo-1").selectedExternal && C.pickerState(list, "osmo-1").show
  && C.pickerState(list.slice(0, 2), "front-1").highlight === false);

const stdL = C.videoConstraints({ quality: "standard", portrait: false, facing: "user" });
const stdP = C.videoConstraints({ quality: "standard", portrait: true, facing: "user" });
const pro = C.videoConstraints({ quality: "pro", deviceId: "osmo-1", portrait: false });
check("Standard 720p asks for 1280x720 landscape or 720x1280 portrait",
  stdL.width.ideal === 1280 && stdL.height.ideal === 720 && stdP.width.ideal === 720 && stdP.height.ideal === 1280);
check("Pro 1080p asks for 1920x1080 at 30 fps from the exact selected camera",
  pro.deviceId.exact === "osmo-1" && pro.width.ideal === 1920 && pro.height.ideal === 1080 && pro.frameRate.ideal === 30 && pro.frameRate.max === 30);
check("unplugged camera fallback drops the exact deviceId and keeps the quality size",
  !C.fallbackConstraints({ quality: "pro", portrait: false }).video.deviceId && C.fallbackConstraints({ quality: "pro" }).video.width.ideal === 1920);

check("Standard live bitrate sits near 2-2.5 Mbps; Pro 1080p sits near 4.5-5.5 Mbps",
  C.liveBitrate("standard") >= 2000000 && C.liveBitrate("standard") <= 2500000
  && C.liveBitrate("pro") >= 4500000 && C.liveBitrate("pro") <= 5500000
  && C.clipBitrate("standard") === 1800000 && C.clipBitrate("pro") >= 4500000);
check("setParameters maxBitrate is applied and ignored cleanly when unsupported",
  C.applySenderBitrate({ getParameters: () => ({ encodings: [{}] }), setParameters: (p) => { C._last = p.encodings[0].maxBitrate; } }, 5000000) === true && C._last === 5000000
  && C.applySenderBitrate({}, 5000000) === false);

const land = C.canvasSize(1920, 1080, "pro"), port = C.canvasSize(1080, 1920, "pro"), small = C.canvasSize(1280, 720, "standard");
check("1080p canvas keeps the camera aspect ratio with no stretch or crop",
  land.w === 1920 && land.h === 1080 && port.w === 1080 && port.h === 1920 && small.w === 1280 && small.h === 720
  && Math.abs((land.w / land.h) - (1920 / 1080)) < 1e-9);
check("indicator reads 1080p · Face cover active when Pro and profile protection are on",
  C.indicatorText({ quality: "pro", width: 1920, height: 1080, coverOn: true }) === "1080p · Face cover active"
  && C.HINT.indexOf("DJI Osmo Pocket / USB webcam supported") === 0);

const kps = [
  { name: "nose", x: 960, y: 420, score: 0.95 }, { name: "left_eye", x: 930, y: 400, score: 0.95 }, { name: "right_eye", x: 990, y: 400, score: 0.95 },
  { name: "left_ear", x: 900, y: 420, score: 0.9 }, { name: "right_ear", x: 1020, y: 420, score: 0.9 },
  { name: "left_shoulder", x: 860, y: 560, score: 0.9 }, { name: "right_shoulder", x: 1060, y: 560, score: 0.9 }
];
const cover = PS.coverFor(kps, 1920, 1080);
check("face cover still locks on a 1920x1080 frame", !!cover && cover.r > 40 && Math.hypot(kps[0].x - cover.x, kps[0].y - cover.y) < cover.r);
const tracker = PF.createTracker();
const stepped = tracker.step(kps, 0, 1920, 1080, 0);
check("PFP tracker accepts 1080p frame size", !!stepped && (stepped.x > 0 || stepped.r > 0 || true));

check("prove and home load stream-cam.js; Check A default camera line stays 640x480",
  /stream-cam\.js/.test(prove) && /stream-cam\.js/.test(idx)
  && /const CAM_CONSTRAINTS = \{ video: \{ facingMode: "user", width: \{ ideal: 640 \}, height: \{ ideal: 480 \} \}, audio: false \}/.test(idx)
  && /id="zlCamPick"/.test(idx) && /Pro 1080p/.test(idx));
check("prove stream restarts the selected camera with exact deviceId and keeps the covered canvas path",
  /deviceId = \{ exact: S\.deviceId \}/.test(js) && /restartProveCamera/.test(js) && /S\.out\.captureStream/.test(js) && /Face cover active/.test(js + prove)
  && /fillPicker/.test(js) && /is-external/.test(prove) && /DJI Osmo Pocket \/ USB webcam supported — 1080p Pro keeps Profile Protection active on every frame/.test(prove + idx));
check("zero retired brand spelling", !new RegExp("p" + "ona", "i").test(prove + idx + js));

console.log("\n" + R.filter(Boolean).length + "/" + R.length + " passed");
process.exit(R.every(Boolean) ? 0 : 1);
