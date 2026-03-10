#!/bin/bash

# Kill existing dotnet processes to prevent port conflicts
echo "Stopping existing services..."
pkill -f dotnet || true

# Start Auth Microservice
echo "Starting Auth Microservice..."
cd "Canvas auth service/AuthMicroservice"
nohup dotnet run > auth_service.log 2>&1 &
echo "Auth Service started (PID $!). Logs in auth_service.log"
cd ../..

# Start User Microservice
echo "Starting User Microservice..."
cd "UserMicroservice"
nohup dotnet run > user_service.log 2>&1 &
echo "User Service started (PID $!). Logs in user_service.log"
cd ..

# Start Gateway Service
echo "Starting Gateway Service..."
cd "GatewayService/GatewayService"
nohup dotnet run > gateway_service.log 2>&1 &
echo "Gateway Service started (PID $!). Logs in gateway_service.log"
cd ../..

echo "All services running in background."
echo "-----------------------------------"
echo "To stop all services, run: pkill -f dotnet"
echo "To view logs, confirm with: tail -f */*/*service.log"
