# syntax=docker/dockerfile:1

FROM mcr.microsoft.com/dotnet/sdk:10.0 AS build
WORKDIR /src

COPY global.json ./
COPY src/RedisClient.Api/RedisClient.Api.csproj src/RedisClient.Api/
RUN dotnet restore src/RedisClient.Api/RedisClient.Api.csproj

COPY src/RedisClient.Api/ src/RedisClient.Api/
RUN dotnet publish src/RedisClient.Api/RedisClient.Api.csproj \
    -c Release -o /app/publish --no-restore /p:UseAppHost=false

FROM mcr.microsoft.com/dotnet/aspnet:10.0 AS runtime
WORKDIR /app
ENV ASPNETCORE_HTTP_PORTS=8080 \
    DOTNET_EnableDiagnostics=0
COPY --from=build /app/publish ./
USER $APP_UID
EXPOSE 8080
ENTRYPOINT ["dotnet", "RedisClient.Api.dll"]
