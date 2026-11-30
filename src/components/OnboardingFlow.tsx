import React, { useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ArrowRight, Check } from 'lucide-react';
import { TellTalkLogo } from './TellTalkLogo';

interface OnboardingFlowProps {
  onFinish: () => void;
  reducedMotion: boolean;
}

const SCREENS = [
  {
    kicker: 'Danimate Group',
    title: 'TELL TALK',
    subtitle: 'Give Every Word a Voice.',
    detail:
      'A mobile-first voice production studio engineered for creators, storytellers, and writers.',
  },
  {
    kicker: 'Script to Speech',
    title: 'Transform scripts into expressive narration.',
    subtitle: 'Sentence-aware synthesis built for long-form writing.',
    detail:
      'Write or paste scripts of any length, preserve paragraph rhythm, and guide vocal tone in plain language.',
  },
  {
    kicker: 'Voice & Library',
    title: 'Explore voices and create your own audio projects.',
    subtitle: 'Studio speakers with local project persistence.',
    detail:
      'Preview curated Google AI speakers, save projects offline on your device, and export clean WAV audio anytime.',
  },
  {
    kicker: 'Ready',
    title: 'Welcome to your studio.',
    subtitle: 'Everything is stored privately on your device.',
    detail:
      'Cloud voice synthesis activates when you generate speech; your scripts and exported tracks remain in your library.',
  },
];

export const OnboardingFlow: React.FC<OnboardingFlowProps> = ({ onFinish, reducedMotion }) => {
  const [step, setStep] = useState(0);
  const current = SCREENS[step];
  const isLast = step === SCREENS.length - 1;

  const handleNext = () => {
    if (isLast) {
      onFinish();
    } else {
      setStep((s) => s + 1);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex flex-col justify-between bg-[#09090F] px-6 py-8 sm:px-10">
      {/* Subtle studio top hairline bar */}
      <div className="mx-auto flex w-full max-w-lg items-center justify-between pt-safe">
        <div className="flex items-center gap-2.5">
          <TellTalkLogo size={28} />
          <span className="font-display text-sm font-semibold tracking-tight text-[#F5F3FF]">
            TELL TALK
          </span>
        </div>
        <button
          type="button"
          onClick={onFinish}
          className="min-h-[44px] min-w-[44px] px-3 text-sm font-medium text-[#9292A6] transition-colors hover:text-[#F5F3FF] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#A78BFA] rounded-lg"
        >
          Skip
        </button>
      </div>

      {/* Central Editorial Stage */}
      <div className="mx-auto my-auto w-full max-w-lg py-8">
        <AnimatePresence mode="wait">
          <motion.div
            key={step}
            initial={reducedMotion ? { opacity: 1 } : { opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reducedMotion ? { opacity: 1 } : { opacity: 0, y: -8 }}
            transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
          >
            {step === 0 && (
              <div className="mb-8">
                <TellTalkLogo size={64} animate={!reducedMotion} />
              </div>
            )}

            <p className="text-xs font-medium tracking-wider text-[#A78BFA] uppercase">
              {current.kicker}
            </p>
            <h1 className="mt-3 font-display text-3xl font-bold leading-tight tracking-tight text-[#F5F3FF] sm:text-4xl">
              {current.title}
            </h1>
            <p className="mt-3 text-lg font-medium text-[#E9D5FF]">
              {current.subtitle}
            </p>
            <p className="mt-4 max-w-md text-sm leading-relaxed text-[#9292A6]">
              {current.detail}
            </p>
          </motion.div>
        </AnimatePresence>
      </div>

      {/* Bottom Thumb Zone Controls */}
      <div className="mx-auto flex w-full max-w-lg items-center justify-between gap-4 pb-safe">
        {/* Progress step indicator */}
        <div className="flex items-center gap-2" role="tablist" aria-label="Onboarding steps">
          {SCREENS.map((item, idx) => (
            <button
              key={item.title}
              type="button"
              onClick={() => setStep(idx)}
              aria-label={`Step ${idx + 1} of ${SCREENS.length}`}
              aria-selected={idx === step}
              className="flex min-h-[44px] items-center px-1 focus-visible:outline-none"
            >
              <span
                className={`block h-1.5 rounded-full transition-all duration-200 ${
                  idx === step
                    ? 'w-7 bg-[#67E8F9]'
                    : idx < step
                    ? 'w-3 bg-[#A78BFA]/70'
                    : 'w-2 bg-[#9292A6]/30'
                }`}
              />
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={handleNext}
          className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl bg-[#A78BFA] px-6 py-3 text-sm font-semibold text-[#09090F] transition-transform active:scale-[0.97] hover:bg-[#E9D5FF] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#67E8F9]"
        >
          <span>{isLast ? 'Enter Studio' : 'Continue'}</span>
          {isLast ? <Check className="h-4 w-4" /> : <ArrowRight className="h-4 w-4" />}
        </button>
      </div>
    </div>
  );
};
