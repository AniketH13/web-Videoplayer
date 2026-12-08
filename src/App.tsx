import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AdminLoginGate } from './components/AdminLoginGate';
import {
  clearAdminSession,
  isAdminSessionAuthenticated,
} from './utils/adminAuth';
import { EyeIcon, LockIcon, ShieldIcon } from './components/Icons';
import { PublishAudienceCard } from './components/PublishAudienceCard';
import { ScoreHeader } from './components/ScoreHeader';
import { SourceSelector } from './components/SourceSelector';
import { TriviaPanel } from './components/TriviaPanel';
import { TriviaTimelineEditor } from './components/TriviaTimelineEditor';
import { UnifiedVideoPlayer } from './components/UnifiedVideoPlayer';
import {
  DEFAULT_CUSTOM_QUESTIONS,
  DEMO_QUESTIONS,
  DEMO_VIDEO_SOURCE,
} from './data/sampleTrivia';
import type {
  AnsweredRecord,
  PlayerHandle,
  PublishedQuizPayload,
  TriviaQuestion,
  VideoSource,
} from './types/trivia';
import {
  decodeQuizFromLocation,
  isSourceShareableWithAudience,
} from './utils/shareQuiz';

const AGE_VERIFIED_KEY = 'tuborg_np_age_verified';
const QUIZ_META_STORAGE_KEY = 'quizstream_publish_meta';
const LAST_ADMIN_QUIZ_STORAGE_KEY = 'quizstream_last_published_local';

function getStorageKeyForVideo(source: VideoSource): string {
  return `quizstream_questions_${source.type}_${source.id}`;
}

function loadQuestionsForSource(source: VideoSource): TriviaQuestion[] {
  const saved = localStorage.getItem(getStorageKeyForVideo(source));
  if (saved) {
    try {
      const parsed = JSON.parse(saved);
      if (Array.isArray(parsed)) return parsed;
    } catch {
      // Fallback to defaults
    }
  }
  return source.type === 'demo' ? DEMO_QUESTIONS : DEFAULT_CUSTOM_QUESTIONS;
}

function loadSavedPublishMeta(): { quizTitle: string; lockTimeline: boolean } {
  try {
    const raw = localStorage.getItem(QUIZ_META_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        quizTitle:
          typeof parsed?.quizTitle === 'string'
            ? parsed.quizTitle
            : 'Tuborg Nepal \u2022 Trivia',
        lockTimeline:
          typeof parsed?.lockTimeline === 'boolean'
            ? parsed.lockTimeline
            : true,
      };
    }
  } catch {
    // Ignore storage parse errors
  }
  return { quizTitle: 'Tuborg Nepal \u2022 Trivia', lockTimeline: true };
}

