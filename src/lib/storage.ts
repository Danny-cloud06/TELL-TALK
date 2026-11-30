import type {
  AudioAssetRecord,
  CustomVoiceProfile,
  EnhancedAudioRecord,
  ExportRecord,
  ProjectRecord,
  ScriptRecord,
  StudioSettings,
} from '../types/studio';

const DB_NAME = 'tell-talk-studio-db';
const DB_VERSION = 4;

const STORE_PROJECTS = 'projects';
const STORE_AUDIO = 'audioAssets';
const STORE_SETTINGS = 'settings';
const STORE_PREVIEWS = 'voicePreviews';
const STORE_CUSTOM_VOICES = 'customVoices';
const STORE_ENHANCED_AUDIO = 'enhancedAudio';
const STORE_SCRIPTS = 'scripts';
const STORE_EXPORTS = 'exports';

export const DEFAULT_SETTINGS: StudioSettings = {
  id: 'preferences',
  onboardingCompleted: false,
  lowDataMode: false,
  reducedMotion: false,
  preferredModel: 'gemini-3.8-flash-lite-tts',
  defaultVoiceId: 'Kore',
  creatorName: '',
  favoriteVoiceIds: [],
};

let dbPromise: Promise<IDBDatabase> | null = null;

function openStudioDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;

  dbPromise = new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_PROJECTS)) {
        const store = db.createObjectStore(STORE_PROJECTS, { keyPath: 'id' });
        store.createIndex('updatedAt', 'updatedAt', { unique: false });
      }
      if (!db.objectStoreNames.contains(STORE_AUDIO)) {
        const store = db.createObjectStore(STORE_AUDIO, { keyPath: 'id' });
        store.createIndex('createdAt', 'createdAt', { unique: false });
        store.createIndex('projectId', 'projectId', { unique: false });
      }
      if (!db.objectStoreNames.contains(STORE_SETTINGS)) {
        db.createObjectStore(STORE_SETTINGS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_PREVIEWS)) {
        db.createObjectStore(STORE_PREVIEWS, { keyPath: 'voiceId' });
      }
      if (!db.objectStoreNames.contains(STORE_CUSTOM_VOICES)) {
        const store = db.createObjectStore(STORE_CUSTOM_VOICES, { keyPath: 'id' });
        store.createIndex('createdAt', 'createdAt', { unique: false });
        store.createIndex('providerVoiceId', 'providerVoiceId', { unique: false });
      }
      if (!db.objectStoreNames.contains(STORE_ENHANCED_AUDIO)) {
        const store = db.createObjectStore(STORE_ENHANCED_AUDIO, { keyPath: 'id' });
        store.createIndex('createdAt', 'createdAt', { unique: false });
        store.createIndex('sourceAssetId', 'sourceAssetId', { unique: false });
        store.createIndex('sourceProjectId', 'sourceProjectId', { unique: false });
      }
      if (!db.objectStoreNames.contains(STORE_SCRIPTS)) {
        const store = db.createObjectStore(STORE_SCRIPTS, { keyPath: 'id' });
        store.createIndex('updatedAt', 'updatedAt', { unique: false });
        store.createIndex('projectId', 'projectId', { unique: false });
      }
      if (!db.objectStoreNames.contains(STORE_EXPORTS)) {
        const store = db.createObjectStore(STORE_EXPORTS, { keyPath: 'id' });
        store.createIndex('createdAt', 'createdAt', { unique: false });
        store.createIndex('projectId', 'projectId', { unique: false });
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => {
      dbPromise = null;
      reject(request.error ?? new Error('Unable to open IndexedDB storage.'));
    };
  });

  return dbPromise;
}

function promisifyRequest<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => {
      const err = req.error;
      if (err && (err.name === 'QuotaExceededError' || err.message?.toLowerCase().includes('quota'))) {
        reject(
          new Error(
            'Device storage limit reached. Delete old WAV tracks or clear voice preview cache in Settings to free space.'
          )
        );
        return;
      }
      reject(err ?? new Error('IndexedDB transaction failed.'));
    };
  });
}

function normalizeProject(raw: ProjectRecord): ProjectRecord {
  return {
    ...raw,
    description: raw.description ?? '',
    category: raw.category ?? 'General Voiceover',
    notes: raw.notes ?? '',
    status: raw.status === 'archived' ? 'archived' : 'active',
    isFavorite: Boolean(raw.isFavorite),
    audioAssetIds: Array.isArray(raw.audioAssetIds)
      ? raw.audioAssetIds
      : raw.audioAssetId
      ? [raw.audioAssetId]
      : [],
  };
}

