FROM node:22-bookworm-slim

RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates ffmpeg python3-venv \
    && rm -rf /var/lib/apt/lists/* \
    && python3 -m venv /opt/yt-dlp \
    && /opt/yt-dlp/bin/pip install --no-cache-dir 'yt-dlp[default]==2026.11.23'

ENV PATH="/opt/yt-dlp/bin:${PATH}" QNLBC_MP3_HOSTED=1 PORT=17833
COPY public/qnlbc-mp3-helper.mjs /app/server.mjs
USER node
EXPOSE 17833
CMD ["node", "/app/server.mjs"]
