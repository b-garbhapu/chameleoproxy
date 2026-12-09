import React from 'react';

export default function ChameleoLogo({ size = 28 }: { size?: number }) {
  const gradId = `chameleo-grad-${size}`;
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      style={{ flexShrink: 0 }}
    >
      <defs>
        <linearGradient id={gradId} x1="12" y1="6" x2="54" y2="60" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#10b981" />
          <stop offset="55%" stopColor="#06b6d4" />
          <stop offset="100%" stopColor="#8b5cf6" />
        </linearGradient>
      </defs>

      {/* Mountain-ridge crest along the top of the casque */}
      <path
        d="M20 15.5L21.5 10.4Q22 9.4 22.8 10.2L25.5 12.8L27.3 8.2Q28 7.1 28.8 8.2L31.4 12.1L33.8 9.2Q34.5 8.3 35.2 9.4L37.2 13.2L32 14L25 14.5Z"
        fill={`url(#${gradId})`}
      />

      {/* Head with swept-back casque + plump S-curved body */}
      <path
        d="M15 20C19 13 28 11 37 12.5C46 14 53.5 19.5 53.5 26.8C53.5 32.5 46 36.5 38 36C35 35.8 33 35 31.5 34.5C37.5 36.5 40 40 39 43.8C38 47 33 48.2 26 47.2C20.5 46.5 16.5 44 16 40C16 33.5 21 30.5 28 30.5C26 26 27 21.5 30 18.5C25 17.5 19.5 18.5 15 20Z"
        fill={`url(#${gradId})`}
      />

      {/* Tapered chameleon spiral tail (wide at base, narrowing smoothly to the tip) */}
      <path
        d="M16 39C13 48 15.5 58.5 24.5 60C32.5 61.2 37.5 56.5 36.8 51.2C36.2 46.8 31 45.2 27 47.2C23.8 48.8 23.4 53 25.8 55C27.8 56.6 30.8 56 31.6 54.2C32.2 52.8 31 51.2 29.6 51.4C29.8 52.4 29.2 53.6 27.6 53.5C26.2 53.3 25.8 50.8 28 49.4C30.8 47.7 34 49 34.2 52C34.5 55.4 30.5 57.8 25 56.6C19.2 55.3 18.8 48.5 21.8 42.5Z"
        fill={`url(#${gradId})`}
      />

      {/* Subtle chameleon back stripes */}
      <path d="M18.5 35.5L23.5 36.8" stroke="#091310" strokeOpacity="0.28" strokeWidth="1.7" strokeLinecap="round" />
      <path d="M17.2 39.5L22.5 40.5" stroke="#091310" strokeOpacity="0.28" strokeWidth="1.7" strokeLinecap="round" />

      {/* Cute little front arm */}
      <path
        d="M35.5 37.5L39.5 40.2"
        stroke="#2dd4bf"
        strokeWidth="3.2"
        strokeLinecap="round"
      />

      {/* Subtle closed smile line curving from the snout into a happy dimple */}
      <path
        d="M53.2 26.6C47.5 29.0 40.5 30.2 35.5 29.4C34.3 29.2 34.1 28.3 35.0 28.1"
        stroke="#042f2e"
        strokeOpacity="0.65"
        strokeWidth="1.2"
        strokeLinecap="round"
      />

      {/* Big expressive chameleon eye */}
      <circle cx="39.5" cy="21.5" r="5" fill="#ffffff" />
      <circle cx="40.8" cy="21.5" r="2.6" fill="#0f172a" />
      <circle cx="41.8" cy="20.4" r="0.9" fill="#ffffff" />
    </svg>
  );
}
