import LZString from 'lz-string';
import type {
  PublishedQuizPayload,
  TriviaQuestion,
  VideoQualityTier,
  VideoSource,
  VideoSourceType,
} from '../types/trivia';

const { compressToEncodedURIComponent, decompressFromEncodedURIComponent } =
  LZString;

export const AUDIENCE_QUERY_PARAM = 'q';

/**
 * Compact wire format so encoded Audience URLs stay short enough for fast QR scanning.
 */
interface CompactQuizWire {
  v: 1;
  t: string;
  l: 0 | 1;
  s: {
    y: VideoSourceType;
    i: string;
    n: string;
    u: string;
    d?: 1;
    h?: string;
    q?: Partial<Record<VideoQualityTier, string>>;
    m?: number;
  };
  k: Array<{
    i: string;
    s: number;
    p: string;
    o: string[];
    c: number;
    e?: string;
  }>;
}

export function isSourceShareableWithAudience(source: VideoSource): {
  shareable: boolean;
  reason?: string;
} {
  if (source.type === 'local' || source.url.startsWith('blob:')) {
    return {
      shareable: false,
      reason:
        'Local device files only exist on your browser. Upload the video in the "Admin Upload" tab (or use YouTube / Drive) to share with an audience.',
    };
  }
  return { shareable: true };
}

export function encodeQuizPayload(payload: PublishedQuizPayload): string {
  const wire: CompactQuizWire = {
    v: 1,
    t: payload.quizTitle.trim() || 'Tuborg Video Trivia',
    l: payload.lockTimeline ? 1 : 0,
    s: {
      y: payload.source.type,
      i: payload.source.id,
      n: payload.source.title,
      u: payload.source.url,
      ...(payload.source.drivePreviewOnly ? { d: 1 } : {}),
      ...(payload.source.hlsUrl ? { h: payload.source.hlsUrl } : {}),
      ...(payload.source.qualityUrls ? { q: payload.source.qualityUrls } : {}),
      ...(payload.source.maxHeight ? { m: payload.source.maxHeight } : {}),
    },
    k: payload.questions.map((q) => ({
      i: q.id,
      s: q.timestamp,
      p: q.question,
      o: q.options,
      c: q.correctIndex,
      ...(q.explanation ? { e: q.explanation } : {}),
    })),
  };

  return compressToEncodedURIComponent(JSON.stringify(wire));
}

export function buildAudienceShareUrl(
  payload: PublishedQuizPayload,
  baseHref?: string
): string {
  const encoded = encodeQuizPayload(payload);
  const url = new URL(baseHref ?? window.location.href);
  url.pathname = url.pathname.replace(/\/admin\/?$/i, '/') || '/';
  url.search = '';
  url.hash = '';
  url.searchParams.set(AUDIENCE_QUERY_PARAM, encoded);
  return url.toString();
}

const VALID_SOURCE_TYPES: ReadonlySet<string> = new Set([
  'demo',
  'local',
  'cloud',
  'youtube',
  'drive',
]);

export function decodeQuizPayload(
  encoded: string
): PublishedQuizPayload | null {
  const trimmed = encoded.trim();
  if (!trimmed) return null;

  try {
    const json = decompressFromEncodedURIComponent(trimmed);
    if (!json) return null;

    const parsed = JSON.parse(json) as Partial<CompactQuizWire>;
    if (parsed.v !== 1 || !parsed.s || !Array.isArray(parsed.k)) {
      return null;
    }

    if (
      !VALID_SOURCE_TYPES.has(parsed.s.y) ||
      typeof parsed.s.i !== 'string' ||
      typeof parsed.s.u !== 'string'
    ) {
      return null;
    }

    const source: VideoSource = {
      type: parsed.s.y,
      id: parsed.s.i,
      title: typeof parsed.s.n === 'string' ? parsed.s.n : 'Campaign Video',
      url: parsed.s.u,
      drivePreviewOnly: parsed.s.d === 1,
      hlsUrl: typeof parsed.s.h === 'string' ? parsed.s.h : undefined,
      qualityUrls: parsed.s.q,
      maxHeight: typeof parsed.s.m === 'number' ? parsed.s.m : undefined,
    };

    const questions: TriviaQuestion[] = parsed.k
      .filter(
        (item) =>
          typeof item?.p === 'string' &&
          Array.isArray(item?.o) &&
          item.o.length >= 2 &&
          typeof item?.s === 'number'
      )
      .map((item, idx) => ({
        id: typeof item.i === 'string' && item.i ? item.i : `aq-${idx}`,
        timestamp: Math.max(0, Math.floor(item.s)),
        question: item.p,
        options: item.o.map(String),
        correctIndex: Math.min(
          Math.max(0, Math.floor(Number(item.c) || 0)),
          item.o.length - 1
        ),
        explanation: typeof item.e === 'string' ? item.e : undefined,
      }));

    return {
      version: 1,
      quizTitle:
        typeof parsed.t === 'string' && parsed.t.trim()
          ? parsed.t.trim()
          : 'Tuborg Video Trivia',
      lockTimeline: parsed.l === 1,
      source,
      questions,
    };
  } catch {
    return null;
  }
}

export function decodeQuizFromLocation(
  search: string = window.location.search,
  hash: string = window.location.hash
): PublishedQuizPayload | null {
  const searchParams = new URLSearchParams(search);
  const fromQuery = searchParams.get(AUDIENCE_QUERY_PARAM);
  if (fromQuery) {
    return decodeQuizPayload(fromQuery);
  }

  if (hash.startsWith('#')) {
    const hashParams = new URLSearchParams(hash.slice(1));
    const fromHash = hashParams.get(AUDIENCE_QUERY_PARAM);
    if (fromHash) {
      return decodeQuizPayload(fromHash);
    }
  }

  return null;
}
