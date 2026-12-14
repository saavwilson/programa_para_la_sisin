#!/bin/bash
set -e

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
PROJECT_DIR="$SCRIPT_DIR/FWS-Editor-Mac"

export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"

if [ ! -d "$PROJECT_DIR" ]; then
  echo "ERROR: No se encontro la carpeta FWS-Editor-Mac."
  exit 1
fi

cd "$PROJECT_DIR"

if ! command -v node >/dev/null 2>&1; then
  echo "Falta Node.js. Ejecuta primero 'Instalar FWS Editor en Mac.command' o instala desde https://nodejs.org"
  open "https://nodejs.org"
  exit 1
fi

if [ ! -d "$PROJECT_DIR/node_modules" ]; then
  echo "Instalando dependencias por primera vez..."
  npm install
fi

echo "Iniciando FWS Editor..."
npm start
