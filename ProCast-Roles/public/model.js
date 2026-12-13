function initial() {
  return {
    history: [],
    revision: 0,
    recentEvents: [],
    presets: Array.from({ length: 10 }, (_, i) => ({
      name: "Sponsor " + String(i + 1).padStart(2, "0"),
      format: 0,
      assets: ["", "", ""],
      version: 0,
    })),
    creative: "",
    slot: -1,
    started: 0,
    zone: 0,
    title: "Supernova • Match 01",
    preview: 2,
    secondary: 0,
    program: 1,
    layout: 0,
    fx: 0,
    slate: false,
    vol: [80, 70, 35],
    mute: [false, false, false],
    duck: true,
    playing: false,
    graphic: 0,
    banner: "",
    sponsor: "",
    format: 0,
    log: [],
    kills: [],
    rules: [10, 6, 5, 4, 3, 2, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 1],
    teams:
      "Orion Nova Velocity Phoenix Apex Titan Eclipse Vortex Pulse Zenith Frost Storm Inferno Hydra Rogue Atlas"
        .split(" ")
        .map((name, i) => ({
          id: "team-" + (i + 1),
          name,
          players: Array.from({ length: 4 }, (_, j) => ({
            name: name + " " + (j + 1),
            alive: true,
            k: 0,
          })),
          place: 0,
        })),
  };
}
function standings(s) {
  return s.teams
    .map((t, i) => {
      let kills = t.players.reduce((n, p) => n + p.k, 0);
      return {
        ...t,
        i,
        kills,
        pts: (s.rules[t.place - 1] || 0) + kills * s.rules[16],
      };
    })
    .sort((a, b) => b.pts - a.pts || b.kills - a.kills || a.i - b.i);
}
function change(s, [key, v, i, j], role = "switcher", now = Date.now()) {
  const scoring = [
    "graphic",
    "roster",
    "eliminate",
    "undo",
    "player",
    "team",
    "kill",
    "alive",
    "rules",
    "reset",
    "archive",
  ];
  const switching = [
    "preview",
    "secondary",
    "take",
    "layout",
    "fx",
    "slate",
    "duck",
    "playing",
    "title",
    "banner",
    "zone",
    "vol",
    "mute",
    "preset",
    "show",
    "hide",
    "sfx",
  ];
  if (
    !(
      (role === "stats" && scoring.includes(key)) ||
      (role === "switcher" && switching.includes(key)) ||
      (role === "engine" && key === "hide")
    )
  )
    throw Error("Access denied");
  const num = (n, m, min = 0) => {
    if (!Number.isInteger(n) || n < min || n > m) throw Error("Invalid number");
    return n;
  };
  const str = (v, m = 50) => {
    if (typeof v !== "string" || v.length > m) throw Error("Invalid text");
    return v.trim();
  };
  if (key === "undo") {
    if (!s.undo || s.undo.id !== v) throw Error("The score has changed");
    s.teams.forEach((t, a) => {
      t.place = s.undo.places[a];
      t.players.forEach((p, b) => {
        [p.alive, p.k] = s.undo.players[a * 4 + b];
      });
    });
    s.kills = s.undo.kills;
    s.undo = null;
    return s;
  }
  let killer;
  if (key === "eliminate") {
    const target = s.teams[num(i, 15)].players[num(j, 3)];
    if (!target.alive) throw Error("Already eliminated");
    const who = num(v, 63);
    if (Math.floor(who / 4) === i) throw Error("Choose an opposing player");
    killer = s.teams[Math.floor(who / 4)].players[who % 4];
    key = "alive";
    v = false;
  }
  if (key === "kill" || key === "alive") {
    const p = s.teams[num(i, 15)].players[num(j, 3)];
    if (key === "alive" && p.alive === !!v) return s;
    if (key === "kill" && (!v || (v === -1 && !p.k))) return s;
    s.scoreVersion = (s.scoreVersion || 0) + 1;
    s.undo = {
      id: s.scoreVersion,
      places: s.teams.map((t) => t.place),
      players: s.teams.flatMap((t) => t.players.map((p) => [p.alive, p.k])),
      kills: s.kills,
    };
  }
  if (key === "layout") {
    const layout = num(v, 2);
    if (!layout) s.secondary = 0;
    else if (!s.secondary) {
      if (!s.preview || s.preview === s.program)
        throw Error("Preview a different source first");
      s.secondary = s.preview;
    }
    s.layout = layout;
  } else if (key === "secondary") {
    if (!s.layout || v === s.program || v !== s.preview)
      throw Error("Preview a different source first");
    s.secondary = num(v, 50, 1);
  } else if (key === "slate" && v) {
    if (s.sponsor) change(s, ["hide", s.started], "switcher", now);
    Object.assign(s, { slate: true, playing: false, layout: 0, secondary: 0 });
  } else if (["fx", "graphic", "preview"].includes(key))
    s[key] = num(
      v,
      { layout: 2, fx: 2, graphic: 4, preview: 50, secondary: 50 }[key],
      key === "preview" ? 1 : 0,
    );
  else if (key === "take") {
    [s.program, s.preview] = [s.preview, s.program];
    if (s.secondary === s.program) s.secondary = s.preview;
    s.slate = false;
  } else if (["duck", "slate", "playing"].includes(key)) s[key] = !!v;
  else if (["title", "banner"].includes(key)) s[key] = str(v, 80);
  else if (key === "vol" || key === "mute")
    s[key][num(i, 2)] = key === "mute" ? !!v : num(v, 100);
  else if (key === "rules") {
    if (!Array.isArray(v) || v.length !== 17) throw Error("Enter 17 values");
    s.rules = v.map((x) => num(x, 999));
  } else if (key === "preset") {
    const slot = num(i, 9),
      current = s.presets[slot];
    if (s.slot === slot && s.sponsor)
      throw Error("End this placement before editing it");
    if (v.version !== current.version)
      throw Error("Sponsor changed. Reopen setup.");
    const name = str(v.name, 35);
    if (
      !name ||
      s.presets.some(
        (p, k) => k !== slot && p.name.toLowerCase() === name.toLowerCase(),
      )
    )
      throw Error("Use a unique sponsor name");
    let format = num(v.format, 2);
    if (!Array.isArray(v.assets) || v.assets.length !== 3)
      throw Error("Invalid asset list");
    let assets = v.assets.map((id, n) => {
      if (id === "") return "";
      if (
        typeof id !== "string" ||
        !new RegExp(
          "^[a-f0-9]{40}[.]" + (n === 2 ? "mp4" : "(png|jpg|webp)") + "$",
        ).test(id)
      )
        throw Error("Invalid asset");
      return id;
    });
    if (format === 2 && !assets[2])
      throw Error("Upload a video for this commercial");
    s.presets[slot] = { name, format, assets, version: current.version + 1 };
  } else if (key === "show" || key === "hide") {
    if (key === "hide" && (!s.sponsor || v !== s.started)) return s;
    let slot = key === "show" ? num(v, 9) : -1,
      p = s.presets[slot];
    if (p && j !== p.version) throw Error("Sponsor changed. Please reselect.");
    let format = p ? num(i, 2) : 0;
    if (p && format === 2 && !p.assets[2]) throw Error("Choose a saved MP4");
    if (s.sponsor)
      s.log.unshift({
        name: s.sponsor,
        format: s.format,
        start: s.started,
        end: now,
        renderMs: s.renderMs || 0,
        draws: s.draws || 0,
      });
    Object.assign(s, {
      slot,
      renderMs: 0,
      draws: 0,
      sponsor: p?.name || "",
      creative: p?.assets[format] || "",
      format,
      started: Math.max(now, (s.started || 0) + 1),
      textOnly: !p?.assets[format],
    });
  } else if (key === "zone") s.zone = v ? now + num(v, 3600, 1) * 1000 : 0;
  else if (key === "reset" || key === "archive") {
    if (key === "archive") {
      if (!s.teams.every((t) => t.place))
        throw Error("Finish the match before archiving");
      s.history.push(
        standings(s).map(({ id, name, i, kills, pts, place }) => ({
          id,
          name,
          ruleSet: [...s.rules],
          i,
          kills,
          pts,
          place,
        })),
      );
    }
    s.zone = 0;
    for (let t of s.teams) {
      t.place = 0;
      for (let p of t.players) {
        p.alive = true;
        p.k = 0;
      }
    }
    s.undo = null;
    s.kills = [];
    s.graphic = 0;
  } else if (key === "sfx") num(v, 5);
  else {
    let t = s.teams[num(i, 15)];
    if (key === "team" || key === "roster") {
      const newName = str(key === "team" ? v : v?.[0], 22);
      if (
        !newName ||
        s.teams.some(
          (x) => x !== t && x.name.toLowerCase() === newName.toLowerCase(),
        )
      )
        throw Error("Choose a unique team name");
      if (s.history.length && newName !== t.name)
        throw Error("Team names are locked after archiving");
    }
    if (key === "roster") {
      if (!Array.isArray(v) || v.length !== 5 || v.some((a) => !str(a, 22)))
        throw Error("Enter all names");
      if (j !== undefined) {
        if (
          typeof j !== "string" ||
          (j && !/^[a-f0-9]{40}[.](jpg|png|webp)$/.test(j))
        )
          throw Error("Invalid team logo");
        t.badge = j;
      }
      t.name = v[0].trim();
      t.players.forEach((p, j) => (p.name = v[j + 1].trim()));
    } else if (key === "team") t.name = str(v, 22);
    else {
      let p = t.players[num(j, 3)];
      if (key === "player") p.name = str(v, 22);
      else if (key === "kill") {
        p.k = Math.max(0, p.k + num(v, 1, -1));
        s.kills = [{ name: p.name, delta: v, now }, ...s.kills].slice(0, 10);
      } else if (key === "alive") {
        if (p.alive === !!v) return s;
        if (
          !v &&
          s.teams.flatMap((t) => t.players).filter((x) => x.alive).length === 1
        )
          throw Error("The last survivor wins");
        for (let team of s.teams)
          if (team.place === 1 && team.players.some((x) => x.alive))
            team.place = 0;
        if (killer) {
          killer.k++;
          s.kills = [
            { name: killer.name, victim: p.name, delta: 1, now },
            ...s.kills,
          ].slice(0, 10);
        }
        p.alive = !!v;
        if (!t.players.some((x) => x.alive) && !t.place)
          t.place = s.teams.filter((x) => !x.place).length;
        if (p.alive && t.place) {
          for (let team of s.teams)
            if (team.place && team.place < t.place) team.place++;
          t.place = 0;
        }
        for (let team of s.teams)
          if (team.place === 1 && team.players.some((x) => x.alive))
            team.place = 0;
        let left = s.teams.filter((x) => !x.place);
        if (left.length === 1) left[0].place = 1;
      } else throw Error("Unknown action");
    }
  }
  return s;
}
function overall(s) {
  return standings(s)
    .map((t) => {
      for (let match of s.history) {
        let entry = match.find((a) => (a.id ? a.id === t.id : a.i === t.i));
        if (!entry) continue;
        t.kills += entry.kills;
        t.pts += entry.pts;
      }
      return t;
    })
    .sort((a, b) => b.pts - a.pts || b.kills - a.kills || a.i - b.i);
}
function migrate(s) {
  s.revision ??= 0;
  s.recentEvents ??= [];
  s.teams.forEach((t, i) => {
    t.id ??= "team-" + (i + 1);
  });
  for (const result of s.history)
    for (const row of result) {
      row.id ??= s.teams[row.i].id;
      row.name ??= s.teams[row.i].name;
    }
  return s;
}
globalThis.model = { initial, change, standings, overall, migrate };
