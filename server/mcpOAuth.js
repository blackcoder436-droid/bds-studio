import crypto from 'crypto';
import path from 'path';
import { createDiskStore } from './store.js';

function timingSafeStrEqual(a, b) {
  const ba = Buffer.from(String(a || ''), 'utf8');
  const bb = Buffer.from(String(b || ''), 'utf8');
  if (ba.length === 0 || ba.length !== bb.length) return false;
  return crypto.timingSafeEqual(ba, bb);
}

function escapeHtml(s) {
  return String(s || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function getBaseUrl(req) {
  const envUrl = (process.env.PUBLIC_BASE_URL || '').trim().replace(/\/+$/, '');
  if (envUrl) return envUrl;
  const proto = String(req.headers['x-forwarded-proto'] || req.protocol || 'http').split(',')[0].trim();
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || 'localhost:3456').split(',')[0].trim();
  return `${proto}://${host}`;
}

function verifyPkce(codeVerifier, codeChallenge, method = 'S256') {
  if (!codeChallenge) return true;
  if (!codeVerifier) return false;
  if (method === 'plain') {
    return timingSafeStrEqual(codeVerifier, codeChallenge);
  }
  const digest = crypto.createHash('sha256').update(String(codeVerifier)).digest('base64url');
  return timingSafeStrEqual(digest, codeChallenge);
}

/**
 * Attaches MCP OAuth 2.1 (RFC 9728 + RFC 8414 + RFC 7591 Dynamic Client Registration + PKCE)
 * so Gemini Web Chat Connectors (gemini.google.com/customize/connectors) and other OAuth MCP clients
 * can connect directly to https://studio.burmesedigitalstore.com/mcp with zero API keys.
 */
export function attachMcpOAuth(app, { DATA_DIR, getAdminPassword, getMcpToken, verifyAdminCookie }) {
  const store = createDiskStore(path.join(DATA_DIR, 'mcp-oauth.json'), {
    clients: {},
    tokens: {},
    refreshTokens: {},
  });

  // Short-lived in-memory auth codes (10 min TTL)
  const authCodes = new Map();

  function loadState() {
    const s = store.read();
    return {
      clients: s.clients || {},
      tokens: s.tokens || {},
      refreshTokens: s.refreshTokens || {},
    };
  }

  function saveState(state) {
    store.write(state);
  }

  // Verify OAuth Bearer access token for /mcp
  function verifyOAuthAccessToken(token) {
    if (!token) return false;
    const state = loadState();
    const rec = state.tokens[token];
    if (!rec) return false;
    if (rec.expiresAt && Date.now() > rec.expiresAt) {
      delete state.tokens[token];
      saveState(state);
      return false;
    }
    return true;
  }

  // 1. Protected Resource Metadata (RFC 9728)
  const sendProtectedResourceMeta = (req, res) => {
    const baseUrl = getBaseUrl(req);
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      resource: `${baseUrl}/mcp`,
      authorization_servers: [baseUrl],
      bearer_methods_supported: ['header'],
      scopes_supported: ['mcp'],
      resource_name: 'Kyar Yeik Dhamma Studio MCP',
    });
  };
  app.get('/.well-known/oauth-protected-resource', sendProtectedResourceMeta);
  app.get('/.well-known/oauth-protected-resource/mcp', sendProtectedResourceMeta);

  // 2. Authorization Server Metadata (RFC 8414)
  const sendAuthServerMeta = (req, res) => {
    const baseUrl = getBaseUrl(req);
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      issuer: baseUrl,
      authorization_endpoint: `${baseUrl}/oauth/authorize`,
      token_endpoint: `${baseUrl}/oauth/token`,
      registration_endpoint: `${baseUrl}/oauth/register`,
      response_types_supported: ['code'],
      response_modes_supported: ['query'],
      grant_types_supported: ['authorization_code', 'refresh_token'],
      token_endpoint_auth_methods_supported: ['none', 'client_secret_post', 'client_secret_basic'],
      code_challenge_methods_supported: ['S256', 'plain'],
      scopes_supported: ['mcp'],
    });
  };
  app.get('/.well-known/oauth-authorization-server', sendAuthServerMeta);
  app.get('/.well-known/openid-configuration', sendAuthServerMeta);

  // 3. Dynamic Client Registration (RFC 7591)
  app.post('/oauth/register', (req, res) => {
    const body = req.body || {};
    const redirectUris = Array.isArray(body.redirect_uris) ? body.redirect_uris.filter(Boolean) : [];
    const clientName = String(body.client_name || 'MCP Client').slice(0, 120);
    const authMethod = String(body.token_endpoint_auth_method || 'client_secret_post');

    const clientId = `mcp_cli_${crypto.randomBytes(12).toString('hex')}`;
    const clientSecret = authMethod === 'none' ? '' : `mcp_sec_${crypto.randomBytes(24).toString('hex')}`;
    const issuedAt = Math.floor(Date.now() / 1000);

    const state = loadState();
    state.clients[clientId] = {
      client_id: clientId,
      client_secret: clientSecret,
      client_name: clientName,
      redirect_uris: redirectUris,
      token_endpoint_auth_method: authMethod,
      created_at: new Date().toISOString(),
    };
    saveState(state);

    res.status(201).json({
      client_id: clientId,
      ...(clientSecret ? { client_secret: clientSecret, client_secret_expires_at: 0 } : {}),
      client_id_issued_at: issuedAt,
      client_name: clientName,
      redirect_uris: redirectUris,
      grant_types: ['authorization_code', 'refresh_token'],
      response_types: ['code'],
      token_endpoint_auth_method: authMethod,
    });
  });

  // 4. Authorization Consent Page (GET /oauth/authorize)
  function renderConsentHtml({
    clientName,
    clientId,
    redirectUri,
    stateParam,
    codeChallenge,
    codeChallengeMethod,
    scope,
    needsPassword,
    errorMsg = '',
  }) {
    let redirectHost = redirectUri;
    try {
      redirectHost = new URL(redirectUri).host;
    } catch {}
    return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Authorize MCP — ကြာရိပ်ဓမ္မ Studio</title>
  <style>
    body { margin:0; min-height:100vh; display:flex; align-items:center; justify-content:center; background:#09090d; color:#f4f4f8; font-family:system-ui,-apple-system,sans-serif; padding:16px; }
    .card { width:100%; max-width:420px; background:#14141d; border:1px solid #2b2b3a; border-radius:14px; padding:24px; box-shadow:0 20px 60px rgba(0,0,0,0.6); }
    h1 { margin:0 0 6px; font-size:18px; color:#f5c26b; }
    p { margin:0 0 14px; font-size:13px; color:#a1a1b5; line-height:1.5; }
    .box { background:#0c0c12; border:1px solid #252534; border-radius:8px; padding:10px 12px; font-size:12px; margin-bottom:16px; color:#d4d4e4; }
    .box div { margin:4px 0; word-break:break-all; }
    label { display:block; font-size:12px; color:#a1a1b5; margin-bottom:6px; }
    input[type=password] { width:100%; box-sizing:border-box; padding:10px 12px; border-radius:8px; border:1px solid #323246; background:#0c0c12; color:#fff; font-size:14px; margin-bottom:14px; }
    .err { background:rgba(239,68,68,0.14); border:1px solid #ef4444; color:#fca5a5; padding:8px 10px; border-radius:8px; font-size:12px; margin-bottom:12px; }
    .row { display:flex; gap:10px; }
    button { flex:1; padding:10px 14px; border-radius:8px; font-weight:700; font-size:13.5px; cursor:pointer; border:1px solid transparent; }
    .btn-primary { background:linear-gradient(135deg,#d97706,#f5c26b); color:#181004; }
    .btn-cancel { background:#1f1f2c; color:#cbd5e1; border-color:#323246; }
  </style>
</head>
<body>
  <div class="card">
    <h1>ကြာရိပ်ဓမ္မ Studio — Connect MCP</h1>
    <p><strong>${escapeHtml(clientName || 'Gemini Web Chat')}</strong> wants access to your Dhamma Studio MCP tools (episodes, subtitles, audio, exports).</p>
    <div class="box">
      <div><strong>Client:</strong> ${escapeHtml(clientId)}</div>
      <div><strong>Redirect:</strong> ${escapeHtml(redirectHost)}</div>
      <div><strong>Scope:</strong> ${escapeHtml(scope || 'mcp')}</div>
    </div>
    ${errorMsg ? `<div class="err">${escapeHtml(errorMsg)}</div>` : ''}
    <form method="POST" action="/oauth/authorize">
      <input type="hidden" name="client_id" value="${escapeHtml(clientId)}" />
      <input type="hidden" name="redirect_uri" value="${escapeHtml(redirectUri)}" />
      <input type="hidden" name="state" value="${escapeHtml(stateParam)}" />
      <input type="hidden" name="code_challenge" value="${escapeHtml(codeChallenge)}" />
      <input type="hidden" name="code_challenge_method" value="${escapeHtml(codeChallengeMethod)}" />
      <input type="hidden" name="scope" value="${escapeHtml(scope)}" />
      ${
        needsPassword
          ? `<label for="pw">Studio Admin Password</label>
             <input id="pw" name="password" type="password" placeholder="Enter Studio Admin Password..." required autofocus />`
          : `<p style="color:#4ade80; font-size:12px;">✅ Already signed in as Studio Admin.</p>`
      }
      <div class="row">
        <button type="submit" name="decision" value="deny" class="btn-cancel">Cancel</button>
        <button type="submit" name="decision" value="approve" class="btn-primary">Authorize &amp; Connect</button>
      </div>
    </form>
  </div>
</body>
</html>`;
  }

  app.get('/oauth/authorize', (req, res) => {
    const clientId = String(req.query.client_id || '').trim();
    const redirectUri = String(req.query.redirect_uri || '').trim();
    const stateParam = String(req.query.state || '');
    const codeChallenge = String(req.query.code_challenge || '');
    const codeChallengeMethod = String(req.query.code_challenge_method || 'S256');
    const scope = String(req.query.scope || 'mcp');

    if (!clientId || !redirectUri) {
      return res.status(400).send('Missing client_id or redirect_uri');
    }

    const st = loadState();
    const client = st.clients[clientId];
    const clientName = client?.client_name || (clientId === 'dhamma-gemini' ? 'Gemini Web Chat' : clientId);
    const hasAdminPw = Boolean(getAdminPassword());
    const alreadyLoggedIn = !hasAdminPw || verifyAdminCookie(req.headers.cookie);

    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.send(
      renderConsentHtml({
        clientName,
        clientId,
        redirectUri,
        stateParam,
        codeChallenge,
        codeChallengeMethod,
        scope,
        needsPassword: !alreadyLoggedIn,
      })
    );
  });

  app.post('/oauth/authorize', (req, res) => {
    const body = req.body || {};
    const clientId = String(body.client_id || '').trim();
    const redirectUri = String(body.redirect_uri || '').trim();
    const stateParam = String(body.state || '');
    const codeChallenge = String(body.code_challenge || '');
    const codeChallengeMethod = String(body.code_challenge_method || 'S256');
    const scope = String(body.scope || 'mcp');
    const decision = String(body.decision || 'approve');

    if (!clientId || !redirectUri) {
      return res.status(400).send('Missing client_id or redirect_uri');
    }

    let redirectUrl;
    try {
      redirectUrl = new URL(redirectUri);
    } catch {
      return res.status(400).send('Invalid redirect_uri');
    }

    if (decision === 'deny') {
      redirectUrl.searchParams.set('error', 'access_denied');
      if (stateParam) redirectUrl.searchParams.set('state', stateParam);
      return res.redirect(302, redirectUrl.toString());
    }

    const adminPw = getAdminPassword();
    const alreadyLoggedIn = !adminPw || verifyAdminCookie(req.headers.cookie);
    if (!alreadyLoggedIn) {
      const suppliedPw = String(body.password || '');
      if (!timingSafeStrEqual(suppliedPw, adminPw)) {
        const st = loadState();
        const clientName = st.clients[clientId]?.client_name || clientId;
        res.status(401).setHeader('Content-Type', 'text/html; charset=utf-8');
        return res.send(
          renderConsentHtml({
            clientName,
            clientId,
            redirectUri,
            stateParam,
            codeChallenge,
            codeChallengeMethod,
            scope,
            needsPassword: true,
            errorMsg: 'Incorrect Studio Admin Password. Please try again.',
          })
        );
      }
    }

    const code = `mcp_code_${crypto.randomBytes(24).toString('hex')}`;
    authCodes.set(code, {
      clientId,
      redirectUri,
      codeChallenge,
      codeChallengeMethod,
      scope,
      expiresAt: Date.now() + 10 * 60 * 1000,
    });

    redirectUrl.searchParams.set('code', code);
    if (stateParam) redirectUrl.searchParams.set('state', stateParam);
    return res.redirect(302, redirectUrl.toString());
  });

  // 5. Token Endpoint (POST /oauth/token)
  app.post('/oauth/token', (req, res) => {
    const body = req.body || {};
    const grantType = String(body.grant_type || '').trim();

    // Support Basic auth header or form/JSON body for client credentials
    let clientId = String(body.client_id || '').trim();
    let clientSecret = String(body.client_secret || '').trim();
    const authH = String(req.headers.authorization || '');
    if (authH.startsWith('Basic ')) {
      try {
        const decoded = Buffer.from(authH.slice(6).trim(), 'base64').toString('utf8');
        const idx = decoded.indexOf(':');
        if (idx !== -1) {
          clientId = clientId || decodeURIComponent(decoded.slice(0, idx));
          clientSecret = clientSecret || decodeURIComponent(decoded.slice(idx + 1));
        }
      } catch {}
    }

    const state = loadState();

    // Validate client_secret if registered client has one (or static dhamma-gemini secret)
    const regClient = state.clients[clientId];
    if (regClient && regClient.client_secret && clientSecret) {
      if (!timingSafeStrEqual(clientSecret, regClient.client_secret)) {
        return res.status(401).json({ error: 'invalid_client', error_description: 'Client secret mismatch.' });
      }
    } else if (!regClient && clientSecret) {
      // Allow static Client Secret matching MCP_AUTH_TOKEN or STUDIO_ADMIN_PASSWORD
      const mcpTok = getMcpToken();
      const admPw = getAdminPassword();
      const okStatic =
        (mcpTok && timingSafeStrEqual(clientSecret, mcpTok)) ||
        (admPw && timingSafeStrEqual(clientSecret, admPw));
      if (!okStatic && clientId === 'dhamma-gemini') {
        return res.status(401).json({ error: 'invalid_client', error_description: 'Invalid static client secret.' });
      }
    }

    if (grantType === 'authorization_code') {
      const code = String(body.code || '').trim();
      const codeVerifier = String(body.code_verifier || '').trim();
      const redirectUri = String(body.redirect_uri || '').trim();

      const rec = authCodes.get(code);
      if (!rec || Date.now() > rec.expiresAt) {
        authCodes.delete(code);
        return res.status(400).json({ error: 'invalid_grant', error_description: 'Authorization code invalid or expired.' });
      }
      if (clientId && rec.clientId && clientId !== rec.clientId) {
        return res.status(400).json({ error: 'invalid_grant', error_description: 'client_id mismatch.' });
      }
      if (redirectUri && rec.redirectUri && redirectUri !== rec.redirectUri) {
        return res.status(400).json({ error: 'invalid_grant', error_description: 'redirect_uri mismatch.' });
      }
      if (!verifyPkce(codeVerifier, rec.codeChallenge, rec.codeChallengeMethod)) {
        return res.status(400).json({ error: 'invalid_grant', error_description: 'PKCE code_verifier verification failed.' });
      }
      authCodes.delete(code);

      const accessToken = `mcp_at_${crypto.randomBytes(32).toString('hex')}`;
      const refreshToken = `mcp_rt_${crypto.randomBytes(32).toString('hex')}`;
      const expiresIn = 90 * 24 * 3600; // 90 days
      const expiresAt = Date.now() + expiresIn * 1000;

      state.tokens[accessToken] = {
        clientId: rec.clientId,
        scope: rec.scope || 'mcp',
        createdAt: new Date().toISOString(),
        expiresAt,
      };
      state.refreshTokens[refreshToken] = {
        clientId: rec.clientId,
        scope: rec.scope || 'mcp',
        createdAt: new Date().toISOString(),
      };
      saveState(state);

      res.setHeader('Cache-Control', 'no-store');
      return res.json({
        access_token: accessToken,
        token_type: 'Bearer',
        expires_in: expiresIn,
        refresh_token: refreshToken,
        scope: rec.scope || 'mcp',
      });
    }

    if (grantType === 'refresh_token') {
      const rt = String(body.refresh_token || '').trim();
      const rtRec = state.refreshTokens[rt];
      if (!rtRec) {
        return res.status(400).json({ error: 'invalid_grant', error_description: 'Invalid refresh_token.' });
      }
      const accessToken = `mcp_at_${crypto.randomBytes(32).toString('hex')}`;
      const expiresIn = 90 * 24 * 3600;
      state.tokens[accessToken] = {
        clientId: rtRec.clientId,
        scope: rtRec.scope || 'mcp',
        createdAt: new Date().toISOString(),
        expiresAt: Date.now() + expiresIn * 1000,
      };
      saveState(state);

      res.setHeader('Cache-Control', 'no-store');
      return res.json({
        access_token: accessToken,
        token_type: 'Bearer',
        expires_in: expiresIn,
        refresh_token: rt,
        scope: rtRec.scope || 'mcp',
      });
    }

    return res.status(400).json({ error: 'unsupported_grant_type' });
  });

  return { verifyOAuthAccessToken };
}
