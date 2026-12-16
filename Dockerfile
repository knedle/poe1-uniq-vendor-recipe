FROM node:22-alpine
WORKDIR /app
COPY server.js index.html recipes.json CurrencyRerollRare.png ./
COPY lib ./lib
CMD ["node", "server.js"]
