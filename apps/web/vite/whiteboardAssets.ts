import * as NodeServices from "@effect/platform-node/NodeServices";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Path from "effect/Path";
import type { Plugin } from "vite-plus";

/** Under the app's base. `loadExcalidraw` points Excalidraw here. */
const PUBLIC_PREFIX = "whiteboard-assets/fonts/";
/** Chinese handwriting, 13 MB. Those characters fall back to a system font. */
const SKIPPED_FAMILY = "Xiaolai";

const LINK_BADGE = /if\((\w+)\.link&&!\w+\.selectedElementIds\[\1\.id\]/;

const readFonts = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const root = path.resolve(
    import.meta.dirname,
    "../node_modules/@excalidraw/excalidraw/dist/prod/fonts",
  );
  const files = yield* fs.readDirectory(root, { recursive: true });
  const fonts = files.filter((file) => file.endsWith(".woff2") && !file.startsWith(SKIPPED_FAMILY));
  return yield* Effect.forEach(
    fonts,
    (file) =>
      fs
        .readFile(path.join(root, file))
        .pipe(Effect.map((data) => [file.replaceAll("\\", "/"), data] as const)),
    { concurrency: 16 },
  );
}).pipe(Effect.provide(NodeServices.layer));

/** Serves Excalidraw's fonts from this app, or it would fetch them from a CDN. */
export function whiteboardAssetsPlugin(): Plugin {
  return {
    name: "t3code:whiteboard-assets",
    async generateBundle() {
      if (this.environment.config.command !== "build") return;
      for (const [font, source] of await Effect.runPromise(readFonts)) {
        this.emitFile({ type: "asset", fileName: PUBLIC_PREFIX + font, source });
      }
    },
    async configureServer(server) {
      const fonts = new Map(await Effect.runPromise(readFonts));
      server.middlewares.use(`/${PUBLIC_PREFIX}`, (request, response, next) => {
        const font = fonts.get(decodeURIComponent((request.url ?? "").split("?")[0]!.slice(1)));
        if (!font) return next();
        response.setHeader("Content-Type", "font/woff2");
        response.end(font);
      });
    },
  };
}

/**
 * Excalidraw paints a link badge on every artboard, with no option to hide it. The build stops if
 * an update moves that code, so the badge cannot come back unnoticed.
 */
export function whiteboardLinkBadgePlugin(): Plugin {
  let patched = false;
  return {
    name: "t3code:whiteboard-link-badge",
    apply: "build",
    transform(code, id) {
      if (!id.includes("@excalidraw/excalidraw/dist/prod") || !LINK_BADGE.test(code)) return null;
      patched = true;
      return {
        code: code.replace(
          LINK_BADGE,
          (match, element: string) => `${match}&&${element}.type!=="embeddable"`,
        ),
        map: null,
      };
    },
    buildEnd(error) {
      if (!error && !patched) this.error("Excalidraw moved its link badge: update this plugin.");
    },
  };
}
