# Servidor de desenvolvimento do Expo (Metro). O app roda no celular (Expo Go /
# development build) ou no emulador; este container só serve o bundle JavaScript.
FROM node:22-bookworm-slim
WORKDIR /app

ENV EXPO_NO_TELEMETRY=1 \
    NODE_ENV=development

COPY package*.json .npmrc ./
RUN npm ci

COPY . .

EXPOSE 8081
# --lan: o celular acessa pelo IP da sua máquina (REACT_NATIVE_PACKAGER_HOSTNAME).
# Troque por --tunnel se o celular não estiver na mesma rede.
CMD ["npx", "expo", "start", "--lan", "--port", "8081"]
