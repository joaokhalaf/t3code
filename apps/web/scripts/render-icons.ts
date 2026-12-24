// oxlint-disable effecttsgo/node-builtin-import -- a one-off asset script outside any Effect runtime
/**
 * Renders the K Code icon into every PNG, ICO and SVG the builds read, under upstream's file
 * names so that an upstream merge does not bring its logo back unnoticed. Rerun it after one.
 *
 *   node apps/web/scripts/render-icons.ts
 */
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";

import { chromium } from "playwright";

import {
  encodePngIco,
  readPngDimensions,
  WINDOWS_ICON_SIZES,
} from "../../../scripts/lib/icon-export.ts";

const root = NodePath.join(import.meta.dirname, "../../..");

const read = (path: string) => NodeFS.readFileSync(NodePath.join(root, path), "utf8");
const large = read("assets/kcode/icon.svg");
const small = read("assets/kcode/icon-small.svg");
// Letters this small turn to noise, so small sizes use solid shapes.
const SOLID_BELOW = 64;

const browser = await chromium.launch();
async function png(size: number, square = false): Promise<Buffer> {
  const page = await browser.newPage({ viewport: { width: size, height: size } });
  const svg = size < SOLID_BELOW ? small : large;
  await page.setContent(
    `<style>*{margin:0}svg{display:block;width:${size}px;height:${size}px}</style>${
      square ? svg.replace(/ rx="\d+"/, "") : svg
    }`,
  );
  const image = await page.screenshot({ omitBackground: true });
  await page.close();
  return image;
}

const icon = encodePngIco(
  await Promise.all(WINDOWS_ICON_SIZES.map(async (size) => ({ size, contents: await png(size) }))),
);
const directories = ["assets/prod", "assets/nightly", "assets/dev", "apps/web/public"];
for (const directory of directories) {
  for (const name of NodeFS.readdirSync(NodePath.join(root, directory))) {
    const path = NodePath.join(root, directory, name);
    if (name.endsWith(".ico")) NodeFS.writeFileSync(path, icon);
    if (!name.endsWith(".png")) continue;
    const { width } = readPngDimensions(NodeFS.readFileSync(path));
    // Phones and Apple's web icon cut their own corners.
    NodeFS.writeFileSync(path, await png(width, /-ios-|apple-touch/.test(name)));
  }
}
NodeFS.writeFileSync(NodePath.join(root, "assets/prod/logo.svg"), small);
for (const channel of ["prod", "nightly", "dev"]) {
  const mark = small.replace(/<rect[^>]*>/, "");
  NodeFS.writeFileSync(
    NodePath.join(root, `assets/${channel}/app-icon.icon/Assets/text.svg`),
    mark,
  );
}
await browser.close();
