#!/usr/bin/env bash
# init.sh — verificación técnica local del proyecto.
# El Agente QA lo ejecuta antes de aprobar una tarea. Exit 0 = proyecto sano.
# Editar este archivo con los pasos reales del proyecto.
set -e
cd "$(dirname "$0")"

echo "[init.sh] 1/3 instalando dependencias (si faltan)"
[ -d node_modules ] || npm install

echo "[init.sh] 2/3 verificación de tipos"
npm run --if-present typecheck

echo "[init.sh] 3/3 build + tests"
npm run --if-present build
npm test -- --passWithNoTests

echo "[init.sh] OK"
