import React, { useEffect, useState } from 'react';
import { Download, HelpCircle, RotateCcw, Smartphone, Trash2, Wifi } from 'lucide-react';
import { formatBytes } from '../lib/audioEngine';
import { clearCachedVoicePreviews, getStorageUsageEstimate } from '../lib/storage';
import { usePWAInstall } from '../lib/usePWAInstall';
import type {
  AudioAssetRecord,
  CustomVoiceProfile,
  EnhancedAudioRecord,
  ExportRecord,
  ProjectRecord,
  ScriptRecord,
  SpeechModelInfo,
  StudioSettings,
} from '../types/studio';

interface SettingsViewProps {
  settings: StudioSettings;
  models: SpeechModelInfo[];
  projects: ProjectRecord[];
  scripts: ScriptRecord[];
  audioAssets: AudioAssetRecord[];
  enhancedVersions: EnhancedAudioRecord[];
  exportsList: ExportRecord[];
  customVoices: CustomVoiceProfile[];
  isOnline: boolean;
  onUpdateSettings: (patch: Partial<StudioSettings>) => Promise<void>;
  onReplayOnboarding: () => void;
  onOpenHelp: () => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  settings,
  models,
  projects,
  scripts,
  audioAssets,
  enhancedVersions,
  exportsList,
  customVoices,
  isOnline,
  onUpdateSettings,
  onReplayOnboarding,
  onOpenHelp,
}) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [cacheClearedMsg, setCacheClearedMsg] = useState(false);
  const [storageEstimate, setStorageEstimate] = useState<{
    usageBytes: number | null;
    quotaBytes: number | null;
  }>({ usageBytes: null, quotaBytes: null });

  const totalAudioBytes =
    audioAssets.reduce((sum, a) => sum + a.byteSize, 0) +
    enhancedVersions.reduce((sum, e) => sum + e.byteSize, 0) +
    exportsList.reduce((sum, exp) => sum + (exp.blob ? exp.blob.size : 0), 0);

  useEffect(() => {
    void getStorageUsageEstimate().then(setStorageEstimate);
  }, [projects.length, audioAssets.length, enhancedVersions.length, exportsList.length]);

  const handleClearPreviewCache = async () => {
    await clearCachedVoicePreviews();
    setCacheClearedMsg(true);
    window.setTimeout(() => setCacheClearedMsg(false), 2000);
    const est = await getStorageUsageEstimate();
    setStorageEstimate(est);
  };

  return (
    <section className="space-y-6 max-w-3xl">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-[#F5F3FF] sm:text-3xl">
            Studio Settings
          </h1>
          <p className="mt-1 text-sm text-[#9292A6]">
            Performance preferences, mobile data controls, and Android installation.
          </p>
        </div>

        <button
          type="button"
          onClick={onOpenHelp}
          className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#191925] border border-white/[0.08] px-4 text-xs font-semibold text-[#E9D5FF] hover:border-[#67E8F9]/50"
        >
          <HelpCircle className="h-4 w-4 text-[#67E8F9]" />
          <span>Help, Privacy &amp; Guide</span>
        </button>
      </div>

      {/* Personalization (No Account Required) */}
      <div className="rounded-2xl bg-[#11111B] border border-white/[0.08] p-5 space-y-4">
        <h2 className="font-display text-base font-semibold text-[#F5F3FF]">
          Studio Profile
        </h2>
        <div>
          <label htmlFor="creator-name-input" className="block text-xs text-[#9292A6]">
            Studio Greeting Name (stored locally, no account required)
          </label>
          <input
            id="creator-name-input"
            type="text"
            value={settings.creatorName}
            onChange={(e) => void onUpdateSettings({ creatorName: e.target.value })}
            placeholder="Creator"
            maxLength={40}
            className="mt-2 w-full max-w-sm rounded-xl bg-[#09090F] border border-white/[0.08] px-3.5 py-2.5 text-sm text-[#F5F3FF] placeholder:text-[#9292A6]/50 focus:border-[#A78BFA]/60 focus:outline-none"
          />
        </div>
      </div>

      {/* Low-Data & Performance Controls */}
      <div className="divide-y divide-white/[0.06] rounded-2xl bg-[#11111B] border border-white/[0.08]">
        <div className="flex items-center justify-between gap-4 p-5">
          <div>
            <h2 className="text-sm font-semibold text-[#F5F3FF]">Low-Data Mode</h2>
            <p className="mt-1 text-xs leading-relaxed text-[#9292A6]">
              Skips nonessential background animations, prevents auto-playing uncached previews, caches completed audio locally, and warns before multi-chunk speech synthesis or large uploads/exports. Low-Data Mode saves network bandwidth without downgrading your chosen audio export quality (select WAV, MP3 128–320 kbps, or M4A per export).
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-label="Toggle Low-Data Mode"
            aria-checked={settings.lowDataMode}
            onClick={() => void onUpdateSettings({ lowDataMode: !settings.lowDataMode })}
            className={`relative inline-flex h-7 w-12 shrink-0 cursor-pointer items-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#67E8F9] ${
              settings.lowDataMode ? 'bg-[#67E8F9]' : 'bg-[#191925] border border-white/[0.12]'
            }`}
          >
            <span
              className={`inline-block h-5 w-5 transform rounded-full bg-[#09090F] transition-transform ${
                settings.lowDataMode ? 'translate-x-6' : 'translate-x-1 bg-[#9292A6]'
              }`}
            />
          </button>
        </div>

        <div className="flex items-center justify-between gap-4 p-5">
          <div>
            <h2 className="text-sm font-semibold text-[#F5F3FF]">Reduced Motion</h2>
            <p className="mt-1 text-xs text-[#9292A6]">
              Minimizes entrance transitions and active bar animations for maximum battery efficiency.
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-label="Toggle Reduced Motion"
            aria-checked={settings.reducedMotion}
            onClick={() => void onUpdateSettings({ reducedMotion: !settings.reducedMotion })}
            className={`relative inline-flex h-7 w-12 shrink-0 cursor-pointer items-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#67E8F9] ${
              settings.reducedMotion ? 'bg-[#A78BFA]' : 'bg-[#191925] border border-white/[0.12]'
            }`}
          >
            <span
              className={`inline-block h-5 w-5 transform rounded-full bg-[#09090F] transition-transform ${
                settings.reducedMotion ? 'translate-x-6' : 'translate-x-1 bg-[#9292A6]'
              }`}
            />
          </button>
        </div>

        <div className="p-5 space-y-3">
          <div>
            <h2 className="text-sm font-semibold text-[#F5F3FF]">Default Speech Engine</h2>
            <p className="mt-0.5 text-xs text-[#9292A6]">
              Choose your default Google Gemini TTS engine for new projects.
            </p>
          </div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {models.map((m) => {
              const active = settings.preferredModel === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => void onUpdateSettings({ preferredModel: m.id })}
                  className={`min-h-[48px] rounded-xl border p-3 text-left transition-colors ${
                    active
                      ? 'bg-[#191925] border-[#A78BFA]/60 text-[#F5F3FF]'
                      : 'bg-[#09090F] border-white/[0.06] text-[#9292A6]'
                  }`}
                >
                  <p className="text-xs font-semibold">{m.label}</p>
                  <p className="mt-1 text-[11px] text-[#9292A6]">{m.description}</p>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Android PWA Installation & Offline Notice */}
      <div className="rounded-2xl bg-[#11111B] border border-white/[0.08] p-5 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="font-display text-base font-semibold text-[#F5F3FF]">
              Android App Installation (PWA)
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-[#9292A6]">
              Install TELL TALK on your Android home screen to launch in standalone full-screen mode with an offline application shell, saved scripts, and saved WAV playback.
            </p>
          </div>
          <Smartphone className="h-5 w-5 shrink-0 text-[#67E8F9]" />
        </div>

        <div className="rounded-xl bg-[#09090F] border border-white/[0.06] p-3.5 text-xs text-[#9292A6] space-y-1.5">
          <p className="flex items-center gap-2 font-medium text-[#F5F3FF]">
            <Wifi className="h-3.5 w-3.5 text-[#A78BFA]" />
            <span>Connection status: {isOnline ? 'Online (Cloud TTS ready)' : 'Offline (Local library only)'}</span>
          </p>
          <p>
            Cloud AI speech generation and Audio Lab FFmpeg processing always require an active internet connection. Your scripts, projects, and downloaded WAV audio stay accessible offline.
          </p>
        </div>

        {isInstalled ? (
          <p className="text-xs font-medium text-[#67E8F9]">
            Running in installed standalone mode.
          </p>
        ) : isInstallable ? (
          <button
            type="button"
            onClick={() => void install()}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#A78BFA] px-4 py-2 text-xs font-semibold text-[#09090F]"
          >
            <Download className="h-4 w-4" />
            <span>Install TELL TALK on Device</span>
          </button>
        ) : (
          <p className="text-xs leading-relaxed text-[#9292A6]">
            {isIOS
              ? 'On Safari: tap Share, then select Add to Home Screen.'
              : 'On Android Chrome: open the published URL directly (outside embedded preview frames), open Chrome menu (⋮), and tap "Install app" or "Add to Home screen".'}
          </p>
        )}
      </div>

      {/* Local Storage & Onboarding */}
      <div className="rounded-2xl bg-[#11111B] border border-white/[0.08] p-5 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-sm font-semibold text-[#F5F3FF]">Device Storage</h2>
          <p className="mt-1 text-xs text-[#9292A6] font-mono-tabular">
            {projects.length} projects · {scripts.length} scripts · {audioAssets.length} WAV takes ·{' '}
            {enhancedVersions.length} enhanced · {exportsList.length} exports · {customVoices.length} custom voices
          </p>
          <p className="mt-1 text-xs text-[#67E8F9] font-mono-tabular">
            Media footprint: {formatBytes(totalAudioBytes)}
            {storageEstimate.usageBytes !== null && storageEstimate.quotaBytes !== null
              ? ` · Browser quota: ${formatBytes(storageEstimate.usageBytes)} / ${formatBytes(
                  storageEstimate.quotaBytes
                )}`
              : ''}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void handleClearPreviewCache()}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-[#191925] border border-white/[0.08] px-3.5 py-2 text-xs font-medium text-[#9292A6] hover:text-[#F5F3FF]"
          >
            <Trash2 className="h-3.5 w-3.5" />
            <span>{cacheClearedMsg ? 'Preview cache cleared' : 'Clear preview cache'}</span>
          </button>

          <button
            type="button"
            onClick={onReplayOnboarding}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-[#191925] border border-white/[0.08] px-3.5 py-2 text-xs font-medium text-[#E9D5FF] hover:border-[#A78BFA]/40"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>Replay Intro</span>
          </button>
        </div>
      </div>

      {/* Quiet Brand Footer */}
      <footer className="pt-2 pb-4 text-xs text-[#9292A6]">
        TELL TALK · Product by Danimate Group · Give Every Word a Voice.
      </footer>
    </section>
  );
};

