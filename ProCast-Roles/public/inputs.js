const publishers = new Set(),
  blockedPhones = new Set();
let sourceSession = "",
  joinCode = "",
  queue = [],
  removable = [],
  phoneSlots = [],
  vitals = {},
  webLink = null,
  kinds = {},
  remoteInput = null,
  wifi = null;
let takeAfterReview = null;
function sourceUpdate(m) {
  if (m.link) sourceSession = m.link;
  if (m.blocked) {
    blockedPhones.clear();
    for (const n of m.blocked) blockedPhones.add(n);
    if (takeAfterReview !== null && !blockedPhones.has(takeAfterReview)) {
      const n = takeAfterReview;
      takeAfterReview = null;
      if (s.preview === n && last[n] && Date.now() - last[n] < 1500) {
        act("take", n);
        modal.close();
      }
    }
  }
  if (m.clearFeed) {
    release(m.clearFeed);
    oldFrame = null;
  }
  if (m.requests) {
    queue = m.requests;
    joinCode = m.roomCode;
    removable = m.removable;
    phoneSlots = m.phoneSlots || [];
    webLink = m.guest;
    kinds = m.kinds || {};
    remoteInput = m.remoteInput;
    wifi = m.wifi;
    $("inputButton").textContent = queue.length
      ? "Requests (" + queue.length + ")"
      : "+ Sources";
    $("inputButton").classList.toggle("primary", !!queue.length);
    wifiPanel();
  }
  if (m.vitals) vitals = m.vitals;
  if (m.requests || m.names || m.vitals || m.blocked) sourceList();
  if (role === "switcher" && !engine) {
    const issues = phoneSlots.filter((n) => phoneIssue(vitals[n]));
    $("phoneSummary").hidden = !phoneSlots.length;
    $("phoneSummary").textContent =
      phoneSlots.length +
      " guests · " +
      blockedPhones.size +
      " to review" +
      (issues.length ? " · " + issues.length + " alerts" : "");
    $("phoneSummary").classList.toggle("attention", issues.length > 0);
  }
}
function phoneIssue(h) {
  return (
    h &&
    (h.stale ||
      h.visible === false ||
      h.age == null ||
      h.age > 1800 ||
      (h.battery != null && h.battery <= 20) ||
      h.temp >= 430 ||
      h.rtt >= 250 ||
      h.queue >= 500000)
  );
}
function inputDesk() {
  openPopup(
    "Sources",
    `<div class="inputPanel"><div id="approvalList"></div>
    <div class="row"><strong>Local input</strong><div class="fill"></div><small>Chrome · no microphone</small></div>
    <input id="sourceName" placeholder="Source name, e.g. Match replay" maxlength="20">
    <div class="row"><button class="primary" onclick="publishSource()">Share a tab</button>
    <button onclick="publishSource(null,'camera')">Camera</button>
    <button onclick="publishSource(null,'both')">Camera + Screen</button>
    <button onclick="$('clipInput').click()">Loop a video</button>
    <input hidden id="clipInput" type="file" accept="video/*" onchange="if(this.files[0])publishSource(this.files[0]);this.value=''"></div>
    <div class="row"><small>Camera inset</small><select id="insetPosition" aria-label="Camera inset position"><option value="br">Bottom right</option><option value="bl">Bottom left</option><option value="tr">Top right</option><option value="tl">Top left</option></select></div>
    <small>Screen uses one game tab. Enable tab audio if needed. Camera + Screen uses one slot.</small>
    ${
      joinCode
        ? `<div id="webPanel"></div><div class="row"><strong>Phone inputs · iOS / Android</strong><div class="fill"></div> Room <b class="room">${esc(joinCode)}</b></div><div id="remotePanel"></div><div id="wifiPanel"></div>
    <small>Approve known guests only. Check the selected video in Preview and return here to confirm. USB works separately via Connect-Observer.command.</small>`
        : ""
    }
    <div id="sourceList"></div></div>`,
    true,
  );
  wifiPanel();
  sourceList();
  if (joinCode) act("networks");
}
function remoteInvite() {
  if (!remoteInput?.host || !remoteInput.token) return "";
  return [
    "PC51",
    remoteInput.host + ":" + remoteInput.port,
    remoteInput.pin,
    joinCode,
    remoteInput.token,
  ].join("|");
}
async function copyRemoteInvite() {
  const value = remoteInvite();
  if (!value) return;
  try {
    await navigator.clipboard.writeText(value);
    toast("Invite copied. Send privately to your observers.");
  } catch {
    if (remoteInvite() === value)
      prompt("Copy this private observer invite", value);
  }
}
function remotePanel() {
  const panel = $("remotePanel");
  if (!panel || !remoteInput) return;
  const { choices, host, port, starting } = remoteInput;
  panel.innerHTML =
    `<div class="row"><strong>Remote phones</strong><div class="fill"></div><small>4G / 5G · Other Wi-Fi</small></div>` +
    (host
      ? `<div class="row"><code>${esc(host)}:${port}</code><div class="fill"></div>
   <button class="primary" onclick="copyRemoteInvite()">Copy APK invite</button>
   <button onclick="if(confirm('Disconnect all remote phones and expire this invite?'))act('remote',false)">Turn off remote</button></div>
   <small>Send privately to trusted observers. In Observer V5.6 paste the invite and tap Test connection. Turning off remote expires the invite for everyone.</small>`
      : starting
        ? "Starting remote input…"
        : `<small>Connect the Mac and phone through Tailscale. Match the selected IP with the Mac’s Tailscale address. No router setup.</small>
   <div class="row">${
     choices.length
       ? `<select id="remoteIP" aria-label="Mac tunnel address">${choices.map((ip) => `<option>${esc(ip)}</option>`).join("")}</select>
   <button class="primary" onclick="act('remote',$('remoteIP').value)">Enable remote</button>`
       : `<small>No private tunnel detected</small><button onclick="window.open('https://tailscale.com/download','_blank','noopener,noreferrer')">Get Tailscale</button>`
   }
   <button onclick="act('networks')">Refresh</button></div>`);
}
async function copyWeb(internet) {
  const link = internet ? webLink?.url : webLink?.local;
  if (!link) return;
  try {
    await navigator.clipboard.writeText(link);
    toast(internet ? "Guest link copied" : "Link for this Mac copied");
  } catch {
    prompt("Copy this private web link", link);
  }
}
function webPanel() {
  const panel = $("webPanel");
  if (!panel || !webLink) return;
  const { local, url, connecting, starting, approval, port, relays } = webLink;
  panel.innerHTML =
    `<div class="row"><strong>Web link · Browser, iOS or Android</strong><div class="fill"></div><small>Camera / Screen / Both</small></div>` +
    (!local
      ? starting
        ? "Starting guest page…"
        : `<div class="row"><button class="primary" onclick="act('guest','local')">Enable web link</button><small>Start on this Mac, then enable internet access if needed.</small></div>`
      : `<div class="row"><button onclick="window.open(webLink.local,'_blank','noopener,noreferrer')">Test on this Mac</button>
    <button onclick="copyWeb(false)">Copy local link</button>
    <button onclick="if(confirm('Disconnect all web guests and expire their links?'))act('guest',false)">Turn off web</button></div>
    ${relays ? `<div class="row"><strong>Cloud relay</strong><small>Primary ${relays[0] ? "connected" : "offline"} · Backup ${relays[1] ? "connected" : "offline"}</small></div>` : ""}
    ${url ? `<div class="row"><button class="primary" onclick="copyWeb(true)">Copy internet link</button><button onclick="act('guest','probe')">Test internet link</button></div><div class="row"><small>${esc(webLink.check || "Share privately. No Tailscale needed on guest devices.")}</small></div>` : connecting ? `<small>${relays ? "Connecting to cloud servers…" : "Waiting for Tailscale Funnel…"}</small>${approval ? `<button onclick="window.open(webLink.approval,'_blank','noopener,noreferrer')">Authorize Funnel on Mac</button>` : ""}` : `<div class="row"><button onclick="enableInternet()">Enable internet link</button><small>Use configured cloud relays, Tailscale Funnel or an HTTPS proxy.</small></div>`}
     <small>Guest port ${port} · For Android gameplay, open the internet link in Chrome and select Android game. For no APK, choose Capture card on a supported browser.</small>`);
}
function enableInternet() {
  if (
    confirm(
      "Make the guest page public via your configured cloud relays, proxy or Tailscale Funnel? Use an unused port. Guests need a private invite and your approval to send video.",
    )
  )
    act("guest", "internet");
}
async function copyAppleInvite(){
  if(!wifi?.host||!wifi.fingerprint||!joinCode)return;
  const link="procastios://join?host="+wifi.host+"&port="+wifi.port+"&pin="+wifi.fingerprint+"&room="+joinCode;
  try{await navigator.clipboard.writeText(link);toast("Private iPhone invite copied. Open in ProCast on the same Wi-Fi.");}
  catch{prompt("Copy private iPhone invite",link);}
}
function wifiPanel() {
  webPanel();
  remotePanel();
  const panel = $("wifiPanel");
  if (!panel || !wifi) return;
  panel.innerHTML = wifi.host
    ? `<div class="row"><strong>Wi-Fi on</strong><code>${esc(wifi.host)}:${wifi.port}</code><div class="fill"></div>
 <button onclick="if(confirm('Disconnect all Wi-Fi phones?'))act('wifi',false)">Turn off Wi-Fi input</button></div>
 <div class="row">Pairing code <code>${wifi.pin.match(/.{4}/g).join(" ")}</code><button onclick="navigator.clipboard.writeText(wifi.pin).then(()=>toast('Pairing code copied')).catch(()=>toast('Copy the code manually'))">Copy</button></div>
 <button class="primary" onclick="copyAppleInvite()">Copy iPhone join link</button>
 <small>Use the signed ProCast iOS app for direct gameplay. Find studio on the phone or enter this address. Use a trusted private network. Keep the room code private.</small>`
    : wifi.starting
      ? "Starting Wi-Fi…"
      : wifi.choices.length
        ? `<div class="row"><select aria-label="Private network" id="lanIP">${wifi.choices.map((ip) => `<option>${esc(ip)}</option>`).join("")}</select><button onclick="act('wifi',$('lanIP').value)">Enable Wi-Fi inputs</button></div><small>Choose the Mac address on the same Wi-Fi as your phones. Only the observer port opens on that network.</small>`
        : "<small>Connect the Mac to a private network, then reopen Sources. USB is still available.</small>";
}
function phoneHealth(n) {
  let h = vitals[n];
  if (!h) return "Waiting for phone status";
  const fmt = (v, u) => (v == null ? "—" : v + u);
  return [
    h.transport === "Remote" &&
    ["Mobile", "Wi-Fi", "Ethernet"].includes(h.network)
      ? "Remote / " + h.network
      : h.transport,
    h.profile || "—",
    h.stale ? "No telemetry" : h.visible ? "Visible" : "Paused",
    fmt(h.battery, "%") + (h.charging ? " charging" : ""),
    h.temp == null ? "—" : (h.temp / 10).toFixed(1) + "°C battery",
    fmt(h.rtt, " ms RTT"),
    fmt(h.kbps, " kbps"),
    fmt(h.fps, " fps"),
    ...(h.pacing
      ? [
          h.pacing.bufferedMs + " / " + h.pacing.reserveMs + " ms queued",
          h.pacing.late + " late",
          h.pacing.skipped + " skipped",
          h.pacing.resets + " resyncs",
        ]
      : []),
    h.age == null || h.age > 1800 ? "No recent frame" : "Video OK",
    h.audioState || (h.audio ? "Audio capture on" : "No audio recorder"),
  ]
    .map(esc)
    .join(" · ");
}
function modeLabel(mode) {
  return mode === "both"
    ? "Camera + Screen"
    : mode === "camera"
      ? "Camera"
      : "Screen";
}
function isBGMI(n) {
  return (
    !kinds[n]?.web &&
    kinds[n]?.game !== "iOS screen" && kinds[n]?.game !== "PUBG Mobile" &&
    (kinds[n]?.mode || "screen") === "screen"
  );
}
function sourceList() {
  if (!$("sourceList")) return;
  $("approvalList").innerHTML = queue
    .map(
      ({ name, id, remote, web, mode, game }) =>
        `<div class="row"><b>${esc(name)}</b><small>${web ? "Web" : game==="iOS screen"?"iPhone / iPad":remote ? "Remote APK" : "APK"} · ${modeLabel(mode)}${game && mode !== "camera" ? " · " + esc(game) : ""}</small><div class="fill"></div><button onclick="act('admit','${id}',false)">Reject</button><button class="primary" onclick="act('admit','${id}',true)">Approve</button></div>`,
    )
    .join("");
  $("sourceList").innerHTML = Object.keys(names)
    .map(
      (
        n,
      ) => `<div class="row"><small>${pad(n)}</small><b>${esc(names[n])}</b>${kinds[n] ? `<small>${kinds[n].web ? "Web" : "APK"} · ${modeLabel(kinds[n].mode)}${kinds[n].game && kinds[n].mode !== "camera" ? " · " + esc(kinds[n].game) : ""}</small>` : ""}<div class="fill"></div>
 <small>${blockedPhones.has(+n) ? "Preview only" : +n === s.program ? "Program" : +n === s.preview ? "Preview" : "Standby"}</small>
 <button onclick="act('preview',${n});modal.close()">Preview</button>
 ${blockedPhones.has(+n) && +n === s.preview ? `<button class="primary" onclick="confirmPhone(${n})">Confirm ${isBGMI(n) ? "BGMI" : "video"}</button>` : ""}
 ${frames[n]?.bitmap ? `<button onclick="rotateSource(${n})">Rotate 90° · ${sourceTurn(n) * 90}°</button>` : ""}
 ${blockedPhones.has(+n) && +n === s.preview ? `<button class="primary" onclick="confirmPhone(${n},true)">Confirm &amp; Take</button>` : ""}
 ${removable.includes(+n) ? `<button onclick="act('remove',${n},names[${n}])">Stop</button>` : ""}
 ${phoneSlots.includes(+n) ? `<small class="phoneHealth ${phoneIssue(vitals[n]) ? "attention" : ""}">${phoneHealth(n)}</small>` : ""}</div>`,
    )
    .join("");
}
function confirmPhone(n, take = false) {
  if (!last[n] || Date.now() - last[n] > 1500)
    return toast("Wait for a fresh preview");
  if (
    confirm(
      "I checked " +
        names[n] +
        (isBGMI(n)
          ? " in Preview. Only BGMI is visible and the observer chose single-app sharing."
          : " in Preview. I have permission to broadcast this " +
            modeLabel(kinds[n]?.mode) +
            " and checked for private content."),
    )
  )
    {
      takeAfterReview = take ? n : null;
      act("verifyPhone", n, names[n]);
      if (take) setTimeout(() => { if (takeAfterReview === n) takeAfterReview = null; }, 3000);
    }
}
function publishSource(file = null, mode = "screen") {
  const name =
    $("sourceName").value.trim() || "Input " + (Object.keys(names).length + 1);
  if (
    !/^[a-zA-Z0-9 _-]{1,20}$/.test(name) ||
    Object.values(names).includes(name)
  )
    return toast("Choose a unique name with letters, digits, spaces, - or _");
  let stop;
  stop = startPublisher({
    mode,
    file,
    corner: $("insetPosition").value,
    hello: ["source", secret, name, sourceSession],
    allowAudio: () => !s.slate && names[s.program] === name,
    notice: (message) => {
      if ($("sourceName")) $("sourceName").value = "";
      toast(message);
    },
    ended: (message) => {
      publishers.delete(stop);
      if (message) toast(message);
    },
  });
  publishers.add(stop);
}
function stopInputs() {
  for (const stop of publishers) stop();
}
window.addEventListener("pagehide", stopInputs);
