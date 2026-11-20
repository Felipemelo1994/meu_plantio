# ---------- build ----------
FROM node:22-alpine AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY tsconfig.json drizzle.config.ts ./
COPY src ./src
COPY drizzle ./drizzle
RUN npm run build

# ---------- runtime ----------
FROM node:22-alpine AS runtime
WORKDIR /app
ENV NODE_ENV=production
COPY package*.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY --from=build /app/dist ./dist
COPY --from=build /app/drizzle ./drizzle
RUN mkdir -p uploads && chown -R node:node /app
USER node
EXPOSE 3333
# Aplica as migrações, popula dados de exemplo (só se o banco estiver vazio) e sobe a API
CMD ["sh", "-c", "npm run db:migrate:prod && npm run seed:prod && npm start"]
