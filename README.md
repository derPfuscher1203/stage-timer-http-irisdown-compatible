# stage-timer-http-irisdown-compatible

Eigenstaendige HTTP/WebSocket-Stagetimer-Software mit TCP-Steuerprotokoll, das fuer das bestehende Bitfocus-Companion-Modul `irisdown-countdowntimer` wie Irisdown Countdown Timer 2 wirkt.

Die Anwendung benoetigt die originale Irisdown-Software nicht. Companion verbindet sich per TCP auf Port `61002`; die Anzeige laeuft vollstaendig im Browser ueber HTTP.

## Features

- TCP-Server auf `61002` mit Irisdown/Companion-kompatiblen Befehlen
- `VERSION 2.0.9.4`, damit Companion den erweiterten Update-Modus `UPDATEMODE 2` nutzt
- Extended Feedback: `TIME=+00:04:55&STATE=PLAYING&DISPLAY=TIMER&MESSAGE=FALSE`
- HTTP-Routen: `/`, `/timer`, `/clock`, `/operator`, `/api/state`, `/api/command`, `/api/config`, `/api/presets`, `/health`
- WebSocket-Liveupdates fuer Browseranzeigen
- Responsive 16:9-Stageansicht mit grosser Zeit, schaltbarem Fortschrittsbalken und Message-Overlay
- Warnfarben fuer Zeit und Balken: Orange ab 80 %, Rot ab 95 %, frei parametrierbar
- Operator-Presets: standardmaessig 1 bis 5 Minuten, danach 5-Minuten-Schritte bis 60 Minuten
- Schaltbarer Timer-Hintergrund: Gradient, Schwarz oder User Color mit HEX und Alpha
- Optionales Ausblenden von Vorzeichen und fuehrenden Null-Stunden in der Browseranzeige
- Timer-Ueberschrift ist ausblendbar und standardmaessig ausgeblendet
- Full-HD-taugliches Operator-Layout mit grosser Timersteuerung, Preset-Erstellung im Hauptbereich, Display-Auswahl, Shortcut-Hilfe, Stage-Vorschau, Message-Bereich und separatem Settings-Drawer
- Operator-Kopfzeile mit aktueller Uhrzeit und berechnetem Timer-Endzeitpunkt
- Tastatursteuerung: Space Toggle, G Go, P Pause, R Reset, Plus/Minus Jog, T/C/B/X Display, M Message, S Settings
- 12- oder 24-Stunden-Uhrformat konfigurierbar
- Black-, Test- und Clock-Modus
- Clock-Modus ohne Countdownzeit und ohne Countdownstatus
- Testbild mit SMPTE-orientierten Farbbalken, Stagetimer-Titel, IP/Hostname, Operator-URL, Uhrzeit, WebSocket-Status, grauem Ganzquadrat-Raster und Overscan-Rahmen
- Unicode/UTF-8-Nachrichten, inklusive Umlauten und Akzenten
- JSON-Konfiguration mit Default-Erzeugung beim ersten Start
- Mehrere Companion- und Browser-Clients gleichzeitig
- Driftarme Timerberechnung ueber monotone Zeitbasis
- Tests fuer Timerlogik, TCP-Protokoll, HTTP-API und Frontend-Vertraege

## Voraussetzungen

- Node.js 20 oder neuer
- npm

Die Runtime selbst verwendet nur Node-Standardbibliotheken. `typescript` und `@types/node` werden als Dev-Abhaengigkeiten fuer Build und Tests installiert.

## Installation

```bash
npm install
npm run build
npm start
```

Beim ersten Start wird automatisch `config.json` erzeugt.

Danach:

