import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Check,
  Download,
  Edit3,
  FolderOpen,
  Loader2,
  Play,
  RotateCcw,
  Save,
  Sliders,
  Square,
  Star,
  Trash2,
  Upload,
  Volume2,
  Wand2,
} from 'lucide-react';
import {
  base64ToUint8Array,
  buildDownloadFilename,
  formatBytes,
} from '../../lib/audioEngine';
import { blobToBase64 } from '../../lib/audioRecorder';
import { formatDuration } from '../../lib/textSegmentation';
import {
  DEFAULT_ENHANCEMENT_CONFIG,
  LOUDNESS_PRESETS,
  VOICE_EQ_PRESETS,
  type AudioAnalysisMetrics,
  type AudioAssetRecord,
  type AudioEnhancementConfig,
  type EnhancedAudioRecord,
  type EnhancementStageKey,
  type ExportFormatOption,
  type ExportRecord,
  type ProjectRecord,
} from '../../types/studio';
import { ABComparisonPlayer } from './ABComparisonPlayer';

interface AudioLabViewProps {
  projects: ProjectRecord[];
  audioAssets: AudioAssetRecord[];
  enhancedVersions: EnhancedAudioRecord[];
  initialImportAssetId: string | null;
  lowDataMode: boolean;
  reducedMotion: boolean;
  isOnline: boolean;
  onSaveEnhancedVersion: (record: EnhancedAudioRecord) => Promise<void>;
  onDeleteEnhancedVersion: (id: string) => Promise<void>;
  onRegisterExport?: (record: ExportRecord) => Promise<void>;
  onBackToProject?: (projectId: string) => void;
  onClearInitialImport: () => void;
}

type ToolTabKey = Exclude<EnhancementStageKey, 'all'>;

const TOOL_TABS: Array<{ id: ToolTabKey; label: string; stepNum: string }> = [
  { id: 'noiseReduction', label: 'Noise', stepNum: '01' },
  { id: 'silenceRemoval', label: 'Silence', stepNum: '02' },
  { id: 'eq', label: 'EQ', stepNum: '03' },
  { id: 'deEsser', label: 'De-Esser', stepNum: '04' },
  { id: 'compression', label: 'Dynamics', stepNum: '05' },
  { id: 'loudness', label: 'Loudness', stepNum: '06' },
];

const EXPORT_OPTIONS: Array<{ id: ExportFormatOption; label: string }> = [
  { id: 'wav-24k', label: 'WAV · 24 kHz Voice Standard' },
  { id: 'wav-48k', label: 'WAV · 48 kHz Studio Master' },
  { id: 'mp3-192', label: 'MP3 · 192 kbps Balanced' },
  { id: 'mp3-320', label: 'MP3 · 320 kbps High Quality' },
  { id: 'mp3-128', label: 'MP3 · 128 kbps Low-Data Mobile' },
  { id: 'm4a-192', label: 'M4A · 192 kbps AAC' },
];

const MAX_CLIENT_FILE_BYTES = 30 * 1024 * 1024;
const LOW_DATA_WARN_BYTES = 5 * 1024 * 1024;

interface ActiveSourceState {
  label: string;
  fileName: string;
  mimeType: string;
  rawBase64: string;
  playableBlob: Blob;
  peaks: number[];
  metrics: AudioAnalysisMetrics | null;
  sourceAssetId?: string;
  sourceProjectId?: string;
}

interface ProcessedOutputState {
  wavBase64: string;
  blob: Blob;
  peaks: number[];
  beforeMetrics: AudioAnalysisMetrics;
  afterMetrics: AudioAnalysisMetrics;
  appliedStages: string[];
  processingTimeMs: number;
  isSingleStagePreview: boolean;
  previewNotice: string;
}

