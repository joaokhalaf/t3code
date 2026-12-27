/** Pictures drawn with dots: each one paints a frame from the time alone and keeps no state. */
interface Frame {
  readonly ctx: CanvasRenderingContext2D;
  readonly width: number;
  readonly height: number;
  /** In seconds. */
  readonly time: number;
  readonly center: number;
}
type Paint = (frame: Frame) => void;

const COOL = "226 229 236";
const WARM = "236 214 190";

function noise(x: number, y: number): number {
  const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return n - Math.floor(n);
}

/** Turns a continuous tone into a dot that is on or off, as old games did. */
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
function lit(tone: number, column: number, line: number): boolean {
  return tone > ((BAYER[(column & 3) + (line & 3) * 4] ?? 0) + 0.5) / 16;
}

function dot(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  side: number,
  color: string,
  light: number,
) {
  ctx.fillStyle = `rgb(${color} / ${Math.min(1, light).toFixed(3)})`;
  ctx.fillRect(Math.round(x), Math.round(y), side, side);
}

const aurora: Paint = ({ ctx, width, height, time }) => {
  const step = 5;
  const reach = height * 0.27;
  for (let column = 0; column * step < width; column++) {
    const x = column * step;
    const fold = x * 0.0042 + Math.sin(x * 0.0023 + time * 0.13) * 1.5;
    const curtain = 0.5 + 0.5 * Math.sin(fold * 2 + time * 0.16);
    const rays = 0.72 + 0.28 * Math.sin(x * 0.055 + Math.sin(fold * 3) * 4 + time * 0.5);
    const strength = (0.16 + curtain * 0.84) * rays;
    const end = reach * (0.4 + 0.6 * curtain);
    for (let line = 0; line * step < end; line++) {
      const tone = strength * (1 - (line * step) / end) ** 1.3;
      if (lit(tone, column, line)) dot(ctx, x, line * step, 3, COOL, 0.05 + tone * 0.26);
    }
  }
};

function place({ height, width, center }: Frame) {
  return { x: center, y: height / 2, radius: Math.min(height * 0.33, width * 0.22, 330) };
}

const spiral: Paint = (frame) => {
  const { ctx, width, height } = frame;
  const { x, y, radius: base } = place(frame);
  const radius = base * 1.62;
  const step = 5;
  const tilt = -0.42;
  const [cos, sin] = [Math.cos(tilt), Math.sin(tilt)];
  ctx.globalAlpha = 0.38;
  const reach = Math.ceil((radius * 1.1) / step);
  for (let line = -reach; line <= reach; line++) {
    for (let column = -reach; column <= reach; column++) {
      const px = x + column * step;
      const py = y + line * step;
      if (px < 0 || py < 0 || px > width || py > height) continue;
      const dx = (column * step) / radius;
      const dy = (line * step) / radius;
      const u = dx * cos + dy * sin;
      const v = (-dx * sin + dy * cos) / 0.66;
      const distance = Math.hypot(u, v);
      if (distance > 1.05) continue;
      const angle = Math.atan2(v, u) - Math.log(distance + 0.06) * 2.5;
      const arm = (0.5 + 0.5 * Math.cos(angle * 2)) ** 1.7;
      const core = Math.exp(-((distance / 0.27) ** 2)) * 0.95;
      const edge = Math.max(0, 1 - distance) ** 0.62;
      const grain = 0.75 + noise(column, line) * 0.5;
      const tone = core + (0.09 + arm * 0.95) * edge * grain;
      if (!lit(tone, column, line)) continue;
      const star = arm > 0.4 && noise(line, column) > 0.985;
      const side = star || tone > 0.75 ? 4 : tone > 0.4 ? 3 : 2;
      dot(ctx, px, py, side, distance < 0.38 ? WARM : COOL, star ? 1 : 0.22 + tone * 0.7);
    }
  }
};

