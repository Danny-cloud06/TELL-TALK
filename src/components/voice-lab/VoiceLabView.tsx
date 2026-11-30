import React, { useState } from 'react';
import {
  ArrowUpRight,
  AudioWaveform,
  FolderHeart,
  Mic,
  Play,
  Sliders,
  Wand2,
} from 'lucide-react';
import type { CustomVoiceProfile, ProjectRecord, VoiceProfile } from '../../types/studio';
import { VoiceCollectionView } from './VoiceCollectionView';
import { VoiceDesignStudio } from './VoiceDesignStudio';
import { VoiceReplicationWizard } from './VoiceReplicationWizard';

export type VoiceLabSubView = 'hub' | 'design' | 'replicate' | 'collection';

interface VoiceLabViewProps {
  initialSubView?: VoiceLabSubView;
  presetVoices: VoiceProfile[];
  customVoices: CustomVoiceProfile[];
  projects?: ProjectRecord[];
  favoriteVoiceIds?: string[];
  lowDataMode: boolean;
  reducedMotion: boolean;
  isOnline: boolean;
  onVoiceCreated: (voice: CustomVoiceProfile) => Promise<void>;
  onUpdateCustomVoice: (voice: CustomVoiceProfile) => Promise<void>;
  onDeleteCustomVoice: (voiceId: string, deleteFromProvider: boolean) => Promise<void>;
  onSyncProviderVoices: () => Promise<{ syncedCount: number; message: string }>;
  onUseVoiceInStudio: (providerVoiceId: string) => void;
  onToggleFavoriteVoice?: (voiceId: string) => Promise<void>;
  onOpenProject?: (project: ProjectRecord) => void;
  onOpenPresetVoices?: () => void;
}

