import base64
import re
from dotenv import load_dotenv
from pathlib import Path
import os
import io
from openai import AzureOpenAI
from pdf2image import convert_from_path

env_path = Path(__file__).resolve().parent / ".env"
load_dotenv(env_path)
client = AzureOpenAI(
    api_version="2024-12-01-preview",
    azure_endpoint=os.getenv("AZURE_ENDPOINT"),
    api_key=os.getenv("AZURE_KEY"),
)

templates = {
    "summary": "Summarize the following text: \n",
    "quiz": "Create a quiz based on the following content: \n",
    "study_guide": "Generate a study guide from the following material: \n",
    "image": "Describe the content in the following image",
    "explain": "Explain the following concept in simple terms: \n",
    "document": "Provide an overview of the following document: \n",
}

def encode_image(image_bytes):
    return base64.b64encode(image_bytes).decode('utf-8')


def extract_body_only(func):
    def wrapper(prompt_type, content, extra_info=None, file_path=None):
        if isinstance(content, str):
            match = re.search(r"<body[^>]*>(.*?)</body>", content, re.IGNORECASE | re.DOTALL)
            if match:
                content = match.group(1).strip()
        return func(prompt_type, content, extra_info, file_path)
    return wrapper


@extract_body_only

def get_response(prompt_type, content, extra_info=None, file_path=None):
    if prompt_type not in templates:
        raise ValueError("Invalid prompt type provided.")
    
    prompt_text = templates[prompt_type] + (extra_info if extra_info else "") + content
    user_content = [{"type": "text", "text": prompt_text}]
    
    if file_path:
        # TODO: Need to have a max pdf file length for token limit, use RAG as needed
        if file_path.lower().endswith(".pdf"):
            pages = convert_from_path(file_path, first_page=1, last_page=5)
            for page in pages:
                img_byte_arr = io.BytesIO()
                page.save(img_byte_arr, format='PNG')
                b64_img = encode_image(img_byte_arr.getvalue())
                user_content.append({"type": "image_url", "image_url": {"url": f"data:image/png;base64,{b64_img}"}})
        elif file_path.lower().endswith(".png"):
            with open(file_path, "rb") as f:
                b64_img = encode_image(f.read())
                user_content.append({"type": "image_url", "image_url": {"url": f"data:image/png;base64,{b64_img}"}})

    response = client.chat.completions.create(
        model="gpt-4o",
        messages=[
            {"role": "system", "content": "You are an educational assistant."},
            {"role": "user", "content": user_content}
        ],
        max_tokens=2000,
        temperature=1.0,
        top_p=1.0
    )
    
    return response.choices[0].message.content

if __name__ == "__main__":
    sample_text = """"""
    # print(get_response("image", sample_text, file_path="LLMService/sampleImages/sample1.png"))    
    print(get_response("document", sample_text, file_path="LLMService/sampleImages/2c2bc948-2edb-4982-8075-666edd114526_EGN4060C.pdf"))