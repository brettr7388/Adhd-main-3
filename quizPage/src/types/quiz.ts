export type QuizQuestion = {
  text: string;
  choices: string[];
  correctAnswerIndex: number;
};

export type Quiz = {
  id: string;
  userId?: string;
  title: string;
  questions: QuizQuestion[];
};