- Stage-Anzeige: [http://localhost:8080/timer](http://localhost:8080/timer)
- Operator UI: [http://localhost:8080/operator](http://localhost:8080/operator)
- Clock: [http://localhost:8080/clock](http://localhost:8080/clock)
- Health: [http://localhost:8080/health](http://localhost:8080/health)

## Companion Setup

In Bitfocus Companion das vorhandene Modul `irisdown-countdowntimer` verwenden.

- Host/IP: IP-Adresse des Rechners oder Raspberry Pi
- Port: `61002`

Die Anwendung antwortet auf:

```text
VERSION
UPDATES ON
UPDATEMODE 2
GO
PAUSE
TOGGLEPAUSE
RESET
RESET <time>
JOG <minutes>
MESSAGE "<text>"
MESSAGE CLEAR
DISPLAY TIMER
DISPLAY CLOCK
DISPLAY BLACK
DISPLAY TEST
```

`RESET` akzeptiert:

- `RESET 5` als 5 Minuten
- `RESET 01:30` als 1 Minute 30 Sekunden
- `RESET 00:05:00` als 5 Minuten

Unparsebare Werte, etwa nicht ersetzte Variablen, werden robust abgelehnt und veraendern den Timer nicht.

## HTTP API

### `GET /api/state`

Gibt den vollstaendigen Zustand zurueck:

```json
{
  "time": "+00:04:55",
  "durationSeconds": 300,
  "remainingSeconds": 295,
  "elapsedSeconds": 5,
  "progress": 0.0167,
  "state": "PLAYING",
  "display": "TIMER",
  "message": {
    "active": false,
    "text": ""
  }
}
```

Zusaetzlich enthaelt die Antwort `time_hm`, `time_h`, `time_m`, `time_s`, Konfigurationsauszuege und Server-/Client-Infos.

### `POST /api/command`

Alle TCP-Kommandos sind auch per HTTP nutzbar:

```bash
curl -X POST http://localhost:8080/api/command \
  -H "Content-Type: application/json" \
  -d '{"command":"RESET","value":"00:05:00"}'
```

Weitere Beispiele:

```json
{ "command": "GO" }
{ "command": "PAUSE" }
{ "command": "JOG", "value": "-1" }
{ "command": "MESSAGE", "value": "Naechster Programmpunkt: Cafe Buehne" }
{ "command": "MESSAGE", "value": "CLEAR" }
{ "command": "DISPLAY", "value": "TEST" }
```

### `PATCH /api/config`

Aktualisiert Anzeigeoptionen aus der Operator-Oberflaeche:

```json
{
  "display": {
    "showProgressBar": true,
    "warningThresholdPercent": 80,
    "dangerThresholdPercent": 95,
    "background": {
      "mode": "user",
      "color": "#000000",
      "alpha": 0.8
    },
    "testPattern": {
      "borderWidth": 5,
      "borderColor": "#00ff00"
    }
  }
}
```

### `POST /api/presets`

Legt ein Operator-Preset an oder ersetzt ein Preset mit gleichem Label:

```json
{ "label": "Talk 12", "duration": "00:12:00" }
```

Wenn `label` leer ist, wird aus der Dauer ein Name erzeugt, zum Beispiel `00:12:00` -> `12 Min`.

## Konfiguration

`config.json`:

```json
{
  "server": {
    "httpPort": 8080,
    "tcpPort": 61002,
    "host": "0.0.0.0"
  },
  "timer": {
    "defaultDuration": "00:05:00",
    "overrunMode": "negative",
    "autoStopAtZero": false,
    "restoreState": true,
    "resumeRunningOnStart": false
  },
  "display": {
    "title": "Stage Timer",
    "next": "",
    "showTitle": false,
    "showProgressBar": true,
    "showSeconds": true,
    "showDate": true,
    "showSign": true,
    "hideZeroHours": false,
    "clockFormat": "24",
    "warningThresholdPercent": 80,
    "dangerThresholdPercent": 95,
    "theme": "dark",
    "background": {
      "mode": "gradient",
      "color": "#05070a",
      "alpha": 0.82
    },
    "testPattern": {
      "borderWidth": 5,
      "borderColor": "#00ff00"
    },
    "presets": [
      { "label": "1 min", "duration": "00:01:00" },
      { "label": "2 min", "duration": "00:02:00" },
      { "label": "3 min", "duration": "00:03:00" },
      { "label": "4 min", "duration": "00:04:00" },
      { "label": "5 min", "duration": "00:05:00" },
      { "label": "10 min", "duration": "00:10:00" },
      { "label": "15 min", "duration": "00:15:00" },
      { "label": "20 min", "duration": "00:20:00" },
      { "label": "25 min", "duration": "00:25:00" },
      { "label": "30 min", "duration": "00:30:00" },
      { "label": "35 min", "duration": "00:35:00" },
      { "label": "40 min", "duration": "00:40:00" },
      { "label": "45 min", "duration": "00:45:00" },
      { "label": "50 min", "duration": "00:50:00" },
      { "label": "55 min", "duration": "00:55:00" },
      { "label": "60 min", "duration": "01:00:00" }
    ],
    "colors": {
      "playing": "#2fd16b",
      "paused": "#ffd166",
      "stopped": "#6ba4ff",
      "warning": "#ff9f1c",
      "danger": "#ff2d2d",
      "overrun": "#ff4d5e"
    }
  }
}
```

`display.background.mode`:

- `gradient`: dunkle Verlaufsgrafik
- `black`: komplett schwarzer Hintergrund
- `user`: konfigurierbare HEX-Farbe mit Alpha-Wert

`timer.overrunMode`:

- `negative`: Timer laeuft unter 0 weiter, Status bleibt `PLAYING`
- `stop`: Timer stoppt bei `+00:00:00`, Status wird `STOPPED`
- `hold`: aktuell wie `stop`, als expliziter Konfigurationswert fuer spaetere Varianten vorhanden

## Raspberry Pi Kiosk

Getestetes Ziel: Raspberry Pi OS auf Raspberry Pi 4 oder neuer.

Kurzform:

```bash
sudo apt update
sudo apt install -y nodejs npm chromium-browser
git clone <repo-url>
cd stage-timer-http-irisdown-compatible
npm install
npm run build
npm start
```

Kioskstart:

```bash
chromium-browser --kiosk --noerrdialogs --disable-infobars http://localhost:8080/timer
```

Im Ordner `scripts/` liegen Vorlagen fuer systemd und Autostart:

- `stage-timer-http.service`
- `kiosk-autostart.desktop`
- `install-raspberry-pi.sh`

Die Pfade in der Service-Datei an deinen Installationspfad und User anpassen, dann:

```bash
sudo cp scripts/stage-timer-http.service /etc/systemd/system/stage-timer-http.service
sudo systemctl daemon-reload
sudo systemctl enable --now stage-timer-http.service
```

Fuer Desktop-Autostart:

```bash
mkdir -p ~/.config/autostart
cp scripts/kiosk-autostart.desktop ~/.config/autostart/stage-timer-kiosk.desktop
```

## Windows

```powershell
npm install
npm run build
npm start
```

Browseranzeige:

```text
http://localhost:8080/timer
```

Companion verbindet sich auf die IP-Adresse des Windows-Rechners, Port `61002`.

Optional kann spaeter mit Werkzeugen wie `pkg`, `nexe` oder einem eigenen Installer eine ausfuehrbare Datei gebaut werden. Die Anwendung selbst setzt das nicht voraus.

## Tests

```bash
npm test
```

Abdeckung:

- Start, Pause, Resume, Reset, Jog, Ueberlauf
- Reset mit Minutenwert, `MM:SS`, `HH:MM:SS`
- Message setzen/loeschen mit UTF-8
- Displaymoduswechsel
- TCP-Protokoll inklusive `VERSION`, `UPDATES ON`, `UPDATEMODE 2`, Statusupdate-Format
- HTTP `/api/state`, `/api/command`, `/api/config`, `/api/presets`, `/health`
- Frontend-Ziele fuer Timer, Progressbar, Warnfarben, Black-Modus, Clock ohne Countdownstatus, Testbild, Message und Verbindungsabbruch

## Projektstruktur

```text
src/
  config.ts        JSON-Konfiguration
  timer.ts         driftarme Timerlogik
  protocol.ts      Irisdown/Companion-Kommandos
  tcpServer.ts     TCP-Port 61002
  httpServer.ts    HTTP/API/static routes
  webSocketHub.ts  WebSocket-Liveupdates
public/
  timer.html
  clock.html
  operator.html
  styles.css
  display.js
  operator.js
tests/
scripts/
```

## Lizenz

MIT
