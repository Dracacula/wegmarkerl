# syntax=docker/dockerfile:1

# --- Stage 1: Build React 19 PWA frontend ---
FROM --platform=$BUILDPLATFORM node:24-alpine AS frontend-build
WORKDIR /src/frontend
COPY frontend/package.json frontend/package-lock.json* ./
RUN if [ -f package-lock.json ]; then npm ci; else npm install; fi
COPY shared/ /src/shared/
COPY frontend/ ./
ARG VERSION=dev
RUN APP_VERSION="$VERSION" npm run build

# --- Stage 2: Build .NET 10 API (cross-compiled natively for $TARGETARCH) ---
FROM --platform=$BUILDPLATFORM mcr.microsoft.com/dotnet/sdk:10.0 AS backend-build
ARG TARGETARCH
WORKDIR /src/backend
COPY backend/Wegmarkerl.sln ./
COPY backend/Wegmarkerl.Entities/Wegmarkerl.Entities.csproj Wegmarkerl.Entities/
COPY backend/Wegmarkerl.Businesslogic/Wegmarkerl.Businesslogic.csproj Wegmarkerl.Businesslogic/
COPY backend/Wegmarkerl.DataAccess/Wegmarkerl.DataAccess.csproj Wegmarkerl.DataAccess/
COPY backend/Wegmarkerl.DataAccess.Sqlite/Wegmarkerl.DataAccess.Sqlite.csproj Wegmarkerl.DataAccess.Sqlite/
COPY backend/Wegmarkerl.API/Wegmarkerl.API.csproj Wegmarkerl.API/
RUN dotnet restore Wegmarkerl.API/Wegmarkerl.API.csproj -a "$TARGETARCH"
COPY backend/Wegmarkerl.Entities/ Wegmarkerl.Entities/
COPY backend/Wegmarkerl.Businesslogic/ Wegmarkerl.Businesslogic/
COPY backend/Wegmarkerl.DataAccess/ Wegmarkerl.DataAccess/
COPY backend/Wegmarkerl.DataAccess.Sqlite/ Wegmarkerl.DataAccess.Sqlite/
COPY backend/Wegmarkerl.API/ Wegmarkerl.API/
COPY shared/ /src/shared/
RUN dotnet publish Wegmarkerl.API/Wegmarkerl.API.csproj -a "$TARGETARCH" -c Release -o /app/publish --no-restore

# --- Stage 3: Unprivileged runtime ---
FROM mcr.microsoft.com/dotnet/aspnet:10.0 AS runtime
WORKDIR /app

ARG VERSION=dev
ARG GIT_COMMIT=local
ARG SOURCE_URL="https://github.com/Dracacula/wegmarkerl"

LABEL org.opencontainers.image.title="Wegmarkerl" \
      org.opencontainers.image.description="Self-hosted, multi-user travel planner built around OpenStreetMap" \
      org.opencontainers.image.version="${VERSION}" \
      org.opencontainers.image.revision="${GIT_COMMIT}" \
      org.opencontainers.image.source="${SOURCE_URL}" \
      org.opencontainers.image.licenses="AGPL-3.0-only"

RUN mkdir -p /data/uploads /data/dataprotection-keys && chown -R ${APP_UID}:${APP_UID} /data

COPY --from=backend-build /app/publish ./
COPY --from=frontend-build /src/frontend/dist ./wwwroot
COPY THIRD-PARTY-NOTICES.txt /app/THIRD-PARTY-NOTICES.txt

ENV Storage__UploadsPath=/data/uploads \
    Storage__DataProtectionKeysPath=/data/dataprotection-keys \
    Wegmarkerl__Version=${VERSION} \
    Wegmarkerl__Commit=${GIT_COMMIT}

USER $APP_UID
EXPOSE 8080

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD bash -c 'exec 3<>/dev/tcp/127.0.0.1/8080 && printf "GET /healthz HTTP/1.0\r\nHost: localhost\r\n\r\n" >&3 && grep -q "200 OK" <&3' || exit 1

ENTRYPOINT ["dotnet", "Wegmarkerl.API.dll"]
