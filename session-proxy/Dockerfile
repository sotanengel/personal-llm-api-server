FROM node:20-slim AS builder

WORKDIR /app
COPY package.json pnpm-lock.yaml* ./
RUN corepack enable && pnpm install --frozen-lockfile
COPY src ./src
COPY tsconfig.json ./
RUN pnpm build

FROM node:20-slim AS runner

RUN useradd -u 1000 -m node-app
WORKDIR /app

COPY package.json ./
RUN corepack enable && pnpm install --prod --frozen-lockfile

COPY --from=builder /app/dist ./dist

USER node-app
EXPOSE 8001

CMD ["node", "dist/index.js"]
