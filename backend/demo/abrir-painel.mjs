import { once } from 'node:events';
import { chromium } from 'playwright';

const origin = 'http://127.0.0.1:' + (process.env.PORT || 4173);
const email = 'admin@pi-demo.example.com';
let browser;

try {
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
    data: { email, password },
  });
  password = '';
  if (!login.ok()) {
    const result = await login.json();
    throw new Error(result.error || 'Falha no login da demonstração.');
  }
  const page = await context.newPage();
  await page.goto(origin + '/painel.html#equipe');
  await page.getByRole('heading', { name: 'Equipe', exact: true }).waitFor();
  console.log('Painel aberto no Microsoft Edge.');
  if (browser.isConnected()) await once(browser, 'disconnected');
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
} finally {
  await browser?.close();
}
