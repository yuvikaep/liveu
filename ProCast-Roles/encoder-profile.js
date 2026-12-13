// Both machines must use identical frame rate, resolution, GOP and audio settings.
export function encoding(quality, hardware = false) {
  const presets = {
    full: [1920, 1080, 60, 12000],
    balanced: [1920, 1080, 60, 8000],
    limited: [1280, 720, 30, 4000],
    local: [1920, 1080, 60, 7000],
  };
  if (!Object.hasOwn(presets, quality)) throw Error("Unknown encoder profile");
  const [width, height, fps, rate] = presets[quality];
  const size = width + ":" + height;
  return {
    rate,
    fps,
    width,
    height,
    args: [
      "-vf",
      "scale=" +
        size +
        ":force_original_aspect_ratio=decrease:force_divisible_by=2,pad=" +
        size +
        ":(ow-iw)/2:(oh-ih)/2,setsar=1,fps=" +
        fps,
      "-pix_fmt",
      "yuv420p",
      "-c:v",
      hardware ? "h264_nvenc" : "libx264",
      "-preset",
      hardware ? "p4" : "veryfast",
      "-g",
      String(fps * 2),
      "-b:v",
      rate + "k",
      "-minrate",
      rate + "k",
      "-maxrate",
      rate + "k",
      "-bufsize",
      2 * rate + "k",
      "-sc_threshold",
      "0",
      "-c:a",
      "aac",
      "-ar",
      "48000",
      "-ac",
      "2",
      "-b:a",
      "160k",
    ],
  };
}
