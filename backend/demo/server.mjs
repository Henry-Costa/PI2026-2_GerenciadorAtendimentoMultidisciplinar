import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { authClient, database } from './supabase.mjs';
import {
  advanceAppointment,
  bookAppointment,
  createProfessional,
  createStudent,
  email,
  HttpError,
  listAppointments,
  listOwnAppointments,
  listProfessionals,
  listServices,
  listStudents,
  read,
  recordAttendance,
  saveService,
  updatePayouts,
} from './data.mjs';

const host = '127.0.0.1';
const port = Number(process.env.PORT || 4173);
if (!Number.isInteger(port) || port < 1024 || port > 65535) {
  throw new Error('Configure uma porta local entre 1024 e 65535.');
}
const origin = `http://${host}:${port}`;
const frontend = fileURLToPath(new URL('../../frontend/', import.meta.url));
const cookieName = 'pi_demo_session';
const cookie = { httpOnly: true, sameSite: 'strict', path: '/api' };
const sessions = new Map();
const app = express();
const api = express.Router();

app.disable('x-powered-by');
app.use((req, res, next) => {
  res.set({
    'Content-Security-Policy': "default-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'",
    'Referrer-Policy': 'no-referrer',
    'X-Content-Type-Options': 'nosniff',
  });
  if (req.get('host') !== `${host}:${port}`) {
    return res.status(403).send('Abra o endereço local da demonstração.');
  }
  next();
});
api.use((req, res, next) => {
  res.set('Cache-Control', 'no-store');
  if (req.method === 'POST' && req.get('origin') !== origin) {
    return next(new HttpError(403, 'Origem da solicitação não autorizada.'));
  }
  next();
});
api.use(express.json({ limit: '16kb' }));

function sessionId(req) {
  return req.headers.cookie?.match(/(?:^|;\s*)pi_demo_session=([\w-]{43})(?:;|$)/)?.[1];
}

function authError(error, fallbackStatus, fallback) {
  if (!error || (error.status >= 400 && error.status < 500 && error.status !== 429)) {
    return new HttpError(fallbackStatus, fallback);
  }
  return new HttpError(503, 'O Supabase Auth está temporariamente indisponível. Tente novamente.');
}

async function demoProfile(user) {
  const metadata = user?.app_metadata;
  const admin = metadata?.pi_demo_admin === true;
  const professional = metadata?.pi_demo_agenda === true && metadata.pi_demo_professional === true;
  if (!admin && !professional) throw new HttpError(403, 'Conta sem acesso à demonstração.');
  const profile = await read(database.from('profiles')
    .select('id,full_name').eq('id', user.id).eq('pi_demo', true).eq('is_active', true).maybeSingle());
  if (!profile) throw new HttpError(403, 'Conta da demonstração inativa ou sem cadastro.');
  return { ...profile, role: admin ? 'admin' : 'user' };
}

api.post('/auth/login', async (req, res) => {
  const address = email(req.body?.email);
  const password = req.body?.password;
  if (typeof password !== 'string' || !password || password.length > 256) {
    throw new HttpError(400, 'Informe a senha da demonstração.');
  }
  const { data, error } = await authClient().signInWithPassword({ email: address, password });
  if (error || !data.session) throw authError(error, 401, 'E-mail ou senha inválidos.');
  const profile = await demoProfile(data.user);
  const now = Date.now();
  const maxAge = Math.min(3600000, data.session.expires_at * 1000 - now);
  if (!(maxAge > 0)) throw new HttpError(401, 'A sessão expirou. Entre novamente.');
  for (const [id, session] of sessions) {
    if (session.expiresAt <= now) sessions.delete(id);
  }
  sessions.delete(sessionId(req));
  const id = randomBytes(32).toString('base64url');
  sessions.set(id, { accessToken: data.session.access_token, expiresAt: now + maxAge });
  res.cookie(cookieName, id, { ...cookie, maxAge }).json(profile);
});

api.post('/auth/logout', (req, res) => {
  sessions.delete(sessionId(req));
  res.clearCookie(cookieName, cookie).sendStatus(204);
});

api.use(async (req, res, next) => {
  const id = sessionId(req);
  const session = sessions.get(id);
  if (!session || session.expiresAt <= Date.now()) {
    sessions.delete(id);
    throw new HttpError(401, 'Entre com a conta da demonstração.');
  }
  const { data, error } = await authClient().getUser(session.accessToken);
  if (error || !data.user) throw authError(error, 401, 'Sua sessão expirou. Entre novamente.');
  res.locals.profile = await demoProfile(data.user);
  next();
});

api.get('/auth/session', (req, res) => res.json(res.locals.profile));
api.get('/atendimentos', async (req, res) => {
  const profile = res.locals.profile;
  const appointments = profile.role === 'user'
    ? await listOwnAppointments(profile.id, req.query)
    : await listAppointments(req.query);
  res.json(appointments);
});
api.post('/atendimentos/:id/andamento', async (req, res) => {
  const profile = res.locals.profile;
  if (profile.role !== 'user') throw new HttpError(403, 'Esta operação é do profissional da agenda.');
  await advanceAppointment(profile.id, req.params.id, req.body ?? {});
  res.sendStatus(204);
});
api.use((req, res, next) => {
  if (res.locals.profile.role !== 'admin') {
    return next(new HttpError(403, 'Esta operação exige acesso administrativo.'));
  }
  next();
});
api.get('/servicos', async (req, res) => res.json(await listServices(req.query.catalogo === '1')));
api.post('/servicos', async (req, res) => res.status(201).json(await saveService(null, req.body ?? {})));
api.post('/servicos/:id', async (req, res) => res.json(await saveService(req.params.id, req.body ?? {})));
api.get('/equipe', async (req, res) => res.json(await listProfessionals(req.query.inativos === '1')));
api.get('/alunos', async (req, res) => res.json(await listStudents()));
api.post('/equipe', async (req, res) => res.status(201).json({ id: await createProfessional(req.body ?? {}) }));
api.post('/equipe/:id/repasses', async (req, res) => {
  await updatePayouts(req.params.id, req.body ?? {});
  res.sendStatus(204);
});
api.post('/alunos', async (req, res) => res.status(201).json({ id: await createStudent(req.body ?? {}) }));
api.post('/atendimentos', async (req, res) => {
  res.status(201).json({ id: await bookAppointment(res.locals.profile.id, req.body ?? {}) });
});
api.post('/atendimentos/:id/presenca', async (req, res) => {
  await recordAttendance(res.locals.profile.id, req.params.id, req.body ?? {});
  res.sendStatus(204);
});

api.use((req, res) => res.status(404).json({ error: 'Operação indisponível na demonstração.' }));
api.use((error, req, res, next) => {
  if (error instanceof HttpError) return res.status(error.status).json({ error: error.message });
  if (error.type === 'entity.parse.failed' || error.type === 'entity.too.large') {
    return res.status(400).json({ error: 'Confira os dados enviados pelo formulário.' });
  }
  res.status(500).json({ error: 'Erro ao processar a operação. Tente novamente.' });
});

app.use('/api', api);
app.use(express.static(frontend));
app.listen(port, host, () => console.log(`Demonstração disponível em ${origin}`));
