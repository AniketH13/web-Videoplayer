import { useEffect, useRef, useState } from 'react';
import { DEMO_VIDEO_SOURCE } from '../data/sampleTrivia';
import type { VideoSource, VideoSourceType } from '../types/trivia';
import {
  buildCloudinaryVideoSource,
  buildCustomHlsVideoSource,
  getAvailableQualityTiers,
  loadCloudinaryConfig,
  saveCloudinaryConfig,
  uploadVideoToCloudinary,
} from '../utils/cloudinary';
import {
  buildDrivePreviewUrl,
  buildDriveStreamUrl,
  extractGoogleDriveId,
  extractYouTubeId,
  formatBytes,
} from '../utils/urlParsers';
import {
  CheckCircleIcon,
  DriveIcon,
  ShieldIcon,
  SmartphoneIcon,
  SparklesIcon,
  UploadCloudIcon,
  YoutubeIcon,
} from './Icons';

interface SourceSelectorProps {
  currentSource: VideoSource;
  onSelectSource: (source: VideoSource) => void;
}

const DRIVE_KEY_STORAGE = 'quizstream_drive_api_key';
const SAMPLE_MULTI_QUALITY_HLS_URL =
  'https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8';

export function SourceSelector({
  currentSource,
  onSelectSource,
}: SourceSelectorProps) {
  const [activeTab, setActiveTab] = useState<VideoSourceType>(() =>
    currentSource.type === 'demo' ? 'cloud' : currentSource.type
  );
  const [ytInput, setYtInput] = useState('');
  const [driveInput, setDriveInput] = useState('');
  const [driveApiKey, setDriveApiKey] = useState(
    () => localStorage.getItem(DRIVE_KEY_STORAGE) ?? ''
  );

  // Cloudinary Admin Upload state
  const [cloudName, setCloudName] = useState(
    () => loadCloudinaryConfig().cloudName
  );
  const [uploadPreset, setUploadPreset] = useState(
    () => loadCloudinaryConfig().uploadPreset
  );
  const [showCloudSettings, setShowCloudSettings] = useState(
    () => {
      const cfg = loadCloudinaryConfig();
      return !cfg.cloudName || !cfg.uploadPreset;
    }
  );
  const [customCloudTitle, setCustomCloudTitle] = useState('');
  const [hlsUrlInput, setHlsUrlInput] = useState('');
  const [isUploading, setIsUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [uploadingFileName, setUploadingFileName] = useState<string | null>(
    null
  );

  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const blobUrlRef = useRef<string | null>(null);
  const uploadAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      if (blobUrlRef.current) {
        URL.revokeObjectURL(blobUrlRef.current);
      }
      uploadAbortRef.current?.abort();
    };
  }, []);

  const handleSaveCloudSettings = () => {
    const trimmedCloud = cloudName.trim();
    const trimmedPreset = uploadPreset.trim();
    saveCloudinaryConfig({
      cloudName: trimmedCloud,
      uploadPreset: trimmedPreset,
    });
    if (!trimmedCloud || !trimmedPreset) {
      setErrorMsg('Enter both Cloudinary Cloud Name and Unsigned Upload Preset.');
      return;
    }
    setErrorMsg(null);
    setShowCloudSettings(false);
  };

  const handleCloudFileUpload = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const trimmedCloud = cloudName.trim();
    const trimmedPreset = uploadPreset.trim();
    if (!trimmedCloud || !trimmedPreset) {
      setShowCloudSettings(true);
      setErrorMsg(
        'Configure your Cloudinary Cloud Name and Unsigned Upload Preset first.'
      );
      return;
    }

    saveCloudinaryConfig({
      cloudName: trimmedCloud,
      uploadPreset: trimmedPreset,
    });

    uploadAbortRef.current?.abort();
    const controller = new AbortController();
    uploadAbortRef.current = controller;

    setErrorMsg(null);
    setIsUploading(true);
    setUploadProgress(0);
    setUploadingFileName(
      `${file.name}${file.size ? ` (${formatBytes(file.size)})` : ''}`
    );

    try {
      const uploadResult = await uploadVideoToCloudinary({
        file,
        cloudName: trimmedCloud,
        uploadPreset: trimmedPreset,
        onProgress: (pct) => setUploadProgress(pct),
        signal: controller.signal,
      });

      const cleanDefaultTitle = file.name.replace(/\.[^/.]+$/, '');
      const cloudSource = buildCloudinaryVideoSource({
        cloudName: trimmedCloud,
        uploadResult,
        displayTitle: customCloudTitle.trim() || cleanDefaultTitle,
      });

      onSelectSource(cloudSource);
      setCustomCloudTitle('');
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Could not upload video.';
      if (message !== 'Upload cancelled.') {
        setErrorMsg(message);
      }
    } finally {
      setIsUploading(false);
      setUploadingFileName(null);
      uploadAbortRef.current = null;
    }
  };

  const handleCancelUpload = () => {
    uploadAbortRef.current?.abort();
    setIsUploading(false);
    setUploadingFileName(null);
    setUploadProgress(0);
  };

  const handleCustomHlsSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const built = buildCustomHlsVideoSource(hlsUrlInput, customCloudTitle);
    if (!built) {
      setErrorMsg('Enter a valid https:// HLS (.m3u8) stream link.');
      return;
    }
    setErrorMsg(null);
    onSelectSource(built);
  };

  const handleLoadSampleHls = () => {
    const sample = buildCustomHlsVideoSource(
      SAMPLE_MULTI_QUALITY_HLS_URL,
      'Sample 1080p Multi-Quality Stream'
    );
    if (sample) {
      setErrorMsg(null);
      onSelectSource({
        ...sample,
        maxHeight: 1080,
      });
    }
  };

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
      setErrorMsg(
        'Enter a valid YouTube link (watch?v=, youtu.be/, or shorts/).'
      );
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

  const isCloudConfigured = Boolean(cloudName.trim() && uploadPreset.trim());
  const activeCloudTiers =
    currentSource.type === 'cloud'
      ? getAvailableQualityTiers(currentSource.maxHeight)
      : [];

  return (
    <section className="card source-card" aria-label="Choose Video Source">
      <div className="source-tabs" role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'cloud'}
          className={`source-tab ${activeTab === 'cloud' ? 'active' : ''}`}
          onClick={() => {
            setActiveTab('cloud');
            setErrorMsg(null);
          }}
        >
          <UploadCloudIcon className="icon-sm" />
          <span>Upload</span>
        </button>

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
          <span>Phone</span>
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

      {activeTab === 'cloud' && (
        <div className="cloud-upload-box">
          <div className="cloud-config-bar">
            <div className="cloud-config-status">
              <span
                className={`status-dot ${
                  isCloudConfigured ? 'dot-ready' : 'dot-pending'
                }`}
              />
              <span>
                {isCloudConfigured ? (
                  <>
                    Cloudinary Ready: <strong>{cloudName.trim()}</strong>
                  </>
                ) : (
                  'Connect Cloudinary (Free) for 360p–1080p Audience Streaming'
                )}
              </span>
            </div>

            <button
              type="button"
              className="btn-secondary btn-xs"
              onClick={() => setShowCloudSettings((s) => !s)}
            >
              {showCloudSettings ? 'Hide Setup' : 'Settings'}
            </button>
          </div>

          {showCloudSettings && (
            <div className="cloud-settings-panel">
              <div className="cloud-fields-grid">
                <label className="field-label">
                  <span>Cloudinary Cloud Name</span>
                  <input
                    type="text"
                    value={cloudName}
                    onChange={(e) => setCloudName(e.target.value)}
                    placeholder="e.g. demo or dxyz1234"
                    className="text-input text-input-sm"
                  />
                </label>

                <label className="field-label">
                  <span>Unsigned Upload Preset</span>
                  <input
                    type="text"
                    value={uploadPreset}
                    onChange={(e) => setUploadPreset(e.target.value)}
                    placeholder="e.g. tuborg_unsigned"
                    className="text-input text-input-sm"
                  />
                </label>
              </div>

              <details className="cloud-setup-guide">
                <summary>How to create a free Unsigned Upload Preset (1 min)</summary>
                <ol>
                  <li>
                    Sign in at <strong>cloudinary.com</strong> and copy your{' '}
                    <strong>Cloud Name</strong> from the Dashboard.
                  </li>
                  <li>
                    Open <strong>Settings → Upload → Upload Presets</strong> and
                    click <strong>Add Upload Preset</strong>.
                  </li>
                  <li>
                    Change <strong>Signing Mode</strong> to{' '}
                    <strong>Unsigned</strong>, click <strong>Save</strong>, and
                    paste the preset name above.
                  </li>
                </ol>
              </details>

              <div className="form-actions">
                <button
                  type="button"
                  className="btn-primary btn-sm"
                  onClick={handleSaveCloudSettings}
                >
                  Save Cloudinary Settings
                </button>
              </div>
            </div>
          )}

          <label className="field-label">
            <span>Video Title for Audience (optional)</span>
            <input
              type="text"
              value={customCloudTitle}
              onChange={(e) => setCustomCloudTitle(e.target.value)}
              placeholder="Defaults to uploaded file name"
              className="text-input text-input-sm"
              disabled={isUploading}
            />
          </label>

          {isUploading ? (
            <div className="upload-progress-card" role="status" aria-live="polite">
              <div className="upload-progress-header">
                <span className="upload-file-name">
                  Uploading {uploadingFileName ?? 'video'}…
                </span>
                <strong className="mono-time">{uploadProgress}%</strong>
              </div>
              <div className="upload-progress-track">
                <div
                  className="upload-progress-fill"
                  style={{ width: `${uploadProgress}%` }}
                />
              </div>
              <div className="upload-progress-footer">
                <span className="hint-text">
                  Generating adaptive HLS &amp; 360p–1080p streams…
                </span>
                <button
                  type="button"
                  className="btn-secondary btn-xs"
                  onClick={handleCancelUpload}
                >
                  Cancel
                </button>
              </div>
            </div>
          ) : (
            <label
              className={`btn-primary file-pick-btn ${
                !isCloudConfigured ? 'btn-disabled-look' : ''
              }`}
            >
              <UploadCloudIcon className="icon-sm" />
              <span>Upload 1080p Video for Audience (Auto 360p–1080p)</span>
              <input
                type="file"
                accept="video/*"
                onChange={(e) => void handleCloudFileUpload(e)}
                className="sr-only-input"
              />
            </label>
          )}

          {currentSource.type === 'cloud' && (
            <div className="cloud-ready-banner">
              <CheckCircleIcon className="icon-sm" />
              <span>
                Audience qualities active:{' '}
                <strong>
                  Auto (HLS)
                  {activeCloudTiers.length > 0
                    ? ` • ${activeCloudTiers.map((t) => `${t}p`).join(' / ')}`
                    : ''}
                </strong>
              </span>
            </div>
          )}

          <details className="hls-direct-details">
            <summary>
              Already have an HLS (.m3u8) URL or want to test multi-quality now?
            </summary>
            <div className="hls-direct-body">
              <form onSubmit={handleCustomHlsSubmit} className="input-row">
                <input
                  type="text"
                  value={hlsUrlInput}
                  onChange={(e) => setHlsUrlInput(e.target.value)}
                  placeholder="https://example.com/stream/master.m3u8"
                  className="text-input text-input-sm"
                />
                <button type="submit" className="btn-secondary btn-sm">
                  Load HLS
                </button>
              </form>

              <button
                type="button"
                className="btn-secondary btn-sm"
                onClick={handleLoadSampleHls}
              >
                <SparklesIcon className="icon-xs" />
                <span>Load Sample 1080p Multi-Quality Stream (360p–1080p)</span>
              </button>
            </div>
          </details>
        </div>
      )}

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
              Plays straight from your device — <strong>0 bytes uploaded</strong>{' '}
              (for single-device offline playback).
            </span>
          </p>

          <p className="hint-text">
            <strong>Need Audience streaming + 360p–1080p options?</strong> Use
            the <strong>Upload</strong> tab instead.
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
            Streams directly from YouTube inline and auto-pauses for trivia
            underneath.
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
            <span>
              Optional Google Drive API Key (enables automatic timestamp pause)
            </span>
            <input
              type="text"
              value={driveApiKey}
              onChange={(e) => setDriveApiKey(e.target.value)}
              placeholder="Leave blank for keyless Google Drive Preview mode"
              className="text-input text-input-sm"
            />
          </label>

          <p className="hint-text">
            File must be shared as{' '}
            <strong>&ldquo;Anyone with the link&rdquo;</strong>.
          </p>
        </form>
      )}

      {activeTab === 'demo' && (
        <div className="local-picker-box">
          <p className="hint-text">
            Test the under-player trivia workflow immediately with a built-in
            CC0 clip (questions trigger at <strong>0:01</strong> and{' '}
            <strong>0:03</strong>).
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
        {currentSource.fileSize
          ? ` (${formatBytes(currentSource.fileSize)})`
          : ''}
      </div>
    </section>
  );
}
