function initial() {
  return {
    history: [],
    zone: 0,
    title: "Supernova • Match 01",
    preview: 2,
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
function change(s, [key, v, i, j], role = "director", now = Date.now()) {
  if (
    role !== "director" &&
    !(
      role === "stats" &&
      "graphic banner player team kill alive rules reset archive zone"
        .split(" ")
        .includes(key)
    ) &&
    !(
      role === "media" &&
      ("playing duck ad sfx".split(" ").includes(key) ||
        (["vol", "mute"].includes(key) && i === 2))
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
  if (["layout", "fx", "graphic", "preview"].includes(key))
    s[key] = num(
      v,
      { layout: 2, fx: 2, graphic: 4, preview: 50 }[key],
      key === "preview" ? 1 : 0,
    );
  else if (key === "take") {
    [s.program, s.preview] = [s.preview, s.program];
    s.slate = false;
  } else if (["duck", "slate", "playing"].includes(key)) s[key] = !!v;
  else if (["title", "banner"].includes(key)) s[key] = str(v, 80);
  else if (key === "vol" || key === "mute")
    s[key][num(i, 2)] = key === "mute" ? !!v : num(v, 100);
  else if (key === "rules") {
    if (!Array.isArray(v) || v.length !== 17) throw Error("Enter 17 values");
    s.rules = v.map((x) => num(x, 999));
  } else if (key === "ad") {
    let name = str(v),
      format = num(i, 2);
    if (s.sponsor)
      s.log.unshift({
        name: s.sponsor,
        format: s.format,
        start: s.started,
        end: now,
      });
    Object.assign(s, { sponsor: name, format, started: now, textOnly: !!j });
  } else if (key === "zone") s.zone = v ? now + num(v, 3600, 1) * 1000 : 0;
  else if (key === "reset" || key === "archive") {
    if (key === "archive") {
      if (!s.teams.every((t) => t.place))
        throw Error("Finish the match before archiving");
      s.history.push(
        standings(s).map(({ i, kills, pts, place }) => ({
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
    s.kills = [];
    s.graphic = 0;
  } else if (key === "sfx") num(v, 5);
  else {
    let t = s.teams[num(i, 15)];
    if (key === "team") t.name = str(v, 22);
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
        let entry = match.find((a) => a.i === t.i);
        t.kills += entry.kills;
        t.pts += entry.pts;
      }
      return t;
    })
    .sort((a, b) => b.pts - a.pts || b.kills - a.kills || a.i - b.i);
}
globalThis.model = { initial, change, standings, overall };