export const AudioLabView: React.FC<AudioLabViewProps> = ({
  projects,
  audioAssets,
  enhancedVersions,
  initialImportAssetId,
  lowDataMode,
  reducedMotion,
  isOnline,
  onSaveEnhancedVersion,
  onDeleteEnhancedVersion,
  onRegisterExport,
  onBackToProject,
  onClearInitialImport,
}) => {
  const [source, setSource] = useState<ActiveSourceState | null>(null);
  const [output, setOutput] = useState<ProcessedOutputState | null>(null);
  const [savedEnhancedId, setSavedEnhancedId] = useState<string | null>(null);
  const [activeSlot, setActiveSlot] = useState<'A' | 'B'>('A');
  const [activeToolTab, setActiveToolTab] = useState<ToolTabKey>('noiseReduction');

  const [config, setConfig] = useState<AudioEnhancementConfig>(DEFAULT_ENHANCEMENT_CONFIG);
  const [outputTitle, setOutputTitle] = useState('');
  const [exportFormat, setExportFormat] = useState<ExportFormatOption>('wav-24k');

  const [showImportDrawer, setShowImportDrawer] = useState(false);
  const [isInspecting, setIsInspecting] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [processingStageText, setProcessingStageText] = useState('');
  const [isExporting, setIsExporting] = useState(false);
  const [saveFeedback, setSaveFeedback] = useState<'idle' | 'saved'>('idle');
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [largeFileWarning, setLargeFileWarning] = useState<string | null>(null);

  // Saved version inline rename
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');

  // Cache exported formats per processed WAV hash/length to prevent repeated server roundtrips
  const exportCacheRef = useRef<Map<string, { blob: Blob; ext: string }>>(new Map());
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  // Auto-import when navigated directly from Studio/Projects/Library ("Enhance in Audio Lab")
  useEffect(() => {
    if (!initialImportAssetId) return;
    const asset = audioAssets.find((a) => a.id === initialImportAssetId);
    onClearInitialImport();
    if (asset) {
      void loadExistingAudioAsset(asset);
    }
  }, [initialImportAssetId, audioAssets]);

  const inspectAndLoadSource = async (params: {
    blob: Blob;
    label: string;
    fileName: string;
    mimeType: string;
    sourceAssetId?: string;
    sourceProjectId?: string;
    fallbackPeaks?: number[];
  }) => {
    setErrorBanner(null);
    setLargeFileWarning(null);
    setOutput(null);
    setSavedEnhancedId(null);
    setActiveSlot('A');
    exportCacheRef.current.clear();

    if (params.blob.size > MAX_CLIENT_FILE_BYTES) {
      setErrorBanner(
        `File is ${formatBytes(params.blob.size)}. Maximum upload size for Audio Lab is 30 MB.`
      );
      return;
    }

    if (params.blob.size > LOW_DATA_WARN_BYTES) {
      setLargeFileWarning(
        `Large audio track (${formatBytes(params.blob.size)}). ${
          lowDataMode
            ? 'Low-Data Mode is active — server enhancement transfers audio over the network.'
            : 'Processing may take a few seconds on mobile connections.'
        }`
      );
    }

    setIsInspecting(true);
    setProcessingStageText('Validating audio stream & measuring loudness...');

    try {
      const rawBase64 = await blobToBase64(params.blob);
      const res = await fetch('/api/audio/inspect', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          audioBase64: rawBase64,
          mimeType: params.mimeType,
          fileName: params.fileName,
        }),
      });

      const payload = (await res.json().catch(() => ({}))) as {
        metrics?: AudioAnalysisMetrics;
        peaks?: number[];
        playableBase64?: string;
        playableMimeType?: string;
        error?: string;
      };

      if (!res.ok || !payload.metrics || !payload.peaks) {
        throw new Error(payload.error || `Audio validation failed (HTTP ${res.status}).`);
      }

      let playableBlob = params.blob;
      if (payload.playableBase64) {
        const bytes = base64ToUint8Array(payload.playableBase64);
        playableBlob = new Blob([bytes.buffer as ArrayBuffer], {
          type: payload.playableMimeType || 'audio/wav',
        });
      }

      setSource({
        label: params.label,
        fileName: params.fileName,
        mimeType: params.mimeType,
        rawBase64,
        playableBlob,
        peaks: payload.peaks,
        metrics: payload.metrics,
        sourceAssetId: params.sourceAssetId,
        sourceProjectId: params.sourceProjectId,
      });
      setOutputTitle(`${params.label} (Enhanced)`);
    } catch (err: unknown) {
      setErrorBanner(
        err instanceof Error
          ? err.message
          : 'Unable to validate this audio file. Supported: WAV, MP3, M4A, AAC, FLAC, WebM, OGG.'
      );
    } finally {
      setIsInspecting(false);
      setProcessingStageText('');
    }
  };

  const handleFileUpload = (file: File | undefined) => {
    if (!file) return;
    const baseLabel = file.name.replace(/\.[^/.]+$/, '') || 'Uploaded Recording';
    void inspectAndLoadSource({
      blob: file,
      label: baseLabel,
      fileName: file.name,
      mimeType: file.type || 'audio/mpeg',
    });
  };

  const loadExistingAudioAsset = async (asset: AudioAssetRecord) => {
    setShowImportDrawer(false);
    await inspectAndLoadSource({
      blob: asset.blob,
      label: asset.title,
      fileName: buildDownloadFilename(asset.title, 'wav'),
      mimeType: asset.mimeType || 'audio/wav',
      sourceAssetId: asset.id,
      sourceProjectId: asset.projectId,
      fallbackPeaks: asset.peaks,
    });
  };

  const runProcessing = async (stageOnly: EnhancementStageKey) => {
    if (!source || isProcessing || isInspecting) return;
    if (!isOnline) {
      setErrorBanner(
        'Server audio processing requires a connection to the TELL TALK backend.'
      );
      return;
    }

    setErrorBanner(null);
    setIsProcessing(true);
    setSaveFeedback('idle');
    exportCacheRef.current.clear();

    const stageLabel =
      stageOnly === 'all'
        ? 'Running FFmpeg signal pipeline & normalizing loudness...'
        : `Processing ${TOOL_TABS.find((t) => t.id === stageOnly)?.label ?? stageOnly} stage preview...`;
    setProcessingStageText(stageLabel);

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const res = await fetch('/api/audio/enhance', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          audioBase64: source.rawBase64,
          mimeType: source.mimeType,
          fileName: source.fileName,
          config,
          stageOnly,
        }),
      });

      const payload = (await res.json().catch(() => ({}))) as {
        wavBase64?: string;
        mimeType?: string;
        peaks?: number[];
        beforeMetrics?: AudioAnalysisMetrics;
        afterMetrics?: AudioAnalysisMetrics;
        appliedStages?: string[];
        processingTimeMs?: number;
        error?: string;
      };

      if (!res.ok || !payload.wavBase64 || !payload.afterMetrics || !payload.peaks) {
        throw new Error(payload.error || `Processing failed (HTTP ${res.status}).`);
      }

      const bytes = base64ToUint8Array(payload.wavBase64);
      const outBlob = new Blob([bytes.buffer as ArrayBuffer], { type: 'audio/wav' });

      const stagesList = payload.appliedStages ?? [];
      setOutput({
        wavBase64: payload.wavBase64,
        blob: outBlob,
        peaks: payload.peaks,
        beforeMetrics: payload.beforeMetrics ?? (source.metrics as AudioAnalysisMetrics),
        afterMetrics: payload.afterMetrics,
        appliedStages: stagesList,
        processingTimeMs: payload.processingTimeMs ?? 0,
        isSingleStagePreview: stageOnly !== 'all',
        previewNotice:
          stageOnly !== 'all'
            ? `Stage preview (${stagesList.join(', ')}) · processed in ${payload.processingTimeMs ?? 0} ms`
            : `Full polish (${stagesList.length} stages) · processed in ${payload.processingTimeMs ?? 0} ms`,
      });
      setSavedEnhancedId(null);
      setActiveSlot('B');
    } catch (err: unknown) {
      if (controller.signal.aborted) {
        setErrorBanner('Audio processing was cancelled. Your original audio remains untouched.');
      } else {
        setErrorBanner(err instanceof Error ? err.message : 'Audio enhancement failed.');
      }
    } finally {
      setIsProcessing(false);
      setProcessingStageText('');
      abortRef.current = null;
    }
  };

  const handleSaveVersion = async (): Promise<EnhancedAudioRecord | null> => {
    if (!source || !output) return null;
    const record: EnhancedAudioRecord = {
      id: savedEnhancedId ?? `enh-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      title: outputTitle.trim() || `${source.label} (Enhanced)`,
      sourceLabel: source.label,
      sourceAssetId: source.sourceAssetId,
      sourceProjectId: source.sourceProjectId,
      durationSec: output.afterMetrics.durationSec,
      originalDurationSec: output.beforeMetrics.durationSec,
      format: 'WAV',
      sampleRateHz: output.afterMetrics.sampleRateHz,
      channels: output.afterMetrics.channels,
      byteSize: output.blob.size,
      blob: output.blob,
      peaks: output.peaks,
      appliedStages: output.appliedStages,
      configSnapshot: JSON.parse(JSON.stringify(config)) as AudioEnhancementConfig,
      beforeMetrics: output.beforeMetrics,
      afterMetrics: output.afterMetrics,
      createdAt: Date.now(),
    };
    await onSaveEnhancedVersion(record);
    setSavedEnhancedId(record.id);
    setSaveFeedback('saved');
    window.setTimeout(() => setSaveFeedback('idle'), 2000);
    return record;
  };

  const registerExportRecord = async (params: {
    fileName: string;
    title: string;
    formatOption: ExportFormatOption;
    mimeType: string;
    blob: Blob;
    durationSec: number;
    enhancedId?: string;
  }) => {
    if (!onRegisterExport) return;
    const fmtUpper: 'WAV' | 'MP3' | 'M4A' = params.formatOption.startsWith('mp3')
      ? 'MP3'
      : params.formatOption.startsWith('m4a')
      ? 'M4A'
      : 'WAV';
    const label = EXPORT_OPTIONS.find((o) => o.id === params.formatOption)?.label ?? fmtUpper;
    await onRegisterExport({
      id: `exp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      fileName: params.fileName,
      title: params.title,
      format: fmtUpper,
      formatOption: params.formatOption,
      formatLabel: label,
      mimeType: params.mimeType,
      byteSize: params.blob.size,
      durationSec: params.durationSec,
      projectId: source?.sourceProjectId,
      sourceAssetId: source?.sourceAssetId,
      enhancedAssetId: params.enhancedId,
      isEnhanced: true,
      blob: fmtUpper === 'WAV' && params.enhancedId ? undefined : params.blob,
      createdAt: Date.now(),
    });
  };

  const handleExport = async () => {
    if (!output) return;
    setErrorBanner(null);

    const safeTitle = outputTitle.trim() || `${source?.label || 'tell-talk'} (Enhanced)`;
    // Auto-save an enhanced version before WAV export so Export Manager references it cleanly without duplicating WAV blobs
    let linkedEnhancedId = savedEnhancedId ?? undefined;
    if (!linkedEnhancedId && exportFormat.startsWith('wav')) {
      const saved = await handleSaveVersion();
      if (saved) linkedEnhancedId = saved.id;
    }

    const cacheKey = `${exportFormat}:${output.blob.size}:${output.afterMetrics.durationSec}`;
    const cached = exportCacheRef.current.get(cacheKey);
    if (cached) {
      const fname = buildDownloadFilename(safeTitle, cached.ext);
      triggerDownload(cached.blob, fname);
      await registerExportRecord({
        fileName: fname,
        title: safeTitle,
        formatOption: exportFormat,
        mimeType: cached.blob.type || 'audio/mpeg',
        blob: cached.blob,
        durationSec: output.afterMetrics.durationSec,
        enhancedId: linkedEnhancedId,
      });
      return;
    }

    // Direct local download if user picks WAV matching current sample rate
    if (exportFormat === 'wav-24k' && output.afterMetrics.sampleRateHz === 24000) {
      const fname = buildDownloadFilename(safeTitle, 'wav');
      triggerDownload(output.blob, fname);
      await registerExportRecord({
        fileName: fname,
        title: safeTitle,
        formatOption: exportFormat,
        mimeType: 'audio/wav',
        blob: output.blob,
        durationSec: output.afterMetrics.durationSec,
        enhancedId: linkedEnhancedId,
      });
      return;
    }

    setIsExporting(true);
    try {
      const res = await fetch('/api/audio/export', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          audioBase64: output.wavBase64,
          format: exportFormat,
        }),
      });

      const payload = (await res.json().catch(() => ({}))) as {
        audioBase64?: string;
        mimeType?: string;
        extension?: string;
        error?: string;
      };

      if (!res.ok || !payload.audioBase64 || !payload.extension) {
        throw new Error(payload.error || `Export failed (HTTP ${res.status}).`);
      }

      const bytes = base64ToUint8Array(payload.audioBase64);
      const exportBlob = new Blob([bytes.buffer as ArrayBuffer], {
        type: payload.mimeType || 'audio/wav',
      });
      exportCacheRef.current.set(cacheKey, { blob: exportBlob, ext: payload.extension });
      const fname = buildDownloadFilename(safeTitle, payload.extension);
      triggerDownload(exportBlob, fname);
      await registerExportRecord({
        fileName: fname,
        title: safeTitle,
        formatOption: exportFormat,
        mimeType: payload.mimeType || 'audio/wav',
        blob: exportBlob,
        durationSec: output.afterMetrics.durationSec,
        enhancedId: linkedEnhancedId,
      });
    } catch (err: unknown) {
      setErrorBanner(err instanceof Error ? err.message : 'Unable to export audio.');
    } finally {
      setIsExporting(false);
    }
  };

  const triggerDownload = (blob: Blob, filename: string) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.setTimeout(() => URL.revokeObjectURL(url), 1500);
  };

  const handleLoadSavedVersion = async (rec: EnhancedAudioRecord) => {
    // Load the saved enhanced version into slot B while keeping any linked original in slot A if present
    const linkedOriginal = rec.sourceAssetId
      ? audioAssets.find((a) => a.id === rec.sourceAssetId)
      : undefined;

    if (linkedOriginal) {
      await loadExistingAudioAsset(linkedOriginal);
    } else {
      const b64 = await blobToBase64(rec.blob);
      setSource({
        label: rec.sourceLabel,
        fileName: buildDownloadFilename(rec.sourceLabel, 'wav'),
        mimeType: 'audio/wav',
        rawBase64: b64,
        playableBlob: rec.blob,
        peaks: rec.peaks,
        metrics: rec.beforeMetrics,
        sourceAssetId: rec.sourceAssetId,
        sourceProjectId: rec.sourceProjectId,
      });
    }

    const outB64 = await blobToBase64(rec.blob);
    setConfig(rec.configSnapshot);
    setOutputTitle(rec.title);
    setSavedEnhancedId(rec.id);
    setOutput({
      wavBase64: outB64,
      blob: rec.blob,
      peaks: rec.peaks,
      beforeMetrics: rec.beforeMetrics,
      afterMetrics: rec.afterMetrics,
      appliedStages: rec.appliedStages,
      processingTimeMs: 0,
      isSingleStagePreview: false,
      previewNotice: `Loaded saved version (${rec.appliedStages.join(', ')})`,
    });
    setActiveSlot('B');
  };

  const enabledStageCount = useMemo(() => {
    let n = 0;
    if (config.noiseReduction.enabled) n++;
    if (config.silenceRemoval.enabled) n++;
    if (config.eq.enabled) n++;
    if (config.deEsser.enabled) n++;
    if (config.compression.enabled) n++;
    if (config.loudness.enabled) n++;
    return n;
  }, [config]);

  const relatedVersions = useMemo(() => {
    if (!source?.sourceAssetId) return enhancedVersions;
    const matching = enhancedVersions.filter((v) => v.sourceAssetId === source.sourceAssetId);
    return matching.length > 0 ? matching : enhancedVersions;
  }, [enhancedVersions, source?.sourceAssetId]);

  const activePresetLoudness = LOUDNESS_PRESETS.find((p) => p.id === config.loudness.presetId);

  return (
    <section className="space-y-6">
      {/* Audio Lab Studio Header & Source Actions */}
      <div className="rounded-2xl bg-[#11111B] border border-white/[0.08] p-5 sm:p-7">
        <div className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
          <div className="max-w-2xl">
            <p className="text-xs font-medium tracking-wide text-[#67E8F9]">
              AUDIO LAB · VOICE MASTERING ENGINE
            </p>
            <h1 className="mt-2 font-display text-2xl font-bold tracking-tight text-[#F5F3FF] sm:text-4xl">
              Audio Enhancement Studio
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-[#9292A6]">
              Clean background noise, trim long pauses, shape vocal tone, level dynamics, and normalize loudness using server-side FFmpeg DSP. Originals always remain intact.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            {source?.sourceProjectId && onBackToProject && (
              <button
                type="button"
                onClick={() => onBackToProject(source.sourceProjectId as string)}
                className="inline-flex min-h-[46px] items-center gap-1.5 rounded-xl bg-[#191925] border border-white/[0.08] px-3.5 text-xs font-medium text-[#9292A6] hover:text-[#F5F3FF]"
              >
                <ArrowLeft className="h-4 w-4" />
                <span>Back to Project</span>
              </button>
            )}

            <label className="inline-flex min-h-[46px] cursor-pointer items-center gap-2 rounded-xl bg-[#A78BFA] px-4 text-xs font-semibold text-[#09090F] hover:bg-[#E9D5FF]">
              <Upload className="h-4 w-4" />
              <span>Upload Audio</span>
              <input
                type="file"
                accept="audio/*,.wav,.mp3,.m4a,.aac,.flac,.webm,.ogg"
                onChange={(e) => {
                  handleFileUpload(e.target.files?.[0]);
                  e.target.value = '';
                }}
                className="sr-only"
              />
            </label>

            <button
              type="button"
              onClick={() => setShowImportDrawer(true)}
              className="inline-flex min-h-[46px] items-center gap-2 rounded-xl bg-[#191925] border border-white/[0.08] px-4 text-xs font-semibold text-[#E9D5FF] hover:border-[#67E8F9]/50"
            >
              <FolderOpen className="h-4 w-4 text-[#67E8F9]" />
              <span>Import Project Audio ({audioAssets.length})</span>
            </button>
          </div>
        </div>
      </div>

      {/* Inspection / Processing Honest Status Banner */}
      {(isInspecting || isProcessing) && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-[#191925] border border-[#67E8F9]/35 px-4 py-3.5 text-xs text-[#E9D5FF]">
          <div className="flex items-center gap-2.5">
            <Loader2 className="h-4 w-4 animate-spin text-[#67E8F9]" />
            <span>{processingStageText}</span>
          </div>
          {isProcessing && (
            <button
              type="button"
              onClick={() => abortRef.current?.abort()}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-rose-400/40 px-3 text-xs font-semibold text-rose-300"
            >
              <Square className="h-3 w-3 fill-current" />
              <span>Cancel</span>
            </button>
          )}
        </div>
      )}

      {largeFileWarning && (
        <div
          role="status"
          className="flex items-start gap-2 rounded-xl bg-amber-950/35 border border-amber-500/30 p-3.5 text-xs text-amber-200"
        >
          <AlertCircle className="h-4 w-4 shrink-0 text-amber-400 mt-0.5" />
          <span>{largeFileWarning}</span>
        </div>
      )}

      {errorBanner && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-xl bg-rose-950/40 border border-rose-500/30 p-3.5 text-xs text-rose-200"
        >
          <AlertCircle className="h-4 w-4 shrink-0 text-rose-400 mt-0.5" />
          <span>{errorBanner}</span>
        </div>
      )}

      {/* Empty State Prompt Before Loading Audio */}
      {!source && !isInspecting && (
        <div className="rounded-2xl bg-[#11111B] border border-white/[0.08] p-6 sm:p-10 text-center space-y-4">
          <Volume2 className="mx-auto h-9 w-9 text-[#A78BFA]" />
          <div className="mx-auto max-w-md">
            <h2 className="font-display text-lg font-semibold text-[#F5F3FF]">
              Load a recording or generated track
            </h2>
            <p className="mt-1.5 text-xs leading-relaxed text-[#9292A6]">
              Supports WAV, MP3, M4A, AAC, FLAC, WebM, and OGG up to 30 MB. Audio Lab inspects your true PCM waveform and EBU R128 loudness before applying any processing.
            </p>
          </div>
        </div>
      )}

      {/* Active Audio Lab Workspace */}
      {source && (
        <>
          <ABComparisonPlayer
            original={{
              label: source.label,
              blob: source.playableBlob,
              peaks: source.peaks,
              metrics: source.metrics,
            }}
            enhanced={
              output
                ? {
                    label: outputTitle || `${source.label} (Enhanced)`,
                    blob: output.blob,
                    peaks: output.peaks,
                    metrics: output.afterMetrics,
                  }
                : null
            }
            activeSlot={activeSlot}
            onChangeSlot={setActiveSlot}
            reducedMotion={reducedMotion}
            previewNotice={output?.previewNotice}
          />

          {/* Mastering Rack + Final Polish & Export */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
            {/* Left/Main 7 Columns: 6 Signal Processing Stages */}
            <div className="lg:col-span-7 rounded-2xl bg-[#11111B] border border-white/[0.08] p-4 sm:p-5 space-y-5">
              {/* Stage Navigation Tabs (mobile-friendly horizontal scroll / wrap) */}
              <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-6">
                {TOOL_TABS.map((tab) => {
                  const active = activeToolTab === tab.id;
                  const stageEnabled = config[tab.id].enabled;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setActiveToolTab(tab.id)}
                      className={`min-h-[46px] rounded-xl border px-2 py-1.5 text-center transition-colors ${
                        active
                          ? 'bg-[#191925] border-[#A78BFA]/70 text-[#F5F3FF]'
                          : 'bg-[#09090F] border-white/[0.06] text-[#9292A6] hover:text-[#F5F3FF]'
                      }`}
                    >
                      <span className="block font-mono-tabular text-[10px] text-[#67E8F9]">
                        {tab.stepNum} · {stageEnabled ? 'ON' : 'OFF'}
                      </span>
                      <span className="block text-xs font-semibold truncate">{tab.label}</span>
                    </button>
                  );
                })}
              </div>

              {/* STAGE 1: NOISE REDUCTION */}
              {activeToolTab === 'noiseReduction' && (
                <div className="space-y-4">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <h3 className="font-display text-base font-semibold text-[#F5F3FF]">
                        01. Noise Reduction
                      </h3>
                      <p className="text-xs text-[#9292A6]">
                        Reduces fan noise, hiss, electrical hum, and steady ambient noise without metallic artifacts.
                      </p>
                    </div>
                    <label className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 text-xs font-semibold text-[#E9D5FF]">
                      <input
                        type="checkbox"
                        checked={config.noiseReduction.enabled}
                        onChange={(e) =>
                          setConfig((prev) => ({
                            ...prev,
                            noiseReduction: { ...prev.noiseReduction, enabled: e.target.checked },
                          }))
                        }
                        className="h-5 w-5 accent-[#A78BFA]"
                      />
                      <span>Enabled</span>
                    </label>
                  </div>

                  <div>
                    <div className="flex justify-between text-xs mb-1.5">
                      <span className="text-[#E9D5FF]">Reduction Strength</span>
                      <span className="font-mono-tabular text-[#67E8F9]">
                        {config.noiseReduction.strength}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={5}
                      max={100}
                      value={config.noiseReduction.strength}
                      onChange={(e) =>
                        setConfig((prev) => ({
                          ...prev,
                          noiseReduction: {
                            ...prev.noiseReduction,
                            enabled: true,
                            strength: Number(e.target.value),
                          },
                        }))
                      }
                      className="w-full h-7 accent-[#A78BFA] cursor-pointer"
                    />
                    <div className="flex justify-between text-[11px] text-[#9292A6]">
                      <span>Gentle (natural warmth)</span>
                      <span>Focused (stronger denoise)</span>
                    </div>
                  </div>

                  <label className="flex items-center justify-between gap-3 rounded-xl bg-[#09090F] border border-white/[0.06] px-3.5 py-3 cursor-pointer">
                    <div>
                      <p className="text-xs font-semibold text-[#F5F3FF]">
                        Electrical Hum &amp; Rumble Filter (68 Hz High-Pass)
                      </p>
                      <p className="text-[11px] text-[#9292A6]">
                        Removes low-frequency AC hum, table vibration, and wind thumps below vocal range.
                      </p>
                    </div>
                    <input
                      type="checkbox"
                      checked={config.noiseReduction.removeHum}
                      onChange={(e) =>
                        setConfig((prev) => ({
                          ...prev,
                          noiseReduction: { ...prev.noiseReduction, removeHum: e.target.checked },
                        }))
                      }
                      className="h-5 w-5 shrink-0 accent-[#67E8F9]"
                    />
                  </label>

                  <button
                    type="button"
                    disabled={isProcessing}
                    onClick={() => void runProcessing('noiseReduction')}
                    className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#191925] border border-[#67E8F9]/35 px-4 text-xs font-semibold text-[#67E8F9] hover:bg-[#67E8F9]/10 disabled:opacity-40"
                  >
                    <Play className="h-3.5 w-3.5 fill-current" />
                    <span>Preview Noise Reduction</span>
                  </button>
                </div>
              )}

              {/* STAGE 2: SILENCE REMOVAL */}
              {activeToolTab === 'silenceRemoval' && (
                <div className="space-y-4">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <h3 className="font-display text-base font-semibold text-[#F5F3FF]">
                        02. Silence Removal
                      </h3>
                      <p className="text-xs text-[#9292A6]">
                        Tightens long dead air while preserving breathing space before and after words.
                      </p>
                    </div>
                    <label className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 text-xs font-semibold text-[#E9D5FF]">
                      <input
                        type="checkbox"
                        checked={config.silenceRemoval.enabled}
                        onChange={(e) =>
                          setConfig((prev) => ({
                            ...prev,
                            silenceRemoval: { ...prev.silenceRemoval, enabled: e.target.checked },
                          }))
                        }
                        className="h-5 w-5 accent-[#A78BFA]"
                      />
                      <span>Enabled</span>
                    </label>
                  </div>

                  <div className="space-y-3">
                    <div>
                      <div className="flex justify-between text-xs mb-1">
                        <span className="text-[#E9D5FF]">Silence Threshold</span>
                        <span className="font-mono-tabular text-[#67E8F9]">
                          {config.silenceRemoval.thresholdDb} dB
                        </span>
                      </div>
                      <input
                        type="range"
                        min={-55}
                        max={-20}
                        step={1}
                        value={config.silenceRemoval.thresholdDb}
                        onChange={(e) =>
                          setConfig((prev) => ({
                            ...prev,
                            silenceRemoval: {
                              ...prev.silenceRemoval,
                              enabled: true,
                              thresholdDb: Number(e.target.value),
                            },
                          }))
                        }
                        className="w-full h-7 accent-[#A78BFA] cursor-pointer"
                      />
                    </div>

                    <div>
                      <div className="flex justify-between text-xs mb-1">
                        <span className="text-[#E9D5FF]">Minimum Silence Duration</span>
                        <span className="font-mono-tabular text-[#67E8F9]">
                          {config.silenceRemoval.minDurationSec.toFixed(2)}s
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0.25}
                        max={2.5}
                        step={0.05}
                        value={config.silenceRemoval.minDurationSec}
                        onChange={(e) =>
                          setConfig((prev) => ({
                            ...prev,
                            silenceRemoval: {
                              ...prev.silenceRemoval,
                              enabled: true,
                              minDurationSec: Number(e.target.value),
                            },
                          }))
                        }
                        className="w-full h-7 accent-[#A78BFA] cursor-pointer"
                      />
                    </div>

                    <div>
                      <div className="flex justify-between text-xs mb-1">
                        <span className="text-[#E9D5FF]">Padding Kept Around Speech</span>
                        <span className="font-mono-tabular text-[#67E8F9]">
                          {config.silenceRemoval.retainPaddingSec.toFixed(2)}s
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0.05}
                        max={0.5}
                        step={0.02}
                        value={config.silenceRemoval.retainPaddingSec}
                        onChange={(e) =>
                          setConfig((prev) => ({
                            ...prev,
                            silenceRemoval: {
                              ...prev.silenceRemoval,
                              enabled: true,
                              retainPaddingSec: Number(e.target.value),
                            },
                          }))
                        }
                        className="w-full h-7 accent-[#A78BFA] cursor-pointer"
                      />
                    </div>
                  </div>

                  <button
                    type="button"
                    disabled={isProcessing}
                    onClick={() => void runProcessing('silenceRemoval')}
                    className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#191925] border border-[#67E8F9]/35 px-4 text-xs font-semibold text-[#67E8F9] hover:bg-[#67E8F9]/10 disabled:opacity-40"
                  >
                    <Play className="h-3.5 w-3.5 fill-current" />
                    <span>Preview Silence Removal</span>
                  </button>
                </div>
              )}

              {/* STAGE 3: VOICE EQUALIZER */}
              {activeToolTab === 'eq' && (
                <div className="space-y-4">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <h3 className="font-display text-base font-semibold text-[#F5F3FF]">
                        03. Voice Equalizer (5-Band EQ)
                      </h3>
                      <p className="text-xs text-[#9292A6]">
                        Choose a vocal tone preset or sculpt each frequency band manually.
                      </p>
                    </div>
                    <label className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 text-xs font-semibold text-[#E9D5FF]">
                      <input
                        type="checkbox"
                        checked={config.eq.enabled}
                        onChange={(e) =>
                          setConfig((prev) => ({
                            ...prev,
                            eq: { ...prev.eq, enabled: e.target.checked },
                          }))
                        }
                        className="h-5 w-5 accent-[#A78BFA]"
                      />
                      <span>Enabled</span>
                    </label>
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    {VOICE_EQ_PRESETS.map((preset) => {
                      const active = config.eq.presetId === preset.id;
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() =>
                            setConfig((prev) => ({
                              ...prev,
                              eq: {
                                enabled: true,
                                presetId: preset.id,
                                lowDb: preset.lowDb,
                                lowMidDb: preset.lowMidDb,
                                midDb: preset.midDb,
                                highMidDb: preset.highMidDb,
                                highDb: preset.highDb,
                              },
                            }))
                          }
                          className={`min-h-[38px] rounded-xl border px-3 text-xs font-medium transition-colors ${
                            active
                              ? 'bg-[#A78BFA]/20 border-[#A78BFA]/60 text-[#E9D5FF]'
                              : 'bg-[#09090F] border-white/[0.06] text-[#9292A6] hover:text-[#F5F3FF]'
                          }`}
                        >
                          {preset.label}
                        </button>
                      );
                    })}
                  </div>

                  <div className="space-y-2.5">
                    {(
                      [
                        { key: 'lowDb', label: 'Low (100 Hz · Warmth)' },
                        { key: 'lowMidDb', label: 'Low-Mid (320 Hz · Body / Boxiness)' },
                        { key: 'midDb', label: 'Mid (1.1 kHz · Core Voice)' },
                        { key: 'highMidDb', label: 'High-Mid (3.6 kHz · Presence)' },
                        { key: 'highDb', label: 'High (8.5 kHz · Air)' },
                      ] as const
                    ).map((band) => {
                      const val = config.eq[band.key];
                      return (
                        <div key={band.key}>
                          <div className="flex justify-between text-xs mb-0.5">
                            <span className="text-[#E9D5FF]">{band.label}</span>
                            <span className="font-mono-tabular text-[#67E8F9]">
                              {val > 0 ? `+${val.toFixed(1)}` : val.toFixed(1)} dB
                            </span>
                          </div>
                          <input
                            type="range"
                            min={-12}
                            max={12}
                            step={0.5}
                            value={val}
                            onChange={(e) =>
                              setConfig((prev) => ({
                                ...prev,
                                eq: {
                                  ...prev.eq,
                                  enabled: true,
                                  presetId: 'custom',
                                  [band.key]: Number(e.target.value),
                                },
                              }))
                            }
                            className="w-full h-6 accent-[#A78BFA] cursor-pointer"
                          />
                        </div>
                      );
                    })}
                  </div>

                  <button
                    type="button"
                    disabled={isProcessing}
                    onClick={() => void runProcessing('eq')}
                    className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#191925] border border-[#67E8F9]/35 px-4 text-xs font-semibold text-[#67E8F9] hover:bg-[#67E8F9]/10 disabled:opacity-40"
                  >
                    <Play className="h-3.5 w-3.5 fill-current" />
                    <span>Preview Equalizer</span>
                  </button>
                </div>
              )}

              {/* STAGE 4: DE-ESSING */}
              {activeToolTab === 'deEsser' && (
                <div className="space-y-4">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <h3 className="font-display text-base font-semibold text-[#F5F3FF]">
                        04. De-Esser (Sibilance Control)
                      </h3>
                      <p className="text-xs text-[#9292A6]">
                        Optional stage to soften sharp S, SH, and CH consonants without dulling vocal clarity.
                      </p>
                    </div>
                    <label className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 text-xs font-semibold text-[#E9D5FF]">
                      <input
                        type="checkbox"
                        checked={config.deEsser.enabled}
                        onChange={(e) =>
                          setConfig((prev) => ({
                            ...prev,
                            deEsser: { ...prev.deEsser, enabled: e.target.checked },
                          }))
                        }
                        className="h-5 w-5 accent-[#A78BFA]"
                      />
                      <span>Enabled</span>
                    </label>
                  </div>

                  <div>
                    <div className="flex justify-between text-xs mb-1.5">
                      <span className="text-[#E9D5FF]">De-Essing Intensity</span>
                      <span className="font-mono-tabular text-[#67E8F9]">
                        {config.deEsser.intensity}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={5}
                      max={100}
                      value={config.deEsser.intensity}
                      onChange={(e) =>
                        setConfig((prev) => ({
                          ...prev,
                          deEsser: {
                            enabled: true,
                            intensity: Number(e.target.value),
                          },
                        }))
                      }
                      className="w-full h-7 accent-[#A78BFA] cursor-pointer"
                    />
                  </div>

                  <button
                    type="button"
                    disabled={isProcessing}
                    onClick={() => void runProcessing('deEsser')}
                    className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#191925] border border-[#67E8F9]/35 px-4 text-xs font-semibold text-[#67E8F9] hover:bg-[#67E8F9]/10 disabled:opacity-40"
                  >
                    <Play className="h-3.5 w-3.5 fill-current" />
                    <span>Preview De-Esser</span>
                  </button>
                </div>
              )}

              {/* STAGE 5: VOICE COMPRESSION */}
              {activeToolTab === 'compression' && (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h3 className="font-display text-base font-semibold text-[#F5F3FF]">
                        05. Voice Dynamics Compressor
                      </h3>
                      <p className="text-xs text-[#9292A6]">
                        Smooths quiet and loud syllables for steady vocal presence.
                      </p>
                    </div>
                    <label className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 text-xs font-semibold text-[#E9D5FF]">
                      <input
                        type="checkbox"
                        checked={config.compression.enabled}
                        onChange={(e) =>
                          setConfig((prev) => ({
                            ...prev,
                            compression: { ...prev.compression, enabled: e.target.checked },
                          }))
                        }
                        className="h-5 w-5 accent-[#A78BFA]"
                      />
                      <span>Enabled</span>
                    </label>
                  </div>

                  <div className="inline-flex rounded-xl bg-[#09090F] border border-white/[0.08] p-1">
                    {(['simple', 'advanced'] as const).map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() =>
                          setConfig((prev) => ({
                            ...prev,
                            compression: { ...prev.compression, mode: m },
                          }))
                        }
                        className={`min-h-[36px] rounded-lg px-3.5 text-xs font-medium capitalize transition-colors ${
                          config.compression.mode === m
                            ? 'bg-[#191925] text-[#F5F3FF]'
                            : 'text-[#9292A6] hover:text-[#F5F3FF]'
                        }`}
                      >
                        {m} Mode
                      </button>
                    ))}
                  </div>

                  {config.compression.mode === 'simple' ? (
                    <div>
                      <div className="flex justify-between text-xs mb-1.5">
                        <span className="text-[#E9D5FF]">Vocal Leveling Consistency</span>
                        <span className="font-mono-tabular text-[#67E8F9]">
                          {config.compression.simpleAmount}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min={5}
                        max={100}
                        value={config.compression.simpleAmount}
                        onChange={(e) =>
                          setConfig((prev) => ({
                            ...prev,
                            compression: {
                              ...prev.compression,
                              enabled: true,
                              simpleAmount: Number(e.target.value),
                            },
                          }))
                        }
                        className="w-full h-7 accent-[#A78BFA] cursor-pointer"
                      />
                    </div>
                  ) : (
                    <div className="space-y-2.5">
                      <div>
                        <div className="flex justify-between text-xs">
                          <span className="text-[#E9D5FF]">Threshold</span>
                          <span className="font-mono-tabular text-[#67E8F9]">
                            {config.compression.thresholdDb} dB
                          </span>
                        </div>
                        <input
                          type="range"
                          min={-36}
                          max={-6}
                          step={1}
                          value={config.compression.thresholdDb}
                          onChange={(e) =>
                            setConfig((prev) => ({
                              ...prev,
                              compression: {
                                ...prev.compression,
                                enabled: true,
                                thresholdDb: Number(e.target.value),
                              },
                            }))
                          }
                          className="w-full h-6 accent-[#A78BFA] cursor-pointer"
                        />
                      </div>

                      <div>
                        <div className="flex justify-between text-xs">
                          <span className="text-[#E9D5FF]">Ratio</span>
                          <span className="font-mono-tabular text-[#67E8F9]">
                            {config.compression.ratio.toFixed(1)}:1
                          </span>
                        </div>
                        <input
                          type="range"
                          min={1.5}
                          max={12}
                          step={0.5}
                          value={config.compression.ratio}
                          onChange={(e) =>
                            setConfig((prev) => ({
                              ...prev,
                              compression: {
                                ...prev.compression,
                                enabled: true,
                                ratio: Number(e.target.value),
                              },
                            }))
                          }
                          className="w-full h-6 accent-[#A78BFA] cursor-pointer"
                        />
                      </div>

                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <div>
                          <div className="flex justify-between text-xs">
                            <span className="text-[#E9D5FF]">Attack</span>
                            <span className="font-mono-tabular text-[#67E8F9]">
                              {config.compression.attackMs} ms
                            </span>
                          </div>
                          <input
                            type="range"
                            min={2}
                            max={80}
                            step={1}
                            value={config.compression.attackMs}
                            onChange={(e) =>
                              setConfig((prev) => ({
                                ...prev,
                                compression: {
                                  ...prev.compression,
                                  enabled: true,
                                  attackMs: Number(e.target.value),
                                },
                              }))
                            }
                            className="w-full h-6 accent-[#A78BFA] cursor-pointer"
                          />
                        </div>

                        <div>
                          <div className="flex justify-between text-xs">
                            <span className="text-[#E9D5FF]">Release</span>
                            <span className="font-mono-tabular text-[#67E8F9]">
                              {config.compression.releaseMs} ms
                            </span>
                          </div>
                          <input
                            type="range"
                            min={40}
                            max={600}
                            step={10}
                            value={config.compression.releaseMs}
                            onChange={(e) =>
                              setConfig((prev) => ({
                                ...prev,
                                compression: {
                                  ...prev.compression,
                                  enabled: true,
                                  releaseMs: Number(e.target.value),
                                },
                              }))
                            }
                            className="w-full h-6 accent-[#A78BFA] cursor-pointer"
                          />
                        </div>
                      </div>

                      <div>
                        <div className="flex justify-between text-xs">
                          <span className="text-[#E9D5FF]">Makeup Gain</span>
                          <span className="font-mono-tabular text-[#67E8F9]">
                            +{config.compression.makeupDb.toFixed(1)} dB
                          </span>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={12}
                          step={0.5}
                          value={config.compression.makeupDb}
                          onChange={(e) =>
                            setConfig((prev) => ({
                              ...prev,
                              compression: {
                                ...prev.compression,
                                enabled: true,
                                makeupDb: Number(e.target.value),
                              },
                            }))
                          }
                          className="w-full h-6 accent-[#A78BFA] cursor-pointer"
                        />
                      </div>
                    </div>
                  )}

                  <button
                    type="button"
                    disabled={isProcessing}
                    onClick={() => void runProcessing('compression')}
                    className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#191925] border border-[#67E8F9]/35 px-4 text-xs font-semibold text-[#67E8F9] hover:bg-[#67E8F9]/10 disabled:opacity-40"
                  >
                    <Play className="h-3.5 w-3.5 fill-current" />
                    <span>Preview Compression</span>
                  </button>
                </div>
              )}

              {/* STAGE 6: LOUDNESS NORMALIZATION */}
              {activeToolTab === 'loudness' && (
                <div className="space-y-4">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <h3 className="font-display text-base font-semibold text-[#F5F3FF]">
                        06. Loudness Normalization (EBU R128)
                      </h3>
                      <p className="text-xs text-[#9292A6]">
                        Targets consistent broadcast loudness while enforcing a true-peak ceiling to prevent clipping.
                      </p>
                    </div>
                    <label className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 text-xs font-semibold text-[#E9D5FF]">
                      <input
                        type="checkbox"
                        checked={config.loudness.enabled}
                        onChange={(e) =>
                          setConfig((prev) => ({
                            ...prev,
                            loudness: { ...prev.loudness, enabled: e.target.checked },
                          }))
                        }
                        className="h-5 w-5 accent-[#A78BFA]"
                      />
                      <span>Enabled</span>
                    </label>
                  </div>

                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {LOUDNESS_PRESETS.map((preset) => {
                      const active = config.loudness.presetId === preset.id;
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() =>
                            setConfig((prev) => ({
                              ...prev,
                              loudness: {
                                enabled: true,
                                presetId: preset.id,
                                targetLufs: preset.targetLufs,
                                truePeakDb: preset.truePeakDb,
                              },
                            }))
                          }
                          className={`min-h-[48px] rounded-xl border p-3 text-left transition-colors ${
                            active
                              ? 'bg-[#191925] border-[#A78BFA]/60 text-[#F5F3FF]'
                              : 'bg-[#09090F] border-white/[0.06] text-[#9292A6] hover:text-[#F5F3FF]'
                          }`}
                        >
                          <p className="text-xs font-semibold">{preset.label}</p>
                          <p className="mt-0.5 font-mono-tabular text-[11px] text-[#67E8F9]">
                            {preset.targetLufs} LUFS · Max {preset.truePeakDb} dBTP
                          </p>
                        </button>
                      );
                    })}
                  </div>

                  {activePresetLoudness && (
                    <p className="text-xs text-[#9292A6]">{activePresetLoudness.note}</p>
                  )}

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <div className="flex justify-between text-xs">
                        <span className="text-[#E9D5FF]">Target Loudness</span>
                        <span className="font-mono-tabular text-[#67E8F9]">
                          {config.loudness.targetLufs} LUFS
                        </span>
                      </div>
                      <input
                        type="range"
                        min={-24}
                        max={-10}
                        step={0.5}
                        value={config.loudness.targetLufs}
                        onChange={(e) =>
                          setConfig((prev) => ({
                            ...prev,
                            loudness: {
                              ...prev.loudness,
                              enabled: true,
                              presetId: 'custom',
                              targetLufs: Number(e.target.value),
                            },
                          }))
                        }
                        className="w-full h-6 accent-[#A78BFA] cursor-pointer"
                      />
                    </div>

                    <div>
                      <div className="flex justify-between text-xs">
                        <span className="text-[#E9D5FF]">True Peak Ceiling</span>
                        <span className="font-mono-tabular text-[#67E8F9]">
                          {config.loudness.truePeakDb.toFixed(1)} dBTP
                        </span>
                      </div>
                      <input
                        type="range"
                        min={-3.0}
                        max={-0.5}
                        step={0.5}
                        value={config.loudness.truePeakDb}
                        onChange={(e) =>
                          setConfig((prev) => ({
                            ...prev,
                            loudness: {
                              ...prev.loudness,
                              enabled: true,
                              truePeakDb: Number(e.target.value),
                            },
                          }))
                        }
                        className="w-full h-6 accent-[#67E8F9] cursor-pointer"
                      />
                    </div>
                  </div>

                  <button
                    type="button"
                    disabled={isProcessing}
                    onClick={() => void runProcessing('loudness')}
                    className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#191925] border border-[#67E8F9]/35 px-4 text-xs font-semibold text-[#67E8F9] hover:bg-[#67E8F9]/10 disabled:opacity-40"
                  >
                    <Play className="h-3.5 w-3.5 fill-current" />
                    <span>Preview Loudness</span>
                  </button>
                </div>
              )}
            </div>

            {/* Right 5 Columns: Final Polish Chain + Save & Export */}
            <div className="lg:col-span-5 space-y-4">
              {/* Final Audio Polish Control Card */}
              <div className="rounded-2xl bg-[#11111B] border border-white/[0.08] p-5 space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Sliders className="h-4 w-4 text-[#A78BFA]" />
                    <h2 className="font-display text-base font-semibold text-[#F5F3FF]">
                      Final Audio Polish
                    </h2>
                  </div>
                  <button
                    type="button"
                    onClick={() => setConfig(DEFAULT_ENHANCEMENT_CONFIG)}
                    className="inline-flex items-center gap-1 text-xs text-[#9292A6] hover:text-[#F5F3FF]"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    <span>Reset</span>
                  </button>
                </div>

                <p className="text-xs text-[#9292A6]">
                  Signal order: Noise → Silence → EQ → De-Esser → Compression → Loudness ({enabledStageCount} active).
                </p>

                <button
                  type="button"
                  disabled={isProcessing || enabledStageCount === 0}
                  onClick={() => void runProcessing('all')}
                  className="flex w-full min-h-[48px] items-center justify-center gap-2 rounded-xl bg-[#A78BFA] px-5 text-sm font-semibold text-[#09090F] hover:bg-[#E9D5FF] active:scale-[0.98] disabled:opacity-40"
                >
                  <Wand2 className="h-4 w-4" />
                  <span>Apply Final Polish ({enabledStageCount} stages)</span>
                </button>
              </div>

              {/* Save & Multi-Format Export Card (Active once processed output exists) */}
              {output && (
                <div className="rounded-2xl bg-[#11111B] border border-[#67E8F9]/30 p-5 space-y-4">
                  <h2 className="font-display text-base font-semibold text-[#F5F3FF]">
                    Save &amp; Export Enhanced Audio
                  </h2>

                  <div>
                    <label
                      htmlFor="enhanced-output-name"
                      className="block text-xs font-semibold text-[#E9D5FF]"
                    >
                      Output Name
                    </label>
                    <input
                      id="enhanced-output-name"
                      type="text"
                      value={outputTitle}
                      onChange={(e) => setOutputTitle(e.target.value)}
                      maxLength={80}
                      className="mt-1.5 w-full min-h-[42px] rounded-xl bg-[#09090F] border border-white/[0.08] px-3 text-xs text-[#F5F3FF] focus:border-[#A78BFA]/60 focus:outline-none"
                    />
                  </div>

                  <button
                    type="button"
                    onClick={() => void handleSaveVersion()}
                    className="flex w-full min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[#191925] border border-[#A78BFA]/45 px-4 text-xs font-semibold text-[#E9D5FF] hover:bg-[#A78BFA]/15"
                  >
                    {saveFeedback === 'saved' ? (
                      <>
                        <Check className="h-4 w-4 text-[#67E8F9]" />
                        <span>Saved Separately (Original Preserved)</span>
                      </>
                    ) : (
                      <>
                        <Save className="h-4 w-4 text-[#A78BFA]" />
                        <span>Save Enhanced Version</span>
                      </>
                    )}
                  </button>

                  <div className="pt-3 border-t border-white/[0.06] space-y-2.5">
                    <label
                      htmlFor="export-format-select"
                      className="block text-xs font-semibold text-[#E9D5FF]"
                    >
                      Export Format
                    </label>
                    <select
                      id="export-format-select"
                      value={exportFormat}
                      onChange={(e) => setExportFormat(e.target.value as ExportFormatOption)}
                      className="w-full min-h-[44px] rounded-xl bg-[#09090F] border border-white/[0.08] px-3 text-xs text-[#F5F3FF] focus:border-[#67E8F9]/60 focus:outline-none"
                    >
                      {EXPORT_OPTIONS.map((opt) => (
                        <option key={opt.id} value={opt.id}>
                          {opt.label}
                        </option>
                      ))}
                    </select>

                    <button
                      type="button"
                      disabled={isExporting}
                      onClick={() => void handleExport()}
                      className="flex w-full min-h-[46px] items-center justify-center gap-2 rounded-xl bg-[#67E8F9] px-4 text-xs font-semibold text-[#09090F] hover:bg-[#67E8F9]/90 disabled:opacity-50"
                    >
                      {isExporting ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <Download className="h-4 w-4" />
                      )}
                      <span>{isExporting ? 'Encoding export...' : 'Download Exported Audio'}</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </>
      )}

      {/* Saved Enhanced Versions List (Always accessible across sessions) */}
      {relatedVersions.length > 0 && (
        <div className="space-y-3">
          <h2 className="font-display text-lg font-semibold text-[#F5F3FF]">
            Saved Enhanced Versions ({relatedVersions.length})
          </h2>
          <div className="divide-y divide-white/[0.06] rounded-2xl bg-[#11111B] border border-white/[0.08]">
            {relatedVersions.map((rec) => {
              const isRenaming = renamingId === rec.id;
              return (
                <div
                  key={rec.id}
                  className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0 flex-1">
                    {isRenaming ? (
                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          value={renameDraft}
                          onChange={(e) => setRenameDraft(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              void onSaveEnhancedVersion({
                                ...rec,
                                title: renameDraft.trim() || rec.title,
                              });
                              setRenamingId(null);
                            }
                            if (e.key === 'Escape') setRenamingId(null);
                          }}
                          autoFocus
                          maxLength={80}
                          className="w-full max-w-xs rounded-lg bg-[#09090F] border border-[#A78BFA]/60 px-3 py-1.5 text-xs font-semibold text-[#F5F3FF]"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            void onSaveEnhancedVersion({
                              ...rec,
                              title: renameDraft.trim() || rec.title,
                            });
                            setRenamingId(null);
                          }}
                          className="min-h-[36px] rounded-lg bg-[#A78BFA] px-3 text-xs font-semibold text-[#09090F]"
                        >
                          Save
                        </button>
                      </div>
                    ) : (
                      <p className="text-sm font-semibold text-[#F5F3FF] truncate">{rec.title}</p>
                    )}

                    <p className="mt-1 font-mono-tabular text-xs text-[#9292A6] truncate">
                      From: {rec.sourceLabel} · {formatDuration(rec.durationSec)} ·{' '}
                      {rec.afterMetrics.integratedLufs !== null
                        ? `${rec.afterMetrics.integratedLufs} LUFS`
                        : 'Normalized'}{' '}
                      · {formatBytes(rec.byteSize)} · {new Date(rec.createdAt).toLocaleDateString()}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() =>
                        void onSaveEnhancedVersion({ ...rec, isFavorite: !rec.isFavorite })
                      }
                      aria-label={rec.isFavorite ? 'Unfavorite master' : 'Favorite master'}
                      className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#191925] border border-white/[0.08] text-[#9292A6] hover:text-[#F5F3FF]"
                    >
                      <Star
                        className={`h-4 w-4 ${
                          rec.isFavorite ? 'fill-[#67E8F9] text-[#67E8F9]' : ''
                        }`}
                      />
                    </button>

                    <button
                      type="button"
                      onClick={() => void handleLoadSavedVersion(rec)}
                      className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#191925] border border-white/[0.08] px-3 text-xs font-semibold text-[#67E8F9] hover:border-[#67E8F9]/50"
                    >
                      <Play className="h-3.5 w-3.5 fill-current" />
                      <span>Load / Replay</span>
                    </button>

                    <button
                      type="button"
                      onClick={async () => {
                        const fname = buildDownloadFilename(rec.title, 'wav');
                        triggerDownload(rec.blob, fname);
                        if (onRegisterExport) {
                          await onRegisterExport({
                            id: `exp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                            fileName: fname,
                            title: rec.title,
                            format: 'WAV',
                            formatOption: 'wav-24k',
                            formatLabel: 'WAV · Enhanced Master',
                            mimeType: 'audio/wav',
                            byteSize: rec.byteSize,
                            durationSec: rec.durationSec,
                            projectId: rec.sourceProjectId,
                            sourceAssetId: rec.sourceAssetId,
                            enhancedAssetId: rec.id,
                            isEnhanced: true,
                            createdAt: Date.now(),
                          });
                        }
                      }}
                      aria-label={`Download ${rec.title} WAV`}
                      className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#191925] border border-white/[0.08] px-3 text-xs font-medium text-[#E9D5FF]"
                    >
                      <Download className="h-3.5 w-3.5 text-[#A78BFA]" />
                      <span>WAV</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setRenamingId(rec.id);
                        setRenameDraft(rec.title);
                      }}
                      aria-label={`Rename ${rec.title}`}
                      className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#191925] border border-white/[0.08] text-[#9292A6] hover:text-[#F5F3FF]"
                    >
                      <Edit3 className="h-4 w-4" />
                    </button>

                    <button
                      type="button"
                      onClick={() => void onDeleteEnhancedVersion(rec.id)}
                      aria-label={`Delete ${rec.title}`}
                      className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#191925] border border-white/[0.08] text-[#9292A6] hover:text-rose-400"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Import Generated Project Audio Modal */}
      {showImportDrawer && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/70 backdrop-blur-sm p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-lg rounded-t-3xl sm:rounded-2xl bg-[#191925] border border-white/[0.1] p-5 max-h-[82vh] flex flex-col">
            <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-[#9292A6]/40 sm:hidden" />
            <div className="flex items-center justify-between pb-3 border-b border-white/[0.06]">
              <div>
                <h2 className="font-display text-lg font-semibold text-[#F5F3FF]">
                  Import Generated Project Audio
                </h2>
                <p className="text-xs text-[#9292A6]">
                  Your original project track stays completely unchanged.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowImportDrawer(false)}
                className="min-h-[40px] px-3 text-xs font-medium text-[#9292A6] hover:text-[#F5F3FF]"
              >
                Close
              </button>
            </div>

            <div className="mt-3 overflow-y-auto divide-y divide-white/[0.06]">
              {audioAssets.length === 0 ? (
                <p className="py-6 text-center text-xs text-[#9292A6]">
                  No generated speech tracks saved yet. Synthesize a project in Studio first or upload an audio file.
                </p>
              ) : (
                audioAssets.map((asset) => {
                  const linkedProject = projects.find((p) => p.id === asset.projectId);
                  return (
                    <button
                      key={asset.id}
                      type="button"
                      onClick={() => void loadExistingAudioAsset(asset)}
                      className="flex w-full min-h-[60px] items-center justify-between gap-3 px-2 py-3 text-left hover:bg-[#11111B]/70"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-[#F5F3FF] truncate">
                          {linkedProject?.title || asset.title}
                        </p>
                        <p className="mt-0.5 font-mono-tabular text-xs text-[#9292A6] truncate">
                          {asset.voiceId} · {formatDuration(asset.durationSec)} ·{' '}
                          {formatBytes(asset.byteSize)}
                        </p>
                      </div>
                      <span className="text-xs font-semibold text-[#67E8F9] shrink-0">Import</span>
                    </button>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
