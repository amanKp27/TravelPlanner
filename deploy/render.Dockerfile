FROM node:24-bookworm-slim AS web
WORKDIR /app
COPY frontend/package*.json ./
RUN npm ci --no-fund --no-audit
COPY frontend/ .
RUN npm run build

FROM node:24-bookworm-slim AS base
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/* \
    && mkdir /data && chown node:node /data

FROM base AS auth-service
WORKDIR /app/services/auth-service
COPY services/auth-service/package*.json ./
RUN npm ci --no-audit --no-fund
COPY services/auth-service/ ./
RUN DATABASE_URL=postgresql://build:build@localhost/build ./node_modules/.bin/prisma generate


FROM base AS search-service
WORKDIR /app/services/search-service
COPY services/search-service/package*.json ./
RUN npm ci --no-audit --no-fund
COPY services/search-service/ ./
RUN DATABASE_URL=postgresql://build:build@localhost/build ./node_modules/.bin/prisma generate
RUN node prisma/buildCities.js

FROM base AS booking-service
WORKDIR /app/services/booking-service
COPY services/booking-service/package*.json ./
RUN npm ci --no-audit --no-fund
COPY services/booking-service/ ./
RUN DATABASE_URL=postgresql://build:build@localhost/build ./node_modules/.bin/prisma generate


FROM base AS payment-service
WORKDIR /app/services/payment-service
COPY services/payment-service/package*.json ./
RUN npm ci --no-audit --no-fund
COPY services/payment-service/ ./
RUN DATABASE_URL=postgresql://build:build@localhost/build ./node_modules/.bin/prisma generate


FROM base AS ai-assistant-service
WORKDIR /app/services/ai-assistant-service
COPY services/ai-assistant-service/package*.json ./
RUN npm ci --no-audit --no-fund
COPY services/ai-assistant-service/ ./



FROM base AS gateway
WORKDIR /app/services/gateway
COPY services/gateway/package*.json ./
RUN npm ci --no-audit --no-fund
COPY services/gateway/ ./


FROM base
WORKDIR /app
COPY --from=auth-service /app/services/auth-service services/auth-service/
COPY --from=search-service /app/services/search-service services/search-service/
COPY --from=booking-service /app/services/booking-service services/booking-service/
COPY --from=payment-service /app/services/payment-service services/payment-service/
COPY --from=ai-assistant-service /app/services/ai-assistant-service services/ai-assistant-service/
COPY --from=gateway /app/services/gateway services/gateway/
COPY services/shared/ services/shared/
COPY --from=web /app/dist public/
COPY deploy/render.mjs deploy/
ENV NODE_ENV=production COMPACT_STACK=1 PUBLIC_DIR=/app/public CITY_INDEX=/app/services/search-service/cities.sqlite
USER node
CMD ["node","--max-old-space-size=280","deploy/render.mjs"]
