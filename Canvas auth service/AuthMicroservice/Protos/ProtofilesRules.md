# Protofiles 
<br>
<h1>gRPC protofiles </h1>
gRPC files follow this documentation:

```
syntax = "proto3";

option csharp_namespace = "GrpcGreeter";

package greet;

service Greeter {
  rpc SayHello (HelloRequest) returns (HelloReply);
}

message HelloRequest {
  string name = 1;
}


message HelloReply {
  string message = 1;
}
```
The numbers inside the message body are used in place of the name when communicating over a network. Once one has been used and compiled it should not be edited. If it is not needed use "reserved" and increment to the next integer. 

```
message HelloReply {
  reserved 1;
  string response = 2;
}
```
<br>
<h1> Compiling proto files to code </h1>

Before compiling, the project must be made aware of the proto files. Both server and client should contain the service, request message, and the reply message. 

<h2>Configuring csproj file to compile proto files</h2>
Go to the cdproj file and add an item group block like this:

```
  <ItemGroup>
    <Protobuf Include="Protos/*.proto" GrpcServices="Server" />
    <Protobuf Include="Protos/*.proto" GrpcServices="Client" />
  </ItemGroup>
```
NOTE: You do not need both protobuf lines. This project will be both a client and server so it has both files.

To compile build the project and then you can find the compiled projects in `obj/Debug/net#.#/Protos`


<h1>Useful links</h1>

[C# gRPC tutorial](https://learn.microsoft.com/en-us/aspnet/core/tutorials/grpc/grpc-start?view=aspnetcore-10.0&tabs=visual-studio)


