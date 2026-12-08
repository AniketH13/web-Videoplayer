export type VideoSourceType = 'demo' | 'local' | 'cloud' | 'youtube' | 'drive';

export type VideoQualityTier = 360 | 480 | 720 | 1080;

export type VideoQualityOption = 'auto' | VideoQualityTier;

export const STANDARD_QUALITY_TIERS: readonly VideoQualityTier[] = [
  1080,
  720,
  480,
  360,
];

export interface VideoSource {
  type: VideoSourceType;
  id: string;
  title: string;
  url: string;
  /** Used for Google Drive when no API key is provided (iframe preview mode) */
  drivePreviewOnly?: boolean;
  /** File size in bytes for local or uploaded files */
  fileSize?: number;
  /** Adaptive HLS (.m3u8) manifest URL for 'cloud' streaming */
  hlsUrl?: string;
  /** Per-resolution progressive MP4 URLs (enables manual quality switching on all devices including iOS Safari) */
  qualityUrls?: Partial<Record<VideoQualityTier, string>>;
  /** Normalized source vertical resolution (e.g. 1080 for 1080p) used to cap quality options */
  maxHeight?: number;
}

export interface TriviaQuestion {
  id: string;
  /** Timestamp in seconds when the question triggers */
  timestamp: number;
  question: string;
  options: string[];
  /** 0-based index into options */
  correctIndex: number;
  explanation?: string;
}

export interface AnsweredRecord {
  questionId: string;
  selectedIndex: number;
  isCorrect: boolean;
}

export interface PublishedQuizPayload {
  version: 1;
  quizTitle: string;
  /** When true, audience viewers cannot manually jump ahead to unanswered questions */
  lockTimeline: boolean;
  source: VideoSource;
  questions: TriviaQuestion[];
}

export interface PlayerHandle {
  play: () => void;
  pause: () => void;
  seekTo: (seconds: number) => void;
  getCurrentTime: () => number;
}
