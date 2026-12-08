import { useCallback, useEffect, useRef, useState } from 'react';
import { ScoreHeader } from './components/ScoreHeader';
import { UnifiedVideoPlayer } from './components/UnifiedVideoPlayer';
import { TriviaPanel } from './components/TriviaPanel';
import { SourceSelector } from './components/SourceSelector';
import { TriviaTimelineEditor } from './components/TriviaTimelineEditor';
import {
  DEFAULT_CUSTOM_QUESTIONS,
  DEMO_QUESTIONS,
  DEMO_VIDEO_SOURCE,
} from './data/sampleTrivia';
import type {
  AnsweredRecord,
  PlayerHandle,
  TriviaQuestion,
  VideoSource,
} from './types/trivia';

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

function triggerHaptic(pattern: number | number[]) {
  try {
    if ('vibrate' in navigator) {
      navigator.vibrate(pattern);
    }
  } catch {
    // Supported on Android browsers; safely ignored on iOS
  }
}

const AGE_VERIFIED_KEY = 'tuborg_np_age_verified';

export function App() {
  const [ageVerified, setAgeVerified] = useState<boolean>(
    () => sessionStorage.getItem(AGE_VERIFIED_KEY) === 'yes'
  );
  const [ageDeclined, setAgeDeclined] = useState(false);
  const [source, setSource] = useState<VideoSource>(DEMO_VIDEO_SOURCE);
  const [questions, setQuestions] = useState<TriviaQuestion[]>(() =>
    loadQuestionsForSource(DEMO_VIDEO_SOURCE)
  );
  const [answeredMap, setAnsweredMap] = useState<Record<string, AnsweredRecord>>({});
  const [activeQuestionId, setActiveQuestionId] = useState<string | null>(null);
  const [currentTime, setCurrentTime] = useState(0);
  const [streak, setStreak] = useState(0);
  const [bottomTab, setBottomTab] = useState<'source' | 'questions'>('source');

  const playerRef = useRef<PlayerHandle | null>(null);
  const triviaAnchorRef = useRef<HTMLDivElement | null>(null);
  const lastTriggeredRef = useRef<Set<string>>(new Set());

  // Persist questions whenever modified
  useEffect(() => {
    localStorage.setItem(getStorageKeyForVideo(source), JSON.stringify(questions));
  }, [source, questions]);

  const handleSelectSource = (nextSource: VideoSource) => {
    setSource(nextSource);
    setQuestions(loadQuestionsForSource(nextSource));
    setAnsweredMap({});
    setActiveQuestionId(null);
    setCurrentTime(0);
    setStreak(0);
    lastTriggeredRef.current.clear();
  };

  const handleTimeUpdate = useCallback(
    (timeSec: number) => {
      setCurrentTime(timeSec);

      // Do not trigger another prompt while one is currently open
      if (activeQuestionId) return;

      const dueQuestion = questions.find((q) => {
        if (answeredMap[q.id] || lastTriggeredRef.current.has(q.id)) return false;
        return timeSec >= q.timestamp && timeSec - q.timestamp <= 1.5;
      });

      if (dueQuestion) {
        lastTriggeredRef.current.add(dueQuestion.id);
        playerRef.current?.pause();
        setActiveQuestionId(dueQuestion.id);
        triggerHaptic(35);
      }
    },
    [activeQuestionId, answeredMap, questions]
  );

  const handleSelectAnswer = (question: TriviaQuestion, optionIndex: number) => {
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
    if (!source.drivePreviewOnly) {
      playerRef.current?.play();
    }
  };

  const handleTriggerQuestionManually = (question: TriviaQuestion) => {
    if (!source.drivePreviewOnly) {
      playerRef.current?.seekTo(question.timestamp);
      playerRef.current?.pause();
    }
    lastTriggeredRef.current.add(question.id);
    setActiveQuestionId(question.id);
    triviaAnchorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  };

  const handleResetQuiz = () => {
    setAnsweredMap({});
    setActiveQuestionId(null);
    setStreak(0);
    lastTriggeredRef.current.clear();
    if (!source.drivePreviewOnly) {
      playerRef.current?.seekTo(0);
    }
  };

  const handleAddQuestion = (newQ: Omit<TriviaQuestion, 'id'>) => {
    const created: TriviaQuestion = {
      ...newQ,
      id: `q-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    };
    setQuestions((prev) => [...prev, created]);
  };

  const handleDeleteQuestion = (id: string) => {
    setQuestions((prev) => prev.filter((q) => q.id !== id));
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
    setQuestions(imported);
    setAnsweredMap({});
    setActiveQuestionId(null);
    setStreak(0);
    lastTriggeredRef.current.clear();
  };

  const activeQuestion =
    questions.find((q) => q.id === activeQuestionId) ?? null;

  const score = Object.values(answeredMap).filter((r) => r.isCorrect).length;
  const answeredCount = Object.keys(answeredMap).length;

  if (!ageVerified) {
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
      <ScoreHeader
        score={score}
        answeredCount={answeredCount}
        totalQuestions={questions.length}
        streak={streak}
        onResetQuiz={handleResetQuiz}
      />

      <main className="main-column">
        {/* 1. Sticky 16:9 Mobile Video Player on Top */}
        <div className="sticky-video-wrapper">
          <UnifiedVideoPlayer
            ref={playerRef}
            source={source}
            onTimeUpdate={handleTimeUpdate}
            onSwitchDriveFallback={(previewUrl) =>
              setSource((prev) => ({
                ...prev,
                url: previewUrl,
                drivePreviewOnly: true,
              }))
            }
          />
        </div>

        {/* 2. Interactive Trivia Section STRICTLY BELOW THE VIDEO PLAYER (never inside it) */}
        <div ref={triviaAnchorRef} className="under-player-trivia-slot">
          <div className="below-player-section-label">
            <span>TRIVIA ZONE (BELOW VIDEO)</span>
          </div>
          <TriviaPanel
            activeQuestion={activeQuestion}
            questions={questions}
            answeredMap={answeredMap}
            currentTime={currentTime}
            score={score}
            drivePreviewOnly={source.drivePreviewOnly}
            onSelectAnswer={handleSelectAnswer}
            onContinuePlayback={handleContinuePlayback}
            onTriggerQuestionManually={handleTriggerQuestionManually}
            onResetQuiz={handleResetQuiz}
          />
        </div>

        {/* 3. Lower Utility Switcher: Video Source & Question Timeline/Creator */}
        <div className="utility-switcher" role="tablist" aria-label="Workspace Panels">
          <button
            type="button"
            role="tab"
            aria-selected={bottomTab === 'source'}
            className={`utility-tab-btn ${bottomTab === 'source' ? 'active' : ''}`}
            onClick={() => setBottomTab('source')}
          >
            Video Source
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={bottomTab === 'questions'}
            className={`utility-tab-btn ${bottomTab === 'questions' ? 'active' : ''}`}
            onClick={() => setBottomTab('questions')}
          >
            Questions ({questions.length})
          </button>
        </div>

        {bottomTab === 'source' ? (
          <SourceSelector
            currentSource={source}
            onSelectSource={handleSelectSource}
          />
        ) : (
          <TriviaTimelineEditor
            questions={questions}
            answeredMap={answeredMap}
            getCurrentVideoTime={() => playerRef.current?.getCurrentTime() ?? currentTime}
            onAddQuestion={handleAddQuestion}
            onDeleteQuestion={handleDeleteQuestion}
            onImportQuestions={handleImportQuestions}
            onJumpToQuestion={handleTriggerQuestionManually}
          />
        )}

        <footer className="campaign-footer">
          <span>TUBORG NEPAL &bull; OPEN TO MORE</span>
          <span>Enjoy Responsibly &bull; For 18+ Only</span>
        </footer>
      </main>
    </div>
  );
}

export default App;
