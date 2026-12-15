// LR3: web privada con dos claves. Sin dependencias: solo Node 18 o superior.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const PUERTO = process.env.PORT || 3000;
const VOLUMEN = process.env.RAILWAY_VOLUME_MOUNT_PATH || process.env.DATA_DIR || '';
const DATOS = VOLUMEN || path.join(AQUI, 'datos');
const CLAVES = { equipo: (process.env.CLAVE_EQUIPO || '').trim(), disco: (process.env.CLAVE_DISCO || '').trim() };
const EN_RAILWAY = !!process.env.RAILWAY_ENVIRONMENT_NAME || !!process.env.RAILWAY_PROJECT_ID;
const DIAS = 60;

const faltas = [];
if (CLAVES.equipo.length < 8) faltas.push('Añade la variable CLAVE_EQUIPO, con 8 caracteres o más.');
if (CLAVES.disco.length < 8) faltas.push('Añade la variable CLAVE_DISCO, con 8 caracteres o más.');
if (CLAVES.equipo && CLAVES.equipo === CLAVES.disco) faltas.push('Las dos claves tienen que ser distintas.');
if (EN_RAILWAY && !VOLUMEN) faltas.push('Añade un volumen al servicio con la ruta /data. Sin él, los cambios del tablero se perderían en cada despliegue.');
faltas.forEach(f => console.error('FALTA:', f));

/* ---- datos ---- */
const GRUPOS = ['tareas', 'canciones', 'equipo', 'enlaces', 'planes'];
fs.mkdirSync(DATOS, { recursive: true });
const FICHERO = path.join(DATOS, 'datos.json');
const leer = f => JSON.parse(fs.readFileSync(f, 'utf8'));
const crudo = leer(fs.existsSync(FICHERO) ? FICHERO : path.join(AQUI, 'semilla.json'));
const db = Object.fromEntries(GRUPOS.map(g => [g, new Map(Object.entries(crudo[g] || {}))]));
const volcar = () => Object.fromEntries(GRUPOS.map(g => [g, Object.fromEntries(db[g])]));
const guardar = () => {
  const tmp = FICHERO + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(volcar(), null, 1));
  fs.renameSync(tmp, FICHERO);
};
if (!faltas.length && !fs.existsSync(FICHERO)) guardar();

// Lo que sale hacia la discográfica: nunca pendientes internos, equipo, notas ni responsables.
const solo = (o, campos) => Object.fromEntries(campos.filter(c => c in o).map(c => [c, o[c]]));
const ver = (rol, g) => {
  let filas = [...db[g]];
  if (rol !== 'equipo') {
    if (g === 'equipo') return null;
    if (g === 'tareas') filas = filas.filter(([, d]) => d.hito).map(([i, d]) => [i, solo(d, ['titulo', 'fecha', 'estado', 'hito'])]);
    if (g === 'canciones') filas = filas.map(([i, d]) => [i, solo(d, ['titulo', 'estado', 'single', 'orden'])]);
    if (g === 'planes') filas = filas.map(([i, d]) => [i, solo(d, ['titulo', 'nota', 'orden', 'transversal'])]);
  }
  return Object.fromEntries(filas);
};

/* ---- sesiones ---- */
const FSEC = path.join(DATOS, 'secreto.txt');
if (!fs.existsSync(FSEC)) fs.writeFileSync(FSEC, crypto.randomBytes(32).toString('hex'), { mode: 0o600 });
const sha = s => crypto.createHash('sha256').update(s).digest();
// Al cambiar una clave, quien entró con ella tiene que volver a entrar.
const llave = rol => crypto.createHmac('sha256', fs.readFileSync(FSEC, 'utf8').trim()).update(rol + '\0' + CLAVES[rol]).digest();
const LLAVES = { equipo: llave('equipo'), disco: llave('disco') };
const firma = (rol, hasta) => crypto.createHmac('sha256', LLAVES[rol]).update(rol + '.' + hasta).digest('base64url');
const igual = (a, b) => crypto.timingSafeEqual(sha(a), sha(b));
const rolDe = req => {
  const c = /(?:^|;\s*)lr3=([^;]+)/.exec(req.headers.cookie || '');
  if (!c) return null;
  const [rol, hasta, f] = c[1].split('.');
  if ((rol !== 'equipo' && rol !== 'disco') || !f || !(+hasta > Date.now())) return null;
  return igual(f, firma(rol, hasta)) ? rol : null;
};
const fallos = new Map();
const ipDe = req => String(req.headers['x-real-ip'] || String(req.headers['x-forwarded-for'] || '').split(',').pop().trim() || req.socket.remoteAddress);
const frenado = k => { const f = fallos.get(k); if (f && f.hasta < Date.now()) { fallos.delete(k); return 0; } return f ? f.n : 0; };
const apuntar = k => { const n = frenado(k) + 1; fallos.set(k, { n, hasta: n === 1 ? Date.now() + 15 * 60e3 : fallos.get(k).hasta }); };
setInterval(() => { for (const k of fallos.keys()) frenado(k); }, 60e3).unref();

