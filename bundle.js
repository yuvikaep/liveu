import fs from "node:fs";
const read = (f) => fs.readFileSync("public/" + f, "utf8");
const html = read("index.html")
  .replace(
    '<link rel="stylesheet" href="style.css" />',
    () => "<style>" + read("style.css") + "</style>",
  )
  .replace(
    /<script src="([^"]+)"><\/script>/g,
    (_, f) =>
      "<script>" +
      read(f).replace(
        "scenes.png",
        "data:image/png;base64," +
          fs.readFileSync("public/scenes.png").toString("base64"),
      ) +
      "</script>",
  );
fs.writeFileSync("ProCast.html", html);
