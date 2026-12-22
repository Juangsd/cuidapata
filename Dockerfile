FROM node:24-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production
COPY backend/package.json backend/package-lock.json backend/.npmrc backend/
RUN npm ci --omit=dev --prefix backend
COPY . .
CMD ["node", "backend/server.js"]
