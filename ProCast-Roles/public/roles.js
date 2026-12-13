const formats = ["Corner", "L-band", "Commercial"],
  graphics = ["Hide graphic", "Alive tracker", "Standings", "MVP", "Overall"];
let cue = 0,
  mode = 0,
  editor = 0,
  draft = null,
  uploading = false,
  cacheKey = "",
  pendingSave = false;
const images = new Map();
function assetUrl(id) {
  return "/creative/" + id;
}
function setDesk() {
  let stats = role === "stats";
  document.body.classList.toggle("points", stats);
  document.title =
    (stats ? "Points Table" : engine ? "Program" : "Ads + Switcher") +
    " • ProCast";
  $("desk").textContent = stats ? "Points Table" : "Ads + Switcher";
  $("match").disabled = stats;
  $("match").onclick = stats ? null : () => openPanel("Event");
}
function openPopup(title, html, wide = false) {
  $("topic").textContent = title;
  modal.className = wide ? "wide" : "";
  $("content").innerHTML = html + '<div id="error"></div>';
  if (!modal.open) modal.showModal();
}
function standingsDesk() {
  $("match").textContent = s.title;
  let table = standings(s),
    alive = s.teams.flatMap((t) => t.players).filter((p) => p.alive).length;
  $("scoreDesk").innerHTML =
    `<div class="row scoreHead"><div><h1>Points Table</h1><p>16 teams · ${alive} of 64 alive · ${s.history.length} archived matches</p></div><div class="fill"></div><button class="primary" onclick="eliminationDesk()">Log elimination</button><button ${s.undo ? "" : "disabled"} onclick="act('undo',${s.undo?.id || 0})">Undo score</button><button onclick="openPanel('Scoring')">Scoring rules</button><button onclick="exportScores()">Export CSV</button><button onclick="matchActions()">Match options</button></div>
 <div class="row graphicBar"><b>Program graphic</b>${graphics.map((n, i) => `<button class="${s.graphic === i ? "active" : ""}" onclick="act('graphic',${i})">${n}</button>`).join("")}<div class="fill"></div><small>${s.slate ? "Holding slate" : s.format === 2 && s.sponsor ? "Commercial playing" : s.sponsor ? "Sponsor • " + esc(s.sponsor) : "Program • " + esc(label(s.program))}</small></div>
 <p class="hint">Log elimination updates both players. Use Alive and + for manual corrections. Select a team to edit its logo and roster.</p><p class="hint">${s.kills
   .filter((k) => k.victim)
   .slice(0, 3)
   .map((k) => esc(k.name) + " → " + esc(k.victim))
   .join(" &nbsp; · &nbsp; ")}</p>
 <div class="rosters">${s.teams
   .map((t, i) => {
     let rank = table.findIndex((x) => x.i === i);
     return `<article class="squad"><div class="row"><button class="teamName" onclick="editRoster(${i})" title="Edit roster">${t.badge ? '<img class="badge" src="' + assetUrl(t.badge) + '" alt="">' : pad(i + 1)} &nbsp; ${esc(t.name)}</button><div class="fill"></div><small>#${rank + 1}</small><b>${table[rank].pts} pts</b></div>
 ${t.players.map((p, j) => `<div class="row person"><span title="${esc(p.name)}">${esc(p.name)}</span><button class="${p.alive ? "active" : "out"}" onclick="act('alive',${!p.alive},${i},${j})">${p.alive ? "Alive" : "Out"}</button><button aria-label="Remove kill" onclick="act('kill',-1,${i},${j})" ${p.k ? "" : "disabled"}>−</button><b>${p.k}</b><button aria-label="Add kill" onclick="act('kill',1,${i},${j})">+</button></div>`).join("")}</article>`;
   })
   .join("")}</div>`;
}
let editingRevision;
function editRoster(i) {
  editingRevision = s.revision;
  let t = s.teams[i];
  openPopup(
    "Team " + pad(i + 1),
    [t.name, ...t.players.map((p) => p.name)]
      .map(
        (value, j) =>
          `<label>${j ? "Player " + j : "Team name"}<input id="name${j}" ${!j && s.history.length ? "readonly title=Locked" : ""} maxlength="22" value="${esc(value)}"></label>`,
      )
      .join("") +
      `<label>Team logo · up to 4 MiB<input id="teamFile" type="file" accept="image/jpeg,image/png,image/webp"></label>
      ${t.badge ? '<label class="row"><input id="clearBadge" type="checkbox">Remove current logo</label>' : ""}
      <button class="primary" id="saveTeam" onclick="saveRoster(${i})">Save roster</button>`,
  );
}
async function saveRoster(i) {
  let values = Array.from({ length: 5 }, (_, j) => $("name" + j).value.trim());
  if (values.some((v) => !v)) return toast("Enter all five names");
  const file = $("teamFile").files?.[0];
  let badge = $("clearBadge")?.checked ? "" : s.teams[i].badge || "";
  if (file) {
    if (file.size > 4194304) return toast("Choose a file up to 4 MiB");
    $("saveTeam").disabled = true;
    uploading = true;
    try {
      await validateCreative(file, 0);
      const r = await fetch("/asset/team", {
        method: "POST",
        headers: { Authorization: "Bearer " + secret },
        body: file,
      });
      if (!r.ok) throw Error("Upload failed");
      badge = (await r.json()).id;
    } catch (e) {
      return toast(e.message);
    } finally {
      uploading = false;
      $("saveTeam").disabled = false;
    }
  }
  if (editingRevision !== s.revision)
    return toast("Scores changed. Reopen the roster.");
  act("roster", values, i, badge);
  modal.close();
}
function matchActions() {
  openPopup(
    "Match options",
    `<p>Archive only once all placements are final. Team names lock after the first archive. Overall standings follow team IDs.</p><button onclick="if(confirm('Archive this completed match and start the next?')){act('archive');modal.close()}">Archive & start next match</button><button onclick="if(confirm('Clear current kills and placements?')){act('reset');modal.close()}">Reset current match</button>`,
  );
}
function loadLibrary() {
  const badges = s.teams.map((t) => t.badge).filter(Boolean);
  const key = JSON.stringify([s.presets, badges]);
  if (cacheKey === key) return;
  cacheKey = key;
  const used = new Set(
    s.presets.flatMap((p) => p.assets.slice(0, 2)).filter(Boolean),
  );
  for (const id of badges) used.add(id);
  if (s.creative && s.format !== 2) used.add(s.creative);
  for (const id of images.keys()) if (!used.has(id)) images.delete(id);
  for (const id of used)
    if (!images.has(id)) {
      let img = new Image();
      img.src = assetUrl(id);
      images.set(id, img);
    }
  if (!engine)
    $("sponsorPicker").innerHTML = s.presets
      .map(
        (p, i) =>
          `<option value="${i}">${pad(i + 1)} · ${esc(p.name)}</option>`,
      )
      .join("");
  if (!engine) $("sponsorPicker").value = String(cue);
}
function selectSponsor(i) {
  cue = i;
  mode = s.presets[i].format;
  displayCue();
}
function displayCue() {
  let p = s.presets[cue];
  $("sponsorPicker").value = String(cue);
  $("adType").innerHTML = formats
    .map(
      (f, i) =>
        `<option value="${i}" ${mode === i ? "selected" : ""} ${i === 2 && !p.assets[i] ? "disabled" : ""}>${remoteMode && i === 2 ? "Full-screen MP4" : f}${p.assets[i] ? "" : i === 2 ? " · no MP4" : " · text"}</option>`,
    )
    .join("");
  const creative = p.assets[mode];
  const sample =
    mode === 2 && creative
      ? `<video aria-label="Silent ad preview" muted playsinline preload="auto" controls src="${assetUrl(creative)}"></video>`
      : thumb(p, mode);
  $("cueCard").innerHTML =
    sample +
    "<div><small>Preview · " +
    formats[mode] +
    "</small><b>" +
    esc(p.name) +
    "</b></div>";
  const preview = $("cueCard").querySelector("video");
  if (preview) {
    preview.muted = true;
    preview.play().catch(() => {});
  }
  liveStatus();
}
function thumb(p, n) {
  let id = p.assets[n];
  return id && n !== 2
    ? `<img src="${assetUrl(id)}" alt="">`
    : `<span class="monogram">${n === 2 ? icon("video") : esc(p.name.slice(0, 2).toUpperCase())}</span>`;
}
function liveStatus() {
  let active = !!s.sponsor;
  $("onAir").textContent = active
    ? "● Program · " + s.sponsor + " / " + formats[s.format]
    : "No ad on Program";
  if (rotation) $("onAir").textContent += " · Rotating";
  $("onAir").className = active ? "air" : "";
  $("endNow").disabled = !active && !rotation;
  const clip = remoteMode && mode === 2;
  $("showNow").textContent = clip ? "Review & play" : "Show";
  $("showNow").disabled =
    !!s.slate || (mode === 2 && !s.presets[cue].assets[2]);
  if (clip)
    $("onAir").textContent += " · Cleared MP4 only · No third-party video ads";
  $("adName").textContent = s.graphic ? "Points · " + graphics[s.graphic] : "";
}
function showNow() {
  const p = s.presets[cue];
  const clip = remoteMode && mode === 2;
  if (
    clip &&
    !confirm(
      "Play " +
        p.name +
        " full screen with audio? YouTube restricts third-party video ads and bumpers. Confirm this is permitted program content, you have the rights and any required disclosures are set.",
    )
  )
    return;
  if (mode === 2 && !p.assets[2]) return toast("Save a commercial first");
  $("cueCard").querySelector("video")?.pause();
  $("showNow").blur();
  stopRotation();
  act("show", cue, mode, p.version, ...(clip ? ["cleared-program-clip"] : []));
}
function endNow() {
  $("endNow").blur();
  stopRotation();
  if (s.sponsor) act("hide", s.started);
}
function openLibrary(i = cue, force = false) {
  if (uploading || pendingSave) return;
  if (
    !force &&
    modal.open &&
    draft?.dirty &&
    !confirm("Discard unsaved changes?")
  )
    return;
  editor = i;
  draft = structuredClone(s.presets[i]);
  let locked = !!s.sponsor && s.slot === i;
  openPopup(
    "Sponsor setup",
    `<p>Save all creatives in advance. Select a sponsor on the switcher and press Show to put its default ad on Program.</p>
 <div class="library"><div class="brands">${s.presets.map((p, k) => `<button class="${k === i ? "active" : ""}" onclick="openLibrary(${k})">${thumb(p, p.format)}<span>${esc(p.name)}<small>${s.slot === k ? "ON PROGRAM" : formats[p.format] + (p.assets[p.format] ? " · saved" : " · text")}</small></span></button>`).join("")}</div>
 <div class="editForm"><div class="row"><b>Sponsor ${pad(i + 1)}</b><div class="fill"></div><small>${locked ? "End placement to edit" : "Setup only · off air"}</small></div>
 <fieldset ${locked ? "disabled" : ""} id="editorFields"><label>Sponsor name<input id="sponsorName" value="${esc(draft.name)}" maxlength="35" oninput="draft.dirty=true"></label>
 <label>Default ad<select id="defaultMode" onchange="draft.dirty=true">${formats.map((n, j) => `<option ${draft.format === j ? "selected" : ""}>${n}</option>`).join("")}</select></label>
 ${formats.map((n, j) => `<div class="assetLine"><div id="asset${j}"></div><label>${n}<small>${["PNG, JPG or WebP logo", "Transparent 16:9 overlay or logo", "MP4 video · 80 MB maximum"][j]}</small><input id="upload${j}" type="file" accept="${j === 2 ? "video/mp4" : "image/png,image/jpeg,image/webp"}" onchange="draft.dirty=true;previewAsset(${j})"></label><button title="Clear creative" onclick="clearAsset(${j})">×</button></div>`).join("")}
 <div class="row"><button class="primary" id="saveAd" onclick="saveSponsor()">Save sponsor</button><button onclick="modal.close()">Close</button><span id="saving"></span></div></fieldset>
 <small>Without an image, Corner and L-band show the sponsor name. Uploaded files stay on this host.</small></div></div>
 <div class="row"><button onclick="report()">CSV</button><button onclick="pdfReport(this)">PDF report</button><button onclick="rotateAds()">Rotate saved ads</button><input aria-label="Rotation seconds" style="max-width:85px" id="secondsAd" type="number" min="5" max="600" value="20"><small>seconds · starts on Program</small></div>`,
    true,
  );
  formats.forEach((_, j) => previewAsset(j));
}
const tempUrls = new Map();
function previewAsset(j) {
  if (tempUrls.has(j)) {
    URL.revokeObjectURL(tempUrls.get(j));
    tempUrls.delete(j);
  }
  const f = $("upload" + j).files[0];
  if (f) tempUrls.set(j, URL.createObjectURL(f));
  let url = f
    ? tempUrls.get(j)
    : draft.assets[j]
      ? assetUrl(draft.assets[j])
      : "";
  $("asset" + j).innerHTML = url
    ? j === 2
      ? `<video muted controls preload="metadata" src="${url}"></video>`
      : `<img src="${url}" alt="Selected asset">`
    : icon(j === 2 ? "video" : "upload");
}
function clearAsset(j) {
  draft.dirty = true;
  draft.assets[j] = "";
  $("upload" + j).value = "";
  previewAsset(j);
}
async function validateCreative(file, j) {
  if (file.size > 80 * 1024 * 1024 || !file.size)
    throw Error("Choose a non-empty file of up to 80 MB");
  let url = URL.createObjectURL(file);
  try {
    if (j !== 2) {
      let im = new Image();
      im.src = url;
      await im.decode();
      if (im.naturalWidth * im.naturalHeight > 25000000)
        throw Error("Use an image below 25 megapixels");
    } else
      await new Promise((yes, no) => {
        let v = document.createElement("video"),
          timer = setTimeout(() => no(Error("Video load timed out")), 15000);
        v.muted = true;
        v.onloadeddata = () => {
          clearTimeout(timer);
          if (v.videoWidth) yes();
          else no(Error("No video track"));
        };
        v.onerror = () => {
          clearTimeout(timer);
          no(Error("Cannot decode video"));
        };
        v.src = url;
      });
  } finally {
    URL.revokeObjectURL(url);
  }
}
async function saveSponsor() {
  if (uploading || pendingSave) return;
  const files = formats.map((_, j) => $("upload" + j).files[0]);
  let name = $("sponsorName").value.trim(),
    format = $("defaultMode").selectedIndex;
  if (
    !name ||
    s.presets.some(
      (p, i) => i !== editor && p.name.toLowerCase() === name.toLowerCase(),
    )
  )
    return toast("Enter a unique sponsor name");
  if (format === 2 && !files[2] && !draft.assets[2])
    return toast("Add an MP4 first");
  if (ws?.readyState !== 1) return toast("Reconnect to the server");
  uploading = true;
  $("editorFields").disabled = true;
  try {
    const assets = [...draft.assets];
    for (let [j, file] of files.entries())
      if (file) {
        $("saving").textContent = "Saving " + formats[j] + "…";
        await validateCreative(file, j);
        const response = await fetch("/asset/" + (j === 2 ? "ad" : "logo"), {
          method: "POST",
          headers: { Authorization: "Bearer " + secret },
          body: file,
        });
        if (!response.ok)
          throw Error("Upload failed (" + response.status + ")");
        assets[j] = (await response.json()).id;
      }
    if (ws?.readyState !== 1) throw Error("Disconnected. Reconnect and retry.");
    pendingSave = true;
    $("saving").textContent = "Saving…";
    act("preset", { name, assets, format, version: draft.version }, editor);
  } catch (e) {
    saveFailed();
    toast(e.message);
  } finally {
    uploading = false;
  }
}
function saveFailed() {
  pendingSave = false;
  if ($("editorFields")) {
    $("editorFields").disabled = false;
    $("saving").textContent = "";
  }
}
function savedSlot(i) {
  if (pendingSave && i === editor) {
    pendingSave = false;
    selectSponsor(i);
    openLibrary(i, true);
    $("saving").textContent = "Saved ✓";
  }
}
function rotateAds() {
  let interval = +$("secondsAd").value;
  if (!Number.isInteger(interval) || interval < 5 || interval > 600)
    return toast("Choose 5 to 600 seconds");
  if (s.slate) return toast("Resume Program first");
  const list = s.presets
    .map((p, i) => (p.version && (!remoteMode || p.format !== 2) ? i : -1))
    .filter((i) => i >= 0);
  if (list.length < 2) return toast("Save at least two eligible sponsors");
  act("rotate", interval);
  modal.close();
}
let clipWatch;
function updateCreative() {
  clearInterval(clipWatch);
  ad.onended = null;
  ad.onerror = null;
  ad.pause();
  if (!s.sponsor || s.format !== 2) return;
  let stamp = s.started;
  function finish() {
    if (stamp === s.started && (engine || (!running && role === "switcher")))
      act(engine ? "hide" : "commercialEnd", stamp);
  }
  let cursor = -1,
    progress = performance.now();
  clipWatch = setInterval(() => {
    if (ad.currentTime !== cursor) {
      cursor = ad.currentTime;
      progress = performance.now();
    }
    if (performance.now() - progress > 5000) {
      clearInterval(clipWatch);
      finish();
    }
  }, 500);
  ad.onended = finish;
  ad.onerror = () => {
    toast("Cannot decode commercial");
    finish();
  };
  ad.src = assetUrl(s.creative);
  ad.play().catch((e) => {
    if (stamp === s.started && e.name !== "AbortError") {
      toast("Video playback blocked");
      finish();
    }
  });
}
function drawPlacement(c) {
  if (!s.sponsor) return;
  if (s.format === 2) {
    if (ad.readyState >= 2 && !ad.ended) {
      c.drawImage(ad, 0, 0, 1920, 1080);
      return !ad.paused;
    }
    return;
  }
  let logo = images.get(s.creative),
    ready = logo?.naturalWidth > 0;
  if (s.format === 1) {
    if (ready && Math.abs(logo.width / logo.height - 16 / 9) < 0.04) {
      c.drawImage(logo, 0, 0, 1920, 1080);
      return true;
    }
    box(c, 0, 0, 110, 1080, "#172030");
    box(c, 0, 963, 1920, 117, "#172030");
  }
  let x = s.format === 1 ? 145 : 1485,
    y = s.format === 1 ? 964 : 18;
  box(c, x, y, 394, 108, "#0b1019e8");
  if (ready) {
    let r = Math.min(370 / logo.width, 94 / logo.height);
    c.drawImage(
      logo,
      x + 197 - (logo.width * r) / 2,
      y + 54 - (logo.height * r) / 2,
      logo.width * r,
      logo.height * r,
    );
  } else {
    c.font = "bold 34px Arial";
    c.fillStyle = "white";
    c.fillText(s.sponsor, x + 18, y + 67, 358);
  }
  return ready || !s.creative;
}
function drawBadge(c, t, x, y, size) {
  const logo = images.get(t.badge);
  if (logo?.naturalWidth) {
    const k = Math.min(size / logo.width, size / logo.height);
    c.drawImage(
      logo,
      x + (size - logo.width * k) / 2,
      y + (size - logo.height * k) / 2,
      logo.width * k,
      logo.height * k,
    );
  } else {
    box(c, x, y, size, size, "#334151");
    text(
      c,
      t.name.slice(0, 2).toUpperCase(),
      x + 3,
      y + size * 0.7,
      size * 0.46,
      "#bcf663",
    );
  }
}
function playerOptions(victim, exclude = -1) {
  return s.teams
    .map((t, i) =>
      i === exclude
        ? ""
        : t.players
            .map((p, j) =>
              victim && !p.alive
                ? ""
                : `<option value="${4 * i + j}">${pad(i + 1)} · ${esc(t.name)} / ${esc(p.name)}${p.alive ? "" : " (out)"}</option>`,
            )
            .join(""),
    )
    .join("");
}
function eliminationDesk() {
  openPopup(
    "Log elimination",
    `<p>A single update marks the victim out and awards the kill. A delayed kill can be credited to an eliminated player.</p>
    <label>Eliminated player<select id="victim" onchange="chooseKiller()"><option value="">Select a player</option>${playerOptions(true)}</select></label>
    <label>Scoring player<select id="killer" disabled></select></label>
    <button class="primary" onclick="logElimination()">Apply elimination</button>`,
  );
}
function chooseKiller() {
  const v = $("victim").value;
  $("killer").disabled = v === "";
  $("killer").innerHTML =
    '<option value="">Select a player</option><option value="-1">Zone / no kill</option>' +
    playerOptions(false, Math.floor(+v / 4));
}
function logElimination() {
  const v = $("victim").value,
    k = $("killer").value;
  if (!v || !k) return toast("Select both players or choose Zone");
  act(
    k === "-1" ? "alive" : "eliminate",
    k === "-1" ? false : +k,
    Math.floor(+v / 4),
    +v % 4,
  );
  modal.close();
}
