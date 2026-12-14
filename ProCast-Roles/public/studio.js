const $ = (id) => document.getElementById(id),
  pad = (n) => String(n).padStart(2, "0"),
  icon = (id, size = 17) =>
    '<svg width="' +
    size +
    '" height="' +
    size +
    '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' +
    icons[id] +
    "</svg>",
  esc = (t) =>
    String(t)
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll('"', "&quot;");
const modal = document.querySelector("dialog"),
  offline = location.protocol === "file:",
  engine = location.hash === "#engine",
  art = new Image(),
  frames = {},
  faces = {},
  jpegJobs = {},
  decoders = {},
  names = {},
  last = {},
  decoded = {},
  rates = {},
  start = Date.now(),
  music = new Audio(),
  ad = document.createElement("video");
let fieldSession = false,
  encoderLane = "auto",
  liveSession = false,
  youtubeTest = false,
  rehearsal = false,
  rotation,
  micProcessor,
  micTime = 0;
let masterGate,
  finishing = false,
  reconnectTimer,
  retries = 0,
  connectedOnce = false,
  remoteMode = false;
const confirmedAt = {};
const sourceTurns = {};
function sourceTurnKey(n, bitmap = frames[n]?.bitmap) {
  return JSON.stringify([names[n] || String(n), bitmap && bitmap.width > bitmap.height ? "landscape" : "portrait"]);
}
function sourceTurn(n, bitmap = frames[n]?.bitmap) {
  return sourceTurns[sourceTurnKey(n, bitmap)] || 0;
}
function rotateSource(n) {
  if (!frames[n]?.bitmap) return toast("Wait for a video frame");
  sourceTurns[sourceTurnKey(n)] = (sourceTurn(n) + 1) % 4;
  // Same-origin encoder windows receive the same correction.
  try { localStorage.setItem("procast-source-turns", JSON.stringify(sourceTurns)); } catch {}
  sourceList();
}
function loadSourceTurns() {
  try {
    const saved = JSON.parse(localStorage.getItem("procast-source-turns") || "{}");
    for (const [n, turn] of Object.entries(saved))
      if (n.startsWith("[") && Number.isInteger(turn) && turn >= 0 && turn < 4) sourceTurns[n] = turn;
  } catch {}
}
loadSourceTurns();
window.addEventListener("storage", e => { if (e.key === "procast-source-turns") loadSourceTurns(); });
const continuity = new ProgramContinuity();
const cadence = new DrawCadence();
function emergencyCover() {
  if (role !== "switcher" || engine) return;
  act("slate", true);
  if (modal.open && !uploading && !pendingSave) modal.close();
}
function finishOutput() {
  if (
    !finishing &&
    confirm(
      "Finish after the queued delay? New frames will stop entering the output.",
    )
  ) {
    act("finish");
    modal.close();
  }
}
function stopButtons() {
  return `<button class="primary" onclick="finishOutput()" ${finishing ? "disabled" : ""}>${finishing ? "Finishing…" : "Finish after delay"}</button>
  <button class="danger" onclick="act('stream',false,0);modal.close()">Stop now · discard queue</button>
  <small>Finish sends the remaining delayed frames. Stop now discards them. Previously sent frames cannot be recalled.</small>`;
}
let s = initial(),
  page = 0,
  ws,
  role = "switcher",
  secret = "",
  real = false,
  oldFrame,
  transition = 0,
  notice,
  health = "",
  running = false,
  ac,
  bus,
  gains,
  mic,
  analyser,
  gameMeter,
  pcmTime = 0,
  rec,
  clips = [],
  track = 0,
  delay = 0,
  localVideo = {},
  lastGrid = 0;
art.src = "scenes.png";
ad.playsInline = true;
const channels = ["Game audio", "Caster mic", "Background music"],
  effects = [
    "First blood",
    "Squad wipe",
    "Victory horn",
    "Suspense",
    "Impact",
    "Crowd cheer",
  ],
  layouts = ["Single", "Split screen", "Picture in picture"];
