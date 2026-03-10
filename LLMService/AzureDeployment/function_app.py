import functools
import uuid
import json
import os
import logging
import azure.functions as func
from azure.storage.blob import BlobServiceClient, ContentSettings

app = func.FunctionApp()

# --- THE DECORATOR (Injected Task Logic) ---
def claim_check(container_name="large-payloads"):
    def decorator(f):
        @functools.wraps(f)
        def wrapper(req: func.HttpRequest, msg: func.Out[func.QueueMessage], *args, **kwargs):
            try:
                task_id = str(uuid.uuid4())
                conn_str = os.getenv("MyStorageConn")
                blob_service_client = BlobServiceClient.from_connection_string(conn_str)
                
                if req.files:
                    file = next(iter(req.files.values()))
                    content = file.read()
                    ext = os.path.splitext(file.filename)[1].lower().strip('.')
                    req_body = req.form.to_dict() 
                    content_type = "application/pdf" if ext == "pdf" else "application/octet-stream"
                else:
                    req_body = req.get_json()
                    raw_content = req_body.get('content', '')
                    content = raw_content.encode('utf-8') if isinstance(raw_content, str) else raw_content
                    ext = req_body.get('file_type', 'txt').lower().strip('.')
                    content_type = "text/plain"

                blob_name = f"{task_id}.{ext}"
                blob_client = blob_service_client.get_blob_client(container=container_name, blob=blob_name)
                
                # Upload with ContentSettings so the worker knows what it is
                blob_client.upload_blob(content, overwrite=True, content_settings=ContentSettings(content_type=content_type))

                req.claim_check_data = {
                    'task_id': task_id,
                    'blob_path': f"{container_name}/{blob_name}",
                    'file_type': ext,
                    'req_body': req_body
                }
                
                return f(req, msg, *args, **kwargs)
            except Exception as e:
                logging.error(f"Claim Check Error: {str(e)}")
                return func.HttpResponse(f"Processing Error: {str(e)}", status_code=400)
        return wrapper
    return decorator

# --- THE GATEWAY ---
@app.route(route="generate", methods=["POST"], auth_level=func.AuthLevel.ANONYMOUS)
@app.queue_output(arg_name="msg", queue_name="llm-tasks", connection="MyStorageConn")
@claim_check(container_name="large-payloads")
def http_gateway(req: func.HttpRequest, msg: func.Out[func.QueueMessage]) -> func.HttpResponse:
    data = req.claim_check_data
    
    queue_payload = {
        "task_id": data['task_id'],
        "blob_path": data['blob_path'],
        "file_type": data['file_type'],
        "prompt_type": data['req_body'].get('prompt_type', 'summary'),
        "extra_info": data['req_body'].get('extra_info', '')
    }
    
    msg.set(json.dumps(queue_payload))
    return func.HttpResponse(
        json.dumps({"task_id": data['task_id'], "status": "Accepted"}), 
        status_code=202, 
        mimetype="application/json"
    )

# --- THE BACKGROUND WORKER ---
@app.queue_trigger(arg_name="azqueue", queue_name="llm-tasks", connection="MyStorageConn")
@app.table_output(arg_name="table", table_name="SummaryResults", connection="MyStorageConn")
def queue_worker(azqueue: func.QueueMessage, table: func.Out[str]):
    from endpoint import get_response
    
    # Initialize variables for the finally/except block
    task_id = "unknown"
    blob_client = None
    
    try:
        data = json.loads(azqueue.get_body().decode('utf-8'))
        task_id = data['task_id']
        blob_path = data['blob_path']
        file_type = data['file_type']
        
        container, blob_name = blob_path.split('/', 1)
        blob_service_client = BlobServiceClient.from_connection_string(os.getenv("MyStorageConn"))
        blob_client = blob_service_client.get_blob_client(container=container, blob=blob_name)
        
        raw_bytes = blob_client.download_blob().readall()

        if file_type in ['mp3', 'wav', 'm4a']:
            result = "Audio processing not yet implemented."
        else:
            content_input = raw_bytes.decode('utf-8', errors='ignore') if file_type in ['txt', 'json'] else raw_bytes
            
            # This is where the 429 error usually happens
            result = get_response(
                prompt_type=data['prompt_type'],
                content=content_input,
                extra_info=data.get('extra_info'),
                file_ext=file_type
            )
        
        # SUCCESS: Update Table
        table.set(json.dumps({
            "PartitionKey": "Summaries", 
            "RowKey": task_id,
            "LLMResponse": result, 
            "Status": "Completed"
        }))

        # Cleanup
        if blob_client:
            blob_client.delete_blob()

    except Exception as e:
        logging.error(f"Worker Error for Task {task_id}: {str(e)}")
        
        # FAILURE: Update Table so user sees the error (like the 429)
        table.set(json.dumps({
            "PartitionKey": "Summaries", 
            "RowKey": task_id,
            "LLMResponse": f"Error: {str(e)}", 
            "Status": "Failed"
        }))

# --- THE STATUS CHECKER ---
@app.route(route="status", methods=["GET"], auth_level=func.AuthLevel.ANONYMOUS)
@app.table_input(arg_name="table", table_name="SummaryResults", partition_key="Summaries", connection="MyStorageConn")
def get_status(req: func.HttpRequest, table: str) -> func.HttpResponse:
    task_id = req.params.get('task_id')
    if not task_id:
        return func.HttpResponse("Missing task_id", status_code=400)

    try:
        entities = json.loads(table)
        for entry in entities:
            if entry.get('RowKey') == task_id:
                return func.HttpResponse(json.dumps(entry), status_code=200, mimetype="application/json")
        
        return func.HttpResponse(json.dumps({"Status": "Pending"}), status_code=202, mimetype="application/json")
    except Exception as e:
        return func.HttpResponse(json.dumps({"error": str(e)}), status_code=500, mimetype="application/json")