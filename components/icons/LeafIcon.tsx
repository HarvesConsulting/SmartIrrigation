
import React from 'react';

export const LeafIcon: React.FC<React.SVGProps<SVGSVGElement>> = (props) => (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    width="24"
    height="24"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    {...props}
  >
    <path d="M11 20A7 7 0 0 1 4 13V8a2 2 0 0 1 2-2h2" />
    <path d="M4 14a2 2 0 0 0 2 2h2" />
    <path d="M13 4A7 7 0 0 1 20 11v5a2 2 0 0 1-2 2h-2" />
    <path d="M20 10a2 2 0 0 0-2-2h-2" />
    <path d="M12 2v20" />
  </svg>
);
