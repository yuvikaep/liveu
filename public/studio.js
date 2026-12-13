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
  decoders = {},
  names = {},
  last = {},
  start = Date.now(),
  music = new Audio(),
  ad = document.createElement("video"),
  logo = new Image();
let rehearsal = false,
  rotation,
  micProcessor,
  micTime = 0;
let s = initial(),
  page = 0,
  ws,
  role = "director",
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
  return names[n] || "Observer " + pad(n);
}
function act(...a) {
  try {
    if (!offline) {
      if (ws?.readyState !== 1) throw Error("Server disconnected");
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
  if (next.program !== s.program && next.fx) {
    oldFrame = document.createElement("canvas");
    oldFrame.width = 1920;
    oldFrame.height = 1080;
    oldFrame.getContext("2d").drawImage($("program"), 0, 0);
    transition = performance.now();
  }
  let prev = s;
  s = next;
  if (s.program !== prev.program) pcmTime = 0;
  if (a[0] === "sfx") sound(a[1]);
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
    ad.pause();
    if (s.sponsor && s.format === 2 && ad.src) {
      ad.currentTime = 0;
      ad.play().catch(() => toast("Commercial unavailable"));
    }
  }
  if (a[0] === "vol" && $("range" + a[2])) updateRange(a[2]);
  else render();
}
function audio() {
  if (!ac) {
    ac = new AudioContext();
    bus = ac.createMediaStreamDestination();
    let out = ac.createDynamicsCompressor();
    out.connect(bus);
    if (!engine) out.connect(ac.destination);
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
    if (window.AudioContext) audio();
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
function pcm(bytes) {
  if (!ac) return;
  let samples = new Int16Array(bytes),
    buf = ac.createBuffer(1, samples.length, 48000);
  buf.getChannelData(0).set(Float32Array.from(samples, (x) => x / 32768));
  let src = ac.createBufferSource();
  src.buffer = buf;
  src.connect(gains[0]);
  if (pcmTime > ac.currentTime + 0.25) pcmTime = 0;
  pcmTime = Math.max(ac.currentTime, pcmTime);
  src.start(pcmTime);
  pcmTime += buf.duration;
}
async function microphone() {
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
      if (!offline && role === "director") {
        micProcessor = ac.createScriptProcessor(2048, 1, 1);
        input.connect(micProcessor);
        micProcessor.connect(ac.destination);
        micProcessor.onaudioprocess = (e) => {
          if (!mic || ws.readyState !== 1 || ws.bufferedAmount > 250000) return;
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
    c.drawImage(frame, x, y, w, h);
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
function compose(c, pg) {
  let n = pg ? s.program : s.preview;
  if (pg && s.slate) {
    box(c, 0, 0, 1920, 1080, "#141823");
    text(c, "SUPERNOVA", 520, 535, 136, "#bbf66a");
    text(c, s.title, 535, 630, 46);
    return;
  }
  if (pg && s.layout === 1) {
    box(c, 0, 0, 1920, 1080);
    scene(c, n, 0, 270, 960, 540);
    scene(c, s.preview, 960, 270, 960, 540);
  } else scene(c, n, 0, 0, 1920, 1080);
  if (pg && s.layout === 2) {
    box(c, 1364, 734, 500, 284, "white");
    scene(c, s.preview, 1368, 738, 492, 276);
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
        y = 120 + 52 * i;
      box(c, x, y, 370, 48);
      text(c, t.name.slice(0, 12), x + 12, y + 32, 23);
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
      text(c, pad(i + 1) + "   " + t.name.slice(0, 16), x, y, 36);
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
    box(c, 0, 985, 1920, 95);
    text(c, s.banner, 65, 1048, 38);
  }
  let k = s.kills[0];
  if (k && k.delta > 0 && Date.now() - k.now < 5000) {
    box(c, 60, 144, 630, 66);
    text(c, k.name + "   +1 KILL", 80, 189, 32);
  }
  if (s.sponsor) {
    if (s.format === 2 && ad.readyState >= 2 && !ad.ended) {
      c.drawImage(ad, 0, 0, 1920, 1080);
      return;
    }
    if (s.format === 1) {
      box(c, 0, 0, 135, 1080, "#172030");
      box(c, 0, 925, 1920, 155, "#172030");
    }
    let x = s.format === 1 ? 165 : 1485,
      y = s.format === 1 ? 940 : 32;
    box(c, x, y, 394, 116);
    if (logo.naturalWidth && !s.textOnly) {
      let r = Math.min(370 / logo.width, 100 / logo.height);
      c.drawImage(
        logo,
        x + 197 - (logo.width * r) / 2,
        y + 58 - (logo.height * r) / 2,
        logo.width * r,
        logo.height * r,
      );
    } else text(c, s.sponsor.slice(0, 16), x + 16, y + 75, 36);
  }
}
function draw(t) {
  for (let id of engine ? ["program"] : ["program", "preview"]) {
    let el = $(id),
      c = el.getContext("2d");
    c.save();
    c.scale(el.width / 1920, el.width / 1920);
    compose(c, id === "program");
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
  $("match").innerHTML = esc(s.title) + icon("chevron-down", 14);
  $("start").innerHTML =
    icon(running ? "circle-stop" : "radio") +
    (running ? "Output active" : rehearsal ? "Local output" : "Start stream");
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
    return `<button class="${cl}" onclick="choose(${n},event.detail)"><canvas width="320" height="180" data-n="${n}"></canvas><em>${(i + 1) % 10}</em><span><i style="background:${names[n] ? "#69edaa" : ""}"></i>${esc(label(n).slice(0, 14))}<b>${cl === "pg" ? "PGM" : cl ? "PVW" : ""}</b></span></button>`;
  }).join("");
  $("safe").innerHTML =
    icon("layers") + (s.slate ? "Resume program" : "Holding slate");
  $("safe").className = s.slate ? "active" : "";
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
  if (
    modal.open &&
    $("topic").textContent === "Scoreboard" &&
    !["INPUT"].includes(document.activeElement.tagName)
  )
    openPanel("Scoreboard");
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
  modal.className = name === "Scoreboard" ? "wide" : "";
  let html = "";
  if (name === "Scoreboard") {
    html =
      `<div class="row">${["Hide graphic", "Alive tracker", "Standings", "MVP", "Overall"].map((a, i) => `<button class="${s.graphic === i ? "active" : ""}" onclick="act('graphic',${i})">${a}</button>`).join("")}<button onclick="openPanel('Scoring')">Rules</button><button onclick="exportScores()">CSV</button></div><p>Click Alive to eliminate a player. Credit the killer separately with +. Edit names directly. Overall includes the current match and ${s.history.length} archived matches. Keep each team in its original slot.</p><div id="teams">` +
      standings(s)
        .map(
          ({ name, players, place, pts, i }, rank) =>
            `<div class="team"><div class="row">#${rank + 1}<input maxlength="22" value="${esc(name)}" onchange="act('team',this.value,${i})">${place ? "Place " + place : ""} <b>${pts} pts</b></div>${players.map((p, j) => `<div class="row"><input maxlength="22" value="${esc(p.name)}" onchange="act('player',this.value,${i},${j})"><button class="${p.alive ? "active" : ""}" onclick="act('alive',${!p.alive},${i},${j})">${p.alive ? "Alive" : "Out"}</button><button onclick="act('kill',-1,${i},${j})">−</button>${p.k}<button onclick="act('kill',1,${i},${j})">+</button></div>`).join("")}</div>`,
        )
        .join("") +
      "</div><button onclick=\"if(confirm('Archive completed match and clear scores for the next?'))act('archive')\">Archive match &amp; begin next</button><button onclick=\"if(confirm('Clear all current match results? Export first.'))act('reset')\">Reset match</button>";
  } else if (name === "Scoring")
    html = `<p>Placement points from 1st to 16th, then points per kill</p><input id="rules" value="${s.rules.join(", ")}"><button onclick="act('rules',$('rules').value.split(',').map(Number));openPanel('Scoreboard')">Save rules</button>`;
  else if (name === "Event")
    html = `Event title<input id="title" maxlength="80" value="${esc(s.title)}"><button onclick="act('title',$('title').value);modal.close()">Save title</button>Zone timer (seconds)<div class="row"><input id="seconds" type="number" min="1" max="3600" value="120"><button onclick="act('zone',+$('seconds').value)">Start</button><button onclick="act('zone',0)">Clear</button></div>Lower third or schedule<input id="banner" maxlength="80" value="${esc(s.banner)}"><div class="row"><button onclick="act('banner',$('banner').value)">Show banner</button><button onclick="act('banner','');$('banner').value=''">Hide</button></div>Load local demo video into preview slot ${s.preview}<input type="file" accept="video/*" onchange="loadDemo(this.files[0])" ${!offline ? "disabled" : ""}><p>Local demo clips are silent. Connected phones appear in server mode.</p>`;
  else if (name === "Sponsors")
    html = `Sponsor name<input id="brand" maxlength="40" value="${esc(s.sponsor)}" placeholder="Sponsor name"><select id="format"><option>Corner</option><option>L-band</option><option>Commercial</option></select>Logo image<input type="file" accept="image/*" onchange="setAsset('logo',this.files[0])">MP4 commercial<input type="file" accept="video/mp4" onchange="setAsset('ad',this.files[0])"><div class="row"><button class="primary" onclick="showAd()">Show sponsor</button><button onclick="stopRotation();act('ad','',0)">End placement</button><button onclick="report()">Export CSV</button></div><p>Rotate sponsor names while this operator tab stays open.</p><div class="row"><input id="rotation" placeholder="Brand A, Brand B"><input type="number" min="5" max="600" id="interval" value="20"><button onclick="rotateAds()">Rotate</button></div><p>Logs track requested placement time, including rehearsals. They do not verify YouTube delivery.</p>`;
  else if (name === "Audio")
    html = `<button onclick="microphone()">${mic ? "Disconnect" : "Connect"} local caster mic</button><p>Noise suppression requested. Use headphones. Only the director sends mic audio to the server compositor.</p>Music playlist<input type="file" multiple accept="audio/*" onchange="playlist(this.files)"><div class="row"><button onclick="playMusic()">${icon(s.playing ? "pause" : "play")} Play / pause</button><button onclick="nextSong()">Next track</button></div><p id="song">${esc(clips[track]?.name || "No local track selected")}</p>`;
  else if (name === "Shortcuts")
    html =
      "<p>1–9 and 0 select a preview on the current page.</p><p>Space takes preview to Program. Use ← and → to change pages. Double-click a source for a direct take.</p><p>Escape closes a panel or exits fullscreen.</p>";
  else if (name === "Output")
    html = `<p>${offline ? "Standalone rehearsal • record the Program canvas with mixed audio. YouTube needs the Node server and a configured key." : esc(health || "Server connected • " + role)}</p><button onclick="recordLocal()">${rec?.state === "recording" ? "Stop & save WebM" : "Record program locally"}</button><button onclick="modal.close();zoom('program')">Fullscreen program</button>${offline ? "" : `<p>Server output • 1080p60 target • 7 Mbps • FFmpeg</p>Delay in seconds<input id="delay" type="number" min="0" max="180" value="${delay}"><button class="primary" onclick="stream()">${running ? "Stop output" : "Start server output"}</button>`}`;
  else if (name === "Connect")
    html =
      '<p>Enter the director, stats or media access code configured on the host.</p><input id="secret" type="password" placeholder="Operator access code"><button onclick="secret=$(\'secret\').value;connect()">Connect</button>';
  $("content").innerHTML = html + '<div id="error"></div>';
  if (!modal.open) modal.showModal();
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
function loadDemo(file) {
  if (!file) return;
  let v = document.createElement("video");
  v.src = URL.createObjectURL(file);
  v.muted = v.loop = true;
  localVideo[s.preview] = v;
  v.play();
  modal.close();
}
function stopRotation() {
  clearInterval(rotation);
  rotation = null;
}
function rotateAds() {
  let list = $("rotation")
      .value.split(",")
      .map((a) => a.trim())
      .filter(Boolean),
    interval = +$("interval").value,
    mode = $("format").selectedIndex;
  if (
    list.length < 2 ||
    list.some((a) => a.length > 40) ||
    interval < 5 ||
    interval > 600 ||
    mode === 2
  )
    return toast("Choose corner or L-band, two names and 5–600 seconds");
  stopRotation();
  let idx = 0;
  let show = () => act("ad", list[idx++ % list.length], mode, true);
  show();
  rotation = setInterval(show, interval * 1000);
  modal.close();
}
function showAd() {
  stopRotation();
  let name = $("brand").value.trim(),
    f = $("format").selectedIndex;
  if (!name) return toast("Enter sponsor name");
  if (f === 2 && ad.readyState < 2) return toast("Load an MP4 first");
  act("ad", name, f);
  modal.close();
}
ad.onended = () => {
  if (offline || engine) act("ad", "", 0);
};
function setSource(key, url) {
  ({ music, ad, logo })[key].src = url;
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
  let logs = [...s.log];
  if (s.sponsor)
    logs.unshift({
      name: s.sponsor,
      start: s.started,
      end: Date.now(),
      format: s.format,
    });
  csv(
    [
      ["Sponsor", "Placement", "Start UTC", "Requested seconds", "Evidence"],
      ...logs.map((a) => [
        a.name,
        ["Corner", "L-band", "Video"][a.format],
        new Date(a.start).toISOString(),
        ((a.end - a.start) / 1000).toFixed(2),
        "Control log only",
      ]),
    ],
    "placements",
  );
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
    videoBitsPerSecond: 9000000,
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
function release(n) {
  if (decoders[n]?.state === "configured") decoders[n].close();
  delete decoders[n];
  frames[n]?.close();
  delete frames[n];
  delete last[n];
}
setInterval(() => {
  for (let k in decoders) {
    let n = +k;
    if (
      n !== s.program &&
      n !== s.preview &&
      (engine || Math.floor((n - 1) / 10) !== page)
    )
      release(n);
  }
}, 1500);
function packet(data) {
  let [n, type] = new Uint8Array(data, 0, 2);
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
    if (n === s.program) pcm(data.slice(2));
    return;
  }
  if (!window.VideoDecoder) return;
  try {
    let d = decoders[n];
    if (!d || d.state === "closed") {
      if (type !== 1) return;
      d = decoders[n] = new VideoDecoder({
        output: (f) => {
          frames[n]?.close();
          frames[n] = f;
          last[n] = Date.now();
        },
        error: () => {
          delete decoders[n];
        },
      });
      d.configure({ codec: "avc1.42E02A", optimizeForLatency: true });
    }
    if (d.decodeQueueSize > 8) {
      d.close();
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
    delete decoders[n];
  }
}
function connect() {
  ws = new WebSocket(location.origin.replace("http", "ws") + "/control");
  ws.binaryType = "arraybuffer";
  ws.onopen = () => ws.send(JSON.stringify(["auth", secret]));
  ws.onclose = () => {
    if (engine) return;
    stopRotation();
    running = false;
    openPanel("Connect");
    toast("Disconnected • check access code and reconnect");
  };
  ws.onmessage = (e) => {
    if (typeof e.data !== "string") return packet(e.data);
    let m = JSON.parse(e.data);
    if (m.error) {
      render();
      return toast(m.error);
    }
    if (m.role) {
      role = m.role;
      rehearsal = !!m.rehearsal;
      real = m.real;
      if (modal.open) modal.close();
      if (engine) audio();
    }
    if (m.names) {
      for (let key in names) {
        if (!m.names[key]) release(key);
        delete names[key];
      }
      Object.assign(names, m.names);
      render();
    }
    if (m.state) accept(m.state, m.action);
    if (m.asset) setSource(m.asset, m.url);
    if (m.health) {
      health = m.health;
      running = m.running;
      $("start").innerHTML =
        icon("radio") +
        (running
          ? "Output active"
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
      if (modal.open && $("topic").textContent === "Output")
        $("content").querySelector("p").textContent = health;
    }
    if (m.record) {
      rec = recorder((blob) => {
        if (ws.bufferedAmount > 12000000) ws.close();
        else ws.send(blob);
      });
    }
  };
}
window.onkeydown = (e) => {
  if (modal.open || e.repeat || e.target.tagName === "INPUT") return;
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
document.querySelector("nav").innerHTML = [
  "Studio",
  "Scoreboard",
  "Audio",
  "Sponsors",
  "Event",
  "Output",
]
  .map(
    (a, i) =>
      `<button onclick="${i ? "openPanel('" + a + "')" : "modal.close()"}">${icon(["panels-top-left", "trophy", "audio-lines", "megaphone", "layers", "radio"][i], 21)}${a}</button>`,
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
  try {
    s = { ...s, ...JSON.parse(localStorage.procast) };
    s.playing = false;
    s.sponsor = "";
  } catch {}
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
