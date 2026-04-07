FROM node:24-alpine

ENV PNPM_HOME="/pnpm"
ENV PATH="$PNPM_HOME:$PATH"
ARG DATABASE_URL=postgresql://postgres:postgres@postgres:5432/polymarket_arb?schema=public
ENV DATABASE_URL="$DATABASE_URL"

WORKDIR /app

RUN corepack enable

COPY . .

RUN pnpm install --frozen-lockfile
RUN pnpm --filter @polymarket-scanner/db db:generate

EXPOSE 3000

CMD ["pnpm", "--filter", "@polymarket-scanner/api", "start"]
