import base64
import os
import io
import pymupdf as fitz
from openai import AzureOpenAI
from templates import Summary, Quiz, StudyGuide, Plan, PrioritizationScore

# --- SIMPLIFIED CLIENT ---
def get_client():
    return AzureOpenAI(
        api_key=os.getenv("AZURE_OPENAI_KEY"),
        azure_endpoint=os.getenv("AZURE_OPENAI_ENDPOINT"),
        api_version="2024-12-01-preview",
    )

def encode_image(image_bytes):
    return base64.b64encode(image_bytes).decode('utf-8')

def get_response(prompt_type, content, extra_info=None, file_ext=None):
    client = get_client()
    text_extracted = ""
    user_content = []
    
    # 1. AUDIO HANDLING (WHISPER)
    # If it's audio, transcribe it first, then treat the result as text content
    audio_exts = ['mp3', 'wav', 'm4a', 'ogg', 'flac', 'webm']
    if file_ext in audio_exts and isinstance(content, bytes):
        # We need a file-like object for Whisper
        audio_file = io.BytesIO(content)
        audio_file.name = f"audio.{file_ext}" # Whisper needs a filename with extension
        
        # Call Whisper Deployment
        # Ensure you have a deployment named 'whisper' in Azure
        transcription = client.audio.transcriptions.create(
            model="whisper", # This must match your Azure Deployment Name
            file=audio_file
        )
        text_extracted = transcription.text
        
        # If no specific prompt was selected for audio, default to summary
        if not prompt_type or prompt_type == "document":
            prompt_type = "summary"

    # 2. PDF HANDLING
    elif file_ext == "pdf" and isinstance(content, bytes):
        doc = fitz.open(stream=content, filetype="pdf")
        for page in doc:
            text_extracted += page.get_text()
            
    # 3. IMAGE HANDLING
    elif file_ext in ["jpg", "jpeg", "png"]:
        b64_img = encode_image(content)
        user_content.append({
            "type": "image_url", 
            "image_url": {"url": f"data:image/jpeg;base64,{b64_img}"}
        })
        text_extracted = "[Image Provided]"
        
    # 4. STANDARD TEXT HANDLING
    else:
        text_extracted = content if isinstance(content, str) else content.decode('utf-8', errors='ignore')

    # --- PROMPT ASSEMBLY & GPT CALL (The rest remains largely the same) ---
    
    SCHEMA_MAP = {
        "summary": Summary,
        "quiz": Quiz,
        "study_guide": StudyGuide,
        "plan": Plan,
        "prioritization_score": PrioritizationScore
    }

    TEMPLATES = {
        "summary": "Summarize the following content into concise, actionable bullet points: \n",
        "quiz": "Create a quiz with Multiple Choice and maybe some True/False questions based on the following content: \n",
        "study_guide": "Generate a structured study guide with key topics and details: \n",
        "image": "Describe the content in the following image",
        "explain": "Explain the following concept in simple terms: \n",
        "document": "Provide an overview of the following document: \n",
        "plan": "Provide a detailed plan. Break it down into chronological chunks.",
        "prioritization_score": "Give me a prioritization score 1-10."
    }

    instruction = TEMPLATES.get(prompt_type, "Summarize: ")
    clean_text = " ".join(text_extracted.split())
    full_prompt = f"{instruction}\nContext: {extra_info}\n\nContent:\n{clean_text}"
    user_content.insert(0, {"type": "text", "text": full_prompt})

    deployment_name = "gpt-4o-mini" 

    if prompt_type in SCHEMA_MAP:
        completion = client.beta.chat.completions.parse(
            model=deployment_name,
            messages=[
                {"role": "system", "content": "You are a helpful educational assistant."},
                {"role": "user", "content": user_content}
            ],
            response_format=SCHEMA_MAP[prompt_type],
        )
        return completion.choices[0].message.parsed.model_dump_json()
    else:
        completion = client.chat.completions.create(
            model=deployment_name,
            messages=[
                {"role": "system", "content": "You are a helpful educational assistant."},
                {"role": "user", "content": user_content}
            ],
            max_tokens=2000,
            temperature=0.7
        )
        return completion.choices[0].message.content