'use client';

import { useEffect, useState } from 'react';
import { adminRequest, useAdminData } from '../client';
import { Field } from './forms';
import { State } from '../Primitives';

type Question = {
  ref: string | null;
  prompt: string;
  points: number;
  options: { label: string; correct: boolean }[];
};
type View = {
  courseTitle: string;
  sessionTitle: string;
  quiz: null | {
    ref: string;
    title: string;
    published: boolean;
    required: boolean;
    attempts: number;
    activity: null | {
      instructions: string;
      passingPercent: number | null;
      attemptLimit: number | null;
      reviewAnswers: boolean;
      questions: (Question & { managed: boolean })[];
    };
  };
};

const blankQuestion = (): Question => ({
  ref: null,
  prompt: '',
  points: 1,
  options: [
    { label: '', correct: true },
    { label: '', correct: false },
  ],
});

export function QuizAssignmentBuilder({
  courseRef,
  sectionRef,
  itemRef,
  onSaved,
}: {
  courseRef: string;
  sectionRef: string;
  itemRef?: string;
  onSaved?: () => void;
}) {
  const [activeItemRef, setActiveItemRef] = useState(itemRef);
  const activePath = `quiz-builder/${courseRef}/${sectionRef}${activeItemRef ? `/${activeItemRef}` : ''}`;
  const view = useAdminData<View>(activePath);
  const [title, setTitle] = useState('');
  const [instructions, setInstructions] = useState('');
  const [passing, setPassing] = useState('');
  const [limit, setLimit] = useState('');
  const [reviewAnswers, setReviewAnswers] = useState(false);
  const [questions, setQuestions] = useState<Question[]>([blankQuestion()]);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [preview, setPreview] = useState(false);
  const [initialized, setInitialized] = useState(false);

  // Seed the editor from the authorized server projection when route data arrives.
  useEffect(() => {
    if (!view.data || initialized) return;
    const quiz = view.data.quiz;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (quiz && !activeItemRef) setActiveItemRef(quiz.ref);
    setTitle(quiz?.title || '');
    setInstructions(quiz?.activity?.instructions || '');
    setPassing(quiz?.activity?.passingPercent?.toString() || '');
    setLimit(quiz?.activity?.attemptLimit?.toString() || '');
    setReviewAnswers(quiz?.activity?.reviewAnswers || false);
    setQuestions(
      quiz?.activity?.questions.length
        ? quiz.activity.questions.map(({ ref, prompt, points, options }) => ({
            ref,
            prompt,
            points,
            options,
          }))
        : [blankQuestion()],
    );
    setInitialized(true);
  }, [view.data, initialized, activeItemRef]);

  async function save(action: 'SAVE_DRAFT' | 'PUBLISH') {
    if (
      !title.trim() ||
      !instructions.trim() ||
      questions.some(
        (question) =>
          !question.prompt.trim() ||
          question.options.some((option) => !option.label.trim()) ||
          question.options.filter((option) => option.correct).length !== 1,
      )
    ) {
      setNotice(
        'Add a title, instructions, and complete each question with exactly one correct answer.',
      );
      return;
    }
    setBusy(true);
    setNotice('');
    try {
      const result = await adminRequest<{ ref: string }>(activePath, {
        action,
        title,
        instructions,
        passingPercent: passing === '' ? null : Number(passing),
        attemptLimit: limit === '' ? null : Number(limit),
        reviewAnswers,
        questions,
      });
      if (result.ref) setActiveItemRef(result.ref);
      setNotice(
        action === 'PUBLISH'
          ? 'Quiz published to eligible enrolled students.'
          : 'Draft saved. Students cannot see draft quizzes.',
      );
      view.reload();
      onSaved?.();
      if (action === 'PUBLISH') setInitialized(false);
    } catch (error) {
      setNotice(
        error instanceof Error ? error.message : 'Unable to save quiz.',
      );
    } finally {
      setBusy(false);
    }
  }

  async function unpublish() {
    setBusy(true);
    setNotice('');
    try {
      await adminRequest(activePath, { action: 'UNPUBLISH' });
      setNotice('Quiz unpublished. Existing attempt records are preserved.');
      setInitialized(false);
      view.reload();
      onSaved?.();
    } catch (error) {
      setNotice(
        error instanceof Error ? error.message : 'Unable to unpublish quiz.',
      );
    } finally {
      setBusy(false);
    }
  }

  const quiz = view.data?.quiz;
  const locked = !!quiz?.published;
  return (
    <section
      className="academic-editor-panel quiz-assignment-builder"
      aria-labelledby="quiz-builder-title"
    >
      <header className="quiz-builder-heading">
        <div>
          <p className="academic-eyebrow">
            {view.data?.courseTitle} · {view.data?.sessionTitle}
          </p>
          <h3 id="quiz-builder-title">Session Quiz Assignment</h3>
        </div>
        {quiz && (
          <span
            className={`quiz-builder-status ${quiz.published ? 'is-published' : ''}`}
          >
            {quiz.published ? 'PUBLISHED' : 'DRAFT'}
          </span>
        )}
      </header>
      <State {...view} />
      {view.data && (
        <>
          {quiz?.attempts ? (
            <p className="admin-muted">
              {quiz.attempts} student attempt{quiz.attempts === 1 ? '' : 's'}{' '}
              recorded. Submitted attempts retain their original question and
              answer snapshots.
            </p>
          ) : null}
          {locked && (
            <p role="status">
              Unpublish this quiz before editing its questions. Existing student
              attempts remain preserved.
            </p>
          )}
          <fieldset className="quiz-builder-fields" disabled={locked || busy}>
            <Field label="Assignment title">
              <input
                value={title}
                maxLength={160}
                onChange={(event) => setTitle(event.target.value)}
              />
            </Field>
            <Field label="Instructions">
              <textarea
                value={instructions}
                maxLength={12000}
                rows={4}
                onChange={(event) => setInstructions(event.target.value)}
              />
            </Field>
            <div className="academic-form-grid">
              <Field label="Passing percentage (optional)">
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={passing}
                  onChange={(event) => setPassing(event.target.value)}
                />
              </Field>
              <Field label="Attempt limit (optional)">
                <input
                  type="number"
                  min={1}
                  max={100}
                  value={limit}
                  onChange={(event) => setLimit(event.target.value)}
                />
              </Field>
            </div>
            <label className="academic-check">
              <input
                type="checkbox"
                checked={reviewAnswers}
                onChange={(event) => setReviewAnswers(event.target.checked)}
              />{' '}
              Reveal correct answers after submission
            </label>
            <div className="quiz-question-list" aria-label="Quiz questions">
              {questions.map((question, index) => (
                <article
                  className="quiz-question-card"
                  key={`${question.ref || 'new'}-${index}`}
                >
                  <div className="quiz-question-card-heading">
                    <h4>Question {index + 1}</h4>
                    <div className="academic-actions">
                      <button
                        className="admin-button secondary"
                        type="button"
                        aria-label={`Move question ${index + 1} up`}
                        disabled={index === 0 || busy}
                        onClick={() =>
                          setQuestions((current) => {
                            const next = [...current];
                            [next[index - 1], next[index]] = [
                              next[index],
                              next[index - 1],
                            ];
                            return next;
                          })
                        }
                      >
                        ↑
                      </button>
                      <button
                        className="admin-button secondary"
                        type="button"
                        aria-label={`Move question ${index + 1} down`}
                        disabled={index === questions.length - 1 || busy}
                        onClick={() =>
                          setQuestions((current) => {
                            const next = [...current];
                            [next[index], next[index + 1]] = [
                              next[index + 1],
                              next[index],
                            ];
                            return next;
                          })
                        }
                      >
                        ↓
                      </button>
                      <button
                        className="admin-button secondary"
                        type="button"
                        onClick={() =>
                          setQuestions((current) => [
                            ...current.slice(0, index + 1),
                            {
                              ...current[index],
                              ref: null,
                              options: current[index].options.map((option) => ({
                                ...option,
                              })),
                            },
                            ...current.slice(index + 1),
                          ])
                        }
                      >
                        Duplicate
                      </button>
                      <button
                        className="admin-button secondary"
                        type="button"
                        disabled={questions.length <= 1}
                        onClick={() =>
                          setQuestions((current) =>
                            current.filter((_, position) => position !== index),
                          )
                        }
                      >
                        Delete
                      </button>
                    </div>
                  </div>
                  <Field label={`Question ${index + 1}`}>
                    <textarea
                      required
                      maxLength={12000}
                      value={question.prompt}
                      onChange={(event) =>
                        setQuestions((current) =>
                          current.map((entry, position) =>
                            position === index
                              ? { ...entry, prompt: event.target.value }
                              : entry,
                          ),
                        )
                      }
                    />
                  </Field>
                  <Field label="Marks">
                    <input
                      type="number"
                      min={1}
                      max={1000}
                      value={question.points}
                      onChange={(event) =>
                        setQuestions((current) =>
                          current.map((entry, position) =>
                            position === index
                              ? { ...entry, points: Number(event.target.value) }
                              : entry,
                          ),
                        )
                      }
                    />
                  </Field>
                  <fieldset className="quiz-options">
                    <legend>Answer options · select the correct answer</legend>
                    {question.options.map((option, optionIndex) => (
                      <div className="quiz-option-row" key={optionIndex}>
                        <input
                          type="radio"
                          aria-label={`Mark option ${optionIndex + 1} correct for question ${index + 1}`}
                          name={`correct-${index}`}
                          checked={option.correct}
                          onChange={() =>
                            setQuestions((current) =>
                              current.map((entry, position) =>
                                position === index
                                  ? {
                                      ...entry,
                                      options: entry.options.map(
                                        (answer, answerIndex) => ({
                                          ...answer,
                                          correct: answerIndex === optionIndex,
                                        }),
                                      ),
                                    }
                                  : entry,
                              ),
                            )
                          }
                        />
                        <input
                          required
                          maxLength={2000}
                          aria-label={`Option ${optionIndex + 1} text for question ${index + 1}`}
                          value={option.label}
                          onChange={(event) =>
                            setQuestions((current) =>
                              current.map((entry, position) =>
                                position === index
                                  ? {
                                      ...entry,
                                      options: entry.options.map(
                                        (answer, answerIndex) =>
                                          answerIndex === optionIndex
                                            ? {
                                                ...answer,
                                                label: event.target.value,
                                              }
                                            : answer,
                                      ),
                                    }
                                  : entry,
                              ),
                            )
                          }
                        />
                        <button
                          className="admin-button secondary"
                          type="button"
                          aria-label={`Remove option ${optionIndex + 1} from question ${index + 1}`}
                          disabled={question.options.length <= 2}
                          onClick={() =>
                            setQuestions((current) =>
                              current.map((entry, position) =>
                                position !== index
                                  ? entry
                                  : {
                                      ...entry,
                                      options: entry.options
                                        .filter(
                                          (_, answerIndex) =>
                                            answerIndex !== optionIndex,
                                        )
                                        .map((answer, answerIndex) => ({
                                          ...answer,
                                          correct: answerIndex === 0,
                                        })),
                                    },
                              ),
                            )
                          }
                        >
                          Remove
                        </button>
                      </div>
                    ))}
                    <button
                      className="admin-button secondary"
                      type="button"
                      disabled={question.options.length >= 10}
                      onClick={() =>
                        setQuestions((current) =>
                          current.map((entry, position) =>
                            position === index
                              ? {
                                  ...entry,
                                  options: [
                                    ...entry.options,
                                    { label: '', correct: false },
                                  ],
                                }
                              : entry,
                          ),
                        )
                      }
                    >
                      Add answer option
                    </button>
                  </fieldset>
                </article>
              ))}
            </div>
            <button
              className="admin-button secondary"
              type="button"
              disabled={questions.length >= 50}
              onClick={() =>
                setQuestions((current) => [...current, blankQuestion()])
              }
            >
              Add Question
            </button>
          </fieldset>
          {preview && (
            <section
              className="quiz-student-preview"
              aria-label="Student preview"
            >
              <h4>Student preview</h4>
              <p>{title || 'Quiz assignment'}</p>
              {questions.map((question, index) => (
                <div key={index}>
                  <strong>
                    {index + 1}. {question.prompt || 'Question prompt'}
                  </strong>
                  {question.options.map((option, n) => (
                    <label key={n}>
                      <input type="radio" name={`preview-${index}`} />{' '}
                      {option.label || `Option ${n + 1}`}
                    </label>
                  ))}
                </div>
              ))}
            </section>
          )}
          {notice && (
            <p role="status" className="admin-notice">
              {notice}
            </p>
          )}
          <footer className="academic-actions quiz-builder-actions">
            <button
              className="admin-button secondary"
              type="button"
              onClick={() => setPreview((value) => !value)}
            >
              {preview ? 'Close student preview' : 'Preview as Student'}
            </button>
            {locked ? (
              <button
                className="admin-danger-button"
                type="button"
                disabled={busy}
                onClick={unpublish}
              >
                {busy ? 'Unpublishing…' : 'Unpublish'}
              </button>
            ) : (
              <>
                <button
                  className="admin-button secondary"
                  type="button"
                  disabled={busy}
                  onClick={() => save('SAVE_DRAFT')}
                >
                  {busy ? 'Saving…' : 'Save Draft'}
                </button>
                <button
                  className="admin-button"
                  type="button"
                  disabled={busy}
                  onClick={() => save('PUBLISH')}
                >
                  {busy ? 'Publishing…' : 'Publish Quiz'}
                </button>
              </>
            )}
          </footer>
        </>
      )}
    </section>
  );
}
