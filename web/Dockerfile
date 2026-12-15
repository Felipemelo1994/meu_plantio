# ---------- build ----------
FROM node:22-alpine AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
# Endereço da API visto pelo navegador. O padrão /api passa pelo nginx abaixo (sem CORS).
ARG VITE_API_URL=/api
# Fontes de dados do mapa. Vazio = serviços padrão (OpenFreeMap, Terrain Tiles e Esri World Imagery; veja o README).
ARG VITE_MAP_VECTOR_URL=
ARG VITE_MAP_GLYPHS_URL=
ARG VITE_MAP_FONT=
ARG VITE_MAP_TERRAIN_URL=
ARG VITE_MAP_TERRAIN_ENCODING=
ARG VITE_MAP_SATELLITE_URL=
ARG VITE_MAP_SATELLITE_ATTRIBUTION=
ENV VITE_API_URL=$VITE_API_URL \
    VITE_MAP_VECTOR_URL=$VITE_MAP_VECTOR_URL \
    VITE_MAP_GLYPHS_URL=$VITE_MAP_GLYPHS_URL \
    VITE_MAP_FONT=$VITE_MAP_FONT \
    VITE_MAP_TERRAIN_URL=$VITE_MAP_TERRAIN_URL \
    VITE_MAP_TERRAIN_ENCODING=$VITE_MAP_TERRAIN_ENCODING \
    VITE_MAP_SATELLITE_URL=$VITE_MAP_SATELLITE_URL \
    VITE_MAP_SATELLITE_ATTRIBUTION=$VITE_MAP_SATELLITE_ATTRIBUTION
RUN npm run build

# ---------- runtime ----------
FROM nginx:stable-alpine AS runtime
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 80
