import { useEffect, useRef, useState } from 'react';
import { DEMO_VIDEO_SOURCE } from '../data/sampleTrivia';
import type { VideoSource, VideoSourceType } from '../types/trivia';
import {
  buildDrivePreviewUrl,
  buildDriveStreamUrl,
  extractGoogleDriveId,
  extractYouTubeId,
  formatBytes,
} from '../utils/urlParsers';
import {
  DriveIcon,
  ShieldIcon,
  SmartphoneIcon,
  SparklesIcon,
  YoutubeIcon,
} from './Icons';

interface SourceSelectorProps {
  currentSource: VideoSource;
  onSelectSource: (source: VideoSource) => void;
}

const DRIVE_KEY_STORAGE = 'quizstream_drive_api_key';

export function SourceSelector({
  currentSource,
  onSelectSource,
}: SourceSelectorProps) {
  const [activeTab, setActiveTab] = useState<VideoSourceType>(currentSource.type);
  const [ytInput, setYtInput] = useState('');
  const [driveInput, setDriveInput] = useState('');
  const [driveApiKey, setDriveApiKey] = useState(
    () => localStorage.getItem(DRIVE_KEY_STORAGE) ?? ''
  );
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const blobUrlRef = useRef<string | null>(null);

  useEffect(() => {
    return () => {
      if (blobUrlRef.current) {
        URL.revokeObjectURL(blobUrlRef.current);
      }
    };
  }, []);

  const handleLocalFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (blobUrlRef.current) {
      URL.revokeObjectURL(blobUrlRef.current);
    }

    const objectUrl = URL.createObjectURL(file);
    blobUrlRef.current = objectUrl;
    setErrorMsg(null);

    // Fingerprint by name + size so custom trivia questions reconnect to the same file
    const stableFileId = `${file.name.replace(/[^a-zA-Z0-9_-]/g, '_')}_${file.size}`;

    onSelectSource({
      type: 'local',
      id: stableFileId,
      title: file.name,
      url: objectUrl,
      fileSize: file.size,
    });
  };

  const handleYouTubeSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const videoId = extractYouTubeId(ytInput);
    if (!videoId) {
      setErrorMsg('Enter a valid YouTube link (watch?v=, youtu.be/, or shorts/).');
      return;
    }
    setErrorMsg(null);
    onSelectSource({
      type: 'youtube',
      id: videoId,
      title: `YouTube (${videoId})`,
      url: `https://www.youtube.com/watch?v=${videoId}`,
    });
  };

  const handleDriveSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const fileId = extractGoogleDriveId(driveInput);
    if (!fileId) {
      setErrorMsg('Paste a valid public Google Drive file share link.');
      return;
    }

    setErrorMsg(null);
    const trimmedKey = driveApiKey.trim();
    if (trimmedKey) {
      localStorage.setItem(DRIVE_KEY_STORAGE, trimmedKey);
      onSelectSource({
        type: 'drive',
        id: fileId,
        title: `Google Drive (${fileId.slice(0, 8)}…)`,
        url: buildDriveStreamUrl(fileId, trimmedKey),
        drivePreviewOnly: false,
      });
    } else {
      localStorage.removeItem(DRIVE_KEY_STORAGE);
      onSelectSource({
        type: 'drive',
        id: fileId,
        title: `Google Drive Preview (${fileId.slice(0, 8)}…)`,
        url: buildDrivePreviewUrl(fileId),
        drivePreviewOnly: true,
      });
    }
  };

  return (
    <section className="card source-card" aria-label="Choose Video Source">
      <div className="source-tabs" role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'local'}
          className={`source-tab ${activeTab === 'local' ? 'active' : ''}`}
          onClick={() => {
            setActiveTab('local');
            setErrorMsg(null);
          }}
        >
          <SmartphoneIcon className="icon-sm" />
          <span>Phone File</span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'youtube'}
          className={`source-tab ${activeTab === 'youtube' ? 'active' : ''}`}
          onClick={() => {
            setActiveTab('youtube');
            setErrorMsg(null);
          }}
        >
          <YoutubeIcon className="icon-sm" />
          <span>YouTube</span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'drive'}
          className={`source-tab ${activeTab === 'drive' ? 'active' : ''}`}
          onClick={() => {
            setActiveTab('drive');
            setErrorMsg(null);
          }}
        >
          <DriveIcon className="icon-sm" />
          <span>Drive</span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'demo'}
          className={`source-tab ${activeTab === 'demo' ? 'active' : ''}`}
          onClick={() => {
            setActiveTab('demo');
            setErrorMsg(null);
          }}
        >
          <SparklesIcon className="icon-sm" />
          <span>Demo</span>
        </button>
      </div>

      {activeTab === 'local' && (
        <div className="local-picker-box">
          {/* No capture attribute: avoids camera/mic permission prompts on Android & iOS */}
          <label className="btn-primary file-pick-btn">
            <SmartphoneIcon className="icon-sm" />
            <span>Choose Video from Gallery or Files</span>
            <input
              type="file"
              accept="video/*"
              onChange={handleLocalFileChange}
              className="sr-only-input"
            />
          </label>

          <p className="privacy-pill">
            <ShieldIcon className="icon-sm" />
            <span>
              Plays straight from your device — <strong>0 bytes uploaded</strong> to any server.
            </span>
          </p>

          <p className="hint-text">
            <strong>Android &amp; iOS tip:</strong> Pick from <em>Photos / Gallery</em> or{' '}
            <em>Files</em> (not Camera) for zero permission prompts.
          </p>
        </div>
      )}

      {activeTab === 'youtube' && (
        <form onSubmit={handleYouTubeSubmit} className="url-form">
          <div className="input-row">
            <input
              type="text"
              value={ytInput}
              onChange={(e) => setYtInput(e.target.value)}
              placeholder="Paste YouTube link (watch?v=, youtu.be/, shorts/)"
              className="text-input"
            />
            <button type="submit" className="btn-primary">
              Load
            </button>
          </div>
          <p className="hint-text">
            Streams directly from YouTube inline and auto-pauses for trivia underneath.
          </p>
        </form>
      )}

      {activeTab === 'drive' && (
        <form onSubmit={handleDriveSubmit} className="url-form">
          <div className="input-row">
            <input
              type="text"
              value={driveInput}
              onChange={(e) => setDriveInput(e.target.value)}
              placeholder="Paste public Google Drive video link"
              className="text-input"
            />
            <button type="submit" className="btn-primary">
              Load
            </button>
          </div>

          <label className="field-label">
            <span>Optional Google Drive API Key (enables automatic timestamp pause)</span>
            <input
              type="text"
              value={driveApiKey}
              onChange={(e) => setDriveApiKey(e.target.value)}
              placeholder="Leave blank for keyless Google Drive Preview mode"
              className="text-input text-input-sm"
            />
          </label>

          <p className="hint-text">
            File must be shared as <strong>&ldquo;Anyone with the link&rdquo;</strong>.
          </p>
        </form>
      )}

      {activeTab === 'demo' && (
        <div className="local-picker-box">
          <p className="hint-text">
            Test the under-player trivia workflow immediately with a built-in CC0 clip (questions trigger at{' '}
            <strong>0:01</strong> and <strong>0:03</strong>).
          </p>
          <button
            type="button"
            className="btn-primary"
            onClick={() => onSelectSource(DEMO_VIDEO_SOURCE)}
          >
            <SparklesIcon className="icon-sm" />
            <span>Load Demo Clip &amp; Sample Trivia</span>
          </button>
        </div>
      )}

      {errorMsg && <p className="form-error">{errorMsg}</p>}

      <div className="now-playing-chip">
        <strong>Active Video:</strong> {currentSource.title}
        {currentSource.fileSize ? ` (${formatBytes(currentSource.fileSize)})` : ''}
      </div>
    </section>
  );
}
