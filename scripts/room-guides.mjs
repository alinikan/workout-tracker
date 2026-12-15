// Optional asset build: node scripts/room-guides.mjs (Playwright Chromium +
// ImageMagick 7). The PWA serves the committed GIFs without either dependency.
// Draw original side-view movement diagrams, never downloaded video frames.
import { chromium } from "playwright";
import { execFileSync } from "node:child_process";
import { mkdirSync } from "node:fs";

function frames(id) {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 320;
  const ctx = canvas.getContext("2d");
  const mint = "#79edc6", white = "#edf7ff", far = "#829db8", coral = "#ffae83";
  function line(color, width, ...points) {
    ctx.strokeStyle = color;
    ctx.lineCap = ctx.lineJoin = "round";
    ctx.lineWidth = width;
    ctx.beginPath();
    for (const [x, y] of points) ctx.lineTo(x, y);
    ctx.stroke();
  }
  function dot([x, y], size, color = coral) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(x, y, size, 0, 2 * Math.PI);
    ctx.fill();
  }
  function body(head, shoulder, hip) {
    line(white, 13, head, shoulder);
    line(mint, 32, shoulder, hip);
    dot(head, 19, white);
    dot(hip, 6);
  }
  return Array.from({ length: id === "dead-bug" ? 64 : 32 }, (_, i) => {
    const t = (1 - Math.cos(i * Math.PI / 16)) / 2;
    ctx.fillStyle = "#101e2b";
    ctx.fillRect(0, 0, 512, 320);
    line("#59758b", 4, [32, 277], [480, 277]);
    if (id === "wall-sit") {
      // Four seconds of steady holding, not repeated squats.
      line(far, 7, [161, 32], [161, 273]);
      line(white, 22, [187, 151], [250, 199], [273, 263]);
      line(white, 13, [273, 268], [310, 268]);
      body([190, 46], [186, 85], [187, 151]);
      line(far, 14, [188, 85], [206, 135], [247, 169]);
      dot([250, 199], 7);
      ctx.fillStyle = mint;
      ctx.font = "bold 18px sans-serif";
      ctx.fillText("Breathe", 327, 91);
      line(mint, 5, [328, 108], [354 + 47*t, 108]);
    } else if (id === "seated-quad-extension") {
      const a = t * 1.49;
      line(far, 10, [154, 105], [154, 198], [238, 198], [238, 270]);
      line(far, 10, [154, 198], [154, 270]);
      line(far, 19, [183, 180], [254, 180], [250, 265], [279, 265]);
      const ankle = [264+84*Math.sin(a), 180+84*Math.cos(a)];
      line(white, 20, [183, 180], [264, 180], ankle);
      line(white, 13, ankle, [ankle[0]+31*Math.cos(a), ankle[1]-31*Math.sin(a)]);
      body([181, 55], [182, 92], [183, 180]);
      line(far, 14, [182, 92], [200, 140], [233, 162]);
      dot([264, 180], 6);
    } else if (id === "push-up") {
      const a = .38 - .28*t;
      const back = d => [412 - d*Math.cos(a), 245 - d*Math.sin(a)];
      line(white, 23, back(0), back(179));
      line(white, 13, back(0), [420, 268], [405, 268]);
      body(back(323), back(275), back(179));
      const elbow = [173 + 15*t, 205+6*t];
      line(far, 17, back(275), elbow, [185, 266], [154, 266]);
      dot(elbow, 6);
    } else if (id === "glute-bridge") {
      const hip = [244 - 14*t, 254 - 63*t];
      line(white, 24, hip, [313, 169 - 17*t], [351, 263]);
      line(white, 13, [350, 268], [387, 268]);
      body([95, 255], [141, 254], hip);
      line(far, 14, [141, 254], [198, 263], [261, 266]);
    } else {
      // Alternate the near arm and far leg with the far arm and near leg.
      for (const near of [false, true]) {
        const arm = (i < 32) === near ? t*1.33 : 0;
        const leg = (i < 32) !== near ? t : 0;
        const knee = [256+88*Math.sin(leg*1.22), 254-88*Math.cos(leg*1.22)];
        if (near) body([100, 255], [148, 254], [256, 254]);
        line(near ? white : far, 19, [256, 254], knee, [knee[0]+92, knee[1]]);
        line(near ? white : far, 14, [148, 250], [148-115*Math.sin(arm), 250-115*Math.cos(arm)]);
        dot(knee, 5);
      }
    }
    const data = ctx.getImageData(0, 0, 512, 320).data;
    let raw = "";
    for (let j = 0; j < data.length; j += 8192) raw += String.fromCharCode(...data.subarray(j, j + 8192));
    return btoa(raw);
  });
}

mkdirSync("public/guides", { recursive: true });
const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  for (const id of ["wall-sit", "seated-quad-extension", "push-up", "glute-bridge", "dead-bug"]) {
    const images = await page.evaluate(frames, id);
    const input = ["-size", "512x320", "-depth", "8", "rgba:-"];
    execFileSync("magick", [...input, "public/guides/" + id + ".png"],
      { input: Buffer.from(images[id === "push-up" ? 7 : 16], "base64") });
    execFileSync("magick", ["-delay", "12", ...input, "-loop", "0", "-layers", "Optimize", "public/guides/" + id + ".gif"],
      { input: Buffer.concat(images.map(image => Buffer.from(image, "base64"))) });
  }
} finally {
  await browser.close();
}
