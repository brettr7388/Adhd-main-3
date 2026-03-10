# Adhd
SD project

The project is an accumulation of microservices. To run the microesrvices locally you will need to set up a TLS certificate. Withouth the certificate gRPC will not communicate. 

## Enabling gRPC with TLS (HTTP/2) using mkcert
There is a script in `AuthMicroservices/Certs/` called `auto.sh`. cd into Certs and run `chmod +x ./auto.sh` and then run `./auto.sh`. You will be prompted to type in your machine's IP and then the password, `123Canvas-Test` twice. 


The steps of the script are below:

We use mkcert to generate locally trusted TLS certificates.

1. Install mkcert
    - Macos `brew install mkcert && brew install nss`
    - Windows (Powershell) `choco install mkcert`

2. Install the local Certificate Authority (one-time)
    - `mkcert -install`

3. Get your local Ip
    - Macos: 
        ```
        Go to settings > Network > Wifi > Details > Ip address
        ```
    - Windows:
        ```
        type ipconfig in powershell/cmd > scroll to Wireless LAN adapter Wi-Fi > IPv4 Address
        ```
4. Go to the root directory of one microservice and create a "Certs" directory. Cd in to that directory.
    - eg in AuthMicroservice `mkdir Certs && cd Certs`
    - The Certs are in the gitignore file.

5. run `mkcert {ip}`
    - this creates a {ip}.pem & {ip}-key.pem files 

6. run
    ```
    openssl pkcs12 -export \
        -out lan.pfx \
        -inkey {ip}-key.pem \
        -in {ip}.pem

    ```
    - You will be promoted to type a password. `123Canvas-Test` is pre-configured in the appsettings.json file.

7. You can remove the .pem files. All gRPC server services need the pfx certtificate so just copy  `Certs/*.pfx` to the root directory of the other microservices instead of going through all the steps again.

8. Windows might need the file convert to a *.crt and have it registered as a trusted source in the system. Use ChatGPT to debug this as it involves elevated powershell usage.

## Setting up the gateway config
The gRPC servers bind to IPs from 0.0.0.0 on their own. The gRPC client needs it to be explicitly set. 

In the gateway service go to `appsettings.Development.json` and set `Grpc: xyzServiceAddress` to the same IP you used to make the certificate. 

Example:
```
{
  "Grpc": {
    "AuthServiceAddress": "https://{your IP here}:7048"
  },
  "Logging": {
    "LogLevel": {
      "Default": "Information",
      "Microsoft.AspNetCore": "Warning"
    }
  }
}
```


## Overview of LLM Endpoint
See `LLMService/endpoint.py`
Using OpenAI's GPT-4o hosted via Azure AI Foundry, call the get_response function with the following information:

    prompt_type (String): Must be one of the predefined keys in the templates dictionary (e.g., "summary", "quiz", "study_guide", "image", "explain", or "document").

    content (String): The primary text or context you want the model to process. If you are only analyzing an image/file, this can be an empty string.

    extra_info (String, Optional): Additional custom instructions to append to the template (e.g., "focus on chapter 4" or "make it professional").

    file_path (String, Optional): The local path to a PDF or PNG file. The system will automatically encode and attach these to the request for multimodal analysis.

### Supported Input Formats:

    Text: Standard UTF-8 strings passed via the content parameter.

    Images (.png): Locally stored PNG files; these are converted to Base64 and sent as image_url data.

    Documents (.pdf): Automatically processed using pdf2image. The current implementation renders the first 5 pages into images to provide visual context (tables, diagrams, and layout) to the model.

### To Do / Constraints:
- Need to implement page limit for PDF summarization, or convert PDF to just raw text (avoids using too many tokens)
- Implement RAG for images if needed
- Have the `temperature` variable be changed depending on the output format (higher for quizzes, lower for summarization)
