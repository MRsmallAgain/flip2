FROM node:20-alpine
WORKDIR /app
COPY server.js matrix-register-core.js matrix-fluffychat-dump.js matrix-bot-bootstrap.js matrix-bridge-pairing.js ./
ENV NODE_ENV=production
EXPOSE 8091
USER node
CMD ["node", "server.js"]
