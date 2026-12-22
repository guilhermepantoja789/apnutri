# syntax=docker/dockerfile:1.7

FROM node:22-bookworm-slim AS base
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
RUN apt-get update \
  && apt-get install -y --no-install-recommends openssl ca-certificates \
  && rm -rf /var/lib/apt/lists/*

# --- Full workspace dependencies (cached across builds) ---
FROM base AS deps
COPY package.json package-lock.json ./
COPY apps/web/package.json apps/web/package.json
COPY apps/worker/package.json apps/worker/package.json
COPY packages/db/package.json packages/db/package.json
COPY packages/flows/package.json packages/flows/package.json
COPY packages/whatsapp/package.json packages/whatsapp/package.json
COPY packages/nutrition/package.json packages/nutrition/package.json
COPY packages/ai/package.json packages/ai/package.json
RUN --mount=type=cache,target=/root/.npm \
  npm ci --prefer-offline --no-audit --no-fund

# --- Prisma Client generation (only re-runs when schema.prisma changes) ---
FROM deps AS prisma-gen
COPY packages/db/prisma ./packages/db/prisma
RUN DATABASE_URL="postgresql://apnutri:apnutri@postgres:5432/apnutri?schema=public" \
  npx prisma generate --schema packages/db/prisma/schema.prisma

# --- Web build (isolated from apps/worker changes) ---
FROM prisma-gen AS web-builder
COPY packages ./packages
COPY apps/web ./apps/web
RUN --mount=type=cache,target=/app/apps/web/.next/cache \
  npm run build --workspace=@apnutri/web

# --- Production Next.js standalone image ---
FROM base AS app
ENV NODE_ENV=production
ENV PORT=3000
ENV HOSTNAME=0.0.0.0
RUN mkdir -p /data/uploads && chown -R node:node /data/uploads
COPY --from=web-builder --chown=node:node /app/apps/web/.next/standalone ./
COPY --from=web-builder --chown=node:node /app/apps/web/.next/static ./apps/web/.next/static
COPY --from=web-builder --chown=node:node /app/apps/web/public ./apps/web/public
USER node
EXPOSE 3000
HEALTHCHECK --interval=15s --timeout=5s --start-period=15s --retries=5 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:3000/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"]
CMD ["node", "apps/web/server.js"]

# --- Worker bundle build (isolated from apps/web changes) ---
FROM prisma-gen AS worker-builder
COPY packages/db ./packages/db
COPY packages/whatsapp ./packages/whatsapp
COPY apps/worker ./apps/worker
RUN npm run build --workspace=@apnutri/worker

# --- Minimal production dependencies for worker ---
FROM base AS worker-prod-deps
COPY package.json package-lock.json ./
COPY apps/web/package.json apps/web/package.json
COPY apps/worker/package.json apps/worker/package.json
COPY packages/db/package.json packages/db/package.json
COPY packages/flows/package.json packages/flows/package.json
COPY packages/whatsapp/package.json packages/whatsapp/package.json
COPY packages/nutrition/package.json packages/nutrition/package.json
COPY packages/ai/package.json packages/ai/package.json
RUN --mount=type=cache,target=/root/.npm \
  npm ci --omit=dev --include-workspace-root=false \
  --workspace=@apnutri/worker --workspace=@apnutri/db --workspace=@apnutri/whatsapp \
  --prefer-offline --no-audit --no-fund
COPY --from=prisma-gen /app/node_modules/.prisma ./node_modules/.prisma

# --- Production worker image ---
FROM base AS worker
ENV NODE_ENV=production
RUN mkdir -p /data/uploads && chown -R node:node /data/uploads
COPY --from=worker-prod-deps --chown=node:node /app/node_modules ./node_modules
COPY --from=worker-builder --chown=node:node /app/apps/worker/dist/index.cjs ./apps/worker/dist/index.cjs
USER node
CMD ["node", "apps/worker/dist/index.cjs"]

# --- Minimal DB migration + seed init container ---
FROM base AS migrate-deps
COPY package.json package-lock.json ./
COPY apps/web/package.json apps/web/package.json
COPY apps/worker/package.json apps/worker/package.json
COPY packages/db/package.json packages/db/package.json
COPY packages/flows/package.json packages/flows/package.json
COPY packages/whatsapp/package.json packages/whatsapp/package.json
COPY packages/nutrition/package.json packages/nutrition/package.json
COPY packages/ai/package.json packages/ai/package.json
RUN --mount=type=cache,target=/root/.npm \
  npm ci --include-workspace-root=false --workspace=@apnutri/db \
  --prefer-offline --no-audit --no-fund
COPY --from=prisma-gen /app/node_modules/.prisma ./node_modules/.prisma

FROM base AS migrate
ENV NODE_ENV=production
RUN mkdir -p /data/uploads && chown -R node:node /data/uploads
COPY --from=migrate-deps --chown=node:node /app/node_modules ./node_modules
COPY --chown=node:node package.json ./package.json
COPY --chown=node:node packages/db ./packages/db
USER node
CMD ["sh", "-c", "npx prisma migrate deploy --schema packages/db/prisma/schema.prisma && npx tsx packages/db/src/seed.ts && if [ \"${APP_ENV:-}\" = \"staging\" ] && [ \"${SEED_SYNTHETIC:-true}\" = \"true\" ]; then npx tsx packages/db/src/seed-staging.ts; fi"]

# --- Local development image (hot reload) ---
FROM prisma-gen AS dev
ENV NODE_ENV=development
ENV PORT=3000
ENV HOSTNAME=0.0.0.0
COPY --chown=node:node packages ./packages
COPY --chown=node:node apps ./apps
USER node
EXPOSE 3000
CMD ["npm", "run", "dev"]