function toast(t) {
  let box = modal.open && $("error") ? $("error") : $("toast");
  box.textContent = t;
  clearTimeout(notice);
  notice = setTimeout(() => (box.textContent = ""), 4000);
}
function label(n) {
  if (!n) return "Choose a source";
  return names[n] || "Observer " + pad(n);
}
function act(...a) {
  try {
    if (!offline) {
      if (ws?.readyState !== 1) throw Error("Server disconnected");
      if (
        role === "stats" &&
        [
          "roster",
          "team",
          "player",
          "kill",
          "alive",
          "eliminate",
          "undo",
          "archive",
          "reset",
          "rules",
        ].includes(a[0])
      )
        a = ["score", crypto.randomUUID(), s.revision || 0, a];
      if (a[0] === "take") a[1] = s.preview;
      ws.send(JSON.stringify(a));
      return;
    }
    let next = change(structuredClone(s), a);
    accept(next, a);
    try {
      localStorage.procast = JSON.stringify(s);
    } catch {}
  } catch (e) {
    toast(e.message);
  }
}
function accept(next, a = []) {
  if (next.slate || s.slate) oldFrame = null;
  else if (role !== "stats" && next.program !== s.program && next.fx) {
    oldFrame = document.createElement("canvas");
    oldFrame.width = 1920;
    oldFrame.height = 1080;
    oldFrame.getContext("2d").drawImage($("program"), 0, 0);
    transition = performance.now();
  }
  let prev = s;
  s = next;
  if (masterGate) masterGate.gain.value = s.slate ? 0 : 1;
  if (role === "stats") {
    if (
      !a.length ||
      [
        "archive",
        "reset",
        "roster",
        "team",
        "player",
        "kill",
        "alive",
        "eliminate",
        "undo",
        "graphic",
        "rules",
        "show",
        "hide",
        "slate",
        "title",
        "take",
      ].includes(a[0])
    )
      standingsDesk();
    return;
  }
  if (
    s.program !== prev.program ||
    s.slate !== prev.slate ||
    (s.started !== prev.started && (s.format === 2 || prev.format === 2))
  )
    clearPCM();
  if (!engine && $("sourceList") && modal.open) sourceList();
  if (a[0] === "sfx" && !s.slate) sound(a[1]);
  if (s.playing !== prev.playing) {
    if (s.playing && music.src) {
      if (ac) gains[2].gain.value = 0;
      music.play().catch(() => toast("Enable audio first"));
    } else
      setTimeout(() => {
        if (!s.playing) music.pause();
      }, 700);
  }
  if (s.started !== prev.started) {
    mix();
    updateCreative();
  }
  if (a[0] === "preset" || a[0] === "roster" || a.length === 0) {
    loadLibrary();
    if (!engine) {
      if (a[0] === "preset") savedSlot(a[2]);
      if (a[0] !== "roster") selectSponsor(cue);
    }
  }
  if (!engine) liveStatus();
  if (a[0] === "vol" && $("range" + a[2])) updateRange(a[2]);
  else render();
}
function audio() {
  if (!ac) {
    ac = new AudioContext();
    bus = ac.createMediaStreamDestination();
    let out = ac.createDynamicsCompressor();
    masterGate = ac.createGain();
    masterGate.gain.value = s.slate ? 0 : 1;
    out.connect(masterGate);
    masterGate.connect(bus);
    if (!engine) masterGate.connect(ac.destination);
    gains = Array.from({ length: 5 }, () => {
      let g = ac.createGain();
      g.connect(out);
      return g;
    });
    analyser = ac.createAnalyser();
    gameMeter = ac.createAnalyser();
    gains[0].connect(gameMeter);
    gains[1].connect(analyser);
    ac.createMediaElementSource(music).connect(gains[2]);
    ac.createMediaElementSource(ad).connect(gains[4]);
    mix();
  }
  ac.resume();
}
document.addEventListener(
  "pointerdown",
  () => {
    if (window.AudioContext && role !== "stats") audio();
  },
  { once: true },
);
function loud(a) {
  let b = new Uint8Array(256);
  a.getByteTimeDomainData(b);
  return b.some((x) => Math.abs(x - 128) > 18);
}
function mix() {
  if (!ac) return;
  let commercial = s.sponsor && s.format === 2;
  gains[3].gain.value = commercial ? 0 : 1;
  gains[4].gain.value = commercial ? 1 : 0;
  s.vol.forEach((v, i) =>
    gains[i].gain.setTargetAtTime(
      s.mute[i] || commercial || (i === 0 && s.slate) || (i === 2 && !s.playing)
        ? 0
        : (v / 100) *
            (i === 2 && s.duck && (loud(analyser) || loud(gameMeter))
              ? 0.2
              : 1),
      ac.currentTime,
      i === 2 ? 0.18 : 0.015,
    ),
  );
}
setInterval(mix, 80);
function sound(n) {
  audio();
  let t = ac.currentTime;
  [
    ...[
      [440, 880],
      [200, 160, 90],
      [392, 494, 587, 784],
      [130, 138, 130, 138, 130],
      [70, 50],
      [600, 830, 960, 1230, 860],
    ][n],
  ].forEach((f, i) => {
    let o = ac.createOscillator(),
      g = ac.createGain(),
      at = t + i * 0.115;
    o.type = n === 2 ? "triangle" : "sine";
    o.frequency.value = f;
    g.gain.setValueAtTime(0.22, at);
    g.gain.exponentialRampToValueAtTime(0.001, at + 0.55);
    o.connect(g);
    g.connect(gains[3]);
    o.start(at);
    o.stop(at + 0.56);
  });
}
const scheduledPCM = new Set();
function clearPCM() {
  for (const node of scheduledPCM) node.stop();
  scheduledPCM.clear();
  pcmTime = 0;
}
function pcm(bytes) {
  if (!ac) return;
  let samples = new Int16Array(bytes),
    buf = ac.createBuffer(1, samples.length, 48000);
  buf.getChannelData(0).set(Float32Array.from(samples, (x) => x / 32768));
  let src = ac.createBufferSource();
  src.buffer = buf;
  src.connect(gains[0]);
  if (pcmTime > ac.currentTime + 0.2) clearPCM();
  if (pcmTime <= ac.currentTime) pcmTime = ac.currentTime + 0.055;
  scheduledPCM.add(src);
  src.onended = () => scheduledPCM.delete(src);
  src.start(pcmTime);
  pcmTime += buf.duration;
}
async function microphone() {
  if (youtubeTest) return toast("Microphone disabled for YouTube test");
  try {
    audio();
    if (mic) {
      micProcessor?.disconnect();
      micProcessor = null;
      mic.getTracks().forEach((t) => t.stop());
      mic = null;
    } else {
      mic = await navigator.mediaDevices.getUserMedia({
        audio: { noiseSuppression: true, echoCancellation: true },
      });
      let input = ac.createMediaStreamSource(mic);
      input.connect(gains[1]);
      if (!offline && role === "switcher") {
        micProcessor = ac.createScriptProcessor(2048, 1, 1);
        input.connect(micProcessor);
        micProcessor.connect(ac.destination);
        micProcessor.onaudioprocess = (e) => {
          if (
            !mic ||
            s.slate ||
            ws.readyState !== 1 ||
            ws.bufferedAmount > 250000
          )
            return;
          let a = e.inputBuffer.getChannelData(0),
            bytes = new Int16Array(a.length + 1);
          bytes[0] = ac.sampleRate / 10;
          for (let i = 0; i < a.length; i++)
            bytes[i + 1] = Math.max(-1, Math.min(1, a[i])) * 32767;
          ws.send(bytes.buffer);
        };
      }
    }
    openPanel("Audio");
  } catch {
    toast("Microphone permission required");
  }
}
function text(c, t, x, y, size = 32, color = "#fff") {
  c.fillStyle = color;
  c.font = "bold " + size + "px Arial";
  c.fillText(t, x, y);
}
function box(c, x, y, w, h, color = "#0d1017eb") {
  c.fillStyle = color;
  c.fillRect(x, y, w, h);
}
function scene(c, n, x, y, w, h) {
  let frame =
    localVideo[n]?.readyState >= 2
      ? localVideo[n]
      : Date.now() - last[n] < 1800
        ? frames[n]
        : null;
  if (frame) {
    if (frame.bitmap) paintCamera(c, frame, x, y, w, h, false);
    else c.drawImage(frame, x, y, w, h);
    const inset = faces[n];
    if (inset && Date.now() - inset.time < 1600) {
      const cw = w * 0.23,
        ch = h * 0.23,
        cx = x + w * 0.744,
        cy = y + h * 0.722;
      box(c, cx - 2, cy - 2, cw + 4, ch + 4, "#d9faab");
      paintCamera(c, inset, cx, cy, cw, ch, true);
    }
    return;
  }
  if (real || !art.naturalWidth) {
    box(c, x, y, w, h, "#131a24");
    text(c, "SUPERNOVA", x + w * 0.27, y + h * 0.48, w * 0.071, "#bbf66a");
    text(c, "WAITING FOR SIGNAL", x + w * 0.31, y + h * 0.59, w * 0.032);
    return;
  }
  let idx = [0, 1, 3, 2, 0, 2, 1, 3, 0, 2][(n - 1) % 10],
    a = art.width / 2,
    b = art.height / 2,
    z = n > 4 ? 0.76 : 1;
  c.save();
  c.translate(x, y);
  if (n > 4 && n % 3 !== 0) {
    c.translate(w, 0);
    c.scale(-1, 1);
  }
  c.drawImage(
    art,
    (idx % 2) * a + (1 - z) * a * 0.5,
    Math.floor(idx / 2) * b + (1 - z) * b * 0.56,
    a * z,
    b * z,
    0,
    0,
    w,
    h,
  );
  c.restore();
}
function programScene(c, n, ...rect) {
  if (blockedPhones.has(n)) {
    box(c, ...rect, "#141823");
    return;
  }
  scene(c, n, ...rect);
}
function compose(c, pg) {
  let n = pg ? s.program : s.preview;
  if (pg && blockedPhones.has(n) && !s.slate) {
    box(c, 0, 0, 1920, 1080, "#141823");
    text(c, "WAITING FOR REVIEW", 470, 540, 76);
    return false;
  }
  if (pg && real && continuity.held) {
    signalCover(c, performance.now());
    return false;
  }
  if (pg && s.slate) {
    box(c, 0, 0, 1920, 1080, "#141823");
    text(c, "SUPERNOVA", 520, 535, 136, "#bbf66a");
    text(c, s.title, 535, 630, 46);
    return;
  }
  if (pg && s.layout === 1) {
    box(c, 0, 0, 1920, 1080);
    scene(c, n, 0, 270, 960, 540);
    programScene(c, s.secondary, 960, 270, 960, 540);
  } else scene(c, n, 0, 0, 1920, 1080);
  if (pg && s.layout === 2) {
    box(c, 1364, 734, 500, 284, "white");
    programScene(c, s.secondary, 1368, 738, 492, 276);
  }
  if (!real && !localVideo[n]) {
    box(c, 50, 48, 330, 62);
    text(
      c,
      "ALIVE  " +
        s.teams.flatMap((t) => t.players).filter((p) => p.alive).length +
        "    |    TEAMS  " +
        s.teams.filter((t) => t.players.some((p) => p.alive)).length,
      72,
      89,
      28,
    );
    box(c, 60, 905, 355, 94);
    box(c, 60, 905, 9, 94, pg ? "#ff5566" : "#54eba4");
    text(
      c,
      s.teams[(n - 1) % 16].name.toUpperCase() + "  /  " + pad(n),
      89,
      957,
      34,
    );
    box(c, 89, 974, 286, 7, "#8fe894");
    for (let i = 0; i < 4; i++) {
      c.save();
      c.translate(960, 540);
      c.rotate((i * Math.PI) / 2);
      box(c, -2, 9, 4, 14, "#fff");
      c.restore();
    }
  }
  if (!pg) return;
  if (s.graphic === 1) {
    s.teams.forEach((t, i) => {
      let x = 1540,
        y = 138 + 51 * i;
      box(c, x, y, 370, 48);
      drawBadge(c, t, x + 10, y + 6, 36);
      text(c, t.name.slice(0, 11), x + 54, y + 32, 22);
      t.players.forEach((p, j) =>
        box(
          c,
          x + 230 + j * 29,
          y + 16,
          18,
          18,
          p.alive ? "#bbf66a" : "#515865",
        ),
      );
    });
  }
  if (s.graphic === 2 || s.graphic === 4) {
    box(c, 180, 60, 1560, 960);
    text(
      c,
      s.graphic === 4 ? "OVERALL STANDINGS" : "MATCH STANDINGS",
      255,
      165,
      62,
      "#bbf66a",
    );
    (s.graphic === 4 ? overall(s) : standings(s)).forEach((t, i) => {
      let x = 255 + 720 * Math.floor(i / 8),
        y = 270 + (i % 8) * 90;
      text(c, pad(i + 1), x, y, 32);
      drawBadge(c, t, x + 53, y - 35, 44);
      text(c, t.name.slice(0, 15), x + 110, y, 31);
      text(c, t.kills + " K     " + t.pts + " PTS", x + 435, y, 29, "#bbf66a");
    });
  }
  if (s.graphic === 3) {
    let p = s.teams.flatMap((t) => t.players).sort((a, b) => b.k - a.k)[0];
    box(c, 0, 0, 1920, 1080);
    text(c, "MATCH MVP", 175, 400, 68, "#bbf66a");
    text(c, p.k ? p.name : "No kills recorded", 175, 570, 110);
    text(c, p.k + " ELIMINATIONS", 180, 680, 42);
  }
  if (s.zone > Date.now()) {
    let left = Math.ceil((s.zone - Date.now()) / 1000);
    box(c, 780, 35, 360, 75);
    text(
      c,
      "ZONE   " + pad(Math.floor(left / 60)) + ":" + pad(left % 60),
      830,
      87,
      42,
    );
  }
  if (s.banner) {
    box(c, 0, s.sponsor && s.format === 1 ? 865 : 985, 1920, 95);
    text(c, s.banner, 145, s.sponsor && s.format === 1 ? 928 : 1048, 38);
  }
  let k = s.kills[0];
  if (k && k.delta > 0 && Date.now() - k.now < 5000) {
    box(c, 60, 144, k.victim ? 980 : 630, 66);
    text(
      c,
      k.name + (k.victim ? "  →  " + k.victim : "") + "   +1 KILL",
      80,
      189,
      29,
    );
  }
  return drawPlacement(c);
}
const measure = engine
  ? exposureMeter((stamp, ms, count) => {
      if (ws?.readyState === 1) act("exposure", stamp, ms, count);
    })
  : null;
