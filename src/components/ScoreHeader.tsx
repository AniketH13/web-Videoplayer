import { RotateCcwIcon, TrophyIcon } from './Icons';

interface ScoreHeaderProps {
  score: number;
  answeredCount: number;
  totalQuestions: number;
  streak: number;
  quizTitle?: string;
  onResetQuiz: () => void;
}

export function ScoreHeader({
  score,
  answeredCount,
  totalQuestions,
  streak,
  quizTitle,
  onResetQuiz,
}: ScoreHeaderProps) {
  return (
    <header className="top-bar">
      <div className="brand-block">
        <span className="tuborg-badge">TUBORG</span>
        <span className="brand-sub" title={quizTitle || 'NEPAL • TRIVIA'}>
          {quizTitle?.trim() ? quizTitle.trim() : 'NEPAL \u2022 TRIVIA'}
        </span>
      </div>

      <div className="score-Cluster">
        <div className="stat-pill" title="Correct Answers">
          <TrophyIcon className="icon-xs accent-amber" />
          <span>
            <strong>{score}</strong>/{totalQuestions}
          </span>
        </div>

        <div className="stat-pill stat-progress" title="Answered Progress">
          <span>
            {answeredCount}/{totalQuestions}
          </span>
        </div>

        {streak >= 2 && (
          <div className="stat-pill streak-pill" title="Current Streak">
            <span>{streak}x</span>
          </div>
        )}

        {answeredCount > 0 && (
          <button
            type="button"
            className="icon-btn"
            onClick={onResetQuiz}
            title="Reset Trivia Progress"
            aria-label="Reset Trivia Progress"
          >
            <RotateCcwIcon className="icon-sm" />
          </button>
        )}
      </div>
    </header>
  );
}
