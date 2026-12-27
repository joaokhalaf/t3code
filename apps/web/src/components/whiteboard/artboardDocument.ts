import { randomUUID } from "../../lib/utils";

const TARGET_MESSAGE = "whiteboard:target";

// The page comes from an agent: it runs in an opaque origin and cannot reach the network.
const CONTENT_POLICY = [
  "default-src 'none'",
  "img-src data: blob:",
  "media-src data: blob:",
  "font-src data:",
  "style-src 'unsafe-inline'",
  "script-src 'unsafe-inline'",
].join("; ");

const TARGET_SCRIPT = `addEventListener("message",({data,source})=>{
if(source!==parent||!data||data.type!==${JSON.stringify(TARGET_MESSAGE)})return;
const at=document.elementFromPoint(data.x-scrollX,data.y-scrollY);
const path=[];
for(let node=at;node&&node!==document.documentElement;node=node.parentElement)
path.unshift(node.localName+(node.id?"#"+node.id:""));
source.postMessage({type:data.type,id:data.id,target:at&&JSON.stringify({path:path.slice(-4).join(" > "),text:(at.textContent||"").trim().slice(0,120)})},"*")})`;

const HEAD = `<meta http-equiv="Content-Security-Policy" content="${CONTENT_POLICY}"><script>${TARGET_SCRIPT}</script>`;

/** After the doctype and head tags, because anything before them puts the page in quirks mode. */
export function artboardDocument(html: string): string {
  const start = /^\s*(?:<!doctype[^>]*>)?\s*(?:<html[^>]*>)?\s*(?:<head[^>]*>)?/iu.exec(html)![0];
  return start + HEAD + html.slice(start.length);
}

/** Asks the page what sits at a point. It is isolated, so the answer comes by message. */
export function artboardTargetAt(
  frame: HTMLIFrameElement | null,
  x: number,
  y: number,
): Promise<string | null> {
  const page = frame?.contentWindow;
  if (!page) return Promise.resolve(null);
  const id = randomUUID();
  return new Promise((resolve) => {
    const finish = (target: string | null) => {
      clearTimeout(timeout);
      window.removeEventListener("message", listen);
      resolve(target);
    };
    const listen = ({ source, data }: MessageEvent) => {
      if (source !== page || data?.type !== TARGET_MESSAGE || data.id !== id) return;
      finish(typeof data.target === "string" ? data.target.slice(0, 600) : null);
    };
    const timeout = setTimeout(() => finish(null), 400);
    window.addEventListener("message", listen);
    page.postMessage({ type: TARGET_MESSAGE, id, x, y }, "*");
  });
}
