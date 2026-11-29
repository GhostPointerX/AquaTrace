/**
 * ShipTrack — Live AIS Vessel Tracker
 * Main Server Entry Point
 */

const path = require('path');
const http = require('http');
const express = require('express');
const cors = require('cors');
const { WebSocketServer } = require('ws');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });
require('dotenv').config({ path: path.resolve(__dirname, '../../.env') });

const apiRoutes = require('./routes/api');
const broadcastService = require('./services/broadcast-service');
const aisProvider = require('./providers/ais-stream');

// Public path prefix this service is mounted under when deployed as a Vercel
// service (see the `/live/(.*)` rewrite in the root vercel.json). Vercel forwards
// the original request path, so every route is served both at the root (for
// local `npm start` on :3001) and under this prefix.
const BASE_PATH = '/live';

// Initialize Express
const app = express();
app.use(cors());
app.use(express.json());

// `/live` -> `/live/` so relative asset/API URLs in index.html resolve under the prefix
app.use((req, res, next) => {
  if (req.path !== BASE_PATH) return next();
  const qIndex = req.originalUrl.indexOf('?');
  const query = qIndex === -1 ? '' : req.originalUrl.slice(qIndex);
  res.redirect(301, `${BASE_PATH}/${query}`);
});

const site = express.Router();

// Public static assets (MapLibre UI, styles, icons)
const publicDir = path.resolve(__dirname, '../public');
site.use(express.static(publicDir));

// Mount REST API
site.use('/api/v1', apiRoutes);

// Fallback to index.html for SPA client navigation
site.get('{*path}', (req, res, next) => {
  if (req.path.startsWith('/api/') || req.path.startsWith('/ws')) {
    return next();
  }
  res.sendFile(path.join(publicDir, 'index.html'));
});

app.use(BASE_PATH, site);
// Root mount for local use; skip prefixed paths so unknown /live/api/* routes 404
app.use((req, res, next) =>
  req.path.startsWith(`${BASE_PATH}/`) ? next() : site(req, res, next));

// Create HTTP & WebSocket server (WebSocket accepted on /ws and /live/ws)
const server = http.createServer(app);
const wss = new WebSocketServer({ noServer: true });
const WS_PATHS = new Set(['/ws', `${BASE_PATH}/ws`]);
server.on('upgrade', (req, socket, head) => {
  const { pathname } = new URL(req.url, 'http://localhost');
  if (!WS_PATHS.has(pathname)) {
    socket.destroy();
    return;
  }
  wss.handleUpgrade(req, socket, head, (ws) => wss.emit('connection', ws, req));
});

// Initialize WebSocket broadcasting service
broadcastService.init(wss);

// Server startup
const PORT = process.env.PORT || 3001;
server.listen(PORT, () => {
  console.log(`\n🚢 ==============================================`);
  console.log(`🚢 ShipTrack Live AIS Server v1.0.0`);
  console.log(`🚢 HTTP & API:    http://localhost:${PORT}  (also under ${BASE_PATH}/)`);
  console.log(`🚢 WebSocket:     ws://localhost:${PORT}/ws  (also ${BASE_PATH}/ws)`);
  console.log(`🚢 Environment:   ${process.env.NODE_ENV || 'development'}`);
  console.log(`🚢 ==============================================\n`);

  // Connect to upstream AIS data provider
  aisProvider.connect();
});

// Default export is the Express app (what Vercel's Express runtime looks for);
// `server` stays available for callers that need the HTTP/WebSocket server.
module.exports = app;
module.exports.server = server;
