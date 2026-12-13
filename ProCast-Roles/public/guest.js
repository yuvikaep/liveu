"use strict";
const byId = (id) => document.getElementById(id),
  mirrorStart = location.hostname==="127.0.0.1" && location.hash.endsWith("&mirror"),
  token = location.hash.slice(1,mirrorStart?-7:undefined),
  choices = document.querySelectorAll("[data-mode]"),
  pathSelect = byId("path"),
  android = /Android/i.test(navigator.userAgent),
  canShare = !!navigator.mediaDevices?.getDisplayMedia,
  canOpen =
    location.protocol === "https:" &&
    ["", "443", "8443"].includes(location.port),
  valid = /^[a-f0-9]{48}$/.test(token),
  notice = (msg) => (byId("status").textContent = msg);
let selected = "camera",
  stopSharing,
  scanning = false;
function choose(mode) {
  const path = pathSelect.value,
    ios=path==="ios",mirror=path==="mirror",native = path === "android" || ios,
    card = path === "card",
    web = path === "web";
  selected = mode;
  for (const button of choices) {
    button.disabled = ios ? button.dataset.mode!=="screen" : web
      ? button.dataset.mode !== "camera" && !canShare
      : button.dataset.mode === "camera";
    button.setAttribute("aria-pressed", String(button.dataset.mode === mode));
  }
  byId("nativeOptions").hidden = !native || ios;
  byId("mirrorTip").hidden=!mirror;
  byId("appleTip").hidden=!ios;
  byId("cardOptions").hidden = !card;
  byId("cameraLabel").hidden = card || mode === "screen";
  byId("faceLabel").hidden = mode !== "both";
  byId("cornerLabel").hidden = mode !== "both" || native;
  byId("cardAudioBox").hidden = !byId("sound").checked;
  byId("soundLabel").hidden = mode === "camera";
  byId("hint").textContent = ios?(canOpen?"Open your invitation in ProCast Observer on the phone.":"Use the private HTTPS guest invite or copy the iPhone join link from Sources on the Mac."):mirror?"Share the mirrored game window, with optional Mac webcam. Only audio supplied by the selected window is accepted.":native
    ? canOpen
      ? "Your name and selections will open in Observer. Check the studio address before sharing."
      : "For Android use the full internet link from your director. This local link works on this Mac."
    : card
      ? "Select a capture card and optionally a separate face camera. No phone app required."
      : !canShare
        ? "This browser supports camera only. For gameplay, choose Android game or use a compatible capture card on a computer."
        : mode === "camera"
          ? "Use your camera without microphone audio."
          : "Choose a single tab or window. For game audio, share a tab with audio. Entire screens are blocked.";
  byId("preview").textContent = ios?"Open ProCast for iOS":native ? "Open Observer" : "Preview privately";
  byId("preview").disabled = native && !canOpen;
  byId("install").disabled = byId("copyInvite").disabled = !canOpen;
}
for (const b of choices) b.onclick = () => choose(b.dataset.mode);
pathSelect.onchange = () =>
  choose(pathSelect.value === "web" ? "camera" : "screen");
