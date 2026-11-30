import React from 'react';
import {
  AudioWaveform,
  BookOpen,
  Download,
  FolderKanban,
  HelpCircle,
  Lock,
  Mic2,
  SlidersHorizontal,
  Smartphone,
  Wifi,
  Wrench,
} from 'lucide-react';
import { TellTalkLogo } from './TellTalkLogo';

interface HelpAboutViewProps {
  isInstalled: boolean;
  isInstallable: boolean;
  isIOS: boolean;
  isOnline: boolean;
  onInstallApp: () => Promise<boolean>;
  onOpenSettings: () => void;
  onBackToStudio: () => void;
}

export const HelpAboutView: React.FC<HelpAboutViewProps> = ({
  isInstalled,
  isInstallable,
  isIOS,
  isOnline,
  onInstallApp,
  onOpenSettings,
  onBackToStudio,
}) => {
  return (
    <section className="space-y-6 max-w-4xl">
      {/* Editorial Brand Header */}
      <div className="rounded-2xl bg-[#11111B] border border-white/[0.08] p-5 sm:p-7 flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-4">
          <TellTalkLogo size={44} className="shrink-0 mt-0.5" />
          <div>
            <p className="text-xs font-semibold tracking-wider text-[#A78BFA] uppercase">
              TELL TALK · DANIMATE GROUP
            </p>
            <h1 className="mt-1 font-display text-2xl font-bold tracking-tight text-[#F5F3FF] sm:text-3xl">
              Studio Guide, Privacy &amp; Android Help
            </h1>
            <p className="mt-1 text-sm text-[#67E8F9] font-medium">
              Give Every Word a Voice.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap gap-2 shrink-0">
          <button
            type="button"
            onClick={onBackToStudio}
            className="inline-flex min-h-[44px] items-center rounded-xl bg-[#A78BFA] px-4 text-xs font-semibold text-[#09090F] hover:bg-[#E9D5FF]"
          >
            Back to Studio
          </button>
          <button
            type="button"
            onClick={onOpenSettings}
            className="inline-flex min-h-[44px] items-center rounded-xl bg-[#191925] border border-white/[0.08] px-4 text-xs font-medium text-[#E9D5FF]"
          >
            Open Settings
          </button>
        </div>
      </div>

      {/* 1. Core Studio Guide */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <article className="rounded-2xl bg-[#11111B] border border-white/[0.08] p-5 space-y-2.5">
          <div className="flex items-center gap-2 text-[#A78BFA]">
            <Mic2 className="h-4 w-4" />
            <h2 className="font-display text-base font-semibold text-[#F5F3FF]">
              Text-to-Speech Narration
            </h2>
          </div>
          <p className="text-xs leading-relaxed text-[#9292A6]">
            Draft or import a script in Studio, choose one of 8 preset speakers or your custom Voice Lab profiles, add delivery direction, and synthesize speech. Long scripts automatically split into sentence-safe chunks and merge cleanly into 24 kHz WAV audio without altering your words.
          </p>
        </article>

        <article className="rounded-2xl bg-[#11111B] border border-white/[0.08] p-5 space-y-2.5">
          <div className="flex items-center gap-2 text-[#67E8F9]">
            <AudioWaveform className="h-4 w-4" />
            <h2 className="font-display text-base font-semibold text-[#F5F3FF]">
              Voice Design &amp; Authorized Replication
            </h2>
          </div>
          <p className="text-xs leading-relaxed text-[#9292A6]">
            Use <strong className="text-[#F5F3FF]">Design a New Voice</strong> to create original AI vocal personas from natural-language descriptions. Use <strong className="text-[#F5F3FF]">Replicate My Voice</strong> strictly for authorized speakers: requires a clean reference recording, server 24 kHz WAV validation, and a separate spoken English consent recording.
          </p>
        </article>

        <article className="rounded-2xl bg-[#11111B] border border-white/[0.08] p-5 space-y-2.5">
          <div className="flex items-center gap-2 text-[#67E8F9]">
            <SlidersHorizontal className="h-4 w-4" />
            <h2 className="font-display text-base font-semibold text-[#F5F3FF]">
              Audio Lab Enhancement &amp; Mastering
            </h2>
          </div>
          <p className="text-xs leading-relaxed text-[#9292A6]">
            Polish generated narration or uploaded device recordings (WAV, MP3, M4A, AAC, FLAC, WebM, OGG up to 30 MB) through server FFmpeg DSP: noise reduction, 68 Hz hum filter, silence trimming, 5-band vocal EQ, de-esser, compression, and EBU R128 loudness normalization. Original tracks always stay intact.
          </p>
        </article>

        <article className="rounded-2xl bg-[#11111B] border border-white/[0.08] p-5 space-y-2.5">
          <div className="flex items-center gap-2 text-[#A78BFA]">
            <FolderKanban className="h-4 w-4" />
            <h2 className="font-display text-base font-semibold text-[#F5F3FF]">
              Projects, Scripts &amp; Multi-Format Exports
            </h2>
          </div>
          <p className="text-xs leading-relaxed text-[#9292A6]">
            Organize productions in Projects, maintain reusable drafts in Script Library with Undo/Redo and Clean Formatting, and export masters from Library &amp; Exports as WAV (24/48 kHz), MP3 (128/192/320 kbps), or M4A (192 kbps AAC). File sizes appear before download.
          </p>
        </article>
      </div>

      {/* 2. Android PWA Install Guide */}
      <div className="rounded-2xl bg-[#11111B] border border-white/[0.08] p-5 sm:p-6 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="font-display text-lg font-semibold text-[#F5F3FF]">
              Installing TELL TALK on Android
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-[#9292A6]">
              TELL TALK installs as an Android Progressive Web App (PWA) so you can launch it directly from your home screen in standalone app mode.
            </p>
          </div>
          <Smartphone className="h-5 w-5 shrink-0 text-[#67E8F9]" />
        </div>

        <ol className="space-y-2 text-xs leading-relaxed text-[#9292A6] list-decimal pl-4">
          <li>Open TELL TALK directly in <strong className="text-[#F5F3FF]">Google Chrome for Android</strong> (outside embedded preview frames).</li>
          <li>Wait a moment for the application shell to load, then tap <strong className="text-[#F5F3FF]">Install App</strong> in the top bar or Settings—or open Chrome&apos;s <strong className="text-[#F5F3FF]">⋮ Menu → Install app / Add to Home screen</strong>.</li>
          <li>Confirm installation to place the TELL TALK icon on your Android app drawer and home screen.</li>
        </ol>

        <div className="rounded-xl bg-[#09090F] border border-white/[0.06] p-3.5 text-xs text-[#9292A6]">
          <strong className="text-[#E9D5FF]">Important note:</strong> Embedded preview iframes or non-Chromium mobile browsers may suppress Chrome&apos;s automatic install prompt. Opening the published HTTPS URL directly in Android Chrome enables full standalone installation.
        </div>

        {isInstalled ? (
          <p className="text-xs font-semibold text-[#67E8F9]">
            Status: TELL TALK is running in installed standalone mode.
          </p>
        ) : isInstallable ? (
          <button
            type="button"
            onClick={() => void onInstallApp()}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#A78BFA] px-4 text-xs font-semibold text-[#09090F]"
          >
            <Download className="h-4 w-4" />
            <span>Install TELL TALK Now</span>
          </button>
        ) : isIOS ? (
          <p className="text-xs text-[#E9D5FF]">
            On iPhone/iPad Safari: tap Share → Add to Home Screen.
          </p>
        ) : null}
      </div>

      {/* 3. Internet Requirements & Low-Data Mode */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="rounded-2xl bg-[#11111B] border border-white/[0.08] p-5 space-y-2.5">
          <div className="flex items-center gap-2 text-[#67E8F9]">
            <Wifi className="h-4 w-4" />
            <h2 className="font-display text-base font-semibold text-[#F5F3FF]">
              Online vs. Offline Features
            </h2>
          </div>
          <p className="text-xs text-[#E9D5FF]">
            Current status: {isOnline ? 'Online' : 'Offline'}
          </p>
          <ul className="space-y-1.5 text-xs leading-relaxed text-[#9292A6]">
            <li><strong className="text-[#F5F3FF]">Works Offline:</strong> App shell, reading/editing scripts, organizing projects, replaying saved WAV takes, enhanced masters, and cached voice previews.</li>
            <li><strong className="text-[#F5F3FF]">Requires Internet:</strong> Cloud AI speech generation, Voice Lab design/replication, and server FFmpeg audio enhancement or MP3/M4A transcoding.</li>
            <li><strong className="text-[#F5F3FF]">Low-Data Mode:</strong> Skips auto-previews, reduces motion, caches previews, and confirms chunks and large transfers without degrading your chosen export quality.</li>
          </ul>
        </div>

        <div className="rounded-2xl bg-[#11111B] border border-white/[0.08] p-5 space-y-2.5">
          <div className="flex items-center gap-2 text-[#A78BFA]">
            <Lock className="h-4 w-4" />
            <h2 className="font-display text-base font-semibold text-[#F5F3FF]">
              Privacy &amp; Data Handling
            </h2>
          </div>
          <ul className="space-y-1.5 text-xs leading-relaxed text-[#9292A6]">
            <li><strong className="text-[#F5F3FF]">Protected API Keys:</strong> Google API credentials remain strictly on the TELL TALK server and are never stored in the browser bundle.</li>
            <li><strong className="text-[#F5F3FF]">On-Device Workspace:</strong> Your scripts, projects, and generated WAV audio are stored locally in your browser&apos;s IndexedDB—no account or cloud sync is forced.</li>
            <li><strong className="text-[#F5F3FF]">Voice Replication Consent:</strong> Spoken consent recordings are cleared from server temp storage immediately after upload and cleared from browser memory after submission.</li>
          </ul>
        </div>
      </div>

      {/* 4. Troubleshooting */}
      <div className="rounded-2xl bg-[#11111B] border border-white/[0.08] p-5 sm:p-6 space-y-3">
        <div className="flex items-center gap-2 text-[#67E8F9]">
          <Wrench className="h-4 w-4" />
          <h2 className="font-display text-lg font-semibold text-[#F5F3FF]">
            Troubleshooting
          </h2>
        </div>
        <div className="divide-y divide-white/[0.06] text-xs">
          <div className="py-2.5">
            <p className="font-semibold text-[#F5F3FF]">Speech generation fails partway through a long script</p>
            <p className="mt-1 text-[#9292A6]">
              Completed chunks are preserved automatically. Use &ldquo;Retry failed chunks&rdquo; or retry a single chunk once your connection stabilizes.
            </p>
          </div>
          <div className="py-2.5">
            <p className="font-semibold text-[#F5F3FF]">Voice Design or Replication says access restricted</p>
            <p className="mt-1 text-[#9292A6]">
              Google Voices API custom voice creation requires a Google API key/project allowlisted for custom voices. Standard preset narration works immediately with a configured Gemini key.
            </p>
          </div>
          <div className="py-2.5">
            <p className="font-semibold text-[#F5F3FF]">Microphone permission blocked on Android</p>
            <p className="mt-1 text-[#9292A6]">
              Tap the lock/site-settings icon in Chrome&apos;s address bar, allow Microphone access, or switch to Upload File inside Voice Replication or Audio Lab.
            </p>
          </div>
        </div>
      </div>

      {/* 5. About TELL TALK */}
      <footer className="rounded-2xl bg-[#11111B] border border-white/[0.08] p-5 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between text-xs text-[#9292A6]">
        <div className="flex items-center gap-2.5">
          <BookOpen className="h-4 w-4 text-[#A78BFA]" />
          <span>
            <strong className="text-[#F5F3FF]">TELL TALK</strong> · Product by <strong className="text-[#F5F3FF]">DANIMATE GROUP</strong> · Give Every Word a Voice.
          </span>
        </div>
        <span className="font-mono-tabular text-[#67E8F9]">Studio Release 5.0</span>
      </footer>
    </section>
  );
};
