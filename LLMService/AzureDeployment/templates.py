from pydantic import BaseModel 

class Summary(BaseModel):
    title: str
    key_points: list[str] 
    conclusion: str


# Utility class for Quiz generation to take advantage of
class Question(BaseModel):
    question: str
    options: list[str]
    correctIndex: int

class Quiz(BaseModel):
    id: str
    title: str
    questions: list[Question]

# Utility class for Study Guide generation to take advantage of
class Section(BaseModel):
    topic: str
    bullet_points: list[str]

class StudyGuide(BaseModel):
    res: list[Section]


# Utility class for the planning to take advantage of 
class Chunk(BaseModel):
    step_num: int
    step_topic: str
    action_items: list[str]
    estimated_minutes: int
    

class Plan(BaseModel):
    chunks: list[Chunk]
    project_title: str


# Utility class for the prioritization score to take advantage of
class ScoredAssignment(BaseModel):
    assignmentId: str
    score: int
    explanation: str

class PrioritizationScore(BaseModel):
    res: list[ScoredAssignment]
