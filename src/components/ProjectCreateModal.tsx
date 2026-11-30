import React, { useState } from 'react';
import { FolderPlus, X } from 'lucide-react';
import {
  PROJECT_CATEGORIES,
  type CustomVoiceProfile,
  type ProjectCategory,
  type VoiceProfile,
} from '../types/studio';

interface ProjectCreateModalProps {
  isOpen: boolean;
  defaultVoiceId: string;
  presetVoices: VoiceProfile[];
  customVoices: CustomVoiceProfile[];
  onClose: () => void;
  onCreate: (input: {
    title: string;
    category: ProjectCategory;
    description: string;
    voiceId: string;
  }) => Promise<void>;
}

export const ProjectCreateModal: React.FC<ProjectCreateModalProps> = ({
  isOpen,
  defaultVoiceId,
  presetVoices,
  customVoices,
  onClose,
  onCreate,
}) => {
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<ProjectCategory>('YouTube Narration');
  const [description, setDescription] = useState('');
  const [voiceId, setVoiceId] = useState(defaultVoiceId || 'Kore');
  const [submitting, setSubmitting] = useState(false);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    try {
      await onCreate({
        title: title.trim() || 'Untitled Voice Project',
        category,
        description: description.trim(),
        voiceId,
      });
      setTitle('');
      setDescription('');
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="create-project-title"
    >
      <form
        onSubmit={(e) => void handleSubmit(e)}
        className="w-full max-w-lg rounded-t-3xl sm:rounded-2xl bg-[#191925] border border-white/[0.1] p-5 sm:p-6 space-y-4 max-h-[88vh] overflow-y-auto"
      >
        <div className="mx-auto mb-1 h-1 w-10 rounded-full bg-[#9292A6]/40 sm:hidden" />

        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#09090F] text-[#A78BFA]">
              <FolderPlus className="h-4 w-4" />
            </span>
            <div>
              <h2 id="create-project-title" className="font-display text-lg font-bold text-[#F5F3FF]">
                Create Voice Project
              </h2>
              <p className="text-xs text-[#9292A6]">
                Set up a structured workspace for scripts, voice settings, and exports.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="flex h-11 w-11 items-center justify-center rounded-xl text-[#9292A6] hover:text-[#F5F3FF]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div>
          <label htmlFor="new-proj-title" className="block text-xs font-semibold text-[#E9D5FF]">
            Project Name
          </label>
          <input
            id="new-proj-title"
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="e.g. Episode 12 · Lagos Tech Pioneers"
            maxLength={90}
            autoFocus
            className="mt-1.5 w-full min-h-[44px] rounded-xl bg-[#09090F] border border-white/[0.08] px-3.5 text-sm text-[#F5F3FF] placeholder:text-[#9292A6]/50 focus:border-[#A78BFA]/60 focus:outline-none"
          />
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor="new-proj-cat" className="block text-xs font-semibold text-[#E9D5FF]">
              Category
            </label>
            <select
              id="new-proj-cat"
              value={category}
              onChange={(e) => setCategory(e.target.value as ProjectCategory)}
              className="mt-1.5 w-full min-h-[44px] rounded-xl bg-[#09090F] border border-white/[0.08] px-3 text-xs font-medium text-[#F5F3FF] focus:border-[#A78BFA]/60 focus:outline-none"
            >
              {PROJECT_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="new-proj-voice" className="block text-xs font-semibold text-[#E9D5FF]">
              Primary Voice
            </label>
            <select
              id="new-proj-voice"
              value={voiceId}
              onChange={(e) => setVoiceId(e.target.value)}
              className="mt-1.5 w-full min-h-[44px] rounded-xl bg-[#09090F] border border-white/[0.08] px-3 text-xs font-medium text-[#F5F3FF] focus:border-[#A78BFA]/60 focus:outline-none"
            >
              {customVoices.length > 0 && (
                <optgroup label="Custom Voices (Voice Lab)">
                  {customVoices.map((cv) => (
                    <option key={cv.id} value={cv.providerVoiceId}>
                      {cv.displayName} ({cv.voiceType === 'prompted' ? 'Designed' : 'Replicated'})
                    </option>
                  ))}
                </optgroup>
              )}
              <optgroup label="Preset Studio Voices">
                {presetVoices.map((pv) => (
                  <option key={pv.id} value={pv.id}>
                    {pv.name} · {pv.character}
                  </option>
                ))}
              </optgroup>
            </select>
          </div>
        </div>

        <div>
          <label htmlFor="new-proj-desc" className="block text-xs font-semibold text-[#E9D5FF]">
            Description (Optional)
          </label>
          <textarea
            id="new-proj-desc"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            rows={2}
            maxLength={240}
            placeholder="Brief creative goal, audience, or delivery notes..."
            className="mt-1.5 w-full resize-none rounded-xl bg-[#09090F] border border-white/[0.08] p-3 text-xs text-[#F5F3FF] placeholder:text-[#9292A6]/50 focus:border-[#A78BFA]/60 focus:outline-none"
          />
        </div>

        <div className="flex items-center justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] rounded-xl px-4 text-xs font-medium text-[#9292A6] hover:text-[#F5F3FF]"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[#A78BFA] px-5 text-xs font-semibold text-[#09090F] hover:bg-[#E9D5FF] disabled:opacity-50"
          >
            <span>{submitting ? 'Creating...' : 'Create & Open Workspace'}</span>
          </button>
        </div>
      </form>
    </div>
  );
};
