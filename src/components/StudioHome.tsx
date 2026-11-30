import React from 'react';
import {
  ArrowUpRight,
  AudioWaveform,
  FileText,
  FolderOpen,
  Mic2,
  Play,
  Plus,
  Sliders,
  SlidersHorizontal,
  Star,
} from 'lucide-react';
import { formatBytes } from '../lib/audioEngine';
import { analyzeScript, formatDuration } from '../lib/textSegmentation';
import type {
  AudioAssetRecord,
  CustomVoiceProfile,
  EnhancedAudioRecord,
  ProjectRecord,
  ScriptRecord,
  VoiceProfile,
} from '../types/studio';

interface StudioHomeProps {
  creatorName: string;
  projects: ProjectRecord[];
  scripts: ScriptRecord[];
  audioAssets: AudioAssetRecord[];
  enhancedVersions: EnhancedAudioRecord[];
  presetVoices: VoiceProfile[];
  customVoices: CustomVoiceProfile[];
  favoriteVoiceIds: string[];
  activeVoice: VoiceProfile;
  activeCustomVoice: CustomVoiceProfile | null;
  lowDataMode: boolean;
  onCreateProjectModal: () => void;
  onQuickStartTts: () => void;
  onOpenAudioLab: () => void;
  onOpenProject: (project: ProjectRecord) => void;
  onOpenScript: (script: ScriptRecord) => void;
  onOpenScripts: () => void;
  onOpenVoices: () => void;
  onOpenVoiceLab: () => void;
  onPlayAudioAsset: (asset: AudioAssetRecord) => void;
  onEnhanceAudioAsset: (assetId: string) => void;
  onOpenLibrary: () => void;
  onOpenProjects: () => void;
  onToggleFavoriteProject: (project: ProjectRecord) => Promise<void>;
}

