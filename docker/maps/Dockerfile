FROM pgvector/pgvector:1.0.0-pg17-trixie
RUN apt-get update && apt-get install -y --no-install-recommends postgresql-17-postgis-3 \
    && rm -rf /var/lib/apt/lists/*
COPY init.sql /docker-entrypoint-initdb.d/20-postgis.sql
