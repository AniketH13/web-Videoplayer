import { useEffect, useMemo, useState } from 'react';
import type { TriviaQuestion, VideoSource } from '../types/trivia';
import {
  buildAudienceShareUrl,
  isSourceShareableWithAudience,
} from '../utils/shareQuiz';
import {
  CheckCircleIcon,
  EyeIcon,
  QrCodeIcon,
  ShareIcon,
  UploadCloudIcon,
} from './Icons';

interface PublishAudienceCardProps {
  quizTitle: string;
  lockTimeline: boolean;
  source: VideoSource;
  questions: TriviaQuestion[];
  onChangeQuizTitle: (nextTitle: string) => void;
  onChangeLockTimeline: (locked: boolean) => void;
  onPreviewAudience: () => void;
  onGoToUploadTab: () => void;
}

export function PublishAudienceCard({
  quizTitle,
  lockTimeline,
  source,
  questions,
  onChangeQuizTitle,
  onChangeLockTimeline,
  onPreviewAudience,
  onGoToUploadTab,
}: PublishAudienceCardProps) {
  const [copiedStatus, setCopiedStatus] = useState(false);
  const [qrState, setQrState] = useState<{
    forUrl: string;
    dataUrl: string | null;
    error: string | null;
  }>({ forUrl: '', dataUrl: null, error: null });

  const shareCheck = useMemo(
    () => isSourceShareableWithAudience(source),
    [source]
  );

  const shareUrl = useMemo(() => {
    if (!shareCheck.shareable) return '';
    return buildAudienceShareUrl({
      version: 1,
      quizTitle: quizTitle.trim() || 'Tuborg Nepal Trivia',
      lockTimeline,
      source,
      questions,
    });
  }, [lockTimeline, questions, quizTitle, shareCheck.shareable, source]);

  useEffect(() => {
    if (!shareUrl) return;

    let cancelled = false;
    void import('qrcode')
      .then((QRCode) =>
        QRCode.toDataURL(shareUrl, {
          width: 280,
          margin: 2,
          errorCorrectionLevel: 'M',
          color: {
            dark: '#041209',
            light: '#f4fbf7',
          },
        })
      )
      .then((url) => {
        if (!cancelled) {
          setQrState({ forUrl: shareUrl, dataUrl: url, error: null });
        }
      })
      .catch(() => {
        if (!cancelled) {
          setQrState({
            forUrl: shareUrl,
            dataUrl: null,
            error:
              'Audience URL is too long for a single QR code (try fewer/shorter questions), but the Share Link still works!',
          });
        }
      });

    return () => {
      cancelled = true;
    };
  }, [shareUrl]);

  const qrDataUrl =
    shareUrl && qrState.forUrl === shareUrl ? qrState.dataUrl : null;
  const qrError =
    shareUrl && qrState.forUrl === shareUrl ? qrState.error : null;

  const handleCopyLink = async () => {
    if (!shareUrl) return;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopiedStatus(true);
      window.setTimeout(() => setCopiedStatus(false), 2500);
    } catch {
      // Fallback selection prompt if clipboard permission blocked on HTTP LAN
      window.prompt('Copy your Audience Share Link:', shareUrl);
    }
  };

  const handleDownloadQr = () => {
    if (!qrDataUrl) return;
    const link = document.createElement('a');
    const safeSlug = (quizTitle.trim() || 'tuborg-trivia')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');
    link.href = qrDataUrl;
    link.download = `${safeSlug || 'audience-trivia'}-qr.png`;
    link.click();
  };

  return (
    <section
      className="card publish-card"
      aria-label="Publish and Share with Audience"
    >
      <div className="editor-header">
        <div>
          <h3 className="section-title">Publish to Audience</h3>
          <p className="hint-text">
            Share a locked player link or QR code — viewers get quality options
            &amp; trivia with zero editor menus.
          </p>
        </div>

        <button
          type="button"
          className="btn-secondary btn-sm"
          onClick={onPreviewAudience}
        >
          <EyeIcon className="icon-xs" />
          <span>Preview as Audience</span>
        </button>
      </div>

      <div className="publish-settings-box">
        <label className="field-label">
          <span>Campaign / Quiz Title (shown in Audience header)</span>
          <input
            type="text"
            value={quizTitle}
            onChange={(e) => onChangeQuizTitle(e.target.value)}
            placeholder="Tuborg Nepal — Open to More Trivia"
            className="text-input text-input-sm"
          />
        </label>

        <label className="checkbox-row">
          <input
            type="checkbox"
            checked={lockTimeline}
            onChange={(e) => onChangeLockTimeline(e.target.checked)}
          />
          <span>
            <strong>Lock upcoming questions</strong> until the video naturally
            reaches each timestamp
          </span>
        </label>
      </div>

      {!shareCheck.shareable ? (
        <div className="publish-warning-box" role="alert">
          <p>{shareCheck.reason}</p>
          <button
            type="button"
            className="btn-primary btn-sm"
            onClick={onGoToUploadTab}
          >
            <UploadCloudIcon className="icon-xs" />
            <span>Open Upload Tab</span>
          </button>
        </div>
      ) : (
        <div className="publish-share-zone">
          <div className="publish-summary-pills">
            <span className="time-pill">Video: {source.title}</span>
            <span className="time-pill">
              Questions: {questions.length}
            </span>
            {source.type === 'cloud' && (
              <span className="time-pill">360p–1080p Quality Picker Enabled</span>
            )}
          </div>

          <label className="field-label">
            <span>Audience Share Link</span>
            <div className="input-row">
              <input
                type="text"
                readOnly
                value={shareUrl}
                onFocus={(e) => e.currentTarget.select()}
                className="text-input text-input-sm mono-url-input"
                aria-label="Audience Share URL"
              />
              <button
                type="button"
                className="btn-primary btn-sm"
                onClick={() => void handleCopyLink()}
              >
                {copiedStatus ? (
                  <>
                    <CheckCircleIcon className="icon-xs" />
                    <span>Copied!</span>
                  </>
                ) : (
                  <>
                    <ShareIcon className="icon-xs" />
                    <span>Copy Link</span>
                  </>
                )}
              </button>
            </div>
          </label>

          <div className="qr-showcase-card">
            <div className="qr-image-frame">
              {qrDataUrl ? (
                <img
                  src={qrDataUrl}
                  alt={`QR Code for ${quizTitle || 'Audience Video Trivia'}`}
                  className="qr-code-img"
                />
              ) : (
                <div className="qr-placeholder">
                  <QrCodeIcon className="icon-lg" />
                </div>
              )}
            </div>

            <div className="qr-info-col">
              <h4 className="qr-title">
                <QrCodeIcon className="icon-sm accent-green" />
                <span>Audience Scan-to-Play QR</span>
              </h4>
              <p className="hint-text">
                Display on stage screens or print on table tents. Scanning opens
                the Audience player directly on Android &amp; iOS.
              </p>
              {qrError && <p className="form-error">{qrError}</p>}
              {qrDataUrl && (
                <button
                  type="button"
                  className="btn-secondary btn-sm"
                  onClick={handleDownloadQr}
                >
                  Download QR Code (PNG)
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