/* ---- páginas ---- */
const plantilla = fs.readFileSync(path.join(AQUI, 'web/index.html'), 'utf8');
const quitar = (h, m) => h.replace(new RegExp(`<!--${m}-->[\\s\\S]*?<!--/${m}-->`, 'g'), '').replace(/<!--\/?(?:eq|di)-->/g, '');
const PAGINA = { equipo: quitar(plantilla, 'di').replaceAll('__ROL__', 'equipo'), disco: quitar(plantilla, 'eq').replaceAll('__ROL__', 'disco') };
const esc = s => s.replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const marco = dentro => `<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>LR3</title>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Instrument+Sans:wdth,wght@75..100,400..700&display=swap">
<style>*{box-sizing:border-box}html,body{height:100%}body{margin:0;color:#f4eee4;background:#0d0a08 url(/img/alba.jpg) center/cover;font:17px/1.5 "Instrument Sans",system-ui,sans-serif}main{min-height:100%;display:flex;flex-direction:column;justify-content:flex-end;padding:40px max(6vw,20px) 60px;background:linear-gradient(to top,#0b0806f0,#0b080680 55%,#0b080640)}
h1{font-size:clamp(110px,22vw,280px);line-height:.8;letter-spacing:-.05em;font-stretch:80%;font-weight:500;margin:0 0 26px -.04em}form{display:flex;gap:10px;flex-wrap:wrap;max-width:460px}label{flex:0 0 100%}input{flex:1 1 200px;min-width:0;min-height:50px;font:inherit;font-size:16px;padding:8px 14px;border:1px solid #f4eee480;border-radius:4px;background:#0b0806b3;color:inherit}button{min-height:50px;padding:8px 24px;border:0;border-radius:4px;background:#f4eee4;color:#15100d;font:inherit;font-weight:600;cursor:pointer}:focus-visible{outline:2px solid #f4eee4;outline-offset:3px}.e{color:#ffb59c;margin:14px 0 0}li{margin-top:8px}</style></head><body><main><h1>LR3</h1>${dentro}</main></body></html>`;
const entrar = error => marco(`<form method="post" action="/entrar"><label for="c">Escribe la clave para entrar</label><input id="c" name="clave" type="password" autocomplete="current-password" required autofocus><button>Entrar</button></form>${error ? `<p class="e" role="alert">${esc(error)}</p>` : ''}`);
const SEGURIDAD = {
  'X-Robots-Tag': 'noindex, nofollow', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'strict-origin-when-cross-origin', 'X-Frame-Options': 'DENY',
  'Content-Security-Policy': "default-src 'none'; script-src 'self' 'unsafe-inline'; style-src 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' data:; connect-src 'self'; frame-src https://open.spotify.com; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",
};
const IMAGENES = new Set(fs.readdirSync(path.join(AQUI, 'web/img')).filter(f => f.endsWith('.jpg')));

/* ---- cambios en vivo ---- */
const oyentes = new Set();
const avisar = g => { for (const o of oyentes) { const v = ver(o.rol, g); if (v) o.res.write(`data: ${JSON.stringify({ g, v })}\n\n`); } };
setInterval(() => { for (const o of oyentes) o.res.write(': sigo aquí\n\n'); }, 25e3).unref();

const cuerpo = (req, max) => new Promise((ok, no) => {
  let t = 0; const trozos = [];
  req.on('data', d => { t += d.length; if (t > max) { no(Object.assign(new Error('grande'), { estado: 413 })); req.destroy(); } else trozos.push(d); });
  req.on('end', () => ok(Buffer.concat(trozos).toString('utf8'))); req.on('error', no);
});
const valido = d => d && typeof d === 'object' && !Array.isArray(d) && Object.keys(d).length <= 20 &&
  Object.entries(d).every(([k, v]) => /^[a-z]{1,20}$/.test(k) && (typeof v === 'boolean' || (typeof v === 'number' && Number.isFinite(v)) || (typeof v === 'string' && v.length <= 4000)));

