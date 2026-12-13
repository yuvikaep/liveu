// Only the output compositor calls this sampler. Count consecutive visible draws,
// dropping long gaps, transitions and the first frame after a source change.
function exposureMeter(emit) {
  let start = 0,
    previous = 0,
    elapsed = 0,
    frames = 0;
  function flush() {
    if (frames) emit(start, Math.round(elapsed), frames);
    frames = elapsed = 0;
  }
  return (id, t) => {
    if (start !== id) {
      flush();
      start = id;
      previous = t;
    }
    if (!id) return;
    const dt = t - previous;
    previous = t;
    if (dt > 0 && dt < 250) elapsed += dt;
    if (++frames >= 30) flush();
  };
}
function creditExposure(state, start, ms, frames, now = Date.now()) {
  if (
    !Number.isSafeInteger(start) ||
    !Number.isInteger(ms) ||
    ms < 0 ||
    !Number.isInteger(frames) ||
    frames < 1 ||
    frames > 30 ||
    ms > 250 * frames
  )
    return;
  const placement =
    state.sponsor && state.started === start
      ? state
      : state.log.slice(0, 20).find((x) => x.start === start);
  if (!placement) return;
  placement.renderMs = Math.min(
    Math.max(0, (placement.end || now) - start),
    (placement.renderMs || 0) + ms,
  );
  placement.draws = (placement.draws || 0) + frames;
  return { start, renderMs: placement.renderMs, draws: placement.draws };
}
function sponsorReport(state, now = Date.now()) {
  const entries = [...state.log];
  if (state.sponsor)
    entries.unshift({
      name: state.sponsor,
      start: state.started,
      end: now,
      format: state.format,
      renderMs: state.renderMs,
      draws: state.draws,
    });
  const totals = new Map();
  const detail = [
    ["Sponsor", "Placement", "Start UTC", "Requested s", "Composed s", "Draws"],
  ];
  for (const a of entries) {
    const row = totals.get(a.name) || [a.name, 0, 0, 0, 0];
    const requested = Math.max(0, a.end - a.start);
    const rendered = Math.min(requested, a.renderMs || 0);
    row[1]++;
    row[2] += rendered > 0 ? 1 : 0;
    row[3] += requested;
    row[4] += rendered;
    totals.set(a.name, row);
    detail.push([
      a.name,
      ["Corner", "L-band", "Commercial"][a.format],
      new Date(a.start).toISOString(),
      (requested / 1000).toFixed(2),
      (rendered / 1000).toFixed(2),
      a.draws || 0,
    ]);
  }
  return {
    detail,
    summary: [
      ["Sponsor", "Requests", "Composed plays", "Requested s", "Composed s"],
      ...[...totals.values()].map(([name, n, r, a, b]) => [
        name,
        n,
        r,
        (a / 1000).toFixed(2),
        (b / 1000).toFixed(2),
      ]),
    ],
  };
}
globalThis.metrics = { exposureMeter, creditExposure, sponsorReport };
