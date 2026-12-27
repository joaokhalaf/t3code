import type { SVGProps } from "react";

const FACETS = [
  ["M14.5 13.1L16.2 1.4L28.6 8.5z", 0.62],
  ["M14.6 13.5L28.7 8.8L28.8 23.1z", 0.34],
  ["M14.4 13.8L28.6 23.5L16.2 30.6z", 0.2],
  ["M14.1 13.8L15.8 30.6L3.4 23.5z", 0.42],
  ["M13.8 13.5L3.2 23.1L3.2 8.9z", 0.8],
  ["M14.0 13.0L3.4 8.5L15.7 1.3z", 1],
] as const;

/** The product's logo, in the color of the text around it. */
export function JacaMark(props: SVGProps<SVGSVGElement>) {
  return (
    <svg {...props} viewBox="2 0 28 32" fill="currentColor" xmlns="http://www.w3.org/2000/svg">
      {FACETS.map(([d, opacity]) => (
        <path key={d} d={d} opacity={opacity} />
      ))}
    </svg>
  );
}
