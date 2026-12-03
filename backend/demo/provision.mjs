import { database, demoEmail, demoUserId } from './supabase.mjs';

const [reference, kind, email] = process.argv.slice(2);
const secret = process.env.PI_DEMO_SETUP_PASSWORD;
const project = new URL(process.env.SUPABASE_URL).hostname.split('.')[0];
const admin = kind === 'admin';

if (reference !== project || !['admin', 'observer', 'professional'].includes(kind) || !demoEmail.test(email ?? '') ||
    !secret || secret.length < 24 || secret.length > 256) {
  console.error('Confira o projeto autorizado, o tipo de conta, o e-mail fictício e a senha de preparação.');
  process.exit(1);
}

const id = demoUserId(email);
if (kind === 'professional') {
  const profile = await database.from('profiles').select('id')
    .eq('id', id).eq('email', email).eq('role', 'user').eq('pi_demo', true).eq('is_active', true).maybeSingle();
  const { data, error } = await database.auth.admin.getUserById(id);
  const user = data?.user;
  if (profile.error || !profile.data || error || user?.email !== email ||
      user.app_metadata?.pi_demo_professional !== true || user.app_metadata.pi_demo_admin === true) {
    console.error('O perfil profissional fictício ativo não foi localizado.');
    process.exit(1);
  }
  const result = await database.auth.admin.updateUserById(id, {
    password: secret, email_confirm: true, ban_duration: 'none',
    app_metadata: { ...user.app_metadata, pi_demo_agenda: true },
  });
  if (result.error) {
    console.error('Não foi possível habilitar o login de leitura da agenda.');
    process.exit(1);
  }
  console.log('Conta profissional fictícia habilitada no Supabase.');
  process.exit(0);
}

const metadata = admin ? { pi_demo_admin: true } : { pi_demo_observer: true };
const { error } = await database.auth.admin.createUser({
  id, email, password: secret, email_confirm: true, app_metadata: metadata,
});
if (error) {
  const existing = await database.auth.admin.getUserById(id);
  const user = existing.data?.user;
  if (user?.email !== email || !Object.keys(metadata).every((key) => user.app_metadata?.[key] === true)) {
    console.error('Não foi possível provisionar a conta fictícia no Supabase Auth.');
    process.exit(1);
  }
  const update = await database.auth.admin.updateUserById(id, { password: secret });
  if (update.error) {
    console.error('Não foi possível atualizar a credencial da conta fictícia.');
    process.exit(1);
  }
}

if (admin) {
  const { error: profileError } = await database.from('profiles').upsert({
    id,
    full_name: 'Admin da demonstração',
    email,
    phone: '00000000000',
    cpf: 'DEMO-ADMIN-' + id.slice(0, 12).toUpperCase(),
    specialty: 'Administração',
    role: 'user',
    is_active: true,
    pi_demo: true,
  }, { onConflict: 'id', ignoreDuplicates: true });
  if (profileError) {
    console.error('A conta Auth foi criada, mas falta o perfil da demonstração. Execute o preparo novamente.');
    process.exit(1);
  }
}
console.log('Conta fictícia preparada no Supabase.');
