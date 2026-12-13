// Require a specifically selected USB/capture input, never the default audio route.
function cardSoundName(label) {
  return (
    typeof label === "string" &&
    /capture|hdmi|cam ?link|elgato|avermedia|usb.*audio|audio.*usb|uac|game ?link/i.test(
      label,
    ) &&
    !/built.in|internal mic|macbook|airpods|headset|webcam|default|communications/i.test(
      label,
    )
  );
}
// One composite track per sender. Camera tracks always request audio:false.
function startPublisher({
  mode,
  file,
  camera = "user",
  card = null,
  sound = true,
  level = () => {},
  corner = "br",
  canvas,
  guest = false,
  mirror = false,
  notice,
  ended,
  ready,
  hello,
  allowAudio = () => true,
}) {
  const streams = [],
    videos = [];
  canvas ||= document.createElement("canvas");
  const g = canvas.getContext("2d", { alpha: false });
  let active = true,
    socket,
    ctx,
    proc,
    encoder,
    timer,
    heartbeat,
    url,
    screen,
    cam,
    hasAudio = false,
    admitted = false,
    high = false,
    verified = false,
    needKey = true,
    seq = 0,
    profile = "",
    retryTimer,
    retries = 0,
    generation = 0;
  let timed = false;
  function media(packet) {
    if (!timed) return socket.send(packet);
    const frame = new Uint8Array(packet.length + 4);
    frame[0] = packet[0] | 128;
    new DataView(frame.buffer).setUint32(
      1,
      Math.floor(performance.now()),
      true,
    );
    frame.set(packet.subarray(1), 5);
    socket.send(frame);
  }
  const stop = (message) => {
    if (!active) return;
    active = false;
    generation++;
    clearInterval(timer);
    clearInterval(heartbeat);
    clearTimeout(retryTimer);
    if (encoder && encoder.state !== "closed") encoder.close();
    proc?.disconnect();
    ctx?.close().catch(() => {});
    for (const stream of streams) stream.getTracks().forEach((t) => t.stop());
    for (const v of videos) {
      v.pause();
      v.srcObject = null;
      v.removeAttribute("src");
      v.load();
    }
    if (url) URL.revokeObjectURL(url);
    socket?.close();
    g.clearRect(0, 0, canvas.width, canvas.height);
    ended(message);
  };
  function audio(node) {
    hasAudio = true;
    proc = ctx.createScriptProcessor(1024, 1, 1);
    node.connect(proc);
    proc.connect(ctx.destination);
    let updated = 0,
      peak = 0;
    proc.onaudioprocess = (e) => {
      const samples = e.inputBuffer.getChannelData(0);
      for (let i = 0; i < samples.length; i++)
        peak = Math.max(peak, Math.abs(samples[i]));
      if (active && performance.now() - updated > 150) {
        level(peak);
        peak = 0;
        updated = performance.now();
      }
      if (
        !active ||
        !admitted ||
        !high ||
        socket.readyState !== 1 ||
        socket.bufferedAmount > 300000 ||
        !allowAudio() ||
        (guest && !verified)
      )
        return;
      const pcm = Int16Array.from(samples, (v) =>
        Math.max(-32768, Math.min(32767, v * 32767)),
      );
      const out = new Uint8Array(pcm.byteLength + 1);
      out[0] = 3;
      out.set(new Uint8Array(pcm.buffer), 1);
      media(out);
    };
  }
  function video() {
    const v = document.createElement("video");
    videos.push(v);
    v.playsInline = true;
    v.muted = true;
    v.autoplay = true;
    return v;
  }
  async function attach(stream, isScreen) {
    if (!active) {
      stream.getTracks().forEach((t) => t.stop());
      return;
    }
    streams.push(stream);
    const t = stream.getVideoTracks()[0],
      surface = t.getSettings().displaySurface;
    if(isScreen&&mirror&&surface!=="window")throw Error("Choose only the QuickTime or iPhone Mirroring window.");
    if (isScreen && !(surface === "browser" || (guest && surface === "window")))
      throw Error(
        guest
          ? "Select a browser tab or a single window."
          : "Select a Chrome tab only.",
      );
    t.onended = () => stop("Sharing ended");
    t.onmute = () => stop("Video interrupted. Preview again before rejoining.");
    const v = video();
    v.srcObject = stream;
    if (
      isScreen &&
      sound &&
      (surface === "browser" || mirror && surface==="window") &&
      stream.getAudioTracks().length
    ) {
      stream.getAudioTracks()[0].onended = () => {
        hasAudio = false;
        level(-1);
        report();
      };
      audio(ctx.createMediaStreamSource(stream));
    }
    await v.play();
    return v;
  }
  async function cardInput() {
    if (
      !card.video ||
      (mode === "both" && (!card.face || card.video === card.face))
    )
      throw Error("Select separate game and camera inputs.");
    const videoStream = await navigator.mediaDevices.getUserMedia({
      video: {
        deviceId: { exact: card.video },
        width: { ideal: 1920 },
        height: { ideal: 1080 },
      },
      audio: false,
    });
    if (
      videoStream.getVideoTracks()[0]?.getSettings().deviceId !== card.video
    ) {
      videoStream.getTracks().forEach((t) => t.stop());
      throw Error("Capture card changed. List devices again.");
    }
    screen = await attach(videoStream, false);
    if (!active || !sound) return;
    if (!card.audio || ["default", "communications"].includes(card.audio))
      throw Error("Select a dedicated capture audio input.");
    const game = await navigator.mediaDevices.getUserMedia({
      video: false,
      audio: {
        deviceId: { exact: card.audio },
        echoCancellation: false,
        noiseSuppression: false,
        autoGainControl: false,
      },
    });
    if (!active) {
      game.getTracks().forEach((t) => t.stop());
      return;
    }
    streams.push(game);
    const track = game.getAudioTracks()[0];
    if (
      !track ||
      track.getSettings().deviceId !== card.audio ||
      !cardSoundName(track.label)
    )
      throw Error("Audio input changed or is not a recognised capture device.");
    track.onended = () =>
      stop("Game audio disconnected. Check the card and preview again.");
    audio(ctx.createMediaStreamSource(game));
  }
  function paint(v, x, y, w, h, fill = false) {
    const k = (fill ? Math.max : Math.min)(w / v.videoWidth, h / v.videoHeight);
    const dw = k * v.videoWidth,
      dh = k * v.videoHeight;
    g.save();
    g.beginPath();
    g.rect(x, y, w, h);
    g.clip();
    g.drawImage(v, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
    g.restore();
  }
  function draw() {
    if (!active || videos.some((v) => v.readyState < 2 || !v.videoWidth))
      return false;
    const w = canvas.width,
      h = canvas.height;
    g.fillStyle = "#090d12";
    g.fillRect(0, 0, w, h);
    paint(screen || cam, 0, 0, w, h);
    if (cam && screen) {
      const cw = w * 0.245,
        ch = h * 0.245,
        p = w * 0.022,
        x = corner[1] === "l" ? p : w - cw - p,
        y = corner[0] === "t" ? p : h - ch - p;
      g.fillStyle = "#d9faab";
      g.fillRect(x - 2, y - 2, cw + 4, ch + 4);
      paint(cam, x, y, cw, ch, true);
    }
    return true;
  }
  function report() {
    if (!guest || !admitted || socket?.readyState !== 1) return;
    socket.send(
      JSON.stringify([
        "health",
        {
          visible: true,
          profile,
          audio: hasAudio,
          audioWanted: sound && mode !== "camera",
          network: "Unknown",
          queue: socket.bufferedAmount,
        },
      ]),
    );
  }
  function configure(jpeg = false, reduced = false) {
    clearInterval(timer);
    const id = ++generation;
    if (encoder && encoder.state !== "closed") encoder.close();
    encoder = null;
    seq = 0;
    needKey = true;
    jpeg = jpeg || !window.VideoEncoder || !window.VideoFrame;
    const fps = jpeg ? (high ? 12 : 6) : high ? 30 : 15;
    canvas.width = high ? (jpeg ? 960 : reduced ? 1280 : 1920) : 640;
    canvas.height = (canvas.width * 9) / 16;
    profile = canvas.height + "p" + fps;
    if (!jpeg) {
      const fallback = () => {
        if (active && generation === id) configure(true);
      };
      try {
        encoder = new VideoEncoder({
          output(chunk) {
            if (!active || generation !== id) return;
            if (socket.readyState !== 1 || socket.bufferedAmount > 800000) {
              needKey = true;
              return;
            }
            const packet = new Uint8Array(1 + chunk.byteLength);
            packet[0] = chunk.type === "key" ? 1 : 2;
            chunk.copyTo(packet.subarray(1));
            media(packet);
          },
          error: fallback,
        });
        encoder.configure({
          codec: "avc1.42002a",
          width: canvas.width,
          height: canvas.height,
          bitrate: high ? (reduced ? 1900000 : 4500000) : 400000,
          framerate: fps,
          latencyMode: "realtime",
          avc: { format: "annexb" },
        });
      } catch {
        return fallback();
      }
    }
    report();
    let encoding = false,
      quiet = 0,
      congested = 0;
    timer = setInterval(() => {
      if (
        !active ||
        encoding ||
        socket.readyState !== 1 ||
        encoder?.encodeQueueSize > 2 ||
        !draw()
      )
        return;
      if (high && !jpeg && reduced) {
        quiet = socket.bufferedAmount < 32000 ? quiet + 1 : 0;
        if (quiet > fps * 15) return configure(false, false);
      }
      if (high && !jpeg && !reduced) {
        congested = socket.bufferedAmount > 180000 ? congested + 1 : 0;
        if (congested >= 8) return configure(false, true);
      }
      if (jpeg) {
        if (socket.bufferedAmount > 350000) return;
        encoding = true;
        canvas.toBlob(
          async (blob) => {
            try {
              if (!blob || blob.size > 399998) return;
              const bytes = new Uint8Array(await blob.arrayBuffer()),
                packet = new Uint8Array(bytes.length + 2);
              packet[0] = 6;
              packet.set(bytes, 2);
              if (active && generation === id && socket.readyState === 1)
                media(packet);
            } finally {
              encoding = false;
            }
          },
          "image/jpeg",
          0.72,
        );
      } else {
        let frame;
        try {
          frame = new VideoFrame(canvas, {
            timestamp: Math.round(performance.now() * 1000),
          });
          encoder.encode(frame, { keyFrame: seq++ % fps === 0 || needKey });
          needKey = false;
        } catch {
          configure(true);
        } finally {
          frame?.close();
        }
      }
    }, 1000 / fps);
  }
  function connect() {
    if (!active || socket) return;
    socket = new WebSocket(location.origin.replace("http", "ws") + "/control");
    socket.onopen = () => {
      if (active) socket.send(JSON.stringify(hello));
    };
    socket.onclose = (e) => {
      if (!active) return;
      if (
        !guest ||
        ![1001, 1006, 1011, 1012, 1013, 4010].includes(e.code) ||
        ++retries > 8
      )
        return stop(
          e.reason || "Connection closed. Check the link and try again.",
        );
      admitted = verified = false;
      generation++;
      if (encoder && encoder.state !== "closed") encoder.close();
      encoder = null;
      clearInterval(timer);
      timer = setInterval(draw, 1000 / 15);
      socket = null;
      notice(
        "Private preview · Reconnecting " +
          retries +
          "/8 · Approval required again",
      );
      retryTimer = setTimeout(
        connect,
        Math.min(8000, 1000 * 2 ** (retries - 1)),
      );
    };
    socket.onmessage = (e) => {
      const msg = JSON.parse(e.data);
      if (msg.pending)
        return notice("Waiting for director approval • Preview stays here");
      if (msg.requestKey) {
        needKey = true;
        return;
      }
      if (typeof msg.high !== "boolean") return;
      timed = !!msg.timed;
      const change = !admitted || msg.high !== high;
      high = msg.high;
      retries = 0;
      admitted = true;
      verified = !!msg.verified;
      if (change) configure();
      if (!heartbeat && guest) heartbeat = setInterval(report, 2000);
      notice(
        guest
          ? (verified
              ? "Approved for broadcast"
              : "Sending to director for review") +
              " · Slot " +
              msg.slot
          : "Source connected · Slot " + msg.slot,
      );
    };
  }
  (async () => {
    try {
      if (mode !== "camera") {
        ctx = new AudioContext({ sampleRate: 48000 });
        ctx.resume().catch(() => {});
        if (card) {
          await cardInput();
        } else if (file) {
          screen = video();
          screen.loop = true;
          screen.src = url = URL.createObjectURL(file);
          screen.muted = false;
          audio(ctx.createMediaElementSource(screen));
          await screen.play();
        } else {
          if (!navigator.mediaDevices?.getDisplayMedia)
            throw Error(
              "Screen sharing unavailable here. Use desktop Chrome or Observer APK.",
            );
          screen = await attach(
            await navigator.mediaDevices.getDisplayMedia({
              video: { displaySurface: mirror?"window":"browser" },
              ...(mirror?{windowAudio:"window"}:{}),
              audio: sound,
              monitorTypeSurfaces: "exclude",
              systemAudio: "exclude",
              selfBrowserSurface: "exclude",
              surfaceSwitching: "exclude",
            }),
            true,
          );
        }
      }
      if (active && (mode === "camera" || mode === "both")) {
        if (!navigator.mediaDevices?.getUserMedia)
          throw Error(
            "Camera requires HTTPS or localhost and browser permission.",
          );
        cam = await attach(
          await navigator.mediaDevices.getUserMedia({
            video: {
              width: { ideal: 1280 },
              height: { ideal: 720 },
              ...(card
                ? { deviceId: { exact: card.face } }
                : { facingMode: { ideal: camera } }),
            },
            audio: false,
          }),
          false,
        );
      }
      if (!active) return;
      canvas.width = 960;
      canvas.height = 540;
      draw();
      if (guest) {
        timer = setInterval(draw, 1000 / 15);
        ready(connect);
      } else connect();
    } catch (e) {
      stop(
        e.name === "NotAllowedError"
          ? "Permission declined or sharing cancelled."
          : e.name === "NotFoundError"
            ? "Camera unavailable. Connect a camera and retry."
            : e.message || "Unable to start video.",
      );
    }
  })();
  return stop;
}
