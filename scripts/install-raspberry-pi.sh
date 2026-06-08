#!/usr/bin/env bash
set -euo pipefail

APP_DIR="${APP_DIR:-$HOME/stage-timer-http-irisdown-compatible}"
SERVICE_USER="${SERVICE_USER:-$(id -un)}"

sudo apt update
sudo apt install -y nodejs npm chromium-browser

cd "$APP_DIR"
npm install
npm run build

sed \
  -e "s#User=pi#User=${SERVICE_USER}#g" \
  -e "s#WorkingDirectory=/home/pi/stage-timer-http-irisdown-compatible#WorkingDirectory=${APP_DIR}#g" \
  scripts/stage-timer-http.service | sudo tee /etc/systemd/system/stage-timer-http.service >/dev/null

sudo systemctl daemon-reload
sudo systemctl enable --now stage-timer-http.service

mkdir -p "$HOME/.config/autostart"
cp scripts/kiosk-autostart.desktop "$HOME/.config/autostart/stage-timer-kiosk.desktop"

echo "Backend: http://localhost:8080/operator"
echo "Display: http://localhost:8080/timer"
