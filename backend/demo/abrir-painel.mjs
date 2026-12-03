import { once } from 'node:events';
import { chromium } from 'playwright';
import { accountFor } from './accounts.mjs';

const origin = 'http://127.0.0.1:' + (process.env.PORT || 4173);
let browser;

try {
  const account = accountFor(process.argv[2]);
  let password = '';
  process.stdin.setEncoding('utf8');
  for await (const chunk of process.stdin) password += chunk;
  password = password.replace(/\r?\n$/, '');
  if (!password) throw new Error('Cofre local indisponível.');
  browser = await chromium.launch({ channel: 'msedge', headless: false, args: ['--start-maximized'] });
  const context = await browser.newContext({
    viewport: null,
    locale: 'pt-BR',
    timezoneId: 'America/Sao_Paulo',
  });
  const login = await context.request.post(origin + '/api/auth/login', {
    headers: { Origin: origin },
    data: { email: account.email, password },
  });
  password = '';
  if (!login.ok()) {
    const result = await login.json();
    throw new Error(result.error || 'Falha no login da demonstração.');
  }
  if ((await login.json()).role !== account.role) throw new Error('A conta tem um perfil diferente do esperado.');
  const page = await context.newPage();
  await page.goto(origin + '/painel.html#' + account.section);
  await page.getByRole('heading', { name: account.heading, exact: true }).waitFor();
  console.log('Painel aberto no Microsoft Edge.');
  if (browser.isConnected()) await once(browser, 'disconnected');
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
} finally {
  await browser?.close();
}
