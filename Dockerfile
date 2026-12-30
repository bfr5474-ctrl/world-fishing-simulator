FROM node:22-slim
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev
COPY vite.config.js ./
COPY shared ./shared
COPY server ./server
COPY client ./client
RUN npm install --no-save vite && npx vite build && npm uninstall --no-save vite
ENV NODE_ENV=production
ENV PORT=3000
EXPOSE 3000
CMD ["node", "server/index.js"]
