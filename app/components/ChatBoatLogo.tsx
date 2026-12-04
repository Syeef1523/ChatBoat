import React from 'react';

interface ChatBoatLogoProps {
  size?: number;
  className?: string;
}

export function ChatBoatLogo({ size = 36, className = '' }: ChatBoatLogoProps) {
  return (
    <div
      style={{ width: size, height: size }}
      className={`inline-flex items-center justify-center rounded-xl bg-sky-600 text-white shadow-sm shadow-sky-600/20 shrink-0 ${className}`}
      aria-hidden="true"
    >
      <svg
        viewBox="0 0 64 64"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="w-[68%] h-[68%]"
      >
        {/* Main Sail */}
        <path
          d="M31 11C41.5 14.2 48.5 23.8 50.5 36.2L30.5 41.8C34.8 33.4 35.6 22.8 31 11Z"
          fill="currentColor"
        />
        {/* Fore Sail */}
        <path
          d="M30.5 18.5C27.5 25.4 20.5 33.2 13.5 39.2C19.6 38 24.8 38.4 28.8 39.8C31.8 33.8 32.5 26 30.5 18.5Z"
          fill="currentColor"
          fillOpacity="0.92"
        />
        {/* Boat Hull & Ocean Wave */}
        <path
          d="M11 49.5C15.5 44.5 22.8 42.8 29.8 43.2C38.5 43.6 46.8 39.5 54 40.5C51.2 43.2 47.4 47.4 43.6 50.2C39.2 53.5 33.5 53.8 28.4 51.8C22.4 49.4 16.5 49.8 11 49.5Z"
          fill="currentColor"
        />
      </svg>
    </div>
  );
}
