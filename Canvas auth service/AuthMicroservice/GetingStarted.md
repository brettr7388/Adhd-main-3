# Auth Microservice.
This service handles JWT for the project and fetches data from canvas.

## Getting started
### Create a .env file
in `AuthMicroservices` create a .env file with `touch .env`. The env file has the following format:
```
JwtPrivateKey=abc
JwtHashKey=xyz
OAuthClientId=abc
OAuthClientSecret=xys
```
The keys can be found in the discord

### Confirm TLS is setup 
In the root directory of the project, Adhd, there is a a readme.md file that goes over how to set up TLS for the gRPC to be allowed to communicate. That is needed for this service as it is a server. A workaround is changing ips from `0.0.0.0:port#` to `localhost:port#`.

### Running the service
use `dotnet build` in `AuthMicroservices/` to run the service. This service must run before running the gateway. 