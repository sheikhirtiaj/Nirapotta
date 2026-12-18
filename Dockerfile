# Self-hosted single-instance deployment. Use a persistent volume for /app/data.
FROM node:22-bookworm-slim AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund

FROM node:22-bookworm-slim AS builder
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .
# Build-time placeholders only. Runtime secrets are supplied by Docker/hosting environment.
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    APPLINK_APP_ID=BUILD_ONLY_PLACEHOLDER \
    APPLINK_PASSWORD=BUILD_ONLY_PLACEHOLDER \
    NIRAPOTTA_DATA_ENCRYPTION_KEY=BUILD_ONLY_PLACEHOLDER \
    NIRAPOTTA_PIN_PEPPER=BUILD_ONLY_PLACEHOLDER \
    NIRAPOTTA_DASHBOARD_PASSWORD=BUILD_ONLY_PLACEHOLDER \
    NIRAPOTTA_SESSION_SECRET=BUILD_ONLY_PLACEHOLDER
RUN npm run build

FROM node:22-bookworm-slim AS runner
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000 HOSTNAME=0.0.0.0
COPY --from=builder /app/package.json ./package.json
COPY --from=builder /app/package-lock.json ./package-lock.json
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/.next ./.next
COPY --from=builder /app/public ./public
COPY --from=builder /app/src ./src
COPY --from=builder /app/scripts ./scripts
COPY --from=builder /app/next.config.ts ./next.config.ts
COPY --from=builder /app/tsconfig.json ./tsconfig.json
RUN mkdir -p /app/data && chown -R node:node /app
USER node
EXPOSE 3000
CMD ["sh", "scripts/container-start.sh"]
