#!/bin/sh
# Container start: apply any new database changes, then start the app.
set -e
cd /app/migrate
node node_modules/prisma/build/index.js migrate deploy
cd /app
exec node server.js
