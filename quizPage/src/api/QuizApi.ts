import type { Quiz } from "../types/quiz";

export async function fetchQuizById(
  apiFetch: (input: RequestInfo, init?: RequestInit) => Promise<Response>,
  id: string
): Promise<Quiz> {
  const baseUrl = import.meta.env.VITE_API_BASE_URL;
  if (!baseUrl) throw new Error("VITE_API_BASE_URL is not set");

  const url = `${baseUrl}/user/quiz/${encodeURIComponent(id)}`;

  const response = await apiFetch(url);

  if (!response.ok) {
    throw new Error(`Failed to fetch quiz ${id}: ${response.status}`);
  }

  return response.json() as Promise<Quiz>;
}

export async function fetchUserQuizzes(
  apiFetch: (input: RequestInfo, init?: RequestInit) => Promise<Response>
): Promise<Quiz[]> {
  const baseUrl = import.meta.env.VITE_API_BASE_URL;
  if (!baseUrl) throw new Error("VITE_API_BASE_URL is not set");

  const url = `${baseUrl}/user/quiz`;

  const response = await apiFetch(url);

  if (!response.ok) {
    throw new Error(`Failed to fetch user quizzes: ${response.status}`);
  }

  return response.json() as Promise<Quiz[]>;
}
