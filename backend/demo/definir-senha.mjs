import { database, demoUserId } from './supabase.mjs';
import { accountFor } from './accounts.mjs';

const { email, marker } = accountFor(process.argv[2]);
const id = demoUserId(email);
let input = '';
process.stdin.setEncoding('utf8');
for await (const chunk of process.stdin) input += chunk;
const password = input.replace(/\r?\n$/, '');
if (password.length < 12 || password.length > 256) {
  console.error('Use de 12 a 256 caracteres na senha.');
  process.exit(1);
}

const { data, error } = await database.auth.admin.getUserById(id);
if (error || data.user?.email !== email || data.user?.app_metadata?.[marker] !== true) {
  console.error('A conta da demonstração não foi localizada.');
  process.exit(1);
}
const profile = await database.from('profiles').select('id')
  .eq('id', id).eq('pi_demo', true).eq('is_active', true).maybeSingle();
if (profile.error || !profile.data) {
  console.error('O perfil da demonstração está indisponível.');
  process.exit(1);
}

const update = await database.auth.admin.updateUserById(id, { password });
if (update.error) {
  console.error('O Supabase Auth recusou a alteração da senha.');
  process.exit(1);
}
console.log('Senha alterada no Supabase Auth.');
