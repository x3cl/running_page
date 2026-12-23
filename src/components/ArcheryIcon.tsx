import type { SVGProps } from 'react';

export const ARCHERY_COLOR = '#bc8cff';

export const ArcheryIcon = (props: SVGProps<SVGSVGElement>) => (
  <svg
    viewBox="-12 -12 24 24"
    width={24}
    height={24}
    fill="none"
    stroke="currentColor"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
    {...props}
  >
    <g transform="rotate(-40)">
      <path d="M-3-10.3 -7.8 0 -3 10.3" strokeWidth="1.2" />
      <path d="M-3-10.3C-1-8 3.2-7 3.2 0S-1 8-3 10.3" strokeWidth="2.2" />
      <path d="M-7.8 0H8" strokeWidth="1.8" strokeLinecap="butt" />
      <path d="M11.8 0 6-3.2 7 0 6 3.2Z" fill="currentColor" stroke="none" />
    </g>
  </svg>
);
