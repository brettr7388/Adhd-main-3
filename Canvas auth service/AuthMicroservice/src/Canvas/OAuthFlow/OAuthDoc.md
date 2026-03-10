# OAuth microservice flow
The microservice will not handle the entry endpoint and callback endpoints for OAuth. That is the responsibility of the gateway. The microservice will encapsulate the logic related to those two and communicate with the gateway through gRPC calls.

The OAuthHandler will work with the JWT handler to encapsulate the token exchange logic.

The OAuth flow has three methods that would be exposed through gRPC:
* The initial function is to generate a URL based on the token provided by canvas. This method sets up the url with the URLs, secrets, and states.
* The other function handles the token exchange once the user has logged in.
* A log out method.

Internal methods include:
* A system to grab another token once the access token has expired.


## Methods 
### GenerateOAuthUrl
This method returns a string which is the OAuth url that is passed to the user to log into. There are no parameters. The ClientId is loaded through the .env secret file while the other non-secret variables are loaded from launch settings json.

The url generated should return 200, but has the chance to return a 401 error if the ClientId is not working. Ensuring the link created is not in the scope of this function. If the 
