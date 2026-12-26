FROM node:24-alpine
WORKDIR /app
COPY . .
ENV PORT=4310
EXPOSE 4310
CMD ["node", "server.ts"]