byId("sound").onchange = () => choose(selected);
if (android && !canShare && canOpen) pathSelect.value = "android";
if(/iPhone|iPad|iPod/i.test(navigator.userAgent)||navigator.platform==="MacIntel"&&navigator.maxTouchPoints>1)pathSelect.value="ios";
if(mirrorStart){pathSelect.value="mirror";byId("name").value="PUBG iPhone";document.querySelector("h1").textContent="Test your iPhone feed";}
pathSelect.onchange();
if (!valid) {
  byId("setup").disabled = true;
  notice("Open the complete link from your director.");
}
function androidIntent(name) {
  const options = {
    invite: location.origin + "/#" + token,
    observer: name,
    mode: selected,
    game: byId("game").value,
    camera: byId("camera").value,
    audio: byId("sound").checked ? "on" : "off",
  };
  return (
    "intent://join#Intent;scheme=procast;package=net.procast.studio;" +
    Object.entries(options)
      .map(([k, v]) => "S." + k + "=" + encodeURIComponent(v))
      .join(";") +
    ";end"
  );
}
byId("copyInvite").onclick = async () => {
  try {
    await navigator.clipboard.writeText(location.origin + "/#" + token);
    notice("Private link copied. Paste into the Observer invite field.");
  } catch {
    notice("Copy the full link from your browser address bar.");
  }
};
byId("install").onclick = async () => {
  try {
    const r = await fetch("/observer.apk", {
      method: "POST",
      headers: { Authorization: "Bearer " + token },
      redirect: "error",
      credentials: "omit",
    });
    if (
      !r.ok ||
      r.headers.get("content-type") !==
        "application/vnd.android.package-archive"
    )
      throw Error();
    const a = document.createElement("a");
    a.download = "ProCast-Observer-V5.6.apk";
    a.href = URL.createObjectURL(await r.blob());
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
    notice(
      "After installing the signed test app, return here and select Open Observer.",
    );
  } catch {
    notice(
      "Download unavailable. Ask your director for the signed V5.6 APK or a new link.",
    );
  }
};
function deviceMenu(id, items) {
  const menu = byId(id),
    was = menu.value;
  menu.length = 1;
  for (const d of items)
    if (
      d.deviceId &&
      d.label &&
      !["default", "communications"].includes(d.deviceId)
    )
      menu.add(new Option(d.label, d.deviceId));
  if (items.some((d) => d.deviceId === was)) menu.value = was;
}
async function scan(sound) {
  if (scanning) return;
  scanning = true;
  const setup = byId("setup");
  setup.disabled = true;
  try {
    const devices = navigator.mediaDevices;
    if (!devices?.enumerateDevices || !devices.getUserMedia) throw Error();
    let items = await devices.enumerateDevices();
    if (
      !items.some(
        (d) => d.kind === (sound ? "audioinput" : "videoinput") && d.label,
      )
    ) {
      if (
        sound &&
        !confirm(
          "To show device names Chrome may briefly activate your default microphone. The discovery stream is stopped immediately and never sent or recorded. Continue?",
        )
      )
        return;
      const stream = await devices.getUserMedia({
        video: !sound,
        audio: sound,
      });
      stream.getTracks().forEach((t) => t.stop());
      items = await devices.enumerateDevices();
    }
    if (sound) {
      const list = items.filter(
        (d) => d.kind === "audioinput" && cardSoundName(d.label),
      );
      deviceMenu("cardAudio", list);
      byId("cardConsent").checked = false;
      notice(
        byId("cardAudio").length > 1
          ? "Choose the capture card audio and verify the label."
          : "No identifiable capture audio input. Check the card or switch off game audio.",
      );
    } else {
      const list = items.filter((d) => d.kind === "videoinput");
      deviceMenu("cardVideo", list);
      deviceMenu("faceDevice", list);
      notice("Select the capture card under Gameplay video.");
    }
  } catch {
    notice(
      "Cannot list devices. Check the connected inputs and browser permission.",
    );
  } finally {
    scanning = false;
    setup.disabled = !valid;
  }
}
byId("scan").onclick = () => scan(false);
byId("scanSound").onclick = () => scan(true);
byId("cardAudio").onchange = () => (byId("cardConsent").checked = false);
function level(value) {
  byId("level").value = Math.round(Math.sqrt(Math.max(0, value)) * 100);
  byId("signal").textContent =
    value < 0 ? "No audio track" : value > 0.003 ? "Sound detected" : "Silent";
}
byId("preview").onclick = () => {
  const name = byId("name").value.trim();
  if (!/^[a-zA-Z0-9 _-]{1,20}$/.test(name))
    return notice("Use 1–20 letters, numbers, spaces, - or _ for your name.");
  if(pathSelect.value==="ios"){
    if(!canOpen||!valid)return;
    const options=new URLSearchParams({invite:location.origin+"/#"+token,name,audio:byId("sound").checked?"1":"0"});
    notice("If the app is missing, use the mirrored window option on your Mac.");
    location.href="procastios://join?"+options;
    return;
  }
  if (pathSelect.value === "android") {
    if (!canOpen || !valid) return;
    notice(
      "If Observer does not open, install V5.6 or copy the link into the app.",
    );
    location.href = androidIntent(name);
    return;
  }
  const sound = selected !== "camera" && byId("sound").checked;
  let card = null;
  if (pathSelect.value === "card") {
    card = {
      video: byId("cardVideo").value,
      face: byId("faceDevice").value,
      audio: sound ? byId("cardAudio").value : "",
    };
    if (!card.video)
      return notice("List video inputs and select your capture card.");
    if (selected === "both" && (!card.face || card.face === card.video))
      return notice("Choose a different camera for your face.");
    if (sound && (!card.audio || !byId("cardConsent").checked))
      return notice(
        "Select and confirm the card audio, or switch off game audio.",
      );
  }
  byId("setup").hidden = true;
  byId("stop").hidden = false;
  byId("audioPanel").hidden = !sound;
  level(-1);
  notice("Waiting for permission…");
  stopSharing = startPublisher({
    mode: selected,
    card,
    sound,
    level,
    guest: true,
    mirror:pathSelect.value==="mirror",
    canvas: document.querySelector("canvas"),
    camera: byId("camera").value,
    corner: byId("corner").value,
    hello: ["join", token, name, crypto.randomUUID(), 5, selected],
    notice,
    ready(connect) {
      byId("empty").hidden = true;
      byId("join").hidden = false;
      notice("Private preview · No video sent");
      byId("join").onclick = () => {
        byId("join").hidden = true;
        notice("Connecting…");
        connect();
      };
      if (innerWidth < 791) byId("join").scrollIntoView?.({ block: "center" });
    },
    ended(msg) {
      byId("setup").hidden = false;
      byId("join").hidden = true;
      byId("stop").hidden = true;
      byId("empty").hidden = false;
      byId("audioPanel").hidden = true;
      notice(msg || "Sharing stopped");
    },
  });
};
byId("stop").onclick = () => stopSharing?.();
addEventListener("pagehide", () => stopSharing?.());