export const VoiceLabView: React.FC<VoiceLabViewProps> = ({
  initialSubView = 'hub',
  presetVoices,
  customVoices,
  projects = [],
  favoriteVoiceIds = [],
  lowDataMode,
  reducedMotion,
  isOnline,
  onVoiceCreated,
  onUpdateCustomVoice,
  onDeleteCustomVoice,
  onSyncProviderVoices,
  onUseVoiceInStudio,
  onToggleFavoriteVoice,
  onOpenProject,
  onOpenPresetVoices,
}) => {
  const [subView, setSubView] = useState<VoiceLabSubView>(initialSubView);

  if (subView === 'design') {
    return (
      <VoiceDesignStudio
        presetVoices={presetVoices}
        customVoices={customVoices}
        lowDataMode={lowDataMode}
        isOnline={isOnline}
        onBack={() => setSubView('hub')}
        onVoiceCreated={onVoiceCreated}
        onUseVoiceInStudio={onUseVoiceInStudio}
        onOpenCollection={() => setSubView('collection')}
      />
    );
  }

  if (subView === 'replicate') {
    return (
      <VoiceReplicationWizard
        lowDataMode={lowDataMode}
        reducedMotion={reducedMotion}
        isOnline={isOnline}
        onBack={() => setSubView('hub')}
        onVoiceCreated={onVoiceCreated}
        onUseVoiceInStudio={onUseVoiceInStudio}
        onOpenCollection={() => setSubView('collection')}
      />
    );
  }

  if (subView === 'collection') {
    return (
      <VoiceCollectionView
        customVoices={customVoices}
        projects={projects}
        favoriteVoiceIds={favoriteVoiceIds}
        lowDataMode={lowDataMode}
        isOnline={isOnline}
        onBack={() => setSubView('hub')}
        onUpdateCustomVoice={onUpdateCustomVoice}
        onDeleteCustomVoice={onDeleteCustomVoice}
        onSyncProviderVoices={onSyncProviderVoices}
        onUseVoiceInStudio={onUseVoiceInStudio}
        onToggleFavoriteVoice={onToggleFavoriteVoice}
        onOpenProject={onOpenProject}
        onOpenDesign={() => setSubView('design')}
        onOpenReplicate={() => setSubView('replicate')}
      />
    );
  }

  const designedCount = customVoices.filter((v) => v.voiceType === 'prompted').length;
  const replicatedCount = customVoices.filter((v) => v.voiceType === 'replicated').length;
  const recentVoices = customVoices.slice(0, 4);

  return (
    <section className="space-y-8">
      {/* Voice Lab Studio Header */}
      <div className="rounded-2xl bg-[#11111B] border border-white/[0.08] p-5 sm:p-7">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-2xl">
            <p className="text-xs font-medium tracking-wide text-[#67E8F9]">
              VOICE INTELLIGENCE · MILESTONE 2
            </p>
            <h1 className="mt-2 font-display text-2xl font-bold tracking-tight text-[#F5F3FF] sm:text-4xl">
              Voice Lab
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-[#9292A6]">
              Craft original AI voices from natural descriptions or create an authorized voice replica backed by spoken speaker consent. All saved custom voices plug straight into Tell Talk Studio.
            </p>
          </div>

          <div className="font-mono-tabular text-right text-xs text-[#9292A6] space-y-2">
            <div>
              <span className="block text-2xl font-bold text-[#F5F3FF]">{customVoices.length}</span>
              <span>
                {customVoices.length === 1 ? 'Saved Voice' : 'Saved Voices'} ({designedCount} designed ·{' '}
                {replicatedCount} replicated)
              </span>
            </div>
            {onOpenPresetVoices && (
              <button
                type="button"
                onClick={onOpenPresetVoices}
                className="inline-flex min-h-[36px] items-center gap-1 text-xs font-sans font-medium text-[#A78BFA] hover:text-[#E9D5FF]"
              >
                <span>Browse Preset Voices</span>
                <ArrowUpRight className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Three Primary Voice Lab Actions */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <button
          type="button"
          onClick={() => setSubView('design')}
          className="group flex flex-col justify-between rounded-2xl bg-[#191925] border border-[#A78BFA]/30 p-5 text-left transition-colors hover:border-[#A78BFA]/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#67E8F9]"
        >
          <div>
            <div className="flex items-center justify-between">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#09090F] text-[#A78BFA]">
                <Wand2 className="h-5 w-5" />
              </span>
              <ArrowUpRight className="h-4 w-4 text-[#9292A6] group-hover:text-[#E9D5FF]" />
            </div>
            <h2 className="mt-4 font-display text-xl font-bold text-[#F5F3FF]">
              Design a New Voice
            </h2>
            <p className="mt-1.5 text-xs leading-relaxed text-[#9292A6]">
              Compose vocal character, texture, accent, pitch, and optional base voice remixing via Google&apos;s prompted voice engine.
            </p>
          </div>
          <span className="mt-5 inline-flex items-center text-xs font-semibold text-[#A78BFA]">
            Open Voice Design Studio
          </span>
        </button>

        <button
          type="button"
          onClick={() => setSubView('replicate')}
          className="group flex flex-col justify-between rounded-2xl bg-[#11111B] border border-white/[0.08] p-5 text-left transition-colors hover:border-[#67E8F9]/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#67E8F9]"
        >
          <div>
            <div className="flex items-center justify-between">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#09090F] text-[#67E8F9]">
                <Mic className="h-5 w-5" />
              </span>
              <ArrowUpRight className="h-4 w-4 text-[#9292A6] group-hover:text-[#67E8F9]" />
            </div>
            <h2 className="mt-4 font-display text-xl font-bold text-[#F5F3FF]">
              Replicate My Voice
            </h2>
            <p className="mt-1.5 text-xs leading-relaxed text-[#9292A6]">
              Guided 6-step workflow with microphone capture, 24 kHz mono normalization, and mandatory spoken speaker consent.
            </p>
          </div>
          <span className="mt-5 inline-flex items-center text-xs font-semibold text-[#67E8F9]">
            Start Authorized Workflow
          </span>
        </button>

        <button
          type="button"
          onClick={() => setSubView('collection')}
          className="group flex flex-col justify-between rounded-2xl bg-[#11111B] border border-white/[0.08] p-5 text-left transition-colors hover:border-[#A78BFA]/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#67E8F9]"
        >
          <div>
            <div className="flex items-center justify-between">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#09090F] text-[#E9D5FF]">
                <FolderHeart className="h-5 w-5" />
              </span>
              <ArrowUpRight className="h-4 w-4 text-[#9292A6] group-hover:text-[#F5F3FF]" />
            </div>
            <h2 className="mt-4 font-display text-xl font-bold text-[#F5F3FF]">
              My Voice Collection
            </h2>
            <p className="mt-1.5 text-xs leading-relaxed text-[#9292A6]">
              Inspect saved custom voices, synthesize on-demand previews, sync with Google storage, rename, or manage deletions.
            </p>
          </div>
          <span className="mt-5 inline-flex items-center text-xs font-semibold text-[#E9D5FF]">
            {customVoices.length === 0
              ? 'Open Empty Collection'
              : `Browse ${customVoices.length} Saved ${customVoices.length === 1 ? 'Voice' : 'Voices'}`}
          </span>
        </button>
      </div>

      {/* Recently Created Custom Voices or Clean Empty State */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-lg font-semibold text-[#F5F3FF]">
            Recently Created Custom Voices
          </h2>
          {customVoices.length > 0 && (
            <button
              type="button"
              onClick={() => setSubView('collection')}
              className="min-h-[44px] px-2 text-xs font-medium text-[#A78BFA] hover:text-[#E9D5FF]"
            >
              View all ({customVoices.length})
            </button>
          )}
        </div>

        {recentVoices.length === 0 ? (
          <div className="rounded-2xl bg-[#11111B] border border-white/[0.06] p-6 sm:p-8 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div className="flex items-start gap-3.5">
              <AudioWaveform className="h-6 w-6 shrink-0 text-[#A78BFA] mt-0.5" />
              <div>
                <p className="text-sm font-semibold text-[#F5F3FF]">
                  Your Voice Lab collection is empty
                </p>
                <p className="mt-1 text-xs leading-relaxed text-[#9292A6]">
                  Design an original persona from text or record a consent-verified personal voice replica to see it listed here with availability status and live preview controls.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setSubView('design')}
              className="inline-flex min-h-[44px] shrink-0 items-center justify-center rounded-xl bg-[#A78BFA] px-4 text-xs font-semibold text-[#09090F] hover:bg-[#E9D5FF]"
            >
              Design First Voice
            </button>
          </div>
        ) : (
          <div className="divide-y divide-white/[0.06] rounded-2xl bg-[#11111B] border border-white/[0.08]">
            {recentVoices.map((voice) => (
              <div
                key={voice.id}
                className="flex flex-col gap-3 px-4 py-4 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-[#F5F3FF] truncate">
                    {voice.displayName}
                  </p>
                  <p className="mt-1 font-mono-tabular text-xs text-[#9292A6] truncate">
                    <span className="text-[#67E8F9]">
                      {voice.voiceType === 'prompted' ? 'Designed' : 'Replicated'}
                    </span>{' '}
                    · {voice.providerVoiceId} · {voice.status} ·{' '}
                    {new Date(voice.createdAt).toLocaleDateString()}
                  </p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => setSubView('collection')}
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#191925] border border-white/[0.08] px-3 text-xs font-medium text-[#E9D5FF]"
                  >
                    <Play className="h-3.5 w-3.5 text-[#67E8F9]" />
                    <span>Preview</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onUseVoiceInStudio(voice.providerVoiceId)}
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#A78BFA] px-3 text-xs font-semibold text-[#09090F] hover:bg-[#E9D5FF]"
                  >
                    <Sliders className="h-3.5 w-3.5" />
                    <span>Use in Studio</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
};
