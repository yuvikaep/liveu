FROM node:22-alpine
WORKDIR /app
COPY package.json guests.js ProCast-Observer-V5.6.apk ./
COPY node_modules/ws ./node_modules/ws
COPY public/guest.html public/guest.js public/guest.css public/publisher.js ./public/
COPY cloud/probe.js cloud/bridge.js cloud/start.js cloud/server.js ./cloud/
RUN chmod -R a+rX /app && node --check cloud/start.js
USER node
EXPOSE 8080
CMD ["node","cloud/start.js"]
