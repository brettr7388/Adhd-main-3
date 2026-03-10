import "./css/QuizPage.css";
import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";

import LoadingSpinner from "../components/LoadingSpinner";
import FadeIn from "../components/FadeIn";
import AnimatedWords from "../components/AnimatedWords";
import QuizListCard from "../components/QuizListCard";

import { fetchUserQuizzes } from "../api/QuizApi";
import { useApi } from "../auth/useApi";
import type { Quiz } from "../types/quiz";

export default function HomePage() {
    const navigate = useNavigate();
    const apiFetch = useApi();

    const [loading, setLoading] = useState(true);
    const [quizzes, setQuizzes] = useState<Quiz[]>([]);

    useEffect(() => {
        const loadQuizzes = async () => {
            try {
                const data = await fetchUserQuizzes(apiFetch);
                setQuizzes(data);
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

        loadQuizzes();
    }, [apiFetch, navigate]);

    return (
        <div className="quiz-root">
            {loading ? (
                <div className="loading-wrapper">
                    <FadeIn>
                        <LoadingSpinner message="Fetching your practice quizzes..." />
                    </FadeIn>
                </div>
            ) : (
                <>
                    <h1 className="quiz-title">
                        <AnimatedWords text="Pick a quiz to start" />
                    </h1>
                    <QuizListCard
                        quizzes={quizzes}
                        onSelect={(id) => navigate(`/${id}`)}
                    />
                </>
            )}
        </div>
    );
}
