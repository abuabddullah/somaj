FROM node:20-alpine

WORKDIR /app

COPY package.json .
RUN npm install --prefer-offline || npm install --registry https://registry.npmjs.org

COPY . .

EXPOSE 3000

CMD ["node", "server.js"]