# The tag matches "packageManager" in package.json.
FROM oven/bun:1.5.0-slim AS build
WORKDIR /app
COPY package.json bun.lock bunfig.toml tsconfig.base.json ./
COPY apps/server/package.json apps/server/
COPY apps/web/package.json apps/web/
COPY packages/domain/package.json packages/domain/
RUN bun install --frozen-lockfile
COPY packages packages
COPY apps apps
RUN bun run --filter '@avoska/web' build \
  && bun build --target=bun --outdir=out apps/server/src/main.ts apps/server/src/cli.ts

FROM oven/bun:1.5.0-slim
WORKDIR /app
COPY --from=build /app/out ./
COPY --from=build /app/apps/web/dist web
# `docker compose exec avoska family list`, `docker compose exec avoska backup list`
RUN for topic in family backup; do \
    printf '#!/bin/sh\nexec bun /app/cli.js %s "$@"\n' "$topic" > "/usr/local/bin/$topic" \
    && chmod +x "/usr/local/bin/$topic" || exit 1; \
  done \
  && mkdir /data && chown bun:bun /data
ENV NODE_ENV=production PORT=3000 DATA_DIR=/data WEB_DIR=/app/web
USER bun
VOLUME /data
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s \
  CMD ["bun", "-e", "const r = await fetch('http://localhost:3000/health'); process.exit(r.ok ? 0 : 1)"]
CMD ["bun", "main.js"]
