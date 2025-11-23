# ============= Builder =============
FROM node:20-alpine AS builder
WORKDIR /app
RUN apk add --no-cache git
COPY package*.json ./
RUN npm ci --only=production
COPY . .

# ============= Runtime =============
FROM alpine:3.20

# Install runtime deps
RUN apk add --no-cache \
    caddy \
    nodejs \
    npm \
    imagemagick \
    cairo \
    pango \
    libjpeg-turbo \
    tini \
    shadow \
    tzdata \
  && echo '<policy domain="coder" rights="read|write" pattern="PDF" />' > /etc/ImageMagick-6/policy.xml \
  && addgroup -g 2000 abc \
  && adduser -D -u 2000 -G abc -h /config abc

WORKDIR /app

# Copy only what we need
COPY --from=builder /app/public /usr/share/caddy
COPY --from=builder /app/server/server.js .
COPY Caddyfile /etc/caddy/Caddyfile

# Create directories with correct ownership
RUN mkdir -p /config/thumbnails && chown abc:abc /config /config/thumbnails /usr/share/caddy

EXPOSE 80
VOLUME ["/config", "/library"]
ENV PUID=2000 \
    PGID=2000 \
    TZ=Etc/UTC \
    LIBRARY_PATH=/library

USER abc
ENTRYPOINT ["/sbin/tini", "--"]

HEALTHCHECK --interval=60s --timeout=5s --retries=3 \
  CMD wget -qO- http://localhost/health || exit 1

CMD ["sh", "-c", "node server.js & caddy run --config /etc/caddy/Caddyfile --adapter caddyfile"]
