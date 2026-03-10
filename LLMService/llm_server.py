import os
import tempfile
import grpc
from concurrent import futures

import llm_pb2
import llm_pb2_grpc
from endpoint import get_response

class LlmService(llm_pb2_grpc.LlmServicer):
    def Generate(self, request, context):
        file_path = None
        if request.file_content and request.file_name:
            suffix = os.path.splitext(request.file_name)[1]
            fd, temp_path = tempfile.mkstemp(suffix=suffix)
            try:
                with os.fdopen(fd, "wb") as f:
                    f.write(request.file_content)
                file_path = temp_path
                message = get_response(request.prompt_type, request.content, request.extra_info, file_path=file_path)
            finally:
                try:
                    os.remove(temp_path)
                except OSError:
                    pass
        else:
            message = get_response(request.prompt_type, request.content, request.extra_info)

        return llm_pb2.GenerateReply(message=message)


def serve():
    server = grpc.server(futures.ThreadPoolExecutor(max_workers=4))
    llm_pb2_grpc.add_LlmServicer_to_server(LlmService(), server)
    server.add_insecure_port("[::]:50051")
    server.start()
    print("LLM gRPC server listening on :50051")
    server.wait_for_termination()


if __name__ == "__main__":
    serve()
