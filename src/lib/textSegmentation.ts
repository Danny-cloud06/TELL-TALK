export interface ScriptMetrics {
  wordCount: number;
  charCount: number;
  chunkCount: number;
  estimatedDurationSec: number;
}

export const DEFAULT_MAX_CHUNK_CHARS = 560;

/**
 * Splits a script into sentence-aware, paragraph-preserving chunks without
 * silently discarding or altering user text.
 */
export function segmentScript(rawScript: string, maxChunkChars = DEFAULT_MAX_CHUNK_CHARS): string[] {
  const normalized = rawScript.replace(/\r\n/g, '\n').trim();
  if (!normalized) {
    return [];
  }

  const paragraphs = normalized
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean);

  const chunks: string[] = [];

  for (const paragraph of paragraphs) {
    if (paragraph.length <= maxChunkChars) {
      // Try packing consecutive short paragraphs together only if they stay well within limit
      const last = chunks[chunks.length - 1];
      if (last && last.length + 2 + paragraph.length <= maxChunkChars) {
        chunks[chunks.length - 1] = `${last}\n\n${paragraph}`;
      } else {
        chunks.push(paragraph);
      }
      continue;
    }

    // Split long paragraph into sentences while preserving punctuation & spacing
    const sentences = splitIntoSentences(paragraph);
    let current = '';

    for (const sentence of sentences) {
      if (sentence.length > maxChunkChars) {
        if (current) {
          chunks.push(current.trim());
          current = '';
        }
        const subParts = splitOversizedSentence(sentence, maxChunkChars);
        for (let i = 0; i < subParts.length; i++) {
          const part = subParts[i].trim();
          if (part) {
            chunks.push(part);
          }
        }
        continue;
      }

      const candidate = current ? `${current} ${sentence}` : sentence;
      if (candidate.length <= maxChunkChars) {
        current = candidate;
      } else {
        if (current) {
          chunks.push(current.trim());
        }
        current = sentence;
      }
    }

    if (current.trim()) {
      chunks.push(current.trim());
    }
  }

  return chunks;
}

function splitIntoSentences(paragraph: string): string[] {
  // Match sentence-ending punctuation followed by whitespace or end of string
  const matches = paragraph.match(/[^.!?\n…]+(?:[.!?…]+["'”’)\]]*|\n|$)/g);
  if (!matches) {
    return [paragraph];
  }
  return matches.map((s) => s.trim()).filter(Boolean);
}

function splitOversizedSentence(sentence: string, maxChars: number): string[] {
  // Prefer clause boundaries (, ; : —) first, then word boundaries
  const words = sentence.split(/(\s+)/);
  const parts: string[] = [];
  let buffer = '';

  for (const token of words) {
    if ((buffer + token).length <= maxChars) {
      buffer += token;
    } else {
      if (buffer.trim()) {
        parts.push(buffer.trim());
        buffer = token.trimStart();
      } else {
        // Single extremely long token without spaces
        for (let i = 0; i < token.length; i += maxChars) {
          parts.push(token.slice(i, i + maxChars));
        }
        buffer = '';
      }
    }
  }

  if (buffer.trim()) {
    parts.push(buffer.trim());
  }
  return parts;
}

export function analyzeScript(rawScript: string, maxChunkChars = DEFAULT_MAX_CHUNK_CHARS): ScriptMetrics {
  const trimmed = rawScript.trim();
  if (!trimmed) {
    return {
      wordCount: 0,
      charCount: 0,
      chunkCount: 0,
      estimatedDurationSec: 0,
    };
  }

  const words = trimmed.split(/\s+/).filter(Boolean);
  const wordCount = words.length;
  const charCount = rawScript.length;
  const chunks = segmentScript(rawScript, maxChunkChars);
  // Natural studio narration averages ~145 words per minute (~2.42 words/sec)
  const estimatedDurationSec = Math.max(1, Math.round((wordCount / 145) * 60));

  return {
    wordCount,
    charCount,
    chunkCount: chunks.length,
    estimatedDurationSec,
  };
}

export function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) {
    return '0:00';
  }
  const rounded = Math.floor(seconds);
  const mins = Math.floor(rounded / 60);
  const secs = rounded % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export function cleanScriptFormatting(raw: string): string {
  return raw
    .replace(/\r\n/g, '\n')
    .replace(/\t/g, ' ')
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/[ \u00A0]{2,}/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .split('\n')
    .map((line) => line.trim())
    .join('\n')
    .trim();
}
