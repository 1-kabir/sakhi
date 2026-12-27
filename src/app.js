'use strict';

const express = require('express');
const { createHooksRouter } = require('./routes/hooks');
const { createToolsRouter } = require('./routes/tools');
const { createDashboardRouter } = require('./routes/dashboard');

function createApp({ config, db, clock = () => new Date() }) {
  const app = express();
  app.disable('x-powered-by');

  app.get('/health', (req, res) => {
    res.json({ ok: true, service: 'sakhi-backend', time: clock().toISOString() });
  });

  app.use('/hooks', createHooksRouter({ config, db, clock }));
  app.use('/tools', createToolsRouter({ config, db, clock }));
  app.use('/api', createDashboardRouter({ config, db, clock }));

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