const jackfruit: Paint = (frame) => {
  const { ctx } = frame;
  const { x, y, radius } = place(frame);
  ctx.globalAlpha = 0.3;
  const step = 5;
  const tilt = 0.3;
  const [cos, sin] = [Math.cos(tilt), Math.sin(tilt)];
  const reach = Math.ceil((radius * 1.5) / step);
  for (let line = -reach; line <= reach; line++) {
    for (let column = -reach; column <= reach; column++) {
      const dx = (column * step) / radius;
      const dy = (line * step) / radius;
      const u = dx * cos + dy * sin;
      const v = -dx * sin + dy * cos;
      const px = x + column * step;
      const py = y + line * step;

      const stemBend = Math.sin((v + 1.15) * 3) * 0.05;
      if (v < -1.1 && v > -1.42 && Math.abs(u - stemBend) < 0.05) {
        dot(ctx, px, py, 3, COOL, 0.5);
        continue;
      }
      const nx = u / (0.8 + v * 0.06);
      const ny = v / 1.16;
      const distance = Math.hypot(nx, ny);
      if (distance > 1.05) continue;
      const z = Math.sqrt(Math.max(0, 1 - Math.min(1, distance) ** 2));
      const latitude = Math.asin(Math.max(-1, Math.min(1, ny)));
      const longitude = Math.atan2(nx, z) + 0.5;

      const row = latitude * 5.4;
      const index = Math.round(row);
      const segments = Math.max(5, Math.round(Math.cos(index / 5.4) * 17));
      const position = (longitude / 6.2832) * segments + (index % 2 ? 0.5 : 0);
      const a = (position - Math.round(position)) * 2;
      const b = (row - index) * 2;
      const tip = 1 - Math.min(1, Math.hypot(a, b));
      if (distance > 1 && tip < 0.55) continue;

      const light = Math.max(0, -nx * 0.5 - ny * 0.42 + z * 0.74 - (a + b) * 0.2);
      const tone = (0.12 + light) * (0.32 + tip * 0.95);
      if (!lit(tone * 1.9 + 0.08, column, line)) continue;
      dot(ctx, px, py, tone > 0.52 ? 4 : tone > 0.26 ? 3 : 2, COOL, 0.14 + tone * 0.8);
    }
  }
};

const DOG_PARTS = [
  { tone: 0.5, shape: "M36 55 C45 56 51 50 50 41 C50 38 47 38 47 41 C47 47 42 50 36 50 Z" },
  { tone: 0.15, shape: "M17 34 L24 34 L23.5 53 L24 56 L15 56 C15 54 17 53 18 53 Z" },
  {
    tone: 0.55,
    shape:
      "M13 17 C11 23 9.5 27 11 33 C12 38 16 42 22 44 L26 56 L38 56 C43 53 43 45 40 38 C37 30 31 25 28 13 Z",
  },
  { tone: 0.8, shape: "M11 30 L19.5 33 L17.5 52 L18 56 L8.5 56 C8.5 53.5 10 52.6 12.4 52.4 Z" },
  {
    tone: 0.85,
    shape:
      "M27 44 C29 38 38 37 40 44 C42 50 39 54 36 56 L22 56 C22 53.4 24 52.6 28 52.6 C26 50 26 47 27 44 Z",
  },
  {
    tone: 0.95,
    shape:
      "M29 13 C29 6 24 2.5 18.5 3 C15 3.3 13 5 12 7 L3.5 8.2 C1.6 8.6 1.4 11 2 12.6 C2.6 14.6 4 15.6 6 16 L12.6 17.6 C16 21 27 21 29 13 Z",
  },
  {
    tone: 0.3,
    shape: "M20.5 5 C25 3.4 29.5 6.6 30.6 12 C31.6 17 31 21.6 28 22.4 C24.6 23 22 18 21.4 13 Z",
  },
  { tone: 1.6, shape: "M12.6 20.4 L27.6 23.6 L28.8 26 L12 22.6 Z" },
  { tone: -1, shape: "M1 8 L4.6 7.6 L4.6 10.6 L1 10.6 Z" },
  { tone: -1, shape: "M13.6 8 L15.7 8 L15.7 10 L13.6 10 Z" },
];

const STARS = [
  [8, -74, 2, 0.13],
  [31, -68, 3, 0.15],
  [47, -80, 1, 0.12],
  [52, -57, 2, 0.1],
  [-9, -47, 1, 0.12],
  [-30, -55, 2, 0.08],
  [-24, -34, 1, 0.08],
  [20, -84, 0, 0.16],
  [40, -52, 0, 0.14],
] as const;

