import React, { useEffect, useMemo, useState } from 'react';
import {
  Download,
  FileText,
  FolderKanban,
  Mic2,
  Play,
  Search,
  Volume2,
  X,
} from 'lucide-react';
import { formatBytes } from '../lib/audioEngine';
import { formatDuration } from '../lib/textSegmentation';
import type {
  AudioAssetRecord,
  CustomVoiceProfile,
  EnhancedAudioRecord,
  ExportRecord,
  ProjectRecord,
  ScriptRecord,
  VoiceProfile,
} from '../types/studio';

type SearchScope = 'all' | 'projects' | 'scripts' | 'audio' | 'voices' | 'exports';
type SortOrder = 'relevance' | 'newest' | 'name';

interface GlobalSearchModalProps {
  isOpen: boolean;
  projects: ProjectRecord[];
  scripts: ScriptRecord[];
  audioAssets: AudioAssetRecord[];
  enhancedVersions: EnhancedAudioRecord[];
  presetVoices: VoiceProfile[];
  customVoices: CustomVoiceProfile[];
  exportsList: ExportRecord[];
  onClose: () => void;
  onOpenProject: (project: ProjectRecord) => void;
  onOpenScript: (script: ScriptRecord) => void;
  onPlayAudioAsset: (asset: AudioAssetRecord) => void;
  onSelectVoice: (voiceId: string, isCustom: boolean) => void;
  onOpenExportsTab: () => void;
}

interface SearchResultItem {
  key: string;
  kind: Exclude<SearchScope, 'all'>;
  title: string;
  subtitle: string;
  snippet?: string;
  score: number;
  date: number;
  onOpen: () => void;
}