function draw(t) {
  if (role === "stats") {
    requestAnimationFrame(draw);
    return;
  }
  if (real) {
    const previous = continuity.status;
    continuity.update(s, blockedPhones, performance.now());
    if (continuity.held || continuity.status === "covered") {
      oldFrame = null;
      if (scheduledPCM.size) clearPCM();
    }
    if (engine && ws?.readyState === 1 && previous !== continuity.status)
      act("picture", continuity.status);
  }
  for (let id of engine ? ["program"] : ["program", "preview"]) {
    let el = $(id),
      c = el.getContext("2d");
    c.save();
    c.scale(el.width / 1920, el.width / 1920);
    const placed = compose(c, id === "program");
    if (engine)
      measure(
        placed && !oldFrame && rec?.state === "recording" ? s.started : 0,
        t,
      );
    if (id === "program" && oldFrame) {
      let f = (t - transition) / 500;
      if (f >= 1) oldFrame = null;
      else if (s.fx === 1) {
        c.globalAlpha = Math.max(0, 1 - f);
        c.drawImage(oldFrame, 0, 0);
      } else {
        if (f < 0.5) c.drawImage(oldFrame, 0, 0);
        box(c, (2 * f - 1) * 1920, 0, 1920, 1080, "#bbf66a");
        text(c, "PROCAST", (2 * f - 1) * 1920 + 580, 600, 150, "#10141a");
      }
    }
    c.restore();
  }
  if (
    engine &&
    fieldSession &&
    rec?.state === "recording" &&
    ws?.readyState === 1 &&
    cadence.draw(t)
  )
    act("cadence", ...cadence.snapshot());
  if (!engine && t - lastGrid > 90) {
    lastGrid = t;
    document
      .querySelectorAll("#grid canvas")
      .forEach((el) =>
        scene(el.getContext("2d"), +el.dataset.n, 0, 0, 320, 180),
      );
  }
  requestAnimationFrame(draw);
}
function updateRange(i) {
  let el = $("range" + i);
  el.value = s.vol[i];
  el.style.background =
    "linear-gradient(to right,#bbf66a " + s.vol[i] + "%,#393e46 0)";
  $("val" + i).textContent = s.mute[i] ? "Muted" : s.vol[i] + "%";
}
function render() {
  if (role === "stats") {
    standingsDesk();
    return;
  }
  $("match").innerHTML = esc(s.title) + icon("chevron-down", 14);
  $("start").innerHTML =
    icon(running ? "circle-stop" : "radio") +
    (liveSession
      ? running
        ? "Stop / status"
        : "YouTube Live"
      : youtubeTest
        ? running
          ? "Stop / status"
          : "YouTube test"
        : running
          ? "Output active"
          : fieldSession
            ? "Field test"
            : rehearsal
              ? "Local output"
              : "Start stream");
  $("status").textContent = running
    ? "Encoding"
    : real
      ? rehearsal
        ? "Local test"
        : "Studio"
      : "Rehearsal";
  $("pn").textContent = label(s.preview);
  $("gn").textContent = s.slate ? "Holding slate" : label(s.program);
  $("bar").innerHTML =
    '<div class="seg">' +
    ["Cut", "Fade", "Stinger"]
      .map(
        (t, i) =>
          `<button class="${i === s.fx ? "active" : ""}" onclick="act('fx',${i})">${t}</button>`,
      )
      .join("") +
    '</div><button id="take" class="primary" onclick="act(\'take\')">' +
    icon("arrow-right-left") +
    ' Take <kbd>SPACE</kbd></button><div class="seg">' +
    ["monitor", "columns-2", "picture-in-picture-2"]
      .map(
        (t, i) =>
          `<button title="${layouts[i]}" class="${i === s.layout ? "active" : ""}" onclick="act('layout',${i})">${icon(t)}</button>`,
      )
      .join("") +
    "</div>";
  $("count").textContent = real
    ? Object.keys(names).length + " / 50"
    : "50 demo slots";
  $("pages").innerHTML = Array.from(
    { length: 5 },
    (_, i) =>
      `<button class="${i === page ? "active" : ""}" onclick="page=${i};render()">${i + 1}</button>`,
  ).join("");
  $("grid").innerHTML = Array.from({ length: 10 }, (_, i) => {
    let n = page * 10 + i + 1,
      cl = n === s.program && !s.slate ? "pg" : n === s.preview ? "pv" : "";
    return `<button ${real && !names[n] ? "disabled" : ""} class="${cl}" onclick="choose(${n},event.detail)"><canvas width="320" height="180" data-n="${n}"></canvas><em>${(i + 1) % 10}</em><span><i style="background:${names[n] ? "#69edaa" : ""}"></i>${esc(label(n).slice(0, 14))}<b>${cl === "pg" ? "PGM" : cl ? "PVW" : ""}</b></span></button>`;
  }).join("");
  $("pin").hidden = !s.layout;
  $("pin").textContent = "Second · " + label(s.secondary) + " → Set preview";
  $("pin").disabled =
    !s.preview || s.secondary === s.preview || s.preview === s.program;
  $("safe").hidden = !s.slate;
  $("safe").disabled = !s.program;
  $("cover").disabled = s.slate;
  $("safety").classList.toggle("covered", s.slate);
  $("safeText").textContent = s.slate
    ? "Cover active · All audio muted" +
      (!s.program ? " · Preview and Take to begin" : "")
    : s.layout
      ? "Second view locked · " + label(s.secondary)
      : "Single view · Preview is private";
  $("mix").innerHTML =
    "<h2>" +
    icon("sliders-horizontal") +
    ' Audio mixer<div class="fill"></div><button title="Audio settings" onclick="openPanel(\'Audio\')">' +
    icon("settings", 14) +
    "</button></h2>" +
    channels
      .map(
        (a, i) =>
          `<div class="channel"><div class="row">${icon(["gamepad-2", "mic", "music"][i])}${a}<div class="fill"></div><span class="num" id="val${i}"></span><button aria-label="Mute ${a}" onclick="act('mute',${!s.mute[i]},${i})">${icon(s.mute[i] ? "volume-x" : "volume-2")}</button></div><input aria-label="${a}" type="range" id="range${i}" oninput="act('vol',+this.value,${i})"></div>`,
      )
      .join("") +
    `<label class="row" id="duck">${icon("audio-lines")} Auto-duck music<div class="fill"></div><input type="checkbox" ${s.duck ? "checked" : ""} onchange="act('duck',this.checked)"></label>`;
  channels.forEach((_, i) => updateRange(i));
  document
    .querySelectorAll("#grid canvas")
    .forEach((el) => scene(el.getContext("2d"), +el.dataset.n, 0, 0, 320, 180));
  if (ws?.readyState === 1)
    ws.send(JSON.stringify(["watch", engine ? -1 : page]));
}
let firstClick = 0;
function choose(n, d) {
  if (firstClick === n && d !== 0) {
    firstClick = 0;
    act("take");
  } else {
    act("preview", n);
    firstClick = n;
    setTimeout(() => {
      if (firstClick === n) firstClick = 0;
    }, 320);
  }
}
function zoom(id) {
  $(id).requestFullscreen?.();
}
function openPanel(name) {
  $("topic").textContent = name;
  modal.className = "";
  let html = "";
  if (name === "Scoring") {
    html = `<p>Placement points from 1st to 16th, then points per kill</p><input id="rules" value="${s.rules.join(", ")}"><button onclick="act('rules',$('rules').value.split(',').map(Number));modal.close()">Save rules</button>`;
  } else if (name === "Event")
    html = `Event title<input id="title" maxlength="80" value="${esc(s.title)}"><button onclick="act('title',$('title').value);modal.close()">Save title</button>Zone timer (seconds)<div class="row"><input id="seconds" type="number" min="1" max="3600" value="120"><button onclick="act('zone',+$('seconds').value)">Start</button><button onclick="act('zone',0)">Clear</button></div>Lower third or schedule<input id="banner" maxlength="80" value="${esc(s.banner)}"><div class="row"><button onclick="act('banner',$('banner').value)">Show banner</button><button onclick="act('banner','');$('banner').value=''">Hide</button></div>`;
  else if (name === "Sponsors") return openLibrary();
  else if (name === "Audio")
    html = `<button ${youtubeTest ? "disabled" : ""} onclick="microphone()">${mic ? "Disconnect" : "Connect"} local caster mic</button><p>Noise suppression requested. Use headphones. Only the switcher sends mic audio to the server compositor.</p>Music playlist<input type="file" multiple accept="audio/*" onchange="playlist(this.files)"><div class="row"><button onclick="playMusic()">${icon(s.playing ? "pause" : "play")} Play / pause</button><button onclick="nextSong()">Next track</button></div><p id="song">${esc(clips[track]?.name || "No local track selected")}</p>`;
  else if (name === "Shortcuts")
    html =
      "<p>1–9 and 0 select a preview on the current page.</p><p>Space takes preview to Program. Use ← and → to change pages. Double-click a source for a direct take.</p><p>Shift + Escape covers Program and mutes all audio. Escape closes a panel or exits fullscreen.</p>";
  else if (name === "Output" && fieldSession && !running) {
    return openPopup(
      "Output",
      `<p>50-source field rehearsal · Local 1080p60</p>
      <p>Take an approved source first. The Mac will encode Program and log samples every two seconds to CSV and save a JSON summary at the end. No video file is retained or broadcast.</p>
      <label>Duration<select id="fieldHours"><option value="4">4 hours</option><option value="6">6 hours</option></select></label>
      <button class="primary" onclick="act('fieldRun',Number($('fieldHours').value));modal.close()">Start local test</button>`,
    );
  } else if (name === "Output" && running && !youtubeTest) {
    return openPopup(
      liveSession ? "YouTube Live" : "Output",
      `<p>${esc(health)}</p>${stopButtons()}${liveSession ? "<p>Closing this tab keeps the server sending. Browser inputs and mic will drop. End the event in YouTube Studio after finishing.</p>" : ""}`,
    );
  } else if (name === "Output" && liveSession) {
    return openPopup(
      "YouTube Live",
      `<p>${esc(health)}</p><p>Full broadcast. Auto-start may make this public immediately. Closing this tab leaves output running. Local tab and file sources and the mic will disconnect. A local backup recording uses about 5.5 GB per hour.</p>
      ${outputOptions()}<label>Stream key<input type="password" id="ytKey" autocomplete="off" spellcheck="false"></label>
      <label>Delay (0–180 seconds)<input type="number" id="delay" min="0" max="180" value="${delay}"></label>
      <label class="row"><input type="checkbox" id="privacy">I checked the channel, visibility and Program and intend to broadcast.</label>
      <button class="primary" onclick="sendTest()">Start YouTube broadcast</button>`,
    );
  } else if (name === "Output" && youtubeTest) {
    return openPopup(
      "YouTube test",
      `<p>${esc(health)}</p>
    ${
      running
        ? '<button class="primary" onclick="act(\'stream\',false,0);modal.close()">Stop sending</button><p>Also select End stream in YouTube Studio. Closing this switcher tab stops the encoder.</p>'
        : `<p>Local Program → YouTube RTMPS · 3 minutes maximum. Selected Program video and audio only. Caster mic is disabled.</p>
    <p>In YouTube Studio choose a test stream. The encoder cannot change its visibility. Auto-start may broadcast immediately.</p>
    ${outputOptions()}<label>Stream key<input type="password" id="ytKey" autocomplete="off" spellcheck="false" placeholder="Paste your YouTube stream key"></label>
    <label class="row"><input type="checkbox" id="privacy">I checked the channel and selected Private for this test.</label>
    <button class="primary" onclick="sendTest()">Send Program to YouTube</button>`
    }
    <small>Confirm the preview and live status in YouTube Studio. The encoder stops automatically after three minutes.</small>`,
    );
  } else if (name === "Output")
    html = `<p>${offline ? "Standalone rehearsal • record the Program canvas with mixed audio. YouTube needs the Node server and a configured key." : esc(health || "Server connected • " + role)}</p><button onclick="recordLocal()">${rec?.state === "recording" ? "Stop & save WebM" : "Record program locally"}</button><button onclick="modal.close();zoom('program')">Fullscreen program</button>${offline ? "" : `<p>Server output • 1080p60 target • 7 Mbps • FFmpeg</p>Delay in seconds<input id="delay" type="number" min="0" max="180" value="${delay}"><button class="primary" onclick="stream()">${running ? "Stop output" : "Start server output"}</button>`}`;
  else if (name === "Connect")
    html =
      '<p>Enter the Points Table or Ads + Switcher access code.</p><input id="secret" type="password" placeholder="Operator access code"><button onclick="secret=$(\'secret\').value;connect()">Connect</button>';
  $("content").innerHTML = html + '<div id="error"></div>';
  if (!modal.open) modal.showModal();
}
function outputOptions() {
  return `<label>Output profile<select id="uplinkProfile">
    <option value="full">1080p60 · 12 Mbps</option>
    <option value="balanced">1080p60 · 8 Mbps</option>
    <option value="limited">720p30 · 4 Mbps</option>
    </select></label>
    ${encoderLane === "auto" ? '<label class="row"><input type="checkbox" id="dualUplink">Send to primary and backup together</label>' : `<strong>Paired encoder · ${encoderLane} only</strong><p>Use the same event key, profile and delay on both hosts. Confirm both previews.</p>`}
    <small id="uploadBudget">Allow 16 Mbps stable upload for one 12 Mbps stream. Dual output uses twice the bandwidth.</small>`;
}
document.addEventListener("change", (e) => {
  if (!["dualUplink", "uplinkProfile"].includes(e.target.id)) return;
  const rate = { full: 12, balanced: 8, limited: 4 }[$("uplinkProfile").value];
  const n = $("dualUplink")?.checked === true ? 2 : 1;
  $("uploadBudget").textContent =
    "Plan for " +
    Math.ceil(rate * n * 1.33) +
    " Mbps stable upload. " +
    (n === 2
      ? "Both paths share this Mac and its internet connection."
      : "A weak connection may benefit from a lower profile.");
});
function sendTest() {
  const input = $("ytKey");
  if (!$("privacy").checked)
    return toast("Check the channel and visibility in Studio first");
  if (!/^[a-zA-Z0-9_-]{12,128}$/.test(input.value.trim()))
    return toast("Paste the stream key, not the server URL");
  if (!last[s.program] || Date.now() - last[s.program] > 1800 || s.slate)
    return toast("No active video. Preview a connected input and Take.");
  if (liveSession) {
    delay = $("delay").valueAsNumber;
    if (!Number.isInteger(delay) || delay < 0 || delay > 180)
      return toast("Delay must be 0–180 seconds");
    if (
      !confirm(
        "Send Program to YouTube now? This session has no automatic time limit.",
      )
    )
      return;
    act(
      "youtube",
      input.value.trim(),
      "confirmed-live",
      delay,
      $("uplinkProfile").value,
      $("dualUplink")?.checked === true,
    );
  } else
    act(
      "youtube",
      input.value.trim(),
      "nonpublic",
      0,
      $("uplinkProfile").value,
      $("dualUplink")?.checked === true,
    );
  input.value = "";
  modal.close();
}
function stream() {
  delay = +$("delay").value;
  if (
    !running &&
    !confirm(
      rehearsal
        ? "Record Program to a local FLV file? YouTube is disabled."
        : "Start the configured output? A configured YouTube destination will receive Program.",
    )
  )
    return;
  act("stream", !running, delay);
  modal.close();
}
function stopRotation() {
  if (rotation) act("rotate", 0);
  rotation = null;
  if (!engine && role === "switcher") liveStatus();
}
function setSource(key, url) {
  if (key !== "music" || role === "stats") return;
  music.src = url;
  if (key === "music" && s.playing) music.play().catch(() => {});
}
async function setAsset(key, file) {
  if (!file) return;
  if (offline) return setSource(key, URL.createObjectURL(file));
  try {
    let r = await fetch("/asset/" + key, {
      method: "POST",
      headers: { Authorization: "Bearer " + secret },
      body: file,
    });
    if (!r.ok) throw Error();
    toast("Media ready");
  } catch {
    toast("Upload failed • check role and 80 MB limit");
  }
}
function playlist(files) {
  clips = Array.from(files);
  track = 0;
  setAsset("music", clips[0]);
  $("song").textContent = clips[0]?.name || "";
}
function nextSong() {
  if (!clips.length) return toast("Choose music first");
  track = (track + 1) % clips.length;
  setAsset("music", clips[track]);
  if ($("song")) $("song").textContent = clips[track].name;
}
music.onended = () => {
  if (clips.length) nextSong();
};
function playMusic() {
  if (!music.src) return toast("Choose music first");
  audio();
  act("playing", !s.playing);
}
function download(blob, name) {
  let a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}
