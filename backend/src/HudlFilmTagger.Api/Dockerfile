FROM mcr.microsoft.com/dotnet/sdk:10.0 AS build
WORKDIR /src

COPY src/HudlFilmTagger.Api/HudlFilmTagger.Api.csproj src/HudlFilmTagger.Api/
RUN dotnet restore src/HudlFilmTagger.Api/HudlFilmTagger.Api.csproj

COPY src/HudlFilmTagger.Api/ src/HudlFilmTagger.Api/
RUN dotnet publish src/HudlFilmTagger.Api/HudlFilmTagger.Api.csproj -c Release -o /app/publish --no-restore

FROM mcr.microsoft.com/dotnet/aspnet:10.0 AS runtime
WORKDIR /app

RUN apt-get update \
    && apt-get install -y --no-install-recommends curl \
    && rm -rf /var/lib/apt/lists/*

COPY --from=build /app/publish .

EXPOSE 8080
ENV ASPNETCORE_URLS=http://+:8080

USER $APP_UID
ENTRYPOINT ["dotnet", "HudlFilmTagger.Api.dll"]
