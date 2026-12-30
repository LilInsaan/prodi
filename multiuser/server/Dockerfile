# Prodi sync server. Build from the folder that holds server/ and shared/:
#   docker build -f server/Dockerfile -t prodi-server .
FROM node:24-alpine
WORKDIR /app
COPY shared/ ./shared/
COPY server/package.json server/index.cjs ./server/
COPY server/src/ ./server/src/
RUN mkdir -p /data && chown node:node /data
USER node
ENV NODE_ENV=production DATA_DIR=/data PORT=8080 HOST=0.0.0.0
VOLUME ["/data"]
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=5s CMD wget -qO- http://127.0.0.1:8080/healthz || exit 1
CMD ["node", "server/index.cjs"]
