import React from 'react';

interface FloeLogoProps {
  className?: string;
  size?: number;
}

export const FloeLogo: React.FC<FloeLogoProps> = ({ className = 'w-4 h-4', size = 16 }) => {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
    >
      {/* Top fluid crest */}
      <path
        d="M3 12C6.5 6.5 10 6 12 10.5C14 15 17.5 14.5 21 8"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {/* Bottom subtle secondary flow */}
      <path
        d="M7 16.5C9.5 13.5 11.5 13 13 15C14.5 17 16.5 16.5 19 12.5"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeOpacity="0.45"
      />
    </svg>
  );
};
