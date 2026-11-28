# Production image for one copy of the booking system.
# Build:  docker build -t booking-system .
# The container applies database changes on start, then runs the app on port 3000.

FROM node:22-bookworm-slim AS deps
WORKDIR /app
# Only used so `prisma generate` can read its config during the build; never used to connect.
ENV DATABASE_URL="postgresql://build:build@localhost:5432/build"
COPY package.json package-lock.json prisma7.config.ts ./
COPY prisma ./prisma
RUN npm ci

FROM node:22-bookworm-slim AS build
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1 DATABASE_URL="postgresql://build:build@localhost:5432/build"
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN npx prisma generate && npx next build

# Just the database-migration tool, kept separate so the app image stays small.
FROM node:22-bookworm-slim AS migrate
WORKDIR /migrate
RUN npm init -y >/dev/null && npm install --no-audit --no-fund prisma@7.10.1 dotenv@18

FROM node:22-bookworm-slim AS runner
WORKDIR /app
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=3000 \
    HOSTNAME=0.0.0.0 \
    UPLOAD_DIR=/data/uploads
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/* \
    && useradd --system --uid 1001 app && mkdir -p /data/uploads && chown -R app /data
COPY --from=build --chown=app /app/.next/standalone ./
COPY --from=build --chown=app /app/.next/static ./.next/static
COPY --from=build --chown=app /app/public ./public
COPY --from=migrate --chown=app /migrate/node_modules ./migrate/node_modules
COPY --chown=app prisma ./migrate/prisma
COPY --chown=app prisma7.config.ts ./migrate/prisma7.config.ts
COPY --chown=app docker/start.sh ./start.sh
COPY --chown=app docker/job.mjs ./job.mjs
USER app
VOLUME ["/data"]
EXPOSE 3000
CMD ["sh", "./start.sh"]
