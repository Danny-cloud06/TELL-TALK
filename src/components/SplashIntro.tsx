import React, { useEffect } from 'react';
import { motion } from 'motion/react';
import { TellTalkLogo } from './TellTalkLogo';

interface SplashIntroProps {
  onComplete: () => void;
  reducedMotion: boolean;
}

export const SplashIntro: React.FC<SplashIntroProps> = ({ onComplete, reducedMotion }) => {
  useEffect(() => {
    const duration = reducedMotion ? 120 : 1050;
    const timer = window.setTimeout(onComplete, duration);
    return () => window.clearTimeout(timer);
  }, [onComplete, reducedMotion]);

  if (reducedMotion) {
    return null;
  }

  return (
    <motion.div
      initial={{ opacity: 1 }}
      animate={{ opacity: 0 }}
      transition={{ delay: 0.8, duration: 0.25, ease: 'easeOut' }}
      className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-[#09090F] px-6"
      aria-label="TELL TALK Studio loading"
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.88 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration: 0.38, ease: [0.16, 1, 0.3, 1] }}
        className="flex flex-col items-center"
      >
        <TellTalkLogo size={72} animate />
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.24, duration: 0.38, ease: [0.16, 1, 0.3, 1] }}
          className="mt-5 text-center"
        >
          <span className="font-display text-2xl font-bold tracking-tight text-[#F5F3FF]">
            TELL TALK
          </span>
          <p className="mt-1 text-xs tracking-wide text-[#9292A6]">
            Danimate Group · Voice Production Studio
          </p>
        </motion.div>
      </motion.div>
    </motion.div>
  );
};
