FROM node:20-bookworm-slim AS base
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
RUN apt-get update \
  && apt-get install -y --no-install-recommends openssl wget ca-certificates \
  && rm -rf /var/lib/apt/lists/*

FROM base AS deps
COPY package.json package-lock.json* ./
COPY apps/web/package.json apps/web/package.json
COPY apps/worker/package.json apps/worker/package.json
COPY packages/db/package.json packages/db/package.json
COPY packages/flows/package.json packages/flows/package.json
COPY packages/whatsapp/package.json packages/whatsapp/package.json
COPY packages/nutrition/package.json packages/nutrition/package.json
COPY packages/ai/package.json packages/ai/package.json
RUN npm install

FROM base AS prisma-gen
COPY --from=deps /app/node_modules ./node_modules
COPY . .
ENV DATABASE_URL="postgresql://apnutri:apnutri@postgres:5432/apnutri?schema=public"
RUN npx prisma generate --schema packages/db/prisma/schema.prisma

FROM prisma-gen AS builder
RUN npm run build --workspace=@apnutri/web

FROM base AS app
ENV NODE_ENV=production
ENV PORT=3000
ENV HOSTNAME=0.0.0.0
COPY --from=builder /app /app
WORKDIR /app
EXPOSE 3000
CMD ["sh", "-c", "npx prisma migrate deploy --schema packages/db/prisma/schema.prisma && npx tsx packages/db/src/seed.ts && npm run start --workspace=@apnutri/web"]

FROM base AS worker
ENV NODE_ENV=production
COPY --from=prisma-gen /app /app
WORKDIR /app
CMD ["npx", "tsx", "apps/worker/src/index.ts"]