export async function getStudioSettings(): Promise<StudioSettings> {
  const db = await openStudioDb();
  const tx = db.transaction(STORE_SETTINGS, 'readonly');
  const existing = await promisifyRequest<StudioSettings | undefined>(
    tx.objectStore(STORE_SETTINGS).get('preferences')
  );
  return existing
    ? {
        ...DEFAULT_SETTINGS,
        ...existing,
        favoriteVoiceIds: Array.isArray(existing.favoriteVoiceIds) ? existing.favoriteVoiceIds : [],
      }
    : { ...DEFAULT_SETTINGS };
}

export async function saveStudioSettings(patch: Partial<StudioSettings>): Promise<StudioSettings> {
  const current = await getStudioSettings();
  const updated: StudioSettings = { ...current, ...patch, id: 'preferences' };
  const db = await openStudioDb();
  const tx = db.transaction(STORE_SETTINGS, 'readwrite');
  await promisifyRequest(tx.objectStore(STORE_SETTINGS).put(updated));
  return updated;
}

export async function listProjects(): Promise<ProjectRecord[]> {
  const db = await openStudioDb();
  const tx = db.transaction(STORE_PROJECTS, 'readonly');
  const items = await promisifyRequest<ProjectRecord[]>(tx.objectStore(STORE_PROJECTS).getAll());
  return items.map(normalizeProject).sort((a, b) => b.updatedAt - a.updatedAt);
}

export async function getProject(id: string): Promise<ProjectRecord | undefined> {
  const db = await openStudioDb();
  const tx = db.transaction(STORE_PROJECTS, 'readonly');
  const item = await promisifyRequest<ProjectRecord | undefined>(tx.objectStore(STORE_PROJECTS).get(id));
  return item ? normalizeProject(item) : undefined;
}

export async function saveProject(project: ProjectRecord): Promise<ProjectRecord> {
  const clean = normalizeProject(project);
  const db = await openStudioDb();
  const tx = db.transaction(STORE_PROJECTS, 'readwrite');
  await promisifyRequest(tx.objectStore(STORE_PROJECTS).put(clean));
  return clean;
}

export async function deleteProject(id: string): Promise<void> {
  const db = await openStudioDb();
  const tx = db.transaction(STORE_PROJECTS, 'readwrite');
  await promisifyRequest(tx.objectStore(STORE_PROJECTS).delete(id));
}

export async function listAudioAssets(): Promise<AudioAssetRecord[]> {
  const db = await openStudioDb();
  const tx = db.transaction(STORE_AUDIO, 'readonly');
  const items = await promisifyRequest<AudioAssetRecord[]>(tx.objectStore(STORE_AUDIO).getAll());
  return items.sort((a, b) => b.createdAt - a.createdAt);
}

export async function getAudioAsset(id: string): Promise<AudioAssetRecord | undefined> {
  const db = await openStudioDb();
  const tx = db.transaction(STORE_AUDIO, 'readonly');
  return promisifyRequest<AudioAssetRecord | undefined>(tx.objectStore(STORE_AUDIO).get(id));
}

export async function saveAudioAsset(asset: AudioAssetRecord): Promise<AudioAssetRecord> {
  const db = await openStudioDb();
  const tx = db.transaction(STORE_AUDIO, 'readwrite');
  await promisifyRequest(tx.objectStore(STORE_AUDIO).put(asset));
  return asset;
}

export async function deleteAudioAsset(id: string): Promise<void> {
  const db = await openStudioDb();
  const tx = db.transaction(STORE_AUDIO, 'readwrite');
  await promisifyRequest(tx.objectStore(STORE_AUDIO).delete(id));
}

export interface CachedVoicePreview {
  voiceId: string;
  blob: Blob;
  createdAt: number;
}

export async function getCachedVoicePreview(voiceId: string): Promise<CachedVoicePreview | undefined> {
  const db = await openStudioDb();
  const tx = db.transaction(STORE_PREVIEWS, 'readonly');
  return promisifyRequest<CachedVoicePreview | undefined>(tx.objectStore(STORE_PREVIEWS).get(voiceId));
}

export async function saveCachedVoicePreview(voiceId: string, blob: Blob): Promise<void> {
  const db = await openStudioDb();
  const tx = db.transaction(STORE_PREVIEWS, 'readwrite');
  await promisifyRequest(
    tx.objectStore(STORE_PREVIEWS).put({
      voiceId,
      blob,
      createdAt: Date.now(),
    })
  );
}

export async function clearCachedVoicePreviews(): Promise<void> {
  const db = await openStudioDb();
  const tx = db.transaction(STORE_PREVIEWS, 'readwrite');
  await promisifyRequest(tx.objectStore(STORE_PREVIEWS).clear());
}

// M2 Custom Voice Profiles (Designed & Replicated)
export async function listCustomVoices(): Promise<CustomVoiceProfile[]> {
  const db = await openStudioDb();
  const tx = db.transaction(STORE_CUSTOM_VOICES, 'readonly');
  const items = await promisifyRequest<CustomVoiceProfile[]>(
    tx.objectStore(STORE_CUSTOM_VOICES).getAll()
  );
  return items.sort((a, b) => b.createdAt - a.createdAt);
}

