'use strict';

const path = require('node:path');
const fs = require('node:fs');
const express = require('express');
const { createHooksRouter } = require('./routes/hooks');
const { createToolsRouter } = require('./routes/tools');
const { createDashboardRouter } = require('./routes/dashboard');

const DEFAULT_PUBLIC_DIR = path.join(__dirname, '..', 'public');

function createApp({ config, db, clock = () => new Date(), publicDir = DEFAULT_PUBLIC_DIR }) {
  const app = express();
  app.disable('x-powered-by');

  app.get('/health', (req, res) => {
    res.json({ ok: true, service: 'sakhi-backend', time: clock().toISOString() });
  });

  app.use('/hooks', createHooksRouter({ config, db, clock }));
  app.use('/tools', createToolsRouter({ config, db, clock }));
  app.use('/api', createDashboardRouter({ config, db, clock }));

  // Supervisor web UI (landing, login, dashboard). Same origin as the API.
  app.use(express.static(publicDir, { index: false, redirect: false }));
  const sendPage = (file) => (req, res, next) => {
    const fullPath = path.join(publicDir, file);
    if (!fs.existsSync(fullPath)) return next();
    res.set('Cache-Control', 'no-cache');
    return res.sendFile(fullPath);
  };
  app.get('/', sendPage('landing.html'));
  app.get('/landing', sendPage('landing.html'));
  app.get('/login', sendPage('login.html'));
  // Same-origin dashboard config. The dashboard login accepts any credentials by design,
  // so the API bearer token is given to the page on the same origin.
  app.get('/dashboard/config.js', (req, res) => {
    res.set('Cache-Control', 'no-store');
    res.type('application/javascript');
    res.send(`window.SAKHI_CONFIG = ${JSON.stringify({ dashboardToken: config.dashboardToken || '' })};`);
  });
  app.get(/^\/dashboard(?:\/.*)?$/, sendPage('dashboard.html'));

  app.use((req, res) => {
    res.status(404).json({ ok: false, error: 'not_found' });
  });

  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    if (err && (err.type === 'entity.parse.failed' || err instanceof SyntaxError)) {
      res.status(400).json({ ok: false, error: 'invalid_json' });
      return;
    }
    if (err && err.type === 'entity.too.large') {
      res.status(413).json({ ok: false, error: 'payload_too_large' });
      return;
    }
    res.status(500).json({ ok: false, error: 'internal_error' });
  });

  return app;
}

module.exports = { createApp };
