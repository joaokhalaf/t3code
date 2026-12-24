// oxlint-disable effecttsgo/node-builtin-import -- a one-off asset script outside any Effect runtime
/**
 * Draws the ASCII theme backgrounds from the pictures they come from. Those belong to their
 * artists and stay out of the repo, so pass a folder that holds `<theme>.png` for each one wanted.
 *
 *   node apps/web/scripts/render-ascii-themes.ts <folder>
 */
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";

import { chromium } from "playwright";

interface Look {
  /** Zoom past the 16:9 cover fit, and the point of the picture that zoom holds still (0 to 1). */
  readonly zoom: number;
  readonly anchor: readonly [x: number, y: number];
  /** Brightness that maps to black and to white, then the curve between them. */
  readonly levels: readonly [black: number, white: number, gamma: number];
  /** How bright a cell must be before it gets a letter. */
  readonly threshold: number;
  /** How much the letters under the dim photo light it up. */
  readonly glow: number;
  /** Darkens strongly coloured areas except the most vivid, which sets a pale figure off them. */
  readonly muteColor: number;
  /** Lifts what stands out from its surroundings and lowers what does not. */
  readonly detail: number;
  /** Dark ink on white: the letters fill the shadows instead of the lights. */
  readonly paper?: boolean;
}

const ASTA: Look = {
  zoom: 1.08,
  anchor: [0.5, 1],
  levels: [0.12, 0.6, 0.85],
  threshold: 0.36,
  glow: 0.28,
  muteColor: 0.75,
  detail: 0.5,
};

const LOOKS: Readonly<Record<string, Look>> = {
  asta: ASTA,
  "asta-light": { ...ASTA, threshold: 0.8, paper: true },
  ribbons: {
    zoom: 1.22,
    anchor: [0.5, 0],
    levels: [0.2, 0.95, 1.4],
    threshold: 0.26,
    glow: 0.26,
    muteColor: 0.9,
    detail: 0,
  },
  galaxy: {
    zoom: 1.32,
    anchor: [0.5, 0],
    levels: [0.1, 0.8, 1.1],
    threshold: 0.36,
    glow: 0.3,
    muteColor: 0,
    detail: 1.2,
  },
  whiskey: {
    zoom: 1,
    anchor: [0.5, 0],
    levels: [0.08, 0.88, 1],
    threshold: 0.36,
    glow: 0.3,
    muteColor: 0,
    detail: 0.45,
  },
};

const folder = process.argv[2];
if (folder === undefined) throw new Error("Pass the folder that holds the source pictures.");
const output = NodePath.join(import.meta.dirname, "../src/assets/themes");

const browser = await chromium.launch();
await Promise.all(
  Object.entries(LOOKS).map(async ([name, look]) => {
    const source = NodePath.join(folder, `${name.replace(/-light$/, "")}.png`);
    if (!NodeFS.existsSync(source)) return;
    const page = await browser.newPage();
    const encoded = await page.evaluate(drawAscii, {
      look,
      picture: NodeFS.readFileSync(source).toString("base64"),
    });
    NodeFS.writeFileSync(
      NodePath.join(output, `ascii-${name}.webp`),
      Buffer.from(encoded, "base64"),
    );
    await page.close();
  }),
);
await browser.close();

