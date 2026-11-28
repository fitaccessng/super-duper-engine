FROM node:22-bookworm-slim AS build

WORKDIR /app

COPY backend/package.json backend/package-lock.json ./backend/
RUN npm ci --prefix ./backend
COPY backend ./backend
RUN npm --prefix ./backend run build

COPY frontend/package.json frontend/package-lock.json ./frontend/
RUN npm ci --prefix ./frontend
COPY frontend ./frontend
ARG VITE_SUPPORT_EMAIL=support@example.com
ENV VITE_SUPPORT_EMAIL=${VITE_SUPPORT_EMAIL}
RUN npm --prefix ./frontend run build

FROM node:22-bookworm-slim AS runtime

ENV NODE_ENV=production
WORKDIR /app

COPY --from=build /app/backend/package.json /app/backend/package-lock.json ./backend/
COPY --from=build /app/backend/node_modules ./backend/node_modules
COPY --from=build /app/backend/dist ./backend/dist
COPY --from=build /app/backend/prisma ./backend/prisma
COPY --from=build /app/frontend/dist ./frontend/dist

WORKDIR /app/backend
EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "const net=require('node:net');const socket=net.createConnection(Number(process.env.PORT??3000),'127.0.0.1');socket.once('connect',()=>{socket.end();process.exit(0)});socket.once('error',()=>process.exit(1))"

USER node
CMD ["sh", "-c", "npm run db:migrate && exec npm start"]
