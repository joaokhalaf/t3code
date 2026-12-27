import { DOT_BACKGROUNDS, type DotBackground } from "../dotBackgrounds";
import { useTheme } from "../hooks/useTheme";
import { observeResize } from "../lib/observeResize";
import { cn } from "../lib/utils";
import { resolveThemeHalf } from "../themePalette";

const FRAME_MS = 1000 / 24;

function start(canvas: HTMLCanvasElement, { paint, animated }: DotBackground, still: boolean) {
  const ctx = canvas.getContext("2d");
  const view = canvas.ownerDocument.defaultView;
  if (!ctx || !view) return;
  const draw = (now: number) => {
    const scale = view.devicePixelRatio;
    const { clientWidth: width, clientHeight: height } = canvas;
    const [w, h] = [Math.round(width * scale), Math.round(height * scale)];
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    ctx.clearRect(0, 0, width, height);
    ctx.globalAlpha = 1;
    paint({ ctx, width, height, time: now / 1000, center: width / 2 });
  };
  const stopResizing = observeResize(canvas, () => draw(view.performance.now()));
  if (!animated || still) return stopResizing;

  const reducedMotion = view.matchMedia("(prefers-reduced-motion: reduce)");
  let last = 0;
  let request = 0;
  const tick = (now: number) => {
    request = view.requestAnimationFrame(tick);
    if (reducedMotion.matches || now - last < FRAME_MS - 2) return;
    last = now;
    draw(now);
  };
  const run = () => {
    view.cancelAnimationFrame(request);
    request = view.requestAnimationFrame(tick);
  };
  const pause = () => view.cancelAnimationFrame(request);
  // A repainting canvas keeps the GPU awake, so it only moves while the person is in the app.
  view.addEventListener("focus", run);
  view.addEventListener("blur", pause);
  if (canvas.ownerDocument.hasFocus()) run();
  return () => {
    pause();
    view.removeEventListener("focus", run);
    view.removeEventListener("blur", pause);
    stopResizing();
  };
}

/** The picture of a "dots" theme. Its parent needs `isolate`. It dims and stops behind messages. */
export function ThemeDotBackground({ behindMessages }: { readonly behindMessages: boolean }) {
  const { theme, themeHalves, resolvedTheme } = useTheme();
  const background = DOT_BACKGROUNDS[resolveThemeHalf(theme, themeHalves, resolvedTheme)];
  if (!background || resolvedTheme !== "dark") return null;
  return (
    <canvas
      aria-hidden
      ref={(canvas) => (canvas ? start(canvas, background, behindMessages) : undefined)}
      className={cn(
        "pointer-events-none absolute inset-0 -z-1 size-full",
        behindMessages && "opacity-30",
      )}
    />
  );
}
