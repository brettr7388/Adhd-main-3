import { Routes, Route } from 'react-router-dom'
import './App.css'
import QuizPage from './pages/QuizPage'
import NotFound from './pages/NotFound'
import LoginPage from './pages/LoginPage'
import HomePage from './pages/HomePage'
import { Toaster } from '@fluentui/react-components'

function App() {
  return (
    <>
      <Toaster position="top-end" />
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/" element={<HomePage />} />
        <Route path="/error" element={<NotFound />} />
        <Route path="/:quizId" element={<QuizPage />} />
      </Routes>
    </>
  )
}

export default App
