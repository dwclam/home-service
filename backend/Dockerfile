# ==============================================================================
# Stage 1: Build & Extract Spring Boot Layered JAR (Java 21)
# ==============================================================================
FROM eclipse-temurin:21-jdk-alpine AS builder

WORKDIR /workspace

# 1. Tận dụng Docker layer cache cho Maven dependencies (chỉ tải lại khi pom.xml đổi)
COPY .mvn/ .mvn/
COPY mvnw pom.xml ./
RUN chmod +x mvnw && ./mvnw dependency:go-offline -B

# 2. Biên dịch mã nguồn chính và giải nén theo Spring Boot Layers
COPY src/main/ src/main/
RUN ./mvnw package -DskipTests -B && \
    JAR_FILE=$(ls target/*.jar | grep -v '\.original$' | head -n 1) && \
    java -Djarmode=tools -jar "${JAR_FILE}" extract --layers --launcher --destination /workspace/extracted

# ==============================================================================
# Stage 2: Minimal Production Runtime (JRE 21 Alpine + Non-root user)
# ==============================================================================
FROM eclipse-temurin:21-jre-alpine AS runtime

WORKDIR /app

# Cài tzdata & wget nhẹ phục vụ múi giờ và Docker HEALTHCHECK, tạo user không quyền root
RUN apk add --no-cache tzdata wget && \
    addgroup -S nestify && adduser -S nestify -G nestify

# Copy các layer từ ít thay đổi nhất -> hay thay đổi nhất để đẩy/kéo image siêu nhanh
COPY --from=builder --chown=nestify:nestify /workspace/extracted/dependencies/ ./
COPY --from=builder --chown=nestify:nestify /workspace/extracted/spring-boot-loader/ ./
COPY --from=builder --chown=nestify:nestify /workspace/extracted/snapshot-dependencies/ ./
COPY --from=builder --chown=nestify:nestify /workspace/extracted/application/ ./

# Tiện ích nội bộ cấp tài khoản Admin trên VPS (đọc ADMIN_EMAIL & ADMIN_PASS từ biến môi trường)
RUN printf '#!/bin/sh\nset -eu\nexec java -cp "/app/BOOT-INF/classes:/app/BOOT-INF/lib/*" com.homeservice.admin.tool.CreateAdmin\n' > /app/create-admin.sh && \
    chmod +x /app/create-admin.sh && \
    mkdir -p /app/uploads && \
    chown -R nestify:nestify /app/create-admin.sh /app/uploads

USER nestify

EXPOSE 8080

# Tối ưu bộ nhớ cho VPS nhỏ (1GB - 2GB RAM); có thể ghi đè qua biến môi trường JAVA_OPTS
ENV JAVA_OPTS="-Xms128m -Xmx512m -XX:+UseSerialGC -XX:+ExitOnOutOfMemoryError -Duser.timezone=UTC"

HEALTHCHECK --interval=30s --timeout=5s --start-period=45s --retries=3 \
    CMD wget -qO- http://127.0.0.1:8080/api/health | grep -q '"status":"ok"' || exit 1

ENTRYPOINT ["sh", "-c", "exec java $JAVA_OPTS org.springframework.boot.loader.launch.JarLauncher"]
