FROM mcr.microsoft.com/playwright:v1.63.0-noble
WORKDIR /opt/artifact-browser
COPY --from=oven/bun:1.2.19 /usr/local/bin/bun /usr/local/bin/bun
COPY package.json bun.lock ./
RUN bun install --production --frozen-lockfile --ignore-scripts
COPY *.mjs ./
USER pwuser
