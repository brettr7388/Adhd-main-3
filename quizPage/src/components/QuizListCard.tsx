import "./css/QuizQuestionCard.css";
import AnimatedWords from "./AnimatedWords";

type QuizListCardProps = {
  quizzes: Array<{ id: string; title: string }>;
  onSelect: (id: string) => void;
};

export default function QuizListCard({ quizzes, onSelect }: QuizListCardProps) {
  return (
    <section className="quiz-card" aria-label="Available quizzes">
      <h2 className="quiz-card__question">
        <AnimatedWords text="Choose a quiz" />
      </h2>

      <div className="quiz-card__options" role="list">
        {quizzes.map((quiz, index) => (
          <button
            key={quiz.id}
            className="quiz-card__option"
            type="button"
            role="listitem"
            onClick={() => onSelect(quiz.id)}
          >
            <span className="quiz-card__option-bullet">{index + 1}</span>
            <span className="quiz-card__option-text">
              <AnimatedWords text={quiz.title} />
            </span>
          </button>
        ))}
      </div>
    </section>
  );
}