function csv(rows, name) {
  download(
    new Blob(
      [
        rows
          .map((row) =>
            row
              .map(
                (v) =>
                  '"' +
                  String(v)
                    .replace(/^[=+@-]/, "'$&")
                    .replaceAll('"', '""') +
                  '"',
              )
              .join(","),
          )
          .join("\r\n"),
      ],
      { type: "text/csv" },
    ),
    name + ".csv",
  );
}
function report() {
  const { summary, detail } = sponsorReport(s);
  csv(
    [
      ...summary,
      [],
      ...detail,
      [],
      [
        "Composed seconds estimate server draws before delay. Includes local output. YouTube delivery unverified.",
      ],
    ],
    "placements",
  );
}
async function pdfReport(button) {
  button.disabled = true;
  try {
    const r = await fetch("/report.pdf", {
      method: "POST",
      headers: { Authorization: "Bearer " + secret },
    });
    if (!r.ok) throw Error("PDF unavailable. Check Chrome or export CSV.");
    download(await r.blob(), "ProCast-placements.pdf");
  } catch (e) {
    toast(e.message);
  } finally {
    button.disabled = false;
  }
}
function exportScores() {
  csv(
    [
      ["Rank", "Team", "Placement", "Kills", "Points"],
      ...standings(s).map((t, i) => [i + 1, t.name, t.place, t.kills, t.pts]),
    ],
    "standings",
  );
}
function recorder(handler) {
  audio();
  let stream = $("program").captureStream(60);
  stream.addTrack(bus.stream.getAudioTracks()[0]);
  let r = new MediaRecorder(stream, {
    mimeType: "video/webm;codecs=vp8,opus",
    videoBitsPerSecond: remoteMode || fieldSession ? 12000000 : 9000000,
  });
  r.ondataavailable = (e) => {
    if (e.data.size) handler(e.data);
  };
  r.start(250);
  return r;
}
function recordLocal() {
  try {
    if (rec?.state === "recording") {
      rec.stop();
      modal.close();
      return;
    }
    let chunks = [];
    rec = recorder((b) => chunks.push(b));
    rec.onstop = () =>
      download(new Blob(chunks, { type: "video/webm" }), "ProCast.webm");
    modal.close();
    toast("Recording • open Output to save");
  } catch (e) {
    toast(e.message);
  }
}
function paintCamera(c, frame, x, y, w, h, fill) {
  const { bitmap } = frame;
  const turn = (frame.turn + (frame.source ? sourceTurn(frame.source, bitmap) : 0)) % 4;
  const sw = turn % 2 ? bitmap.height : bitmap.width,
    sh = turn % 2 ? bitmap.width : bitmap.height;
  const scale = (fill ? Math.max : Math.min)(w / sw, h / sh);
  c.save();
  c.beginPath();
  c.rect(x, y, w, h);
  c.clip();
  box(c, x, y, w, h, "#090d12");
  c.translate(x + w / 2, y + h / 2);
  c.rotate((turn * Math.PI) / 2);
  c.scale(scale, scale);
  c.drawImage(bitmap, -bitmap.width / 2, -bitmap.height / 2);
  c.restore();
}
function acceptFrame(n, f) {
  frames[n]?.close();
  frames[n] = f;
  continuity.frame(n, performance.now());
  last[n] = Date.now();
  if (
    (engine || role === "switcher") &&
    ws?.readyState === 1 &&
    last[n] - (confirmedAt[n] || 0) > 250
  ) {
    confirmedAt[n] = last[n];
    act("decoded", n, !!faces[n] && last[n] - faces[n].time < 1500);
  }
  decoded[n] = (decoded[n] || 0) + 1;
}
async function cameraPacket(n, type, data) {
  if (jpegJobs[n]) return;
  const task = (jpegJobs[n] = {});
  try {
    const bitmap = await createImageBitmap(
      new Blob([new Uint8Array(data, 3)], { type: "image/jpeg" }),
    );
    if (jpegJobs[n] !== task) {
      bitmap.close();
      return;
    }
    const turn = new Uint8Array(data)[2];
    const frame = {
      bitmap,
      source: type === 6 ? n : null,
      turn,
      displayHeight: turn % 2 ? bitmap.width : bitmap.height,
      time: Date.now(),
      close: () => bitmap.close(),
    };
    if (type === 5) {
      faces[n]?.close();
      faces[n] = frame;
    } else acceptFrame(n, frame);
  } catch {
  } finally {
    if (jpegJobs[n] === task) delete jpegJobs[n];
  }
}
function release(n) {
  continuity.release(n);
  delete jpegJobs[n];
  faces[n]?.close();
  delete faces[n];
  if (decoders[n]?.state === "configured") decoders[n].close();
  delete decoders[n];
  frames[n]?.close();
  delete frames[n];
  delete last[n];
  delete confirmedAt[n];
  delete decoded[n];
  delete rates[n];
}
setInterval(() => {
  for (const k of new Set([
    ...Object.keys(decoders),
    ...Object.keys(frames),
    ...Object.keys(faces),
  ])) {
    let n = +k;
    if (
      n !== s.program &&
      n !== s.preview &&
      !(s.layout && s.secondary === n) &&
      (engine || Math.floor((n - 1) / 10) !== page)
    )
      release(n);
  }
}, 1500);
let measuredAt = performance.now();
setInterval(() => {
  if (engine || role !== "switcher" || !real) return;
  const now = performance.now(),
    period = Math.max(1, now - measuredAt);
  measuredAt = now;
  for (const n in frames) {
    rates[n] = Math.round((1000 * (decoded[n] || 0)) / period);
    decoded[n] = 0;
  }
  for (const [id, n] of [
    ["pvHealth", s.preview],
    ["pgHealth", s.program],
  ]) {
    const el = $(id);
    if (!el) continue;
    const hold = id === "pgHealth" && s.slate;
    const ready =
      frames[n] &&
      continuity.fresh(n, performance.now()) &&
      !(id === "pgHealth" && continuity.held);
    el.textContent =
      hold || !n
        ? ""
        : !names[n]
          ? "Offline"
          : !ready
            ? "Waiting"
            : frames[n].displayHeight + "p · " + rates[n] + " fps";
    el.classList.toggle("signalLost", !ready);
    el.title = ready
      ? "Decoded by this browser. Latest frame " +
        (Date.now() - last[n]) +
        " ms ago"
      : "No current video";
  }
}, 1000);
const decoderRetryAt = {};
function requestDecoderKey(n) {
  const now = performance.now();
  if (now - (decoderRetryAt[n] ?? -Infinity) < 500) return;
  decoderRetryAt[n] = now;
  act("requestKey", n);
}
function discardDecoder(n, decoder) {
  if (decoders[n] !== decoder) return;
  delete decoders[n];
  if (decoder && decoder.state !== "closed") {
    try { decoder.close(); } catch {}
  }
  requestDecoderKey(n);
}
function packet(data) {
  let [n, type] = new Uint8Array(data, 0, 2);
  if (type === 5 || type === 6) return cameraPacket(n, type, data);
  if (type === 4 && engine && ac) {
    let a = new Int16Array(data, 4),
      buf = ac.createBuffer(1, a.length, new Int16Array(data, 2, 1)[0] * 10);
    buf.getChannelData(0).set(Float32Array.from(a, (x) => x / 32768));
    let src = ac.createBufferSource();
    src.buffer = buf;
    src.connect(gains[1]);
    micTime = Math.max(micTime, ac.currentTime);
    src.start(micTime);
    micTime += buf.duration;
    return;
  }
  if (type === 3) {
    if (
      n === s.program &&
      !s.slate &&
      !blockedPhones.has(n) &&
      !continuity.held &&
      continuity.fresh(n, performance.now()) &&
      !(s.sponsor && s.format === 2) &&
      data.byteLength % 2 === 0
    )
      pcm(data.slice(2));
    return;
  }
  if (!window.VideoDecoder) return;
  let d = decoders[n];
  try {
    if (!d || d.state === "closed") {
      if (type !== 1) { requestDecoderKey(n); return; }
      d = decoders[n] = new VideoDecoder({
        output: (f) => {
          if (decoders[n] === d) acceptFrame(n, f);
          else f.close();
        },
        error: () => discardDecoder(n, d),
      });
      d.configure({ codec: "avc1.42E02A", optimizeForLatency: true });
    }
    if (d.decodeQueueSize > 8) {
      discardDecoder(n, d);
      return;
    }
    d.decode(
      new EncodedVideoChunk({
        type: type === 1 ? "key" : "delta",
        timestamp: Math.floor(performance.now() * 1000),
        data: new Uint8Array(data, 2),
      }),
    );
  } catch {
    discardDecoder(n, d);
  }
}
function connect() {
  clearTimeout(reconnectTimer);
  ws = new WebSocket(location.origin.replace("http", "ws") + "/control");
  ws.binaryType = "arraybuffer";
  ws.onopen = () => ws.send(JSON.stringify(["auth", secret]));
  ws.onclose = () => {
    if (engine) return;
    if (typeof stopInputs === "function") stopInputs();
    if (masterGate) masterGate.gain.value = 0;
    if ($("ytKey")) $("ytKey").value = "";
    saveFailed();
    if (mic) {
      mic.getTracks().forEach((t) => t.stop());
      micProcessor?.disconnect();
      mic = null;
    }
    for (const n of Object.keys(frames)) release(n);
    if (connectedOnce && !youtubeTest && retries < 5) {
      $("outputLine").hidden = false;
      $("outputLine").textContent =
        "Control disconnected · Reconnecting… Output status unknown";
      $("status").textContent = "Offline";
      reconnectTimer = setTimeout(
        connect,
        Math.min(4000, 500 * 2 ** retries++),
      );
      return;
    }
    running = false;
    openPanel("Connect");
    toast("Disconnected • check access code and reconnect");
  };
  ws.onmessage = (e) => {
    if (typeof e.data !== "string") return packet(e.data);
    let m = JSON.parse(e.data);
    if (m.exposure) {
      const x = m.exposure,
        log =
          s.started === x.start ? s : s.log.find((a) => a.start === x.start);
      if (log) Object.assign(log, { renderMs: x.renderMs, draws: x.draws });
      return;
    }
    if (m.duplicate) toast("Update already counted");
    if (m.error) {
      saveFailed();
      render();
      return toast(m.error);
    }
    if (m.role) {
      connectedOnce = true;
      retries = 0;
      remoteMode = !!m.remote;
      role = m.role;
      $("build").title =
        "Timed input reserve " +
        m.inputReserve +
        " ms. Monitor Sources for late or skipped packets.";
      setDesk();
      liveSession = !!m.live;
      encoderLane = m.lane || "auto";
      fieldSession = !!m.field;
      if (fieldSession && !engine)
        $("desk").textContent += " · LOCAL FIELD TEST";
      youtubeTest = !!m.youtubeTest;
      rehearsal = !!m.rehearsal;
      if (liveSession && !engine) {
        document.title = "LIVE CONTROL • " + document.title;
        $("desk").textContent += " · YouTube Live · " + encoderLane;
      }
      if (youtubeTest && !engine) {
        document.title = "YT Test • " + document.title;
        $("desk").textContent =
          role === "stats" ? "Points Table · YT" : "Ads + Switcher · YT";
      }
      real = m.real;
      if (modal.open) modal.close();
      if (engine) audio();
    }
    if (m.names && m.role) for (const n of Object.keys(names)) release(n);
    if (m.names) {
      for (let key in names) {
        if (!m.names[key]) release(key);
        delete names[key];
      }
      Object.assign(names, m.names);
      render();
    }
    if (typeof sourceUpdate === "function") sourceUpdate(m);
    if (typeof m.rotation === "boolean") {
      rotation = m.rotation;
      if (role === "switcher") liveStatus();
    }
    if (m.state) accept(m.state, m.action);
    if (m.asset) setSource(m.asset, m.url);
    if (m.health) {
      const changedOutput = running !== m.running;
      health = m.health;
      running = m.running;
      finishing = !!m.finishing;
      $("outputLine").hidden = !running && !m.issue;
      $("outputLine").textContent =
        health +
        (m.backup ? "  ·  " + m.backup : "") +
        (m.issue ? "  ·  " + m.issue : "");
      $("outputLine").classList.toggle("alertLine", !!m.issue);
      $("start").innerHTML =
        icon("radio") +
        (liveSession
          ? running
            ? "Stop / status"
            : "YouTube Live"
          : youtubeTest
            ? running
              ? "Stop / status"
              : "YouTube test"
            : running
              ? "Output active"
              : fieldSession
                ? "Field test"
                : rehearsal
                  ? "Local output"
                  : "Start stream");
      $("status").textContent = running
        ? "Encoding"
        : real
          ? rehearsal
            ? "Local test"
            : "Studio"
          : "Rehearsal";
      if (
        (youtubeTest || liveSession) &&
        modal.open &&
        ["YouTube test", "YouTube Live"].includes($("topic").textContent)
      ) {
        if (running) $("content").querySelector("p").textContent = health;
        else modal.close();
      }
      if (
        (youtubeTest || liveSession || fieldSession) &&
        !running &&
        m.health &&
        !m.role
      )
        toast(health);
      if (modal.open && $("topic").textContent === "Output") {
        if (changedOutput) modal.close();
        else $("content").querySelector("p").textContent = health;
      }
    }
    if (m.seal && engine && rec?.state === "recording") {
      if (fieldSession) act("cadence", ...cadence.snapshot());
      rec.onstop = () => act("sealed");
      rec.stop();
    }
    if (m.record) {
      continuity.status = "";
      rec = recorder((blob) => {
        if (ws.bufferedAmount > 12000000) ws.close();
        else ws.send(blob);
      });
    }
  };
}
window.onkeydown = (e) => {
  if (e.shiftKey && e.key === "Escape" && !e.repeat) {
    e.preventDefault();
    emergencyCover();
    return;
  }
  if (
    role === "stats" ||
    modal.open ||
    e.repeat ||
    ["INPUT", "SELECT", "TEXTAREA"].includes(e.target.tagName)
  )
    return;
  if (e.code === "Space" && ["showNow", "endNow"].includes(e.target.id)) return;
  if (/^\d$/.test(e.key) && real && !names[page * 10 + (+e.key || 10)])
    return toast("No observer in this slot");
  if (/^\d$/.test(e.key)) act("preview", page * 10 + (+e.key || 10));
  if (e.code === "Space") {
    e.preventDefault();
    act("take");
  }
  if (["ArrowLeft", "ArrowRight"].includes(e.key)) {
    page = Math.min(4, Math.max(0, page + (e.key === "ArrowLeft" ? -1 : 1)));
    render();
  }
};
$("keys").innerHTML = icon("keyboard");
$("close").innerHTML = icon("x");
$("sources").innerHTML = icon("grid-2x2") + " Spectator feeds";
document
  .querySelectorAll(".label button")
  .forEach((b) => (b.innerHTML = icon("maximize-2", 15)));
