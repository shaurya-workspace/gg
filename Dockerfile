FROM node:20-alpine
WORKDIR /app

COPY package.json ./
COPY client/package*.json ./client/
COPY server/package*.json ./server/

RUN cd client && npm install && cd ../server && npm install

COPY . .

RUN cd client && npm run build && cd ../server && npm run build

ENV NODE_ENV=production
ENV HOST=0.0.0.0
ENV PORT=4000
EXPOSE 4000

CMD ["node", "server/dist/index.js"]
