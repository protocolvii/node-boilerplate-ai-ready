FROM node:22.23.2-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund

FROM node:22.23.2-alpine
WORKDIR /app
ENV NODE_ENV=production
COPY --from=deps /app/node_modules ./node_modules
COPY package.json process.prod.json build/entrypoint.sh ./
COPY src ./src
RUN mkdir logs && chown node:node logs
USER node
CMD ["sh", "entrypoint.sh"]
