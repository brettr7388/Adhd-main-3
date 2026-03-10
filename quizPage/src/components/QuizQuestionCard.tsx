import "./css/QuizQuestionCard.css";
import AnimatedWords from "./AnimatedWords";

type QuizQuestionCardProps = {
  question: string;
  options: string[];
  canGoPrevious: boolean;
  isLast: boolean;
  disableNext: boolean;
  selectedIndex: number | null;
  onPrevious: () => void;
  onNext: () => void;
  onSelect: (index: number) => void;
};

export default function QuizQuestionCard({
  question,
  options,
  canGoPrevious,
  isLast,
  disableNext,
  selectedIndex,
  onPrevious,
  onNext,
  onSelect,
}: QuizQuestionCardProps) {
  const filteredOptions = options
    .map((option, index) => ({ option, index }))
    .filter(({ option }) => option.trim() !== "");

  return (
    <section className="quiz-card" aria-label="Quiz question">
      <h2 className="quiz-card__question">
        <AnimatedWords text={question} />
      </h2>

      <div className="quiz-card__options" role="list">
        {filteredOptions.slice(0, 4).map(({ option, index }, displayIndex) => (
          <button
            key={`${option}-${index}`}
            className={`quiz-card__option${
              selectedIndex === index ? " quiz-card__option--selected" : ""
            }`}
            type="button"
            role="listitem"
            aria-pressed={selectedIndex === index}
            onClick={() => onSelect(index)}
          >
            <span className="quiz-card__option-bullet">
              {String.fromCharCode(65 + displayIndex)}
            </span>
            <span className="quiz-card__option-text">
              <AnimatedWords text={option} />
            </span>
          </button>
        ))}
      </div>

      <div className="quiz-card__nav">
        <button
          className="quiz-card__nav-button"
          type="button"
          onClick={onPrevious}
          disabled={!canGoPrevious}
        >
          Previous
        </button>
        <button
          className="quiz-card__nav-button quiz-card__nav-button--primary"
          type="button"
          onClick={onNext}
          disabled={disableNext}
        >
          {isLast ? "Submit" : "Next"}
        </button>
      </div>
    </section>
  );
}
