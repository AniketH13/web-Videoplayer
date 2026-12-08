import { useState } from 'react';
import type { AnsweredRecord, TriviaQuestion } from '../types/trivia';
import { formatTimestamp, parseTimestampInput } from '../utils/urlParsers';
import { ClockIcon, PlusIcon, TrashIcon } from './Icons';

interface TriviaTimelineEditorProps {
  questions: TriviaQuestion[];
  answeredMap: Record<string, AnsweredRecord>;
  getCurrentVideoTime: () => number;
  onAddQuestion: (q: Omit<TriviaQuestion, 'id'>) => void;
  onDeleteQuestion: (id: string) => void;
  onImportQuestions: (questions: TriviaQuestion[]) => void;
  onJumpToQuestion: (q: TriviaQuestion) => void;
}

export function TriviaTimelineEditor({
  questions,
  answeredMap,
  getCurrentVideoTime,
  onAddQuestion,
  onDeleteQuestion,
  onImportQuestions,
  onJumpToQuestion,
}: TriviaTimelineEditorProps) {
  const [showForm, setShowForm] = useState(false);
  const [timeInput, setTimeInput] = useState('0:05');
  const [questionText, setQuestionText] = useState('');
  const [options, setOptions] = useState(['', '', '', '']);
  const [correctIndex, setCorrectIndex] = useState(0);
  const [explanation, setExplanation] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [jsonStatus, setJsonStatus] = useState<string | null>(null);

  const sorted = [...questions].sort((a, b) => a.timestamp - b.timestamp);

  const handleOpenAtCurrentTime = () => {
    const nowSec = Math.floor(getCurrentVideoTime());
    setTimeInput(formatTimestamp(nowSec));
    setShowForm(true);
    setFormError(null);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const parsedTime = parseTimestampInput(timeInput);
    if (parsedTime === null) {
      setFormError('Enter a valid timestamp like 0:15 or 1:30.');
      return;
    }

    const trimmedQuestion = questionText.trim();
    if (!trimmedQuestion) {
      setFormError('Enter a question prompt.');
      return;
    }

    const nonEmptyOptions = options.map((o) => o.trim());
    if (nonEmptyOptions.some((o) => !o)) {
      setFormError('Fill in all 4 answer choices.');
      return;
    }

    onAddQuestion({
      timestamp: parsedTime,
      question: trimmedQuestion,
      options: nonEmptyOptions,
      correctIndex,
      explanation: explanation.trim() || undefined,
    });

    setQuestionText('');
    setOptions(['', '', '', '']);
    setCorrectIndex(0);
    setExplanation('');
    setFormError(null);
    setShowForm(false);
  };

  const handleExportJson = async () => {
    const payload = JSON.stringify(sorted, null, 2);
    try {
      await navigator.clipboard.writeText(payload);
      setJsonStatus('Copied trivia JSON to clipboard!');
      window.setTimeout(() => setJsonStatus(null), 3000);
    } catch {
      const blob = new Blob([payload], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'trivia-questions.json';
      a.click();
      URL.revokeObjectURL(url);
      setJsonStatus('Downloaded trivia-questions.json');
      window.setTimeout(() => setJsonStatus(null), 3000);
    }
  };

  const handleImportFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result));
        if (!Array.isArray(parsed)) throw new Error('Expected array');
        const valid: TriviaQuestion[] = parsed
          .filter(
            (item) =>
              typeof item?.question === 'string' &&
              Array.isArray(item?.options) &&
              item.options.length >= 2 &&
              typeof item?.timestamp === 'number'
          )
          .map((item, index) => ({
            id: String(item.id || `imported-${Date.now()}-${index}`),
            timestamp: Math.max(0, Math.floor(Number(item.timestamp))),
            question: String(item.question),
            options: item.options.map(String),
            correctIndex: Math.min(
              Math.max(0, Number(item.correctIndex) || 0),
              item.options.length - 1
            ),
            explanation: item.explanation ? String(item.explanation) : undefined,
          }));

        if (valid.length === 0) {
          setJsonStatus('No valid trivia questions found in file.');
          return;
        }
        onImportQuestions(valid);
        setJsonStatus(`Imported ${valid.length} question(s)!`);
        window.setTimeout(() => setJsonStatus(null), 3000);
      } catch {
        setJsonStatus('Invalid JSON file format.');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  return (
    <section className="card editor-card" aria-label="Manage Trivia Questions">
      <div className="editor-header">
        <div>
          <h3 className="section-title">Video Trivia Timeline ({sorted.length})</h3>
          <p className="hint-text">Saved automatically on your device per video.</p>
        </div>

        <button
          type="button"
          className="btn-primary btn-sm"
          onClick={handleOpenAtCurrentTime}
        >
          <PlusIcon className="icon-xs" />
          <span>Add at Current Time</span>
        </button>
      </div>

      {showForm && (
        <form onSubmit={handleSubmit} className="add-question-form">
          <div className="form-row-split">
            <label className="field-label">
              <span>Timestamp (mm:ss)</span>
              <div className="time-capture-group">
                <input
                  type="text"
                  value={timeInput}
                  onChange={(e) => setTimeInput(e.target.value)}
                  className="text-input"
                  placeholder="0:15"
                  required
                />
                <button
                  type="button"
                  className="btn-secondary btn-sm"
                  onClick={() =>
                    setTimeInput(formatTimestamp(Math.floor(getCurrentVideoTime())))
                  }
                >
                  <ClockIcon className="icon-xs" />
                  <span>Use Now</span>
                </button>
              </div>
            </label>
          </div>

          <label className="field-label">
            <span>Question</span>
            <input
              type="text"
              value={questionText}
              onChange={(e) => setQuestionText(e.target.value)}
              className="text-input"
              placeholder="What happens in this scene?"
              required
            />
          </label>

          <div className="options-editor-grid">
            {options.map((opt, idx) => (
              <div key={idx} className="option-editor-row">
                <input
                  type="radio"
                  name="correctOption"
                  checked={correctIndex === idx}
                  onChange={() => setCorrectIndex(idx)}
                  aria-label={`Mark option ${idx + 1} as correct`}
                />
                <input
                  type="text"
                  value={opt}
                  onChange={(e) => {
                    const next = [...options];
                    next[idx] = e.target.value;
                    setOptions(next);
                  }}
                  className="text-input"
                  placeholder={`Option ${String.fromCharCode(65 + idx)}${
                    correctIndex === idx ? ' (Correct)' : ''
                  }`}
                  required
                />
              </div>
            ))}
          </div>

          <label className="field-label">
            <span>Explanation (optional)</span>
            <input
              type="text"
              value={explanation}
              onChange={(e) => setExplanation(e.target.value)}
              className="text-input"
              placeholder="Shown right after the viewer answers"
            />
          </label>

          {formError && <p className="form-error">{formError}</p>}

          <div className="form-actions">
            <button
              type="button"
              className="btn-secondary btn-sm"
              onClick={() => setShowForm(false)}
            >
              Cancel
            </button>
            <button type="submit" className="btn-primary btn-sm">
              Save Question
            </button>
          </div>
        </form>
      )}

      <div className="question-list">
        {sorted.map((q, idx) => {
          const ans = answeredMap[q.id];
          return (
            <div key={q.id} className="question-list-item">
              <button
                type="button"
                className="question-jump-area"
                onClick={() => onJumpToQuestion(q)}
              >
                <span className="time-pill mono-time">
                  {formatTimestamp(q.timestamp)}
                </span>
                <span className="question-list-title">
                  <strong>Q{idx + 1}:</strong> {q.question}
                </span>
                {ans && (
                  <span
                    className={`mini-status ${
                      ans.isCorrect ? 'mini-correct' : 'mini-wrong'
                    }`}
                  >
                    {ans.isCorrect ? '✓' : '✗'}
                  </span>
                )}
              </button>

              <button
                type="button"
                className="icon-btn danger-btn"
                onClick={() => onDeleteQuestion(q.id)}
                aria-label={`Delete question ${idx + 1}`}
                title="Delete question"
              >
                <TrashIcon className="icon-sm" />
              </button>
            </div>
          );
        })}
      </div>

      <div className="json-tools-bar">
        <button type="button" className="btn-secondary btn-sm" onClick={handleExportJson}>
          Copy / Export Trivia JSON
        </button>

        <label className="btn-secondary btn-sm import-label-btn">
          <span>Import JSON</span>
          <input
            type="file"
            accept="application/json,.json"
            onChange={handleImportFile}
            className="sr-only-input"
          />
        </label>

        {jsonStatus && <span className="json-status-msg">{jsonStatus}</span>}
      </div>
    </section>
  );
}
