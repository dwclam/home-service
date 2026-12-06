# ==============================================================================
# Stage 1: Build Frontend React + Vite (Node 22 Alpine)
# ==============================================================================
FROM node:22-alpine AS fe-builder

WORKDIR /app

COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci

COPY frontend/ ./

# Chạy cùng domain qua Caddy Reverse Proxy nên mặc định dùng đường dẫn tương đối /api
ARG VITE_API_URL=/api
ENV VITE_API_URL=${VITE_API_URL}

RUN npm run build

# ==============================================================================
# Stage 2: Caddy 2 Alpine (Static File Server + Auto HTTPS + Reverse Proxy API/WS)
# ==============================================================================
FROM caddy:2.9-alpine

COPY deploy/caddy/Caddyfile /etc/caddy/Caddyfile
COPY --from=fe-builder /app/dist /srv

# Kiểm tra cú pháp Caddyfile ngay lúc build để phát hiện lỗi sớm
RUN caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile

EXPOSE 80 443 443/udp
