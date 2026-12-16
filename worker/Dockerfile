# Build from the REPO ROOT so ../lib is in context:  docker build -f worker/Dockerfile .
FROM node:22-slim
WORKDIR /app/worker
COPY worker/package.json worker/package-lock.json ./
RUN npm ci
COPY lib ../lib
COPY worker/tsconfig.json ./
COPY worker/src ./src
COPY worker/test ./test
# lib/generate.ts resolves `ai` by walking up from /app/lib, so expose the worker's deps there.
RUN ln -s /app/worker/node_modules /app/node_modules
USER node
CMD ["npm", "start"]
