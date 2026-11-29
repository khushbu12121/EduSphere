# Build context is the repository root (the API needs database/migrations).
FROM node:22-alpine
WORKDIR /app/backend
COPY backend/package*.json ./
RUN if [ -f package-lock.json ]; then npm ci --omit=dev; else npm install --omit=dev; fi
COPY backend/src ./src
COPY database ../database
RUN mkdir -p /app/storage && chown node:node /app/storage
ENV STORAGE_DIR=/app/storage
USER node
EXPOSE 4000
CMD ["node", "--import", "tsx", "src/server.ts"]
