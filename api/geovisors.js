const crypto = require('crypto');
const { getDb } = require('../lib/db');

let _tableEnsured = false;

async function ensureGeovisorsTable(db) {
  if (_tableEnsured) return;
  await db.execute(`
    CREATE TABLE IF NOT EXISTS geovisors (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      project_id TEXT,
      title TEXT NOT NULL,
      description TEXT DEFAULT '',
      is_public INTEGER DEFAULT 0,
      config TEXT DEFAULT '{}',
      layers_json TEXT DEFAULT '[]',
      created_at TEXT DEFAULT (datetime('now')),
      updated_at TEXT DEFAULT (datetime('now'))
    )
  `);
  _tableEnsured = true;
}

function safeParseJson(val, fallback) {
  if (val == null) return fallback;
  if (typeof val === 'object') return val;
  try {
    return JSON.parse(val);
  } catch (_) {
    return fallback;
  }
}

function formatGeovisorRow(row) {
  const cfg = safeParseJson(row.config, {});
  const layers = safeParseJson(row.layers_json, []);
  return {
    id: row.id,
    ownerId: row.user_id,
    user_id: row.user_id,
    projectId: row.project_id || null,
    title: row.title || 'Geovisor',
    description: row.description || '',
    isPublic: Number(row.is_public) === 1,
    config: cfg,
    layers,
    center: cfg.center || [10.46, -73.25],
    zoom: cfg.zoom != null ? cfg.zoom : 11,
    basemap: cfg.basemap || 'carto_dark',
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

module.exports = async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, PUT, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') return res.status(200).end();

  let db;
  try {
    db = getDb();
    await ensureGeovisorsTable(db);
  } catch (e) {
    return res.status(503).json({ error: 'Database not configured', detail: e.message });
  }

  let body = req.body;
  if (typeof body === 'string') {
    try { body = JSON.parse(body); } catch (_) { body = {}; }
  } else if (!body && (req.method === 'POST' || req.method === 'PATCH' || req.method === 'PUT')) {
    try {
      const buffers = [];
      for await (const chunk of req) buffers.push(chunk);
      const raw = Buffer.concat(buffers).toString('utf8');
      body = raw ? JSON.parse(raw) : {};
    } catch (_) {
      body = {};
    }
  }
  body = body || {};

  try {
    if (req.method === 'GET') {
      const { id, user_id, viewer } = req.query || {};
      if (id) {
        const { rows } = await db.execute({
          sql: 'SELECT * FROM geovisors WHERE id = ?',
          args: [id]
        });
        if (!rows || rows.length === 0) {
          return res.status(404).json({ error: 'not_found', message: 'Geovisor no encontrado' });
        }
        const row = rows[0];
        const isPublic = Number(row.is_public) === 1;
        const isOwner = Boolean(user_id && user_id !== 'guest' && user_id === row.user_id);

        if (viewer === '1' && !isPublic && !isOwner) {
          const cfg = safeParseJson(row.config, {});
          return res.status(403).json({
            error: 'private',
            isPublic: false,
            title: row.title || 'Geovisor Privado',
            orgName: cfg.orgName || ''
          });
        }

        return res.status(200).json(formatGeovisorRow(row));
      }

      if (user_id) {
        const { rows } = await db.execute({
          sql: 'SELECT * FROM geovisors WHERE user_id = ? ORDER BY updated_at DESC',
          args: [user_id]
        });
        return res.status(200).json((rows || []).map(formatGeovisorRow));
      }

      return res.status(400).json({ error: 'id or user_id required' });
    }

    if (req.method === 'POST') {
      const id = body.id || ('geo_' + crypto.randomUUID().replace(/-/g, '').slice(0, 12));
      const userId = body.user_id || body.ownerId || 'guest';
      const projectId = body.projectId || body.project_id || null;
      const title = body.title || 'Geovisor';
      const description = body.description || '';
      const isPublic = body.isPublic ? 1 : 0;
      const configObj = {
        ...(body.config || {}),
        center: body.center || body.config?.center || [10.46, -73.25],
        zoom: body.zoom != null ? body.zoom : (body.config?.zoom != null ? body.config.zoom : 11),
        basemap: body.basemap || body.config?.basemap || 'carto_dark'
      };
      const layersJson = JSON.stringify(Array.isArray(body.layers) ? body.layers : []);
      const configJson = JSON.stringify(configObj);

      await db.execute({
        sql: `
          INSERT INTO geovisors (id, user_id, project_id, title, description, is_public, config, layers_json, created_at, updated_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, datetime('now'), datetime('now'))
          ON CONFLICT(id) DO UPDATE SET
            title = excluded.title,
            description = excluded.description,
            is_public = excluded.is_public,
            config = excluded.config,
            layers_json = excluded.layers_json,
            updated_at = datetime('now')
        `,
        args: [id, userId, projectId, title, description, isPublic, configJson, layersJson]
      });

      const { rows } = await db.execute({ sql: 'SELECT * FROM geovisors WHERE id = ?', args: [id] });
      return res.status(200).json(formatGeovisorRow(rows[0]));
    }

    if (req.method === 'PATCH' || req.method === 'PUT') {
      const id = req.query?.id || body.id;
      if (!id) return res.status(400).json({ error: 'id required' });

      const { rows } = await db.execute({ sql: 'SELECT * FROM geovisors WHERE id = ?', args: [id] });
      if (!rows || rows.length === 0) return res.status(404).json({ error: 'Geovisor no encontrado' });

      const fields = [];
      const args = [];
      if (body.isPublic !== undefined) {
        fields.push('is_public = ?');
        args.push(body.isPublic ? 1 : 0);
      }
      if (body.title !== undefined) {
        fields.push('title = ?');
        args.push(body.title);
      }
      if (body.description !== undefined) {
        fields.push('description = ?');
        args.push(body.description);
      }
      if (body.config !== undefined) {
        fields.push('config = ?');
        args.push(JSON.stringify(body.config));
      }
      if (body.layers !== undefined) {
        fields.push('layers_json = ?');
        args.push(JSON.stringify(body.layers));
      }
      fields.push("updated_at = datetime('now')");
      args.push(id);

      await db.execute({
        sql: `UPDATE geovisors SET ${fields.join(', ')} WHERE id = ?`,
        args
      });

      const updated = await db.execute({ sql: 'SELECT * FROM geovisors WHERE id = ?', args: [id] });
      return res.status(200).json(formatGeovisorRow(updated.rows[0]));
    }

    if (req.method === 'DELETE') {
      const id = req.query?.id || body.id;
      if (!id) return res.status(400).json({ error: 'id required' });
      await db.execute({ sql: 'DELETE FROM geovisors WHERE id = ?', args: [id] });
      return res.status(200).json({ success: true });
    }

    return res.status(405).json({ error: 'Method not allowed' });
  } catch (err) {
    console.error('[API Geovisors] Error:', err);
    return res.status(500).json({ error: err.message || 'Internal server error' });
  }
};