export async function saveCustomVoice(voice: CustomVoiceProfile): Promise<CustomVoiceProfile> {
  const db = await openStudioDb();
  const tx = db.transaction(STORE_CUSTOM_VOICES, 'readwrite');
  await promisifyRequest(tx.objectStore(STORE_CUSTOM_VOICES).put(voice));
  return voice;
}

export async function deleteCustomVoice(id: string): Promise<void> {
  const db = await openStudioDb();
  const tx = db.transaction(STORE_CUSTOM_VOICES, 'readwrite');
  await promisifyRequest(tx.objectStore(STORE_CUSTOM_VOICES).delete(id));
}

// M3 Enhanced Audio Versions (stored separately from originals)
export async function listEnhancedAudio(): Promise<EnhancedAudioRecord[]> {
  const db = await openStudioDb();
  const tx = db.transaction(STORE_ENHANCED_AUDIO, 'readonly');
  const items = await promisifyRequest<EnhancedAudioRecord[]>(
    tx.objectStore(STORE_ENHANCED_AUDIO).getAll()
  );
  return items.sort((a, b) => b.createdAt - a.createdAt);
}

export async function saveEnhancedAudio(record: EnhancedAudioRecord): Promise<EnhancedAudioRecord> {
  const db = await openStudioDb();
  const tx = db.transaction(STORE_ENHANCED_AUDIO, 'readwrite');
  await promisifyRequest(tx.objectStore(STORE_ENHANCED_AUDIO).put(record));
  return record;
}

export async function deleteEnhancedAudio(id: string): Promise<void> {
  const db = await openStudioDb();
  const tx = db.transaction(STORE_ENHANCED_AUDIO, 'readwrite');
  await promisifyRequest(tx.objectStore(STORE_ENHANCED_AUDIO).delete(id));
}

// M4 Script Library
export async function listScripts(): Promise<ScriptRecord[]> {
  const db = await openStudioDb();
  const tx = db.transaction(STORE_SCRIPTS, 'readonly');
  const items = await promisifyRequest<ScriptRecord[]>(tx.objectStore(STORE_SCRIPTS).getAll());
  return items.sort((a, b) => b.updatedAt - a.updatedAt);
}

export async function saveScript(script: ScriptRecord): Promise<ScriptRecord> {
  const db = await openStudioDb();
  const tx = db.transaction(STORE_SCRIPTS, 'readwrite');
  await promisifyRequest(tx.objectStore(STORE_SCRIPTS).put(script));
  return script;
}

export async function deleteScript(id: string): Promise<void> {
  const db = await openStudioDb();
  const tx = db.transaction(STORE_SCRIPTS, 'readwrite');
  await promisifyRequest(tx.objectStore(STORE_SCRIPTS).delete(id));
}

// M4 Export Manager
export async function listExports(): Promise<ExportRecord[]> {
  const db = await openStudioDb();
  const tx = db.transaction(STORE_EXPORTS, 'readonly');
  const items = await promisifyRequest<ExportRecord[]>(tx.objectStore(STORE_EXPORTS).getAll());
  return items.sort((a, b) => b.createdAt - a.createdAt);
}

export async function saveExportRecord(record: ExportRecord): Promise<ExportRecord> {
  const db = await openStudioDb();
  const tx = db.transaction(STORE_EXPORTS, 'readwrite');
  // Avoid storing large WAV blobs inside ExportRecord when source/enhanced reference exists
  const cleanRecord: ExportRecord =
    record.format === 'WAV' && (record.sourceAssetId || record.enhancedAssetId)
      ? { ...record, blob: undefined }
      : record.blob && record.blob.size > 8 * 1024 * 1024
      ? { ...record, blob: undefined }
      : record;
  await promisifyRequest(tx.objectStore(STORE_EXPORTS).put(cleanRecord));
  return cleanRecord;
}

export async function deleteExportRecord(id: string): Promise<void> {
  const db = await openStudioDb();
  const tx = db.transaction(STORE_EXPORTS, 'readwrite');
  await promisifyRequest(tx.objectStore(STORE_EXPORTS).delete(id));
}

export async function getStorageUsageEstimate(): Promise<{
  usageBytes: number | null;
  quotaBytes: number | null;
}> {
  if (typeof navigator !== 'undefined' && navigator.storage?.estimate) {
    try {
      const est = await navigator.storage.estimate();
      return {
        usageBytes: typeof est.usage === 'number' ? est.usage : null,
        quotaBytes: typeof est.quota === 'number' ? est.quota : null,
      };
    } catch {
      return { usageBytes: null, quotaBytes: null };
    }
  }
  return { usageBytes: null, quotaBytes: null };
}
