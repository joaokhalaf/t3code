import type { SVGProps } from "react";

/** The K of the product name; the caller sets "Code" beside it. */
export function KWordmark(props: SVGProps<SVGSVGElement>) {
  return (
    <svg {...props} viewBox="250 450 550 440" xmlns="http://www.w3.org/2000/svg">
      <path
        d="M250 450H400V610L585 450H790L545 655L800 890H595L400 705V890H250Z"
        fill="currentColor"
      />
    </svg>
  );
}
