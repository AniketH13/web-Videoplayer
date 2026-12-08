export type VideoSourceType = 'demo' | 'local' | 'youtube' | 'drive';

export interface VideoSource {
  type: VideoSourceType;
  id: string;
  title: string;
  url: string;
  /** Used for Google Drive when no API key is provided (iframe preview mode) */
  drivePreviewOnly?: boolean;
  /** File size in bytes for local files */
  fileSize?: number;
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

export interface PlayerHandle {
  play: () => void;
  pause: () => void;
  seekTo: (seconds: number) => void;
  getCurrentTime: () => number;
}