modal.addEventListener("close", () => {
  if ($("ytKey")) $("ytKey").value = "";
});
modal.addEventListener("cancel", (e) => {
  if (uploading || pendingSave) e.preventDefault();
});
$("close").onclick = () => {
  if (!uploading && !pendingSave) modal.close();
};
document.querySelector("nav").innerHTML = [
  "Studio",
  "Audio",
  "Sponsors",
  "Event",
  "Output",
]
  .map(
    (a, i) =>
      `<button onclick="${i ? "openPanel('" + a + "')" : "modal.close()"}">${icon(["panels-top-left", "audio-lines", "megaphone", "layers", "radio"][i], 21)}${a}</button>`,
  )
  .join("");
$("sounds").innerHTML =
  "<h2>" +
  icon("audio-lines") +
  ' Soundboard</h2><div class="pads">' +
  effects
    .map(
      (a, i) =>
        `<button style="--c:${["#ff858d", "#ffa568", "#f8d466", "#c499ff", "#7aafff", "#6edbc7"][i]}" onclick="act('sfx',${i})">${icon(["crosshair", "skull", "crown", "drum", "zap", "users"][i], 22)}${a}</button>`,
    )
    .join("") +
  "</div>";
setInterval(() => {
  $("clock").textContent = new Date(Date.now() - start)
    .toISOString()
    .slice(11, 19);
}, 1000);
if (offline) {
  openPopup(
    "Launch the local studio",
    "<p>Run Start-ProCast.command to open both operator tabs. Sponsor setup needs the local server.</p>",
  );
} else if (engine) {
  document.body.className = "engine";
  secret = window.engineToken;
  connect();
} else if (
  location.hostname === "127.0.0.1" &&
  /^#local=[0-9a-f]{48}$/.test(location.hash)
) {
  secret = location.hash.slice(7);
  history.replaceState(null, "", "/");
  sessionStorage.setItem("rehearsal", secret);
  connect();
} else if (
  location.hostname === "127.0.0.1" &&
  sessionStorage.getItem("rehearsal")
) {
  secret = sessionStorage.getItem("rehearsal");
  connect();
} else openPanel("Connect");
render();
requestAnimationFrame(draw);
