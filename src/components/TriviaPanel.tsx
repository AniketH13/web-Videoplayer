import type { AnsweredRecord, TriviaQuestion } from '../types/trivia';
import { formatTimestamp } from '../utils/urlParsers';
import {
  CheckCircleIcon,
  ClockIcon,
  LockIcon,
  PlayIcon,
  RotateCcwIcon,
  TrophyIcon,
  XCircleIcon,
} from './Icons';

interface TriviaPanelProps {
  activeQuestion: TriviaQuestion | null;
  questions: TriviaQuestion[];
  answeredMap: Record<string, AnsweredRecord>;
  currentTime: number;
  score: number;
  drivePreviewOnly?: boolean;
  isAudienceMode?: boolean;
  lockTimeline?: boolean;
  onSelectAnswer: (question: TriviaQuestion, optionIndex: number) => void;
  onContinuePlayback: () => void;
  onTriggerQuestionManually: (question: TriviaQuestion) => void;
  onResetQuiz: () => void;
}

export function TriviaPanel({
  activeQuestion,
  questions,
  answeredMap,
  currentTime,
  score,
  drivePreviewOnly,
  isAudienceMode = false,
  lockTimeline = false,
  onSelectAnswer,
  onContinuePlayback,
  onTriggerQuestionManually,
  onResetQuiz,
}: TriviaPanelProps) {
  const sortedQuestions = [...questions].sort(
    (a, b) => a.timestamp - b.timestamp
  );
  const answeredCount = Object.keys(answeredMap).length;
  const totalQuestions = sortedQuestions.length;
  const allAnswered = totalQuestions > 0 && answeredCount >= totalQuestions;

  const nextUpcoming = sortedQuestions.find((q) => !answeredMap[q.id]);
  const enforceQuestionLock =
    Boolean(isAudienceMode && lockTimeline) && !drivePreviewOnly;

  if (activeQuestion) {
    const existingAnswer = answeredMap[activeQuestion.id];
    const questionNumber =
      sortedQuestions.findIndex((q) => q.id === activeQuestion.id) + 1;

    return (
      <section
        className="card trivia-under-player active-question-card"
        aria-live="polite"
        aria-label="Active Trivia Question"
      >
        <div className="trivia-card-header">
          <span className="badge-live">
            <ClockIcon className="icon-xs" />
            Paused at {formatTimestamp(activeQuestion.timestamp)}
          </span>
          <span className="question-counter">
            Question {questionNumber > 0 ? questionNumber : 1} of{' '}
            {totalQuestions}
          </span>
        </div>

        <h2 className="trivia-question-text">{activeQuestion.question}</h2>

        <div className="options-grid">
          {activeQuestion.options.map((opt, idx) => {
            const isSelected = existingAnswer?.selectedIndex === idx;
            const isCorrectOption = idx === activeQuestion.correctIndex;

            let stateClass = '';
            if (existingAnswer) {
              if (isCorrectOption) {
                stateClass = 'option-correct';
              } else if (isSelected && !isCorrectOption) {
                stateClass = 'option-wrong';
              } else {
                stateClass = 'option-dimmed';
              }
            }

            const optionLetter = String.fromCharCode(65 + idx);

            return (
              <button
                key={idx}
                type="button"
                disabled={Boolean(existingAnswer)}
                className={`option-btn ${stateClass}`}
                onClick={() => onSelectAnswer(activeQuestion, idx)}
              >
                <span className="option-letter">{optionLetter}</span>
                <span className="option-label">{opt}</span>
                {existingAnswer && isCorrectOption && (
                  <CheckCircleIcon className="icon-md status-icon-correct" />
                )}
                {existingAnswer && isSelected && !isCorrectOption && (
                  <XCircleIcon className="icon-md status-icon-wrong" />
                )}
              </button>
            );
          })}
        </div>

        {existingAnswer && (
          <div
            className={`feedback-box ${
              existingAnswer.isCorrect ? 'feedback-correct' : 'feedback-wrong'
            }`}
          >
            <div className="feedback-headline">
              {existingAnswer.isCorrect ? (
                <>
                  <CheckCircleIcon className="icon-sm" />
                  <span>Correct! Nice job.</span>
                </>
              ) : (
                <>
                  <XCircleIcon className="icon-sm" />
                  <span>
                    Not quite — correct answer:{' '}
                    <strong>
                      {activeQuestion.options[activeQuestion.correctIndex]}
                    </strong>
                  </span>
                </>
              )}
            </div>

            {activeQuestion.explanation && (
              <p className="feedback-explanation">
                {activeQuestion.explanation}
              </p>
            )}

            <button
              type="button"
              className="btn-primary continue-btn"
              onClick={onContinuePlayback}
            >
              <PlayIcon className="icon-sm" />
              <span>{drivePreviewOnly ? 'Done' : 'Continue Video'}</span>
            </button>
          </div>
        )}
      </section>
    );
  }

  return (
    <section
      className="card trivia-under-player idle-trivia-card"
      aria-label="Trivia Status Under Player"
    >
      {totalQuestions === 0 ? (
        <div className="idle-row">
          <div>
            <p className="idle-title">
              {isAudienceMode
                ? 'Enjoy the campaign video'
                : 'No trivia questions added yet'}
            </p>
            <p className="hint-text">
              {isAudienceMode ? (
                'No trivia prompts are scheduled for this video.'
              ) : (
                <>
                  Open the <strong>Questions</strong> tab below to add trivia at
                  any timestamp.
                </>
              )}
            </p>
          </div>
        </div>
      ) : allAnswered ? (
        <div className="summary-banner">
          <div className="summary-main">
            <TrophyIcon className="icon-lg accent-amber" />
            <div>
              <h2 className="summary-title">
                Quiz Complete — {score} / {totalQuestions} Correct (
                {Math.round((score / totalQuestions) * 100)}%)
              </h2>
              <p className="hint-text">
                Tap any question chip below to review, or reset to play again.
              </p>
            </div>
          </div>
          <button
            type="button"
            className="btn-secondary btn-sm"
            onClick={onResetQuiz}
          >
            <RotateCcwIcon className="icon-xs" />
            <span>Play Again</span>
          </button>
        </div>
      ) : (
        <div className="idle-row">
          <div className="idle-status-info">
            {drivePreviewOnly ? (
              <>
                <p className="idle-title">Google Drive Preview Mode</p>
                <p className="hint-text">
                  Tap the next question when the video reaches{' '}
                  <strong>
                    {nextUpcoming
                      ? formatTimestamp(nextUpcoming.timestamp)
                      : 'the prompt'}
                  </strong>
                  :
                </p>
              </>
            ) : (
              <>
                <p className="idle-title">
                  Trivia Ready Under Video &bull; Now at{' '}
                  <span className="mono-time">
                    {formatTimestamp(currentTime)}
                  </span>
                </p>
                {nextUpcoming && (
                  <p className="hint-text">
                    Next question unlocks automatically at{' '}
                    <strong>{formatTimestamp(nextUpcoming.timestamp)}</strong> (
                    {answeredCount}/{totalQuestions} answered)
                  </p>
                )}
              </>
            )}
          </div>

          {nextUpcoming && !enforceQuestionLock && (
            <button
              type="button"
              className="btn-secondary btn-sm"
              onClick={() => onTriggerQuestionManually(nextUpcoming)}
            >
              <span>
                {drivePreviewOnly
                  ? `Open Q (${formatTimestamp(nextUpcoming.timestamp)})`
                  : `Jump to ${formatTimestamp(nextUpcoming.timestamp)}`}
              </span>
            </button>
          )}
        </div>
      )}

      {sortedQuestions.length > 0 && (
        <div className="timeline-pills" aria-label="Question markers">
          {sortedQuestions.map((q, idx) => {
            const ans = answeredMap[q.id];
            const isLockedChip = enforceQuestionLock && !ans;
            let chipClass = 'q-chip';
            if (ans?.isCorrect) chipClass += ' q-chip-correct';
            else if (ans && !ans.isCorrect) chipClass += ' q-chip-wrong';
            else if (isLockedChip) chipClass += ' q-chip-locked';

            return (
              <button
                key={q.id}
                type="button"
                disabled={isLockedChip}
                className={chipClass}
                onClick={() => {
                  if (!isLockedChip) onTriggerQuestionManually(q);
                }}
                title={
                  isLockedChip
                    ? `Question ${idx + 1} unlocks when video reaches ${formatTimestamp(q.timestamp)}`
                    : `Question ${idx + 1} at ${formatTimestamp(q.timestamp)}`
                }
              >
                {isLockedChip && <LockIcon className="icon-xs" />}
                <span>Q{idx + 1}</span>
                <span className="mono-time">
                  {formatTimestamp(q.timestamp)}
                </span>
              </button>
            );
          })}
        </div>
      )}
    </section>
  );
}
