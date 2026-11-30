import React from 'react';
import { motion } from 'motion/react';

interface TellTalkLogoProps {
  size?: number;
  animate?: boolean;
  className?: string;
}

export const TellTalkLogo: React.FC<TellTalkLogoProps> = ({
  size = 32,
  animate = false,
  className = '',
}) => {
  const barDelays = [0.05, 0.12, 0.19, 0.26];
  const bars = [
    { x: 184, y: 218, h: 48, fill: '#67E8F9' },
    { x: 224, y: 176, h: 132, fill: '#A78BFA' },
    { x: 264, y: 156, h: 172, fill: '#E9D5FF' },
    { x: 304, y: 198, h: 88, fill: '#67E8F9' },
  ];

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 512 512"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <defs>
        <linearGradient id="tt-signal-grad" x1="112" y1="128" x2="400" y2="384" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#67E8F9" />
          <stop offset="55%" stopColor="#A78BFA" />
          <stop offset="100%" stopColor="#E9D5FF" />
        </linearGradient>
      </defs>
      <rect width="512" height="512" rx="120" fill="#11111B" />
      <rect
        x="16"
        y="16"
        width="480"
        height="480"
        rx="108"
        stroke="#A78BFA"
        strokeOpacity="0.22"
        strokeWidth="4"
      />
      <path
        d="M128 240C128 169.308 185.308 112 256 112C326.692 112 384 169.308 384 240C384 310.692 326.692 368 256 368H180L132 404V330C129.371 301.21 128 271.24 128 240Z"
        stroke="url(#tt-signal-grad)"
        strokeWidth="22"
        strokeLinejoin="round"
        strokeLinecap="round"
      />
      {bars.map((bar, i) =>
        animate ? (
          <motion.rect
            key={bar.x}
            x={bar.x}
            y={bar.y}
            width="22"
            height={bar.h}
            rx="11"
            fill={bar.fill}
            initial={{ opacity: 0, scaleY: 0.25 }}
            animate={{ opacity: 1, scaleY: 1 }}
            transition={{
              delay: barDelays[i],
              duration: 0.42,
              ease: [0.16, 1, 0.3, 1],
            }}
            style={{ transformOrigin: `${bar.x + 11}px 242px` }}
          />
        ) : (
          <rect
            key={bar.x}
            x={bar.x}
            y={bar.y}
            width="22"
            height={bar.h}
            rx="11"
            fill={bar.fill}
          />
        )
      )}
    </svg>
  );
};