export const GlobalSearchModal: React.FC<GlobalSearchModalProps> = ({
  isOpen,
  projects,
  scripts,
  audioAssets,
  enhancedVersions,
  presetVoices,
  customVoices,
  exportsList,
  onClose,
  onOpenProject,
  onOpenScript,
  onPlayAudioAsset,
  onSelectVoice,
  onOpenExportsTab,
}) => {
  const [query, setQuery] = useState('');
  const [scope, setScope] = useState<SearchScope>('all');
  const [sortBy, setSortBy] = useState<SortOrder>('relevance');

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  const results = useMemo<SearchResultItem[]>(() => {
    const q = query.trim().toLowerCase();
    const scoreText = (primary: string, secondary = '', tertiary = ''): number => {
      if (!q) return 1;
      const p = primary.toLowerCase();
      const s = secondary.toLowerCase();
      const t = tertiary.toLowerCase();
      if (p === q) return 100;
      if (p.startsWith(q)) return 80;
      if (p.includes(q)) return 60;
      if (s.includes(q)) return 40;
      if (t.includes(q)) return 20;
      return 0;
    };

    const items: SearchResultItem[] = [];

    if (scope === 'all' || scope === 'projects') {
      for (const p of projects) {
        const s = scoreText(
          p.title,
          `${p.category || ''} ${p.description || ''} ${p.voiceId}`,
          `${p.script} ${p.notes || ''}`
        );
        if (s > 0) {
          items.push({
            key: `proj-${p.id}`,
            kind: 'projects',
            title: p.title,
            subtitle: `Project · ${p.category || 'General Voiceover'} · ${p.status === 'archived' ? 'Archived' : p.generationStatus}`,
            snippet: p.description || p.script.slice(0, 110),
            score: s,
            date: p.updatedAt,
            onOpen: () => {
              onOpenProject(p);
              onClose();
            },
          });
        }
      }
    }

    if (scope === 'all' || scope === 'scripts') {
      for (const sc of scripts) {
        const s = scoreText(sc.title, sc.category, sc.content);
        if (s > 0) {
          items.push({
            key: `script-${sc.id}`,
            kind: 'scripts',
            title: sc.title,
            subtitle: `Script · ${sc.category || 'Draft'} · Updated ${new Date(sc.updatedAt).toLocaleDateString()}`,
            snippet: sc.content.slice(0, 110),
            score: s,
            date: sc.updatedAt,
            onOpen: () => {
              onOpenScript(sc);
              onClose();
            },
          });
        }
      }
    }

    if (scope === 'all' || scope === 'audio') {
      for (const a of audioAssets) {
        const s = scoreText(a.title, `${a.voiceName || a.voiceId}`, a.scriptSnapshot || '');
        if (s > 0) {
          items.push({
            key: `aud-${a.id}`,
            kind: 'audio',
            title: a.title,
            subtitle: `Generated Audio · ${a.voiceName || a.voiceId} · ${formatDuration(a.durationSec)}`,
            snippet: a.scriptSnapshot ? a.scriptSnapshot.slice(0, 100) : undefined,
            score: s,
            date: a.createdAt,
            onOpen: () => {
              onPlayAudioAsset(a);
              onClose();
            },
          });
        }
      }

      for (const ev of enhancedVersions) {
        const s = scoreText(ev.title, ev.sourceLabel, ev.appliedStages.join(' '));
        if (s > 0) {
          items.push({
            key: `enh-${ev.id}`,
            kind: 'audio',
            title: ev.title,
            subtitle: `Enhanced Master · ${formatDuration(ev.durationSec)} · ${formatBytes(ev.byteSize)}`,
            snippet: `From: ${ev.sourceLabel}`,
            score: s,
            date: ev.createdAt,
            onOpen: () => {
              onOpenExportsTab();
              onClose();
            },
          });
        }
      }
    }

    if (scope === 'all' || scope === 'voices') {
      for (const cv of customVoices) {
        const s = scoreText(cv.displayName, `${cv.voiceType} ${cv.accent || ''}`, cv.description);
        if (s > 0) {
          items.push({
            key: `cv-${cv.id}`,
            kind: 'voices',
            title: cv.displayName,
            subtitle: `Custom Voice · ${cv.voiceType === 'prompted' ? 'Designed' : 'Replicated'} · ${cv.status}`,
            snippet: cv.description,
            score: s,
            date: cv.createdAt,
            onOpen: () => {
              onSelectVoice(cv.providerVoiceId, true);
              onClose();
            },
          });
        }
      }
      for (const pv of presetVoices) {
        const s = scoreText(pv.name, `${pv.character} ${pv.bestFor}`, pv.tone);
        if (s > 0) {
          items.push({
            key: `pv-${pv.id}`,
            kind: 'voices',
            title: pv.name,
            subtitle: `Preset Voice · ${pv.character}`,
            snippet: pv.tone,
            score: s,
            date: 0,
            onOpen: () => {
              onSelectVoice(pv.id, false);
              onClose();
            },
          });
        }
      }
    }

    if (scope === 'all' || scope === 'exports') {
      for (const ex of exportsList) {
        const s = scoreText(ex.fileName, `${ex.title} ${ex.format}`, ex.formatLabel);
        if (s > 0) {
          items.push({
            key: `exp-${ex.id}`,
            kind: 'exports',
            title: ex.fileName,
            subtitle: `Export · ${ex.format} · ${formatBytes(ex.byteSize)} · ${new Date(ex.createdAt).toLocaleDateString()}`,
            score: s,
            date: ex.createdAt,
            onOpen: () => {
              onOpenExportsTab();
              onClose();
            },
          });
        }
      }
    }

    if (sortBy === 'name') {
      items.sort((a, b) => a.title.localeCompare(b.title));
    } else if (sortBy === 'newest') {
      items.sort((a, b) => b.date - a.date || b.score - a.score);
    } else {
      items.sort((a, b) => b.score - a.score || b.date - a.date);
    }

    return items.slice(0, 32);
  }, [
    query,
    scope,
    sortBy,
    projects,
    scripts,
    audioAssets,
    enhancedVersions,
    customVoices,
    presetVoices,
    exportsList,
  ]);

  if (!isOpen) return null;

  const renderIcon = (kind: SearchResultItem['kind']) => {
    switch (kind) {
      case 'projects':
        return <FolderKanban className="h-4 w-4 text-[#A78BFA]" />;
      case 'scripts':
        return <FileText className="h-4 w-4 text-[#67E8F9]" />;
      case 'audio':
        return <Volume2 className="h-4 w-4 text-[#67E8F9]" />;
      case 'voices':
        return <Mic2 className="h-4 w-4 text-[#E9D5FF]" />;
      case 'exports':
        return <Download className="h-4 w-4 text-[#A78BFA]" />;
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-start sm:items-center justify-center bg-black/75 backdrop-blur-sm p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Search TELL TALK workspace"
    >
      <div className="w-full max-w-2xl rounded-b-3xl sm:rounded-2xl bg-[#191925] border border-white/[0.1] overflow-hidden max-h-[88vh] flex flex-col">
        {/* Search Input Row */}
        <div className="flex items-center gap-2.5 px-4 py-3 border-b border-white/[0.08] bg-[#11111B]">
          <Search className="h-4 w-4 shrink-0 text-[#A78BFA]" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search projects, scripts, voices, audio, exports..."
            autoFocus
            className="flex-1 bg-transparent py-1.5 text-sm text-[#F5F3FF] placeholder:text-[#9292A6]/60 focus:outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="Close search"
            className="flex h-10 w-10 items-center justify-center rounded-xl text-[#9292A6] hover:text-[#F5F3FF]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Scope Filter & Sort Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 border-b border-white/[0.06]">
          <div className="flex items-center gap-1 overflow-x-auto pb-0.5">
            {(
              [
                { id: 'all', label: 'All' },
                { id: 'projects', label: 'Projects' },
                { id: 'scripts', label: 'Scripts' },
                { id: 'audio', label: 'Audio' },
                { id: 'voices', label: 'Voices' },
                { id: 'exports', label: 'Exports' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setScope(tab.id)}
                className={`min-h-[34px] rounded-lg px-2.5 text-xs font-medium whitespace-nowrap transition-colors ${
                  scope === tab.id
                    ? 'bg-[#A78BFA] text-[#09090F] font-semibold'
                    : 'text-[#9292A6] hover:text-[#F5F3FF]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <select
            aria-label="Sort search results"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as SortOrder)}
            className="min-h-[34px] rounded-lg bg-[#09090F] border border-white/[0.08] px-2.5 text-xs text-[#E9D5FF] focus:outline-none"
          >
            <option value="relevance">Relevance</option>
            <option value="newest">Newest</option>
            <option value="name">Name (A–Z)</option>
          </select>
        </div>

        {/* Search Results */}
        <div className="overflow-y-auto divide-y divide-white/[0.06]">
          {results.length === 0 ? (
            <div className="p-8 text-center">
              <p className="text-sm font-semibold text-[#F5F3FF]">
                {query.trim() ? `No matches for "${query}"` : 'Nothing saved in this category yet'}
              </p>
              <p className="mt-1 text-xs text-[#9292A6]">
                Try a different keyword or switch search filters above.
              </p>
            </div>
          ) : (
            results.map((item) => (
              <button
                key={item.key}
                type="button"
                onClick={item.onOpen}
                className="flex w-full items-start justify-between gap-3 px-4 py-3.5 text-left hover:bg-[#11111B]/70 transition-colors"
              >
                <div className="flex items-start gap-3 min-w-0">
                  <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#09090F]">
                    {renderIcon(item.kind)}
                  </span>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-[#F5F3FF] truncate">{item.title}</p>
                    <p className="mt-0.5 font-mono-tabular text-[11px] text-[#9292A6] truncate">
                      {item.subtitle}
                    </p>
                    {item.snippet && (
                      <p className="mt-1 text-xs text-[#9292A6]/80 line-clamp-1">{item.snippet}</p>
                    )}
                  </div>
                </div>
                <Play className="h-3.5 w-3.5 shrink-0 text-[#9292A6] mt-2" />
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
