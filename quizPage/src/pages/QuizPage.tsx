import "./css/QuizPage.css";
import { useParams, useNavigate } from "react-router-dom";
import { memo, useEffect, useMemo, useState } from "react";
import Confetti from "react-confetti";

import LoadingSpinner from "../components/LoadingSpinner";
import AnimatedWords from "../components/AnimatedWords";
import FadeIn from "../components/FadeIn";
import QuizQuestionCard from "../components/QuizQuestionCard";
import QuizResultsCard from "../components/QuizResultsCard";

import { fetchQuizById } from "../api/QuizApi";
import { useApi } from "../auth/useApi";
import type { Quiz } from "../types/quiz";

export default function QuizPage() {

    const { quizId } = useParams();
    const navigate = useNavigate();
    const apiFetch = useApi();
    
    const [loading, setLoading] = useState(true);
    const [quiz, setQuiz] = useState<Quiz | null>(null);
    const [currentIndex, setCurrentIndex] = useState(0);
    const [answers, setAnswers] = useState<Array<number | null>>([]);
    const [submitted, setSubmitted] = useState(false);
    const [viewport, setViewport] = useState({
        width: window.innerWidth,
        height: window.innerHeight,
    });

    useEffect(() => {
        const handleResize = () =>
            setViewport({ width: window.innerWidth, height: window.innerHeight });
        window.addEventListener("resize", handleResize);
        return () => window.removeEventListener("resize", handleResize);
    }, []);

    const scorePercent = useMemo(() => {
        if (!quiz || quiz.questions.length === 0) return 0;
        const correctCount = quiz.questions.reduce(
            (count, question, index) =>
                count + (answers[index] === question.correctAnswerIndex ? 1 : 0),
            0
        );
        return Math.round((correctCount / quiz.questions.length) * 100);
    }, [answers, quiz]);

    useEffect(() => {
        const loadQuiz = async () => {
            try {
                if (!quizId) {
                    navigate("/error", { replace: true});
                    return;
                }

                const data = await fetchQuizById(apiFetch, quizId);
                setQuiz(data);
                setCurrentIndex(0);
                setAnswers(data.questions.map(() => null));
                setSubmitted(false);

                setLoading(false);

            } catch (err: any) {
                console.error(err);

                const msg = String(err?.message || "");
                if (
                msg.includes("AUTH_EXPIRED") ||
                msg.includes("UNAUTHORIZED") ||
                msg.includes("NO_AUTH")
                ) {
                navigate("/login", { replace: true });
                } else {
                navigate("/error", { replace: true });
                }
            }
        };

        loadQuiz();
    }, [quizId, navigate, apiFetch]);


    return (
        <div className="quiz-root">  
            {loading ? (
                <div className="loading-wrapper">
                    <FadeIn>
                        <LoadingSpinner message="Setting up your practice quiz..." />
                    </FadeIn>
                </div>
            ) : (
                <>
                    <h1 className="quiz-title">
                        {quiz && <QuizTitle text={quiz.title} />}
                    </h1>
                    {quiz && quiz.questions.length > 0 && (
                        <>
                            {submitted ? (
                                <>
                                    {scorePercent === 100 && (
                                        <Confetti
                                            width={viewport.width}
                                            height={viewport.height}
                                            numberOfPieces={240}
                                            recycle={false}
                                        />
                                    )}
                                    <QuizResultsCard
                                        scorePercent={scorePercent}
                                        results={quiz.questions.map((_, index) => ({
                                            label: `Question ${index + 1}`,
                                            correct:
                                                answers[index] ===
                                                quiz.questions[index].correctAnswerIndex,
                                        }))}
                                        onRestart={() => {
                                            setAnswers(quiz.questions.map(() => null));
                                            setCurrentIndex(0);
                                            setSubmitted(false);
                                        }}
                                    />
                                </>
                            ) : (
                                <QuizQuestionCard
                                    question={quiz.questions[currentIndex].text}
                                    options={quiz.questions[currentIndex].choices}
                                    canGoPrevious={currentIndex > 0}
                                    isLast={
                                        currentIndex === quiz.questions.length - 1
                                    }
                                    disableNext={
                                        currentIndex === quiz.questions.length - 1 &&
                                        !answers.every((answer) => answer !== null)
                                    }
                                    selectedIndex={answers[currentIndex] ?? null}
                                    onPrevious={() =>
                                        setCurrentIndex((prev) =>
                                            Math.max(0, prev - 1)
                                        )
                                    }
                                    onNext={() => {
                                        if (currentIndex === quiz.questions.length - 1) {
                                            setSubmitted(true);
                                            return;
                                        }
                                        setCurrentIndex((prev) =>
                                            Math.min(
                                                quiz.questions.length - 1,
                                                prev + 1
                                            )
                                        );
                                    }}
                                    onSelect={(index) =>
                                        setAnswers((prev) => {
                                            const next = [...prev];
                                            next[currentIndex] = index;
                                            return next;
                                        })
                                    }
                                />
                            )}
                        </>
                    )}
                </>
            )}
        </div>
    );
}

const QuizTitle = memo(function QuizTitle({ text }: { text: string }) {
    return <AnimatedWords text={text} />;
});
