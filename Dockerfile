FROM node:24-bookworm-slim AS build
WORKDIR /srv/app
ENV NEXT_TELEMETRY_DISABLED=1
COPY package*.json ./
RUN npm ci --no-audit --no-fund
COPY . .
RUN npm run build

FROM node:24-bookworm-slim
WORKDIR /srv/app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1
COPY --from=build --chown=node:node /srv/app /srv/app
USER node
EXPOSE 3000
CMD ["npm", "start"]