const dog: Paint = ({ ctx, width, height }) => {
  const cell = 4;
  const columns = Math.ceil(width / cell);
  const lines = Math.ceil(height / cell);
  const paint = (column: number, line: number, light: number) => {
    ctx.fillStyle = `rgb(${COOL} / ${light.toFixed(3)})`;
    ctx.fillRect(width - (columns - column) * cell, height - (lines - line) * cell, cell, cell);
  };

  const left = columns - 62;
  const ground = lines - 7;
  const parts = DOG_PARTS.map(({ tone, shape }) => ({ tone, shape: new Path2D(shape) }));
  const partAt = (x: number, y: number) =>
    parts.findLastIndex(({ shape }) => ctx.isPointInPath(shape, x + 0.5, y + 0.5));
  const cells: [number, number, number][] = [];
  ctx.save();
  ctx.resetTransform();
  for (let y = 0; y < 57; y++) {
    for (let x = 0; x < 53; x++) {
      const index = partAt(x, y);
      const part = parts[index];
      if (!part || part.tone < 0) continue;
      const neighbors = [partAt(x - 1, y), partAt(x + 1, y), partAt(x, y - 1)];
      if (neighbors.some((other) => other > index && (parts[other]?.tone ?? 0) > 0)) {
        cells.push([x, y, 0.035]);
        continue;
      }
      const tone = part.tone - (x / 53) * 0.22 - (y / 57) * 0.16;
      cells.push([x, y, lit(tone, x, y) ? 0.2 : 0.095]);
    }
  }
  ctx.restore();
  for (const [x, y, light] of cells) paint(left + x, ground - 56 + y, light);

  for (let column = columns - 120; column < columns; column++) {
    const fade = Math.min(1, (column - columns + 120) / 80);
    const top = ground + Math.round((1 - fade) * 5 - Math.sin(column * 0.11) * 0.7);
    for (let line = top; line < lines; line++) {
      const depthInHill = (line - top) / 9;
      if (lit(fade * (1 - depthInHill * 0.55), column, line)) paint(column, line, 0.11 * fade);
    }
    const tuft = noise(column, 5);
    const underDog = column > left + 6 && column < left + 44;
    if (tuft > 0.8 && !underDog) {
      const tall = 1 + Math.floor(noise(column, 9) * 2.6);
      for (let k = 1; k <= tall; k++) paint(column, top - k, 0.12 * fade);
    }
  }

  const moon = { column: left - 16, line: ground - 66, radius: 10 };
  for (let dy = -moon.radius; dy <= moon.radius; dy++) {
    for (let dx = -moon.radius; dx <= moon.radius; dx++) {
      if (Math.hypot(dx, dy) > moon.radius || Math.hypot(dx - 5, dy + 3.5) < moon.radius - 1)
        continue;
      const tone = 0.55 - (dx - dy) / (moon.radius * 3);
      paint(moon.column + dx, moon.line + dy, lit(tone, dx + 16, dy + 16) ? 0.17 : 0.085);
    }
  }
  for (const [dx, dy, arm, light] of STARS) {
    for (let k = -arm; k <= arm; k++) {
      paint(left + dx + k, ground + dy, light);
      if (k !== 0) paint(left + dx, ground + dy + k, light);
    }
  }
};

const waves: Paint = ({ ctx, width, height, time, center }) => {
  ctx.globalAlpha = 0.5;
  const horizon = height * 0.5;
  const rows = 38;
  for (let i = 0; i < rows; i++) {
    const near = i / (rows - 1);
    const depth = 1 / (0.12 + near * 0.88);
    const step = 34 / depth + 7;
    const base = horizon + (height - horizon) * (0.1 + near ** 1.7 * 0.94);
    const half = Math.ceil(Math.max(center, width - center) / step) + 1;
    for (let j = -half; j <= half; j++) {
      const world = j * step * depth * 0.012;
      const wave =
        Math.sin(world * 1.5 + time * 0.7 + i * 0.22) * 0.6 +
        Math.sin(world * 0.7 - time * 0.45 + i * 0.41) * 0.4;
      const y = base - wave * (4 + near * 24);
      const light = (0.08 + 0.5 * ((wave + 1) / 2) ** 2) * Math.min(1, 0.25 + near * 1.4);
      dot(ctx, center + (j + (i % 2) / 2) * step, y, near > 0.55 ? 3 : 2, COOL, light);
    }
  }
};

export interface DotBackground {
  readonly paint: Paint;
  readonly animated: boolean;
}

export const DOT_BACKGROUNDS: Readonly<Record<string, DotBackground>> = {
  "dots-waves": { paint: waves, animated: true },
  "dots-aurora": { paint: aurora, animated: true },
  "dots-spiral": { paint: spiral, animated: false },
  "dots-jackfruit": { paint: jackfruit, animated: false },
  "dots-dog": { paint: dog, animated: false },
};