function getGreetingPrefix(): string {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

export const StudioHome: React.FC<StudioHomeProps> = ({
  creatorName,
  projects,
  scripts,
  audioAssets,
  enhancedVersions,
  presetVoices,
  customVoices,
  favoriteVoiceIds,
  activeVoice,
  activeCustomVoice,
  lowDataMode,
  onCreateProjectModal,
  onQuickStartTts,
  onOpenAudioLab,
  onOpenProject,
  onOpenScript,
  onOpenScripts,
  onOpenVoices,
  onOpenVoiceLab,
  onPlayAudioAsset,
  onEnhanceAudioAsset,
  onOpenLibrary,
  onOpenProjects,
  onToggleFavoriteProject,
}) => {
  const greeting = creatorName.trim()
    ? `${getGreetingPrefix()}, ${creatorName.trim()}`
    : `${getGreetingPrefix()}, Creator`;

  const activeProjects = projects.filter((p) => p.status !== 'archived');
  const continueProject =
    activeProjects.find((p) => p.generationStatus === 'partial' || p.generationStatus === 'draft') ??
    activeProjects[0] ??
    null;

  const recentProjects = activeProjects.slice(0, 4);
  const recentAudio = audioAssets.slice(0, 4);
  const recentScripts = scripts.slice(0, 3);

  const favoriteProjects = activeProjects.filter((p) => p.isFavorite);
  const favoriteScripts = scripts.filter((s) => s.isFavorite);
  const favoriteAudio = audioAssets.filter((a) => a.isFavorite);
  const favoriteEnhanced = enhancedVersions.filter((e) => e.isFavorite);
  const hasAnyFavorites =
    favoriteProjects.length > 0 ||
    favoriteScripts.length > 0 ||
    favoriteAudio.length > 0 ||
    favoriteEnhanced.length > 0 ||
    favoriteVoiceIds.length > 0;

  const isBrandNewUser =
    projects.length === 0 && scripts.length === 0 && audioAssets.length === 0 && customVoices.length === 0;

  const favoriteCustomVoices = customVoices.filter((cv) => favoriteVoiceIds.includes(cv.providerVoiceId));
  const favoritePresetVoices = presetVoices.filter((pv) => favoriteVoiceIds.includes(pv.id));

  return (
    <section className="space-y-8">
      {/* Asymmetrical Editorial Creator Home Hero */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 lg:items-stretch">
        <div className="lg:col-span-8 flex flex-col justify-between rounded-2xl bg-[#11111B] border border-white/[0.08] p-5 sm:p-7">
          <div>
            <p className="text-xs font-medium tracking-wide text-[#A78BFA]">
              TELL TALK · Danimate Group
            </p>
            <h1 className="mt-2 font-display text-2xl font-bold tracking-tight text-[#F5F3FF] sm:text-4xl">
              {greeting}. Give Every Word a Voice.
            </h1>
            <p className="mt-2.5 max-w-xl text-sm leading-relaxed text-[#9292A6]">
              Organize productions, draft scripts with live autosave, generate expressive AI narration, and master recordings inside Audio Lab.
            </p>
          </div>

          <div className="mt-6 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={onCreateProjectModal}
              className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl bg-[#A78BFA] px-5 py-3 text-sm font-semibold text-[#09090F] transition-transform hover:bg-[#E9D5FF] active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#67E8F9]"
            >
              <Plus className="h-4 w-4" />
              <span>Quick Start New Project</span>
            </button>

            <button
              type="button"
              onClick={onQuickStartTts}
              className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl bg-[#191925] border border-white/[0.08] px-4 py-3 text-sm font-medium text-[#F5F3FF] transition-colors hover:border-[#A78BFA]/45"
            >
              <Sliders className="h-4 w-4 text-[#A78BFA]" />
              <span>Quick Start Text-to-Speech</span>
            </button>

            <button
              type="button"
              onClick={onOpenAudioLab}
              className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl bg-[#191925] border border-[#67E8F9]/25 px-4 py-3 text-sm font-medium text-[#E9D5FF] transition-colors hover:border-[#67E8F9]/60"
            >
              <SlidersHorizontal className="h-4 w-4 text-[#67E8F9]" />
              <span>Open Audio Lab</span>
            </button>
          </div>
        </div>

        {/* Active Speaker Quick-Access Module */}
        <div className="lg:col-span-4 flex flex-col justify-between rounded-2xl bg-[#191925] border border-white/[0.08] p-5 sm:p-6">
          <div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-[#9292A6]">Active Studio Voice</span>
              <Mic2 className="h-4 w-4 text-[#67E8F9]" />
            </div>
            <h2 className="mt-3 font-display text-2xl font-semibold text-[#F5F3FF] truncate">
              {activeCustomVoice ? activeCustomVoice.displayName : activeVoice.name}
            </h2>
            <p className="mt-1 text-xs font-medium text-[#E9D5FF]">
              {activeCustomVoice
                ? activeCustomVoice.voiceType === 'prompted'
                  ? 'Custom Designed Voice'
                  : 'Authorized Personal Replica'
                : activeVoice.character}
            </p>
            <p className="mt-2 text-xs leading-relaxed text-[#9292A6] line-clamp-2">
              {activeCustomVoice ? activeCustomVoice.description : activeVoice.tone}
            </p>
          </div>

          <div className="mt-5 pt-4 border-t border-white/[0.06] flex items-center justify-between gap-3">
            <span className="text-xs text-[#9292A6] font-mono-tabular">
              {lowDataMode ? 'Low-Data active' : `${customVoices.length} custom · ${presetVoices.length} preset`}
            </span>
            <button
              type="button"
              onClick={onOpenVoices}
              className="inline-flex min-h-[44px] items-center gap-1.5 text-xs font-semibold text-[#A78BFA] hover:text-[#E9D5FF] transition-colors"
            >
              <span>Browse Voices</span>
              <ArrowUpRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Empty State for Brand-New Creators (Zero Fake Stats) */}
      {isBrandNewUser && (
        <div className="rounded-2xl bg-[#11111B] border border-white/[0.08] p-6 sm:p-8 flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1.5 max-w-xl">
            <h2 className="font-display text-xl font-bold text-[#F5F3FF]">
              Your production workspace is ready
            </h2>
            <p className="text-sm leading-relaxed text-[#9292A6]">
              Create your first project to draft a script and synthesize studio narration, design an original vocal identity in Voice Lab, or polish an existing recording in Audio Lab.
            </p>
          </div>
          <div className="flex flex-wrap gap-2.5 shrink-0">
            <button
              type="button"
              onClick={onOpenScripts}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#191925] border border-white/[0.08] px-4 text-xs font-semibold text-[#F5F3FF] hover:border-[#A78BFA]/40"
            >
              <FileText className="h-4 w-4 text-[#67E8F9]" />
              <span>Write First Script</span>
            </button>
            <button
              type="button"
              onClick={onOpenVoiceLab}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#191925] border border-white/[0.08] px-4 text-xs font-semibold text-[#E9D5FF] hover:border-[#A78BFA]/40"
            >
              <AudioWaveform className="h-4 w-4 text-[#A78BFA]" />
              <span>Open Voice Lab</span>
            </button>
          </div>
        </div>
      )}

      {/* Continue Working Banner (Real Recent Active Draft/Production) */}
      {continueProject && (
        <div className="rounded-2xl bg-[#11111B] border border-[#A78BFA]/30 p-5 sm:p-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0 space-y-1.5">
            <p className="text-xs font-medium text-[#67E8F9]">
              Continue Working · {continueProject.category || 'General Voiceover'} ·{' '}
              {new Date(continueProject.updatedAt).toLocaleString([], {
                month: 'short',
                day: 'numeric',
                hour: '2-digit',
                minute: '2-digit',
              })}
            </p>
            <h2 className="font-display text-xl font-bold text-[#F5F3FF] truncate">
              {continueProject.title}
            </h2>
            <p className="text-xs text-[#9292A6] line-clamp-2">
              {continueProject.script.trim()
                ? continueProject.script
                : continueProject.description || 'Empty draft ready for your narration script.'}
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              aria-label={continueProject.isFavorite ? 'Remove from favorites' : 'Add to favorites'}
              onClick={() => void onToggleFavoriteProject(continueProject)}
              className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#191925] border border-white/[0.08] text-[#9292A6] hover:text-[#67E8F9]"
            >
              <Star
                className={`h-4 w-4 ${
                  continueProject.isFavorite ? 'fill-[#67E8F9] text-[#67E8F9]' : ''
                }`}
              />
            </button>
            <button
              type="button"
              onClick={() => onOpenProject(continueProject)}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#A78BFA] px-5 text-xs font-semibold text-[#09090F] hover:bg-[#E9D5FF]"
            >
              <span>Resume Production</span>
              <ArrowUpRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      {/* Recent Projects & Recently Generated Audio */}
      {!isBrandNewUser && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          {/* Recent Projects */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-semibold text-[#F5F3FF]">
                Recent Projects
              </h2>
              {projects.length > 0 && (
                <button
                  type="button"
                  onClick={onOpenProjects}
                  className="min-h-[44px] px-2 text-xs font-medium text-[#A78BFA] hover:text-[#E9D5FF]"
                >
                  All projects ({projects.length})
                </button>
              )}
            </div>

            {recentProjects.length === 0 ? (
              <div className="rounded-2xl bg-[#11111B] border border-white/[0.06] p-5 text-sm text-[#9292A6]">
                No active projects. Create one or restore an archived project in Projects.
              </div>
            ) : (
              <div className="divide-y divide-white/[0.06] rounded-2xl bg-[#11111B] border border-white/[0.08]">
                {recentProjects.map((project) => {
                  const stats = analyzeScript(project.script);
                  return (
                    <button
                      key={project.id}
                      type="button"
                      onClick={() => onOpenProject(project)}
                      className="flex w-full min-h-[64px] items-center justify-between gap-3 px-4 py-3.5 text-left transition-colors hover:bg-[#191925]/60 first:rounded-t-2xl last:rounded-b-2xl"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-[#F5F3FF] truncate">
                          {project.title}
                        </p>
                        <p className="mt-1 text-xs text-[#9292A6] font-mono-tabular truncate">
                          {project.category || 'General'} · {stats.wordCount} words ·{' '}
                          {project.generationStatus}
                        </p>
                      </div>
                      <FolderOpen className="h-4 w-4 shrink-0 text-[#9292A6]" />
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Recently Generated Audio */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-semibold text-[#F5F3FF]">
                Recently Generated Audio
              </h2>
              {audioAssets.length > 0 && (
                <button
                  type="button"
                  onClick={onOpenLibrary}
                  className="min-h-[44px] px-2 text-xs font-medium text-[#A78BFA] hover:text-[#E9D5FF]"
                >
                  History &amp; Exports ({audioAssets.length})
                </button>
              )}
            </div>

            {recentAudio.length === 0 ? (
              <div className="rounded-2xl bg-[#11111B] border border-white/[0.06] p-5 text-sm text-[#9292A6]">
                Generated WAV tracks appear here for instant replay, Audio Lab mastering, and multi-format export.
              </div>
            ) : (
              <div className="divide-y divide-white/[0.06] rounded-2xl bg-[#11111B] border border-white/[0.08]">
                {recentAudio.map((asset) => (
                  <div
                    key={asset.id}
                    className="flex min-h-[64px] items-center justify-between gap-3 px-4 py-3 first:rounded-t-2xl last:rounded-b-2xl"
                  >
                    <button
                      type="button"
                      onClick={() => onPlayAudioAsset(asset)}
                      className="min-w-0 flex-1 text-left"
                    >
                      <p className="text-sm font-semibold text-[#F5F3FF] truncate">
                        {asset.title}
                      </p>
                      <p className="mt-1 text-xs text-[#9292A6] font-mono-tabular truncate">
                        {asset.voiceName || asset.voiceId} · {formatDuration(asset.durationSec)} ·{' '}
                        {formatBytes(asset.byteSize)}
                      </p>
                    </button>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => onEnhanceAudioAsset(asset.id)}
                        aria-label={`Enhance ${asset.title} in Audio Lab`}
                        className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#191925] text-[#A78BFA] hover:text-[#E9D5FF]"
                      >
                        <SlidersHorizontal className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onPlayAudioAsset(asset)}
                        aria-label={`Play ${asset.title}`}
                        className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#191925] text-[#67E8F9]"
                      >
                        <Play className="h-4 w-4 fill-current" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Saved Scripts & My Voices Row */}
      {!isBrandNewUser && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          {/* Saved Scripts */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-semibold text-[#F5F3FF]">
                Saved Scripts
              </h2>
              <button
                type="button"
                onClick={onOpenScripts}
                className="min-h-[44px] px-2 text-xs font-medium text-[#A78BFA] hover:text-[#E9D5FF]"
              >
                {scripts.length > 0 ? `Open Script Library (${scripts.length})` : 'Open Script Library'}
              </button>
            </div>

            {recentScripts.length === 0 ? (
              <div className="rounded-2xl bg-[#11111B] border border-white/[0.06] p-5 text-sm text-[#9292A6]">
                Draft reusable scripts with autosave and clean formatting inside the Script Library.
              </div>
            ) : (
              <div className="divide-y divide-white/[0.06] rounded-2xl bg-[#11111B] border border-white/[0.08]">
                {recentScripts.map((sc) => {
                  const st = analyzeScript(sc.content);
                  return (
                    <button
                      key={sc.id}
                      type="button"
                      onClick={() => onOpenScript(sc)}
                      className="flex w-full min-h-[60px] items-center justify-between gap-3 px-4 py-3 text-left hover:bg-[#191925]/60 first:rounded-t-2xl last:rounded-b-2xl"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-[#F5F3FF] truncate">{sc.title}</p>
                        <p className="mt-0.5 font-mono-tabular text-xs text-[#9292A6] truncate">
                          {sc.category} · {st.wordCount} words · {formatDuration(st.estimatedDurationSec)}
                        </p>
                      </div>
                      <FileText className="h-4 w-4 shrink-0 text-[#67E8F9]" />
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* My Voices (Custom + Starred) */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-semibold text-[#F5F3FF]">
                My Voices
              </h2>
              <button
                type="button"
                onClick={onOpenVoiceLab}
                className="min-h-[44px] px-2 text-xs font-medium text-[#A78BFA] hover:text-[#E9D5FF]"
              >
                Open Voice Lab
              </button>
            </div>

            {customVoices.length === 0 && favoritePresetVoices.length === 0 ? (
              <div className="rounded-2xl bg-[#11111B] border border-white/[0.06] p-5 flex items-center justify-between gap-3">
                <p className="text-sm text-[#9292A6]">
                  Star preset speakers in Voices or craft custom voices in Voice Lab.
                </p>
                <button
                  type="button"
                  onClick={onOpenVoices}
                  className="min-h-[40px] shrink-0 rounded-xl bg-[#191925] border border-white/[0.08] px-3 text-xs font-semibold text-[#E9D5FF]"
                >
                  Voices
                </button>
              </div>
            ) : (
              <div className="divide-y divide-white/[0.06] rounded-2xl bg-[#11111B] border border-white/[0.08]">
                {customVoices.slice(0, 3).map((cv) => (
                  <button
                    key={cv.id}
                    type="button"
                    onClick={onOpenVoiceLab}
                    className="flex w-full min-h-[60px] items-center justify-between gap-3 px-4 py-3 text-left hover:bg-[#191925]/60 first:rounded-t-2xl last:rounded-b-2xl"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[#F5F3FF] truncate">
                        {cv.displayName}
                      </p>
                      <p className="mt-0.5 font-mono-tabular text-xs text-[#9292A6] truncate">
                        <span className="text-[#67E8F9]">
                          {cv.voiceType === 'prompted' ? 'Designed' : 'Replicated'}
                        </span>{' '}
                        · {cv.status}
                      </p>
                    </div>
                    <AudioWaveform className="h-4 w-4 shrink-0 text-[#A78BFA]" />
                  </button>
                ))}
                {favoritePresetVoices.slice(0, Math.max(0, 3 - customVoices.length)).map((pv) => (
                  <button
                    key={pv.id}
                    type="button"
                    onClick={onOpenVoices}
                    className="flex w-full min-h-[60px] items-center justify-between gap-3 px-4 py-3 text-left hover:bg-[#191925]/60 first:rounded-t-2xl last:rounded-b-2xl"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[#F5F3FF] truncate">{pv.name}</p>
                      <p className="mt-0.5 text-xs text-[#9292A6] truncate">
                        Preset · {pv.character}
                      </p>
                    </div>
                    <Star className="h-4 w-4 shrink-0 fill-[#67E8F9] text-[#67E8F9]" />
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Favorite Productions Strip (Shown when user actually starred items) */}
      {hasAnyFavorites && (
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-lg font-semibold text-[#F5F3FF]">
              Favorite Productions
            </h2>
            <button
              type="button"
              onClick={onOpenLibrary}
              className="min-h-[44px] px-2 text-xs font-medium text-[#A78BFA] hover:text-[#E9D5FF]"
            >
              Manage favorites
            </button>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {favoriteProjects.slice(0, 3).map((proj) => (
              <button
                key={proj.id}
                type="button"
                onClick={() => onOpenProject(proj)}
                className="flex items-center justify-between gap-3 rounded-2xl bg-[#11111B] border border-white/[0.08] p-4 text-left hover:border-[#A78BFA]/45"
              >
                <div className="min-w-0">
                  <p className="text-xs text-[#67E8F9]">Favorite Project</p>
                  <p className="mt-0.5 text-sm font-semibold text-[#F5F3FF] truncate">
                    {proj.title}
                  </p>
                </div>
                <Star className="h-4 w-4 shrink-0 fill-[#67E8F9] text-[#67E8F9]" />
              </button>
            ))}

            {favoriteScripts.slice(0, 2).map((sc) => (
              <button
                key={sc.id}
                type="button"
                onClick={() => onOpenScript(sc)}
                className="flex items-center justify-between gap-3 rounded-2xl bg-[#11111B] border border-white/[0.08] p-4 text-left hover:border-[#A78BFA]/45"
              >
                <div className="min-w-0">
                  <p className="text-xs text-[#E9D5FF]">Favorite Script</p>
                  <p className="mt-0.5 text-sm font-semibold text-[#F5F3FF] truncate">
                    {sc.title}
                  </p>
                </div>
                <Star className="h-4 w-4 shrink-0 fill-[#A78BFA] text-[#A78BFA]" />
              </button>
            ))}

            {favoriteAudio.slice(0, 2).map((aud) => (
              <button
                key={aud.id}
                type="button"
                onClick={() => onPlayAudioAsset(aud)}
                className="flex items-center justify-between gap-3 rounded-2xl bg-[#11111B] border border-white/[0.08] p-4 text-left hover:border-[#67E8F9]/45"
              >
                <div className="min-w-0">
                  <p className="text-xs text-[#67E8F9]">Favorite Audio</p>
                  <p className="mt-0.5 text-sm font-semibold text-[#F5F3FF] truncate">
                    {aud.title}
                  </p>
                </div>
                <Play className="h-4 w-4 shrink-0 fill-[#67E8F9] text-[#67E8F9]" />
              </button>
            ))}

            {favoriteCustomVoices.slice(0, 2).map((cv) => (
              <button
                key={cv.id}
                type="button"
                onClick={onOpenVoiceLab}
                className="flex items-center justify-between gap-3 rounded-2xl bg-[#11111B] border border-white/[0.08] p-4 text-left hover:border-[#A78BFA]/45"
              >
                <div className="min-w-0">
                  <p className="text-xs text-[#E9D5FF]">Favorite Voice</p>
                  <p className="mt-0.5 text-sm font-semibold text-[#F5F3FF] truncate">
                    {cv.displayName}
                  </p>
                </div>
                <Mic2 className="h-4 w-4 shrink-0 text-[#A78BFA]" />
              </button>
            ))}
          </div>
        </div>
      )}
    </section>
  );
};
