FROM node:24-alpine

ENV PNPM_HOME="/pnpm"
ENV PATH="$PNPM_HOME:$PATH"
ARG VITE_API_URL=http://localhost:3000/api
ENV VITE_API_URL="$VITE_API_URL"

WORKDIR /app

RUN corepack enable

COPY . .

RUN pnpm install --frozen-lockfile
RUN pnpm --filter @polymarket-scanner/web build

EXPOSE 5173

CMD ["pnpm", "--filter", "@polymarket-scanner/web", "preview", "--host", "0.0.0.0", "--port", "5173"]
