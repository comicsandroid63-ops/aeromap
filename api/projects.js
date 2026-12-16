const crypto = require('crypto');
const { getDb } = require('../lib/db');

module.exports = async (req, res) => {
  let db;
  try {
    db = getDb();
  } catch (e) {
    return res.status(503).json({ error: 'Database not configured' });
  }

  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, PUT, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') return res.status(200).end();

  // Parse body safely
  let body = req.body;
  if (typeof body === 'string') {
    try {
      body = JSON.parse(body);
    } catch (_) {
      body = {};
    }
  } else if (!body && (req.method === 'POST' || req.method === 'PATCH' || req.method === 'PUT')) {
    try {
      const buffers = [];
      for await (const chunk of req) {
        buffers.push(chunk);
      }
      const raw = Buffer.concat(buffers).toString('utf8');
      body = raw ? JSON.parse(raw) : {};
    } catch (_) {
      body = {};
    }
  }
  body = body || {};

  // Extract path info robustly for both Express and Vercel serverless
  const rawUrl = req.url || '';
  const urlPath = (req.path || rawUrl.split('?')[0] || '').replace(/\/+$/, '');

  // Handle /api/geovisors via projects.js to stay within Vercel's 12-function Hobby limit
  if (req.query?.resource === 'geovisors' || urlPath.endsWith('/geovisors')) {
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
    const safeJson = (v, fb) => {
      if (v == null) return fb;
      if (typeof v === 'object') return v;
      try { return JSON.parse(v); } catch (_) { return fb; }
    };
    const fmtGeo = (r) => {
      const cfg = safeJson(r.config, {});
      return {
        id: r.id,
        ownerId: r.user_id,
        user_id: r.user_id,
        projectId: r.project_id || null,
        title: r.title || 'Geovisor',
        description: r.description || '',
        isPublic: Number(r.is_public) === 1,
        config: cfg,
        layers: safeJson(r.layers_json, []),
        center: cfg.center || [10.46, -73.25],
        zoom: cfg.zoom != null ? cfg.zoom : 11,
        basemap: cfg.basemap || 'carto_dark',
        createdAt: r.created_at,
        updatedAt: r.updated_at
      };
    };

    try {
      if (req.method === 'GET') {
        const { id, user_id, viewer } = req.query || {};
        if (id) {
          const { rows } = await db.execute({ sql: 'SELECT * FROM geovisors WHERE id = ?', args: [id] });
          if (!rows || rows.length === 0) return res.status(404).json({ error: 'not_found' });
          const row = rows[0];
          const isPublic = Number(row.is_public) === 1;
          const isOwner = Boolean(user_id && user_id !== 'guest' && user_id === row.user_id);
          if (viewer === '1' && !isPublic && !isOwner) {
            const cfg = safeJson(row.config, {});
            return res.status(403).json({ error: 'private', isPublic: false, title: row.title || 'Geovisor Privado', orgName: cfg.orgName || '' });
          }
          return res.status(200).json(fmtGeo(row));
        }
        if (user_id) {
          const { rows } = await db.execute({ sql: 'SELECT * FROM geovisors WHERE user_id = ? ORDER BY updated_at DESC', args: [user_id] });
          return res.status(200).json((rows || []).map(fmtGeo));
        }
        return res.status(400).json({ error: 'id or user_id required' });
      }
      if (req.method === 'POST') {
        const id = body.id || ('geo_' + crypto.randomUUID().replace(/-/g, '').slice(0, 12));
        const userId = body.user_id || body.ownerId || 'guest';
        const projectId = body.projectId || body.project_id || null;
        const cfgObj = {
          ...(body.config || {}),
          center: body.center || body.config?.center || [10.46, -73.25],
          zoom: body.zoom != null ? body.zoom : (body.config?.zoom != null ? body.config.zoom : 11),
          basemap: body.basemap || body.config?.basemap || 'carto_dark'
        };
        await db.execute({
          sql: `INSERT INTO geovisors (id, user_id, project_id, title, description, is_public, config, layers_json, created_at, updated_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, datetime('now'), datetime('now'))
                ON CONFLICT(id) DO UPDATE SET
                  title = excluded.title, description = excluded.description, is_public = excluded.is_public,
                  config = excluded.config, layers_json = excluded.layers_json, updated_at = datetime('now')`,
          args: [id, userId, projectId, body.title || 'Geovisor', body.description || '', body.isPublic ? 1 : 0, JSON.stringify(cfgObj), JSON.stringify(Array.isArray(body.layers) ? body.layers : [])]
        });
        const { rows } = await db.execute({ sql: 'SELECT * FROM geovisors WHERE id = ?', args: [id] });
        return res.status(200).json(fmtGeo(rows[0]));
      }
      if (req.method === 'PATCH' || req.method === 'PUT') {
        const id = req.query?.id || body.id;
        if (!id) return res.status(400).json({ error: 'id required' });
        const fields = [], args = [];
        if (body.isPublic !== undefined) { fields.push('is_public = ?'); args.push(body.isPublic ? 1 : 0); }
        if (body.title !== undefined) { fields.push('title = ?'); args.push(body.title); }
        if (body.description !== undefined) { fields.push('description = ?'); args.push(body.description); }
        if (body.config !== undefined) { fields.push('config = ?'); args.push(JSON.stringify(body.config)); }
        if (body.layers !== undefined) { fields.push('layers_json = ?'); args.push(JSON.stringify(body.layers)); }
        fields.push("updated_at = datetime('now')");
        args.push(id);
        await db.execute({ sql: `UPDATE geovisors SET ${fields.join(', ')} WHERE id = ?`, args });
        const updated = await db.execute({ sql: 'SELECT * FROM geovisors WHERE id = ?', args: [id] });
        if (!updated.rows?.length) return res.status(404).json({ error: 'Geovisor no encontrado' });
        return res.status(200).json(fmtGeo(updated.rows[0]));
      }
      if (req.method === 'PATCH' || req.method === 'PUT') {
    const id = req.query?.id || body.id;
    if (!id) return res.status(400).json({ error: 'id required' });
    try {
      const { rows } = await db.execute({ sql: 'SELECT * FROM projects WHERE id = ?', args: [id] });
      if (!rows || rows.length === 0) return res.status(404).json({ error: 'Proyecto no encontrado' });
      const row = rows[0];
      let existingCfg = {};
      try { existingCfg = typeof row.config === 'string' ? JSON.parse(row.config) : (row.config || {}); } catch (_) {}

      const fields = [];
      const args = [];
      if (body.name !== undefined) { fields.push('name = ?'); args.push(body.name); }
      if (body.description !== undefined) { fields.push('description = ?'); args.push(body.description); }
      if (body.config && typeof body.config === 'object') {
        const mergedCfg = { ...existingCfg, ...body.config };
        fields.push('config = ?');
        args.push(JSON.stringify(mergedCfg));
      } else if (body.lastView && typeof body.lastView === 'object') {
        const mergedCfg = { ...existingCfg, lastView: body.lastView };
        fields.push('config = ?');
        args.push(JSON.stringify(mergedCfg));
      }
      if (fields.length === 0) {
        return res.status(200).json({ ...row, config: existingCfg });
      }
      fields.push("updated_at = datetime('now')");
      args.push(id);
      await db.execute({ sql: `UPDATE projects SET ${fields.join(', ')} WHERE id = ?`, args });
      const updated = await db.execute({ sql: 'SELECT * FROM projects WHERE id = ?', args: [id] });
      const uRow = updated.rows[0];
      return res.status(200).json({
        ...uRow,
        config: typeof uRow.config === 'string' ? JSON.parse(uRow.config) : uRow.config
      });
    } catch (e) {
      return res.status(500).json({ error: e.message });
    }
  }

  if (req.method === 'DELETE') {
        const id = req.query?.id || body.id;
        if (!id) return res.status(400).json({ error: 'id required' });
        await db.execute({ sql: 'DELETE FROM geovisors WHERE id = ?', args: [id] });
        return res.status(200).json({ success: true });
      }
      return res.status(405).json({ error: 'Method not allowed' });
    } catch (e) {
      return res.status(500).json({ error: e.message });
    }
  }

  const isShareVerify = urlPath.endsWith('/share/verify');
  const isShare = !isShareVerify && urlPath.endsWith('/share');

  if (req.method === 'GET') {
    // Endpoint de colaboración: verificar token de compartir
    if (isShareVerify) {
      const { token } = req.query;
      if (!token) return res.status(400).json({ error: 'token required' });
      try {
        const { rows } = await db.execute({ sql: 'SELECT id, user_id, name, description, config FROM projects', args: [] });
        const match = rows.find(r => {
          try {
            const cfg = typeof r.config === 'string' ? JSON.parse(r.config) : (r.config || {});
            return cfg.share_token === token;
          } catch (e) { return false; }
        });
        if (!match) return res.status(404).json({ error: 'Enlace de compartir inválido o revocado' });
        return res.status(200).json({
          id: match.id,
          name: match.name,
          description: match.description
        });
      } catch (e) {
        return res.status(500).json({ error: e.message });
      }
    }

    // Endpoint de colaboración: abrir proyecto ajeno por id (dueño o compartido)
    const { id, user_id: currentUid } = req.query;
    if (id) {
      const { rows } = await db.execute({
        sql: 'SELECT * FROM projects WHERE id = ?',
        args: [id]
      });
      if (rows.length === 0) return res.status(404).json({ error: 'Proyecto no encontrado' });
      const row = rows[0];

      // Si se pasa user_id y es un invitado, agregarlo a project_members
      if (currentUid && currentUid !== 'guest' && currentUid !== row.user_id) {
        try {
          await db.execute({
            sql: "INSERT OR IGNORE INTO project_members (project_id, user_id, role) VALUES (?, ?, 'collaborator')",
            args: [id, currentUid]
          });
        } catch (_) {}
      }

      return res.status(200).json({
        ...row,
        config: typeof row.config === 'string' ? JSON.parse(row.config) : row.config
      });
    }

    const { user_id } = req.query;
    let rows = [];

    if (user_id && user_id !== 'guest') {
      try {
        const query = `
          SELECT p.*, 
            CASE WHEN p.user_id = ? THEN 'owner' ELSE 'member' END as access_role
          FROM projects p
          WHERE p.user_id = ?
             OR p.id IN (SELECT project_id FROM project_members WHERE user_id = ?)
          ORDER BY p.updated_at DESC
        `;
        const result = await db.execute({ sql: query, args: [user_id, user_id, user_id] });
        rows = result.rows || [];
      } catch (err) {
        console.warn('[Projects] Fallback query:', err.message);
        const result = await db.execute({ sql: "SELECT *, 'owner' as access_role FROM projects WHERE user_id = ? ORDER BY updated_at DESC", args: [user_id] });
        rows = result.rows || [];
      }
    } else if (user_id === 'guest') {
      const query = "SELECT *, 'owner' as access_role FROM projects WHERE user_id = 'guest' OR user_id = '00000000-0000-0000-0000-000000000000' OR user_id IS NULL ORDER BY updated_at DESC";
      const result = await db.execute({ sql: query, args: [] });
      rows = result.rows || [];
    } else {
      const query = "SELECT *, 'owner' as access_role FROM projects ORDER BY updated_at DESC";
      const result = await db.execute({ sql: query, args: [] });
      rows = result.rows || [];
    }

    const data = rows.map(row => ({
      ...row,
      config: typeof row.config === 'string' ? JSON.parse(row.config) : row.config
    }));

    return res.status(200).json(data);
  }

  if (req.method === 'POST' && isShare) {
    const { id } = body;
    if (!id) return res.status(400).json({ error: 'id required' });
    const { rows } = await db.execute({
      sql: 'SELECT * FROM projects WHERE id = ?',
      args: [id]
    });
    if (rows.length === 0) return res.status(404).json({ error: 'Proyecto no encontrado' });
    const row = rows[0];
    let cfg = {};
    try { cfg = typeof row.config === 'string' ? JSON.parse(row.config) : (row.config || {}); } catch (e) {}
    if (!cfg.share_token) {
      cfg.share_token = crypto.randomUUID().replace(/-/g, '').slice(0, 12);
      await db.execute({
        sql: "UPDATE projects SET config = ?, updated_at = datetime('now') WHERE id = ?",
        args: [JSON.stringify(cfg), id]
      });
    }
    return res.status(200).json({ share_token: cfg.share_token, id });
  }

  if (req.method === 'POST') {
    let { user_id, name, description, config } = body;
    user_id = user_id || 'guest';
    if (!name) return res.status(400).json({ error: 'name required' });
    
    const id = crypto.randomUUID();
    const configStr = JSON.stringify(config || {});
    
    await db.execute({
      sql: `INSERT INTO projects (id, user_id, name, description, config) VALUES (?, ?, ?, ?, ?)`,
      args: [id, user_id, name, description || '', configStr]
    });
    
    const { rows } = await db.execute({
      sql: 'SELECT * FROM projects WHERE id = ?',
      args: [id]
    });
    
    const project = {
      ...rows[0],
      config: typeof rows[0].config === 'string' ? JSON.parse(rows[0].config) : rows[0].config
    };
    
    return res.status(201).json(project);
  }

  if (req.method === 'PATCH' || req.method === 'PUT') {
    const id = req.query?.id || body.id;
    if (!id) return res.status(400).json({ error: 'id required' });
    try {
      const { rows } = await db.execute({ sql: 'SELECT * FROM projects WHERE id = ?', args: [id] });
      if (!rows || rows.length === 0) return res.status(404).json({ error: 'Proyecto no encontrado' });
      const row = rows[0];
      let existingCfg = {};
      try { existingCfg = typeof row.config === 'string' ? JSON.parse(row.config) : (row.config || {}); } catch (_) {}

      const fields = [];
      const args = [];
      if (body.name !== undefined) { fields.push('name = ?'); args.push(body.name); }
      if (body.description !== undefined) { fields.push('description = ?'); args.push(body.description); }
      if (body.config && typeof body.config === 'object') {
        const mergedCfg = { ...existingCfg, ...body.config };
        fields.push('config = ?');
        args.push(JSON.stringify(mergedCfg));
      } else if (body.lastView && typeof body.lastView === 'object') {
        const mergedCfg = { ...existingCfg, lastView: body.lastView };
        fields.push('config = ?');
        args.push(JSON.stringify(mergedCfg));
      }
      if (fields.length === 0) {
        return res.status(200).json({ ...row, config: existingCfg });
      }
      fields.push("updated_at = datetime('now')");
      args.push(id);
      await db.execute({ sql: `UPDATE projects SET ${fields.join(', ')} WHERE id = ?`, args });
      const updated = await db.execute({ sql: 'SELECT * FROM projects WHERE id = ?', args: [id] });
      const uRow = updated.rows[0];
      return res.status(200).json({
        ...uRow,
        config: typeof uRow.config === 'string' ? JSON.parse(uRow.config) : uRow.config
      });
    } catch (e) {
      return res.status(500).json({ error: e.message });
    }
  }

  if (req.method === 'DELETE') {
    const { id } = req.query;
    if (!id) return res.status(400).json({ error: 'id required' });
    
    await db.execute({
      sql: 'DELETE FROM projects WHERE id = ?',
      args: [id]
    });

    try {
      await db.execute({
        sql: 'DELETE FROM project_members WHERE project_id = ?',
        args: [id]
      });
    } catch (_) {}
    
    return res.status(200).json({ success: true });
  }

  res.status(405).json({ error: 'Method not allowed' });
};
