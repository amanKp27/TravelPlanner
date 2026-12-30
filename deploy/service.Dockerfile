FROM node:24-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/* \
    && mkdir /data && chown node:node /data
ARG SERVICE
WORKDIR /app/services/${SERVICE}
COPY services/${SERVICE}/package*.json ./
RUN npm ci --no-audit --no-fund
COPY services/shared/ ../shared/
COPY services/${SERVICE}/ ./
RUN if [ -f prisma/schema.prisma ]; then DATABASE_URL=postgresql://build:build@localhost/build ./node_modules/.bin/prisma generate; fi
USER node
CMD ["node","src/index.js"]