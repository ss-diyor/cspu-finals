/**
 * Smart Question Image URL utilities:
 * - Normalizes direct URLs, Markdown image syntax, Google Drive, Dropbox, and GitHub blob links
 *   into directly renderable <img> URLs.
 * - Detects & extracts image URLs accidentally or intentionally pasted inside question prompt text.
 */

const IMAGE_EXT_PATTERN = /\.(?:png|jpe?g|webp|gif|svg|avif|bmp|ico)(?:[?#][^\s)]*)?$/i;

function isSafeHttpOrDataUrl(raw: string): boolean {
  const s = raw.trim();
  if (!s) return false;
  if (s.startsWith('/') && !s.startsWith('//')) return true;
  if (/^data:image\/(?:png|jpe?g|webp|gif|svg\+xml|avif|bmp);base64,/i.test(s)) return true;
  try {
    const parsed = new URL(s);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function normalizeImageUrl(raw: string | null | undefined): string | null {
  if (!raw) return null;
  let cleaned = raw.trim();
  if (!cleaned) return null;

  // Unwrap Markdown image syntax: ![alt](url)
  const mdMatch = cleaned.match(/^!\[[^\]]*\]\(\s*([^)\s]+)(?:\s+"[^"]*")?\s*\)$/);
  if (mdMatch) {
    cleaned = mdMatch[1].trim();
  }

  // Strip enclosing angle brackets <https://...>
  if (cleaned.startsWith('<') && cleaned.endsWith('>')) {
    cleaned = cleaned.slice(1, -1).trim();
  }

  if (!isSafeHttpOrDataUrl(cleaned)) return null;

  // Google Drive: /file/d/<ID>/view -> direct Googleusercontent CDN image
  const gdriveFile = cleaned.match(
    /^https?:\/\/drive\.google\.com\/file\/d\/([a-zA-Z0-9_-]+)/i
  );
  if (gdriveFile) {
    return `https://lh3.googleusercontent.com/d/${gdriveFile[1]}`;
  }

  // Google Drive: /open?id=<ID> or /uc?id=<ID> or /thumbnail?id=<ID>
  const gdriveQuery = cleaned.match(
    /^https?:\/\/drive\.google\.com\/(?:open|uc|thumbnail)\?[^#]*\bid=([a-zA-Z0-9_-]+)/i
  );
  if (gdriveQuery) {
    return `https://lh3.googleusercontent.com/d/${gdriveQuery[1]}`;
  }

  // Dropbox share links -> raw=1 direct image
  if (/^https?:\/\/(?:www\.)?dropbox\.com\//i.test(cleaned)) {
    try {
      const u = new URL(cleaned);
      u.searchParams.delete('dl');
      u.searchParams.set('raw', '1');
      return u.toString();
    } catch {
      return cleaned;
    }
  }

  // GitHub blob page -> raw.githubusercontent.com
  const ghBlob = cleaned.match(
    /^https?:\/\/github\.com\/([^/]+)\/([^/]+)\/blob\/(.+)$/i
  );
  if (ghBlob) {
    return `https://raw.githubusercontent.com/${ghBlob[1]}/${ghBlob[2]}/${ghBlob[3]}`;
  }

  return cleaned;
}

export function isLikelyImageUrl(raw: string | null | undefined): boolean {
  const norm = normalizeImageUrl(raw);
  if (!norm) return false;
  if (norm.startsWith('data:image/')) return true;
  if (IMAGE_EXT_PATTERN.test(norm)) return true;
  if (/^https?:\/\/lh3\.googleusercontent\.com\/d\//i.test(norm)) return true;
  if (/^https?:\/\/i\.imgur\.com\//i.test(norm)) return true;
  if (/^https?:\/\/images\.unsplash\.com\//i.test(norm)) return true;
  if (/\/storage\/v1\/object\/public\/quiz-assets\//i.test(norm)) return true;
  return false;
}

export interface ResolvedQuestionMedia {
  promptText: string;
  imageUrl: string | null;
  extractedFromPrompt: boolean;
}

/**
 * Resolves the final display prompt text and embeddable image URL for any question:
 * - If explicit `imageUrl` is provided, normalizes and returns it.
 * - If `imageUrl` is empty, inspects `prompt` for Markdown `![alt](url)` or embedded
 *   direct image URLs (including Google Drive / Dropbox / GitHub image links) and
 *   extracts the first image cleanly out of the visible text.
 */
export function resolveQuestionMedia(
  prompt: string | null | undefined,
  explicitImageUrl: string | null | undefined
): ResolvedQuestionMedia {
  const rawPrompt = prompt ?? '';
  const explicit = normalizeImageUrl(explicitImageUrl);
  if (explicit) {
    return {
      promptText: rawPrompt,
      imageUrl: explicit,
      extractedFromPrompt: false,
    };
  }

  // 1. Markdown image syntax anywhere inside prompt: ![alt](url)
  const mdRegex = /!\[[^\]]*\]\(\s*(https?:\/\/[^\s)]+)(?:\s+"[^"]*")?\s*\)/i;
  const mdMatch = rawPrompt.match(mdRegex);
  if (mdMatch) {
    const normalized = normalizeImageUrl(mdMatch[1]);
    if (normalized) {
      const cleaned = rawPrompt
        .replace(mdMatch[0], '')
        .replace(/\n{3,}/g, '\n\n')
        .trim();
      return {
        promptText: cleaned,
        imageUrl: normalized,
        extractedFromPrompt: true,
      };
    }
  }

  // 2. Standalone or inline image URL inside prompt text
  const urlRegex = /https?:\/\/[^\s<>()]+/gi;
  const matches = rawPrompt.match(urlRegex);
  if (matches) {
    for (const candidateRaw of matches) {
      const candidate = candidateRaw.replace(/[.,;:!?]+$/, '');
      if (isLikelyImageUrl(candidate)) {
        const normalized = normalizeImageUrl(candidate);
        if (normalized) {
          const cleaned = rawPrompt
            .replace(candidateRaw, '')
            .replace(/[ \t]{2,}/g, ' ')
            .replace(/\n{3,}/g, '\n\n')
            .trim();
          return {
            promptText: cleaned,
            imageUrl: normalized,
            extractedFromPrompt: true,
          };
        }
      }
    }
  }

  return {
    promptText: rawPrompt,
    imageUrl: null,
    extractedFromPrompt: false,
  };
}
