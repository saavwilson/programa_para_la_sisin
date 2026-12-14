#!/bin/bash
set -e

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
PROJECT_DIR="$SCRIPT_DIR/FWS-Editor-Mac"

export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"

echo "=================================================="
echo "   FWS Editor - Instalador automatico para Mac    "
echo "=================================================="
echo ""

if [ ! -d "$PROJECT_DIR" ]; then
  echo "ERROR: No se encontro la carpeta FWS-Editor-Mac junto a este archivo."
  exit 1
fi

cd "$PROJECT_DIR"

# 1. Verificar Node.js (v20+)
if ! command -v node >/dev/null 2>&1; then
  echo "Node.js no esta instalado todavia."
  if command -v brew >/dev/null 2>&1; then
    echo "Instalando Node.js automaticamente con Homebrew..."
    brew install node
  else
    echo ""
    echo "Por favor instala Node.js LTS desde https://nodejs.org (es gratis y toma 1 minuto)."
    echo "Abriendo https://nodejs.org en tu navegador..."
    open "https://nodejs.org"
    echo ""
    read -r -p "Cuando termines de instalar Node.js, cierra esta ventana y vuelve a ejecutar este archivo. Presiona Enter para salir..."
    exit 1
  fi
fi

NODE_MAJOR="$(node -v | sed -E 's/^v([0-9]+).*/\1/')"
if [ -z "$NODE_MAJOR" ] || [ "$NODE_MAJOR" -lt 20 ]; then
  echo "Se requiere Node.js 20 o superior (tienes $(node -v))."
  if command -v brew >/dev/null 2>&1; then
    echo "Actualizando Node.js con Homebrew..."
    brew install node || brew upgrade node
  else
    open "https://nodejs.org"
    exit 1
  fi
fi

echo "Node.js listo: $(node -v)"

# 2. Instalar whisper-cpp con Homebrew si esta disponible (para subtitulos locales en Mac)
if command -v brew >/dev/null 2>&1; then
  if ! command -v whisper-cli >/dev/null 2>&1; then
    echo ""
    echo "Instalando whisper-cpp (subtitulos locales IA) con Homebrew..."
    brew install whisper-cpp || true
  fi
fi

# 3. Instalar dependencias del proyecto
echo ""
echo "[1/3] Instalando dependencias de FWS Editor..."
npm install

# 4. Generar iconos y compilar .dmg nativo para este Mac (Apple Silicon arm64 o Intel x64)
echo ""
echo "[2/3] Generando iconos..."
npm run icons

echo ""
echo "[3/3] Creando instalador .dmg para Mac..."
export CSC_IDENTITY_AUTO_DISCOVERY=false
npm run dist:mac:local

# Quitar atributo de cuarentena para abrir sin bloqueos
xattr -cr release/*.dmg 2>/dev/null || true
xattr -cr release/mac*/*.app 2>/dev/null || true

echo ""
echo "=================================================="
echo "   LISTO! Se creo el instalador .dmg en release/  "
echo "=================================================="
open "$PROJECT_DIR/release"
echo ""
read -r -p "Arrastra FWS Editor a Aplicaciones desde el archivo .dmg. Presiona Enter para cerrar..."