function loadLastLocalPublishedQuiz(): PublishedQuizPayload | null {
  try {
    const raw = localStorage.getItem(LAST_ADMIN_QUIZ_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as PublishedQuizPayload;
    if (parsed?.version === 1 && parsed?.source && Array.isArray(parsed?.questions)) {
      return parsed;
    }
  } catch {
    // Ignore
  }
  return null;
}

function detectIsAdminRoute(): boolean {
  const path = window.location.pathname.replace(/\/+$/, '');
  const params = new URLSearchParams(window.location.search);
  return path.endsWith('/admin') || params.get('admin') === '1';
}

function triggerHaptic(pattern: number | number[]) {
  try {
    if ('vibrate' in navigator) {
      navigator.vibrate(pattern);
    }
  } catch {
    // Supported on Android browsers; safely ignored on iOS
  }
}

export function App() {
  const [ageVerified, setAgeVerified] = useState<boolean>(
    () => sessionStorage.getItem(AGE_VERIFIED_KEY) === 'yes'
  );
  const [ageDeclined, setAgeDeclined] = useState(false);

  // Route & auth state
  const [urlQuizPayload, setUrlQuizPayload] =
    useState<PublishedQuizPayload | null>(() => decodeQuizFromLocation());
  const [isAdminRoute, setIsAdminRoute] = useState<boolean>(() =>
    detectIsAdminRoute()
  );
  const [adminAuthed, setAdminAuthed] = useState<boolean>(() =>
    isAdminSessionAuthenticated()
  );
  const [adminPreviewingAudience, setAdminPreviewingAudience] = useState(false);

  // Admin Studio state
  const initialCampaign = useMemo(() => loadLastLocalPublishedQuiz(), []);
  const [adminSource, setAdminSource] = useState<VideoSource>(
    () => initialCampaign?.source ?? DEMO_VIDEO_SOURCE
  );
  const [adminQuestions, setAdminQuestions] = useState<TriviaQuestion[]>(() =>
    initialCampaign
      ? initialCampaign.questions
      : loadQuestionsForSource(DEMO_VIDEO_SOURCE)
  );
  const [quizTitle, setQuizTitle] = useState<string>(
    () => initialCampaign?.quizTitle ?? loadSavedPublishMeta().quizTitle
  );
  const [lockTimeline, setLockTimeline] = useState<boolean>(
    () => initialCampaign?.lockTimeline ?? loadSavedPublishMeta().lockTimeline
  );
  const [bottomTab, setBottomTab] = useState<
    'source' | 'questions' | 'publish'
  >('source');

  // Playback & trivia progress state
  const [answeredMap, setAnsweredMap] = useState<
    Record<string, AnsweredRecord>
  >({});
  const [activeQuestionId, setActiveQuestionId] = useState<string | null>(null);
  const [currentTime, setCurrentTime] = useState(0);
  const [streak, setStreak] = useState(0);

  const playerRef = useRef<PlayerHandle | null>(null);
  const triviaAnchorRef = useRef<HTMLDivElement | null>(null);
  const lastTriggeredRef = useRef<Set<string>>(new Set());

  // Sync browser back/forward navigation between / and /admin
  useEffect(() => {
    const handlePopState = () => {
      setUrlQuizPayload(decodeQuizFromLocation());
      setIsAdminRoute(detectIsAdminRoute());
      setAdminPreviewingAudience(false);
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  const isSharedAudienceLink = Boolean(urlQuizPayload) && !isAdminRoute;
  const isInAdminStudio =
    isAdminRoute && adminAuthed && !adminPreviewingAudience;
  const isAudienceView = !isInAdminStudio;

  // Active video, questions & settings depend on whether viewer opened a ?q= link or local state
  const activeSource = isSharedAudienceLink
    ? urlQuizPayload!.source
    : adminSource;
  const activeQuestions = isSharedAudienceLink
    ? urlQuizPayload!.questions
    : adminQuestions;
  const activeQuizTitle = isSharedAudienceLink
    ? urlQuizPayload!.quizTitle
    : quizTitle;
  const activeLockTimeline = isSharedAudienceLink
    ? urlQuizPayload!.lockTimeline
    : lockTimeline;

  // Persist Admin questions & publish settings without polluting Audience-only views
  useEffect(() => {
    if (isSharedAudienceLink) return;
    localStorage.setItem(
      getStorageKeyForVideo(adminSource),
      JSON.stringify(adminQuestions)
    );
  }, [adminQuestions, adminSource, isSharedAudienceLink]);

  useEffect(() => {
    if (isSharedAudienceLink) return;
    localStorage.setItem(
      QUIZ_META_STORAGE_KEY,
      JSON.stringify({ quizTitle, lockTimeline })
    );
    if (isSourceShareableWithAudience(adminSource).shareable) {
      const snapshot: PublishedQuizPayload = {
        version: 1,
        quizTitle,
        lockTimeline,
        source: adminSource,
        questions: adminQuestions,
      };
      localStorage.setItem(
        LAST_ADMIN_QUIZ_STORAGE_KEY,
        JSON.stringify(snapshot)
      );
    }
  }, [
    adminQuestions,
    adminSource,
    isSharedAudienceLink,
    lockTimeline,
    quizTitle,
  ]);

  const resetProgressState = useCallback(() => {
    setAnsweredMap({});
    setActiveQuestionId(null);
    setCurrentTime(0);
    setStreak(0);
    lastTriggeredRef.current.clear();
  }, []);

  const navigateToRoute = (targetPath: string) => {
    window.history.pushState({}, '', targetPath);
    setUrlQuizPayload(decodeQuizFromLocation());
    setIsAdminRoute(detectIsAdminRoute());
    setAdminPreviewingAudience(false);
    resetProgressState();
  };

  const handleSelectSource = (nextSource: VideoSource) => {
    setAdminSource(nextSource);
    setAdminQuestions(loadQuestionsForSource(nextSource));
    resetProgressState();
  };

  const handleTimeUpdate = useCallback(
    (timeSec: number) => {
      setCurrentTime(timeSec);

      // Do not trigger another prompt while one is currently open
      if (activeQuestionId) return;

      const dueQuestion = activeQuestions.find((q) => {
        if (answeredMap[q.id] || lastTriggeredRef.current.has(q.id)) {
          return false;
        }
        return timeSec >= q.timestamp && timeSec - q.timestamp <= 1.5;
      });

      if (dueQuestion) {
        lastTriggeredRef.current.add(dueQuestion.id);
        playerRef.current?.pause();
        setActiveQuestionId(dueQuestion.id);
        triggerHaptic(35);
      }
    },
    [activeQuestionId, activeQuestions, answeredMap]
  );

  const handleSelectAnswer = (
    question: TriviaQuestion,
    optionIndex: number
  ) => {
    if (answeredMap[question.id]) return;

    const isCorrect = optionIndex === question.correctIndex;
    setAnsweredMap((prev) => ({
      ...prev,
      [question.id]: {
        questionId: question.id,
        selectedIndex: optionIndex,
        isCorrect,
      },
    }));

    if (isCorrect) {
      setStreak((s) => s + 1);
      triggerHaptic(25);
    } else {
      setStreak(0);
      triggerHaptic([40, 40, 40]);
    }
  };

  const handleContinuePlayback = () => {
    setActiveQuestionId(null);
    if (!activeSource.drivePreviewOnly) {
      playerRef.current?.play();
    }
  };

  const handleTriggerQuestionManually = (question: TriviaQuestion) => {
    if (!activeSource.drivePreviewOnly) {
      playerRef.current?.seekTo(question.timestamp);
      playerRef.current?.pause();
    }
    lastTriggeredRef.current.add(question.id);
    setActiveQuestionId(question.id);
    triviaAnchorRef.current?.scrollIntoView({
      behavior: 'smooth',
      block: 'nearest',
    });
  };

  const handleResetQuiz = () => {
    setAnsweredMap({});
    setActiveQuestionId(null);
    setStreak(0);
    lastTriggeredRef.current.clear();
    if (!activeSource.drivePreviewOnly) {
      playerRef.current?.seekTo(0);
    }
  };

  const handleAddQuestion = (newQ: Omit<TriviaQuestion, 'id'>) => {
    const created: TriviaQuestion = {
      ...newQ,
      id: `q-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    };
    setAdminQuestions((prev) => [...prev, created]);
  };

  const handleDeleteQuestion = (id: string) => {
    setAdminQuestions((prev) => prev.filter((q) => q.id !== id));
    if (activeQuestionId === id) {
      setActiveQuestionId(null);
    }
    setAnsweredMap((prev) => {
      const copy = { ...prev };
      delete copy[id];
      return copy;
    });
    lastTriggeredRef.current.delete(id);
  };

  const handleImportQuestions = (imported: TriviaQuestion[]) => {
    setAdminQuestions(imported);
    resetProgressState();
  };

  const handleAdminLogout = () => {
    clearAdminSession();
    setAdminAuthed(false);
    setAdminPreviewingAudience(false);
    navigateToRoute('/');
  };

  const activeQuestion =
    activeQuestions.find((q) => q.id === activeQuestionId) ?? null;

  const score = Object.values(answeredMap).filter((r) => r.isCorrect).length;
  const answeredCount = Object.keys(answeredMap).length;

  // Gate /admin behind username & password authentication (no 18+ age prompt on /admin)
  if (isAdminRoute && !adminAuthed) {
    return (
      <AdminLoginGate
        onAuthenticated={() => setAdminAuthed(true)}
        onExitToAudience={() => navigateToRoute('/')}
      />
    );
  }

  if (!isAdminRoute && !ageVerified) {
    return (
      <div className="age-gate-screen">
        <div className="card age-gate-card">
          <div className="age-gate-brand">
            <span className="tuborg-badge tuborg-badge-lg">TUBORG</span>
            <span className="brand-sub">NEPAL</span>
          </div>
          <h1 className="age-gate-title">Are you of legal drinking age?</h1>
          <p className="hint-text">
            You must be 18 years or older to enter this Tuborg Nepal experience.
          </p>
          {ageDeclined ? (
            <p className="form-error">
              Sorry, this experience is restricted to viewers aged 18 and above.
            </p>
          ) : (
            <div className="age-gate-actions">
              <button
                type="button"
                className="btn-primary"
                onClick={() => {
                  sessionStorage.setItem(AGE_VERIFIED_KEY, 'yes');
                  setAgeVerified(true);
                }}
              >
                Yes, I am 18+
              </button>
              <button
                type="button"
                className="btn-secondary"
                onClick={() => setAgeDeclined(true)}
              >
                No
              </button>
            </div>
          )}
          <p className="responsible-note">Enjoy Tuborg Responsibly.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="app-viewport">
      {isAdminRoute && adminAuthed && (
        <div className="admin-studio-bar">
          <div className="admin-bar-left">
            <ShieldIcon className="icon-xs accent-green" />
            <span>
              {adminPreviewingAudience
                ? 'Audience Preview Mode'
                : 'Admin Studio (/admin)'}
            </span>
          </div>

          <div className="admin-bar-actions">
            <button
              type="button"
              className="btn-secondary btn-xs"
              onClick={() => setAdminPreviewingAudience((p) => !p)}
            >
              <EyeIcon className="icon-xs" />
              <span>
                {adminPreviewingAudience
                  ? 'Return to Editor'
                  : 'Preview Audience'}
              </span>
            </button>

            <button
              type="button"
              className="btn-secondary btn-xs"
              onClick={handleAdminLogout}
            >
              Log Out
            </button>
          </div>
        </div>
      )}

      <ScoreHeader
        score={score}
        answeredCount={answeredCount}
        totalQuestions={activeQuestions.length}
        streak={streak}
        quizTitle={activeQuizTitle}
        onResetQuiz={handleResetQuiz}
      />

      <main className="main-column">
        {/* 1. Sticky 16:9 Mobile Video Player + Quality Bar on Top */}
        <div className="sticky-video-wrapper">
          <UnifiedVideoPlayer
            ref={playerRef}
            source={activeSource}
            onTimeUpdate={handleTimeUpdate}
            onSwitchDriveFallback={(previewUrl) => {
              if (isSharedAudienceLink) {
                setUrlQuizPayload((prev) =>
                  prev
                    ? {
                        ...prev,
                        source: {
                          ...prev.source,
                          url: previewUrl,
                          drivePreviewOnly: true,
                        },
                      }
                    : prev
                );
              } else {
                setAdminSource((prev) => ({
                  ...prev,
                  url: previewUrl,
                  drivePreviewOnly: true,
                }));
              }
            }}
          />
        </div>

        {/* 2. Interactive Trivia Section STRICTLY BELOW THE VIDEO PLAYER */}
        <div ref={triviaAnchorRef} className="under-player-trivia-slot">
          <div className="below-player-section-label">
            <span>TRIVIA ZONE (BELOW VIDEO)</span>
          </div>
          <TriviaPanel
            activeQuestion={activeQuestion}
            questions={activeQuestions}
            answeredMap={answeredMap}
            currentTime={currentTime}
            score={score}
            drivePreviewOnly={activeSource.drivePreviewOnly}
            isAudienceMode={isAudienceView}
            lockTimeline={activeLockTimeline}
            onSelectAnswer={handleSelectAnswer}
            onContinuePlayback={handleContinuePlayback}
            onTriggerQuestionManually={handleTriggerQuestionManually}
            onResetQuiz={handleResetQuiz}
          />
        </div>

        {/* 3. Admin Studio Controls (Hidden in Audience Mode) */}
        {isInAdminStudio && (
          <>
            <div
              className="utility-switcher utility-switcher-3"
              role="tablist"
              aria-label="Admin Workspace Panels"
            >
              <button
                type="button"
                role="tab"
                aria-selected={bottomTab === 'source'}
                className={`utility-tab-btn ${
                  bottomTab === 'source' ? 'active' : ''
                }`}
                onClick={() => setBottomTab('source')}
              >
                Video Source
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={bottomTab === 'questions'}
                className={`utility-tab-btn ${
                  bottomTab === 'questions' ? 'active' : ''
                }`}
                onClick={() => setBottomTab('questions')}
              >
                Questions ({adminQuestions.length})
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={bottomTab === 'publish'}
                className={`utility-tab-btn ${
                  bottomTab === 'publish' ? 'active' : ''
                }`}
                onClick={() => setBottomTab('publish')}
              >
                Publish &amp; QR
              </button>
            </div>

            {bottomTab === 'source' && (
              <SourceSelector
                currentSource={adminSource}
                onSelectSource={handleSelectSource}
              />
            )}

            {bottomTab === 'questions' && (
              <TriviaTimelineEditor
                questions={adminQuestions}
                answeredMap={answeredMap}
                getCurrentVideoTime={() =>
                  playerRef.current?.getCurrentTime() ?? currentTime
                }
                onAddQuestion={handleAddQuestion}
                onDeleteQuestion={handleDeleteQuestion}
                onImportQuestions={handleImportQuestions}
                onJumpToQuestion={handleTriggerQuestionManually}
              />
            )}

            {bottomTab === 'publish' && (
              <PublishAudienceCard
                quizTitle={quizTitle}
                lockTimeline={lockTimeline}
                source={adminSource}
                questions={adminQuestions}
                onChangeQuizTitle={setQuizTitle}
                onChangeLockTimeline={setLockTimeline}
                onPreviewAudience={() => setAdminPreviewingAudience(true)}
                onGoToUploadTab={() => setBottomTab('source')}
              />
            )}
          </>
        )}

        <footer className="campaign-footer">
          <span>TUBORG NEPAL &bull; OPEN TO MORE</span>
          <span className="footer-right-group">
            <span>Enjoy Responsibly &bull; For 18+ Only</span>
            {!isAdminRoute && !isSharedAudienceLink && (
              <button
                type="button"
                className="footer-admin-link"
                onClick={() => navigateToRoute('/admin')}
              >
                <LockIcon className="icon-xs" />
                <span>Admin</span>
              </button>
            )}
          </span>
        </footer>
      </main>
    </div>
  );
}

export default App;
