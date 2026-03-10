import "./css/QuizResultsCard.css";
import AnimatedWords from "./AnimatedWords";

type QuizResultsCardProps = {
  scorePercent: number;
  results: Array<{ label: string; correct: boolean }>;
  onRestart: () => void;
};

export default function QuizResultsCard({
  scorePercent,
  results,
  onRestart,
}: QuizResultsCardProps) {
  return (
    <section className="quiz-card quiz-results" aria-label="Quiz results">
      <h2 className="quiz-results__title">
        <AnimatedWords text={`Your score is ${scorePercent}%`} />
      </h2>

      <div className="quiz-results__grid">
        {results.map((result, index) => (
          <div key={`${result.label}-${index}`} className="quiz-results__item">
            <span className="quiz-results__label">{result.label}</span>
            <span
              className={`quiz-results__icon ${
                result.correct
                  ? "quiz-results__icon--good"
                  : "quiz-results__icon--bad"
              }`}
              aria-hidden="true"
            >
              {result.correct ? "✓" : "×"}
            </span>
          </div>
        ))}
      </div>

      <div className="quiz-results__footer">
        <button
          className="quiz-card__nav-button quiz-card__nav-button--primary"
          type="button"
          onClick={onRestart}
        >
          Restart Quiz
        </button>
      </div>
    </section>
  );
}