const servidor = http.createServer(async (req, res) => {
  const manda = (estado, texto, tipo = 'text/html; charset=utf-8', mas = {}) => { res.writeHead(estado, { ...SEGURIDAD, 'Content-Type': tipo, 'Cache-Control': 'no-store', ...mas }); res.end(texto); };
  const json = (estado, o) => manda(estado, JSON.stringify(o), 'application/json; charset=utf-8');
  try {
    const url = new URL(req.url, 'http://x'), ruta = url.pathname, M = req.method;
    if (ruta === '/salud') return manda(200, 'ok', 'text/plain');
    if (ruta === '/robots.txt') return manda(200, 'User-agent: *\nDisallow: /\n', 'text/plain');
    const img = /^\/img\/([a-z]+\.jpg)$/.exec(ruta);
    const rol = faltas.length ? null : rolDe(req);
    if (img && IMAGENES.has(img[1]) && (rol || img[1] === 'alba.jpg')) {
      res.writeHead(200, { ...SEGURIDAD, 'Content-Type': 'image/jpeg', 'Cache-Control': 'private, max-age=86400' });
      return fs.createReadStream(path.join(AQUI, 'web/img', img[1])).pipe(res);
    }
    if (faltas.length) return manda(503, marco(`<p>La web está subida. Falta esto en Railway:</p><ul>${faltas.map(f => `<li>${esc(f)}</li>`).join('')}</ul>`));
    const https = req.headers['x-forwarded-proto'] === 'https' ? '; Secure' : '';

    // Ningún cambio se acepta desde otra web.
    if (M !== 'GET' && M !== 'HEAD' && req.headers.origin) {
      let o = ''; try { o = new URL(req.headers.origin).host; } catch {}
      if (o !== (req.headers['x-forwarded-host'] || req.headers.host)) return manda(403, 'No permitido', 'text/plain');
    }
    if (ruta === '/entrar' && M === 'POST') {
      const ip = ipDe(req);
      if (frenado(ip) >= 10 || frenado('*') >= 300) return manda(429, entrar('Demasiados intentos. Prueba dentro de 15 minutos.'));
      const clave = (new URLSearchParams(await cuerpo(req, 4096)).get('clave') || '').trim();
      const e = igual(clave, CLAVES.equipo), d = igual(clave, CLAVES.disco), r = e ? 'equipo' : d ? 'disco' : null;
      if (!r) { apuntar(ip); apuntar('*'); return manda(401, entrar('Esa clave no es correcta.')); }
      const hasta = Date.now() + DIAS * 864e5;
      return manda(303, '', undefined, { Location: '/', 'Set-Cookie': `lr3=${r}.${hasta}.${firma(r, hasta)}; Path=/; Max-Age=${DIAS * 86400}; HttpOnly; SameSite=Lax${https}` });
    }
    if (ruta === '/salir' && M === 'POST') return manda(303, '', undefined, { Location: '/', 'Set-Cookie': `lr3=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax${https}` });
    if (ruta === '/' && (M === 'GET' || M === 'HEAD')) return manda(200, rol ? PAGINA[rol] : entrar());
    if (!rol) return ruta.startsWith('/api/') ? json(401, { error: 'sesion' }) : manda(303, '', undefined, { Location: '/' });

    if (ruta === '/api/vivo' && M === 'GET') {
      res.writeHead(200, { ...SEGURIDAD, 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store, no-transform', 'X-Accel-Buffering': 'no' });
      for (const g of GRUPOS) { const v = ver(rol, g); if (v) res.write(`data: ${JSON.stringify({ g, v })}\n\n`); }
      const o = { rol, res }; oyentes.add(o); req.on('close', () => oyentes.delete(o)); return;
    }
    if (ruta === '/api/copia' && M === 'GET' && rol === 'equipo') return manda(200, JSON.stringify(volcar(), null, 1), 'application/json; charset=utf-8', { 'Content-Disposition': 'attachment; filename="lr3-copia.json"' });
    const doc = /^\/api\/doc\/([a-z]+)\/([a-z0-9]{1,40})$/.exec(ruta);
    if (doc && (M === 'PUT' || M === 'DELETE')) {
      const [, g, id] = doc;
      if (rol !== 'equipo') return json(403, { error: 'permiso' });
      if (!GRUPOS.includes(g)) return json(404, { error: 'grupo' });
      const antes = db[g].get(id);
      if (M === 'DELETE') db[g].delete(id);
      else {
        let d; try { d = JSON.parse(await cuerpo(req, 65536)); } catch (e) { return json(e.estado || 400, { error: 'datos' }); }
        if (!valido(d) || (antes === undefined && db[g].size >= 1000)) return json(400, { error: 'datos' });
        db[g].set(id, d);
      }
      try { guardar(); } catch (e) { if (antes === undefined) db[g].delete(id); else db[g].set(id, antes); console.error('No se pudo guardar:', e.message); return json(500, { error: 'disco' }); }
      avisar(g); return json(200, { ok: true });
    }
    return manda(404, 'No existe', 'text/plain');
  } catch (e) { console.error(e.message); if (!res.headersSent) manda(e.estado || 500, 'Algo ha fallado', 'text/plain'); else res.end(); }
});
servidor.listen(PUERTO, '0.0.0.0', () => console.log(`LR3 en el puerto ${PUERTO}. Datos en ${DATOS}`));
process.on('SIGTERM', () => { for (const o of oyentes) o.res.end(); servidor.close(() => process.exit(0)); setTimeout(() => process.exit(0), 3000).unref(); });
