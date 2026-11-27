# API del taller. Monorepo: se copia todo y se instala desde la raíz (workspaces).
FROM node:22-slim AS base
WORKDIR /app
# openssl: requerido por Prisma en debian-slim
# chromium: para sacar el PDF de las hojas (docs/PLAN_PDF.md); las letras IBM
# Plex las toma del panel (vienen con él)
RUN apt-get update -y   && apt-get install -y --no-install-recommends openssl chromium fonts-noto-color-emoji   && rm -rf /var/lib/apt/lists/*
ENV CHROMIUM_PATH=/usr/bin/chromium

COPY package.json package-lock.json ./
COPY shared/package.json shared/
COPY server/package.json server/
COPY client/package.json client/
RUN npm ci

COPY shared/ shared/
COPY server/ server/
COPY docs/ docs/

WORKDIR /app/server
RUN npx prisma generate

EXPOSE 3001
# el CMD real lo define docker-compose (migrate + seed + start)
CMD ["node", "--import", "tsx", "src/server.ts"]