/** Runs inside the page, so it can only use its argument. */
async function drawAscii({ look, picture }: { look: Look; picture: string }): Promise<string> {
  const width = 2560;
  const height = 1440;
  const cellWidth = 10;
  const cellHeight = 16;
  const ramp = "xxX8X80S0S##@@";

  const image = new Image();
  image.src = `data:image/png;base64,${picture}`;
  await image.decode();
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d", { willReadFrequently: true })!;
  const scale = Math.max(width / image.width, height / image.height) * look.zoom;
  context.imageSmoothingQuality = "high";
  context.drawImage(
    image,
    (width - image.width * scale) * look.anchor[0],
    (height - image.height * scale) * look.anchor[1],
    image.width * scale,
    image.height * scale,
  );

  const frame = context.getImageData(0, 0, width, height);
  const tone = new Float32Array(width * height);
  const [black, white, gamma] = look.levels;
  for (let index = 0; index < tone.length; index++) {
    const red = frame.data[index * 4]! / 255;
    const green = frame.data[index * 4 + 1]! / 255;
    const blue = frame.data[index * 4 + 2]! / 255;
    const peak = Math.max(red, green, blue);
    const chroma = peak - Math.min(red, green, blue);
    const luminance = 0.3 * red + 0.59 * green + 0.11 * blue;
    const lit = Math.min(1, Math.max(0, (chroma - 0.72) / 0.1));
    const value =
      luminance * (1 - look.muteColor * Math.min(1, Math.max(0, chroma - 0.25) * 4)) + lit * 0.45;
    tone[index] = Math.min(1, Math.max(0, (value - black) / (white - black))) ** gamma;
  }

  if (look.detail > 0) {
    for (let index = 0; index < tone.length; index++) {
      frame.data.fill(tone[index]! * 255, index * 4, index * 4 + 3);
    }
    context.putImageData(frame, 0, 0);
    context.filter = "blur(70px)";
    context.drawImage(canvas, 0, 0);
    context.filter = "none";
    const surroundings = context.getImageData(0, 0, width, height).data;
    for (let index = 0; index < tone.length; index++) {
      const value = tone[index]!;
      const lift = look.detail * (value - surroundings[index * 4]! / 255);
      tone[index] = Math.min(1, Math.max(0, value + lift));
    }
  }

  const columns = Math.ceil(width / cellWidth);
  const rows = Math.ceil(height / cellHeight);
  const letters: { x: number; y: number; level: number }[] = [];
  for (let row = 0; row < rows; row++) {
    for (let column = 0; column < columns; column++) {
      let sum = 0;
      let count = 0;
      let darkest = 1;
      for (let y = row * cellHeight; y < Math.min(height, (row + 1) * cellHeight); y++) {
        for (let x = column * cellWidth; x < Math.min(width, (column + 1) * cellWidth); x++) {
          const value = look.paper ? 1 - tone[y * width + x]! : tone[y * width + x]!;
          sum += value;
          count++;
          if (value < darkest) darkest = value;
        }
      }
      const mean = sum / count;
      // A drawn line through the cell pulls it down, so outlines stay open instead of filling in.
      const level = mean - (mean - darkest) * 0.35;
      if (level > look.threshold)
        letters.push({ x: column * cellWidth, y: row * cellHeight, level });
    }
  }

  for (let index = 0; index < tone.length; index++) {
    const value = tone[index]!;
    const shade = look.paper ? 226 + 28 * value : 7 + 255 * look.glow * value;
    frame.data[index * 4] = shade;
    frame.data[index * 4 + 1] = shade + (look.paper ? 0.5 : 0.6);
    frame.data[index * 4 + 2] = shade + 2;
    frame.data[index * 4 + 3] = 255;
  }
  context.putImageData(frame, 0, 0);

  context.font = `15px "DejaVu Sans Mono", monospace`;
  context.textBaseline = "middle";
  context.textAlign = "center";
  // A fixed seed keeps a rerun identical.
  let seed = 7;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (const { x, y, level } of letters) {
    const strength = (level - look.threshold) / (1 - look.threshold);
    const step = Math.floor(strength * (ramp.length - 2) + random() * 2);
    const shade = look.paper ? 206 - 42 * strength : 92 + 150 * strength;
    context.fillStyle = `rgb(${shade} ${shade + 1} ${shade + 5})`;
    context.fillText(
      ramp[Math.min(ramp.length - 1, step)]!,
      x + cellWidth / 2,
      y + cellHeight / 2 + 1,
    );
  }
  return canvas.toDataURL("image/webp", 0.72).split(",")[1]!;
}
