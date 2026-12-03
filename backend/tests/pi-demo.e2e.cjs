const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { mkdir } = require('node:fs/promises');
const { join } = require('node:path');
const { chromium } = require('playwright');
const { createClient } = require('@supabase/supabase-js');
const { verifyPayments } = require('./payments.cjs');
const { verifyProfessionalAgenda } = require('./professional-agenda.cjs');

const origin = 'http://127.0.0.1:' + (process.env.PORT || 4173);
const admin = 'admin@pi-demo.example.com';
const observer = 'verificacao@pi-demo.example.com';
const adminPassword = process.env.PI_DEMO_TEST_ADMIN;
const observerPassword = process.env.PI_DEMO_TEST_OBSERVER;
const professionalPassword = process.env.PI_DEMO_TEST_PROFESSIONAL;
const evidence = process.env.PI_DEMO_TEST_EVIDENCE;
const expectedProfile = process.env.PI_DEMO_TEST_PROFILE;
const suffix = randomUUID().slice(0, 8).toUpperCase();
const day = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit',
}).format(new Date());
const service = 'Psicoterapia individual';

async function login(page, email, password) {
  await page.goto(origin);
  await page.getByLabel('E-mail', { exact: true }).fill(email);
  await page.getByLabel('Senha', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Entrar' }).click();
}

function response(page, path, method) {
  return page.waitForResponse((res) => new URL(res.url()).pathname === '/api/' + path &&
    res.request().method() === method);
}

async function save(page, path, expected) {
  const saved = response(page, path, 'POST');
  await page.getByRole('dialog').getByRole('button', { name: 'Salvar' }).click();
  const result = await saved;
  const body = result.status() === 204 ? null : await result.json();
  assert.equal(result.status(), expected, path + ' ' + (body?.error ?? ''));
  return body?.id;
}

async function visible(locator) {
  await locator.waitFor({ state: 'visible' });
}

async function availableName(page, endpoint, givenNames, surnames) {
  const result = await page.request.get(origin + '/api/' + endpoint);
  assert.equal(result.status(), 200);
  const used = new Set((await result.json()).map((row) => row.full_name));
  const names = givenNames.flatMap((givenName) => surnames.map((surname) => givenName + ' ' + surname));
  const available = names.find((name) => !used.has(name));
  assert.ok(available, 'O conjunto de nomes fictícios para o teste está ocupado.');
  return available;
}

async function screenshot(page, name) {
  if (evidence) await page.screenshot({
    path: join(evidence, name + '.png'),
    fullPage: true,
    mask: [page.locator('#profile-name')],
    maskColor: '#edf6f7',
  });
}

async function appointment(page, hour, student, professional, serviceName = service, date = day) {
  await page.getByRole('button', { name: 'Novo agendamento' }).click();
  const form = page.getByRole('dialog');
  await form.locator('[name=student_id]').selectOption({ label: student });
  await form.locator('[name=professional_id]').selectOption({ label: professional });
  await form.locator('[name=service_type_id]').selectOption({ label: serviceName });
  await form.getByLabel('Início (horário de Brasília)').fill(date + 'T' + hour);
}

async function verifyUnauthorized(browser) {
  const page = await browser.newPage();
  try {
    await page.goto(origin + '/painel.html?perfil=admin#equipe');
    await page.waitForURL('**/index.html');
    await login(page, observer, observerPassword);
    await visible(page.getByRole('alert').filter({ hasText: 'Conta sem acesso à demonstração.' }));

    const client = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_PUBLISHABLE_KEY, {
      auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
    });
    const { data, error } = await client.auth.signInWithPassword({ email: observer, password: observerPassword });
    assert.ok(!error && data.session, 'A conta sem privilégio deve autenticar no Supabase.');

    for (const endpoint of ['equipe', 'alunos', 'atendimentos']) {
      const denied = await page.request.post(origin + '/api/' + endpoint, {
        headers: { Origin: origin, Authorization: 'Bearer ' + data.session.access_token },
        data: {},
      });
      assert.equal(denied.status(), 401);
    }
    const write = await client.rpc('pi_demo_create_student', {
      p_name: 'Aluno Negado ' + suffix,
      p_birth: '2016-05-16',
      p_care_start: day,
      p_cpf: 'DEMO-NEG-' + suffix,
      p_rg: 'DEMO-RG-NEG-' + suffix,
      p_email: null,
      p_phone: null,
    });
    assert.ok(['42501', 'PGRST202'].includes(write.error?.code), 'A gravação direta precisa ser recusada.');
    await screenshot(page, '04-acesso-negado');
    console.log('PASS login sem privilégio, três POSTs negados e RPC negada ao usuário autenticado');
  } finally {
    await page.close();
  }
}

async function main() {
  assert.ok(adminPassword && observerPassword, 'Carregue as duas credenciais pelo cofre local.');
  if (evidence) await mkdir(evidence, { recursive: true });
  const browser = await chromium.launch({ channel: 'msedge', headless: true });
  let page, testProfessional;
  async function deactivateTestProfessional() {
    if (!testProfessional) return;
    const { id, serviceId, rate } = testProfessional;
    const result = await page.request.post(origin + '/api/equipe/' + id + '/repasses', {
      headers: { Origin: origin },
      data: { is_active: false, rates: [{ service_type_id: serviceId, payout_percent: rate }] },
    });
    assert.equal(result.status(), 204);
    testProfessional = undefined;
  }
  try {
    await verifyUnauthorized(browser);
    if (process.env.PI_DEMO_TEST_READONLY === '1') {
      await verifyProfessionalAgenda(browser, { origin, day, admin, adminPassword, professionalPassword, login, screenshot });
      return;
    }
    const context = await browser.newContext({ locale: 'pt-BR', timezoneId: 'America/Sao_Paulo' });
    page = await context.newPage();
    page.setDefaultTimeout(20000);
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.name));

    await login(page, admin, randomUUID());
    await visible(page.getByRole('alert').filter({ hasText: 'E-mail ou senha inválidos.' }));
    await login(page, admin, adminPassword);
    await visible(page.getByRole('heading', { name: 'Dashboard', exact: true }));
    if (expectedProfile) assert.equal(await page.locator('#profile-name').innerText(), expectedProfile);
    console.log('PASS senha inválida recusada e login correto com nome administrativo conferido');
    if (process.env.PI_DEMO_TEST_PAYOUT_ONLY === '1') {
      await verifyPayments(page, { origin, appointment, save, screenshot });
      assert.deepEqual(errors, []);
      return;
    }

    await page.setViewportSize({ width: 1280, height: 640 });
    const reportLink = page.getByRole('link', { name: 'Relatórios', exact: true });
    const reportHeading = page.getByRole('heading', { name: 'Relatório de atendimentos', exact: true });
    const messagesHeading = page.getByRole('heading', { name: 'Painel de lembretes', exact: true });
    for (const [title, section] of [
      ['Atendimentos', 'Atendimentos registrados'],
      ['Relatórios', 'Relatório de atendimentos'],
      ['Comunicações', 'Painel de lembretes'],
      ['Configurações', 'Preferências desta instalação'],
    ]) {
      await page.getByRole('link', { name: title, exact: true }).click();
      await visible(page.getByRole('heading', { name: section, exact: true }));
      await page.locator('#page-content[aria-busy=false], #page-content:not([aria-busy])').waitFor();
      assert.equal(await page.locator('#page-content [role=alert]').count(), 0);
      assert.equal(await page.evaluate(() => window.scrollY), 0, 'A aba ' + title + ' deve abrir no topo.');
      if (title === 'Relatórios') {
        await visible(page.getByText('Valores previstos não representam pagamentos recebidos.'));
        await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
        await page.waitForFunction(() => window.scrollY > 0);
        await reportLink.click();
        assert.equal(await page.evaluate(() => window.scrollY), 0, 'Reabrir a mesma aba deve voltar ao topo.');
        await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
        await page.waitForFunction(() => window.scrollY > 0);
      }
      if (title === 'Comunicações') {
        await page.goBack();
        await visible(reportHeading);
        assert.equal(await page.evaluate(() => window.scrollY), 0, 'Voltar pelo navegador deve abrir no topo.');
        await page.goForward();
        await visible(messagesHeading);
        assert.equal(await page.evaluate(() => window.scrollY), 0, 'Avançar pelo navegador deve abrir no topo.');
      }
    }
    console.log('PASS menu lateral, seleção repetida e histórico do navegador mantêm o topo');
    await page.getByRole('link', { name: 'Tipos de atendimento', exact: true }).click();
    for (const name of [service, 'Psicopedagogia', 'Reforço escolar']) {
      await visible(page.getByRole('cell', { name, exact: true }));
    }
    assert.equal(await page.getByRole('cell', { name: /Fonoaudiologia/i }).count(), 0);
    const type = page.getByRole('row').filter({ has: page.getByRole('cell', { name: service, exact: true }) });
    await type.getByRole('button', { name: 'Editar' }).click();
    const catalogResponse = await page.request.get(origin + '/api/servicos');
    assert.equal(catalogResponse.status(), 200);
    const serviceIdToSave = (await catalogResponse.json()).find((row) => row.name === service)?.id;
    assert.ok(serviceIdToSave);
    await save(page, 'servicos/' + serviceIdToSave, 200);
    await page.getByRole('dialog').waitFor({ state: 'hidden' });
    await page.reload();
    await visible(page.getByRole('cell', { name: service, exact: true }));
    await screenshot(page, '06-tipos-de-atendimento');
    console.log('PASS navegação restaurada e catálogo consultado e salvo no Supabase');

    await page.getByRole('link', { name: 'Equipe', exact: true }).click();
    await visible(page.getByRole('heading', { name: 'Equipe', exact: true }));
    const cookie = (await context.cookies()).find((entry) => entry.name === 'pi_demo_session');
    assert.ok(cookie?.httpOnly && cookie.sameSite === 'Strict');
    assert.equal(await page.evaluate(() => localStorage.length), 0);
    const professional = await availableName(page, 'equipe',
      ['Renata', 'Alice', 'Bruna', 'Cecília'], ['Valença', 'Lemos', 'Neves', 'Dourado']);
    await page.getByRole('button', { name: 'Novo funcionário' }).click();
    const form = page.getByRole('dialog');
    await form.getByLabel('Nome completo').fill(professional);
    await form.getByLabel('E-mail').fill('func-' + suffix.toLowerCase() + '@pi-demo.example.com');
    await form.getByLabel('Telefone').fill('00000000000');
    await form.getByLabel('CPF').fill('DEMO-FUNC-' + suffix);
    const specialty = form.getByLabel('Especialidade');
    assert.deepEqual(await specialty.locator('option').allTextContents(),
      ['Selecione', 'Psicóloga', 'Psicopedagoga', 'Professora']);
    assert.equal(await form.getByLabel('Percentual de repasse').count(), 0);
    await screenshot(page, '07-funcionario-dados-profissionais');
    await specialty.selectOption('Professora');
    await form.getByRole('button', { name: 'Continuar' }).click();
    await visible(form.getByText('Repasse · Professora', { exact: true }));
    await form.getByRole('button', { name: 'Voltar' }).click();
    assert.equal(await form.getByLabel('Nome completo').inputValue(), professional);
    await specialty.selectOption('Psicóloga');
    await form.getByRole('button', { name: 'Continuar' }).click();
    await visible(form.getByText('Repasse · Psicóloga', { exact: true }));
    const percentage = form.getByLabel('Percentual de repasse');
    assert.equal(await percentage.count(), 1);
    assert.equal(await form.getByRole('button', { name: /50\/50|70\/30/ }).count(), 0);
    await percentage.fill('65');
    await screenshot(page, '08-funcionario-percentual');
    const professionalId = await save(page, 'equipe', 201);
    testProfessional = { id: professionalId, serviceId: serviceIdToSave, rate: 65 };
    await visible(page.getByRole('cell', { name: professional, exact: true }));
    await page.reload();
    await visible(page.getByRole('cell', { name: professional, exact: true }));
    await screenshot(page, '01-equipe-recarregada');
    console.log('PASS funcionário criado pela interface (201) e localizado após recarregar');

    await page.getByRole('link', { name: 'Alunos' }).click();
    const student = await availableName(page, 'alunos',
      ['Beatriz', 'Davi', 'Laura', 'Enzo'], ['Campos', 'Rezende', 'Vieira', 'Moura']);
    await page.getByRole('button', { name: 'Novo aluno' }).click();
    await form.getByLabel('Nome completo').fill(student);
    await form.getByLabel('Data de nascimento').fill('2016-05-16');
    await form.getByLabel('Início dos atendimentos').fill(day);
    await form.getByLabel('CPF').fill('DEMO-ALUNO-' + suffix);
    await form.getByLabel('RG').fill('DEMO-RG-' + suffix);
    await form.getByLabel('E-mail').fill('aluno-' + suffix.toLowerCase() + '@pi-demo.example.com');
    await form.getByLabel('Telefone').fill('00000000000');
    const studentId = await save(page, 'alunos', 201);
    await visible(page.getByRole('cell', { name: student, exact: true }));
    await page.reload();
    await visible(page.getByRole('cell', { name: student, exact: true }));
    await screenshot(page, '02-alunos-recarregados');
    console.log('PASS aluno criado pela interface (201) e localizado após recarregar');

    await page.getByRole('link', { name: 'Agenda' }).click();
    for (const [width, height] of [[1920, 1080], [390, 844], [1920, 1080]]) {
      await page.setViewportSize({ width, height });
      await page.waitForFunction((expected) => {
        const panel = document.querySelector('.app-shell').getBoundingClientRect();
        return window.innerWidth === expected &&
          Math.abs(panel.width - document.documentElement.clientWidth) <= 1 &&
          document.documentElement.scrollWidth <= expected;
      }, width);
    }
    console.log('PASS painel acompanha redimensionamento de 1920 px para 390 px e volta');
    await appointment(page, '18:00', student, professional);
    const serviceId = await form.locator('[name=service_type_id]').inputValue();
    const appointmentId = await save(page, 'atendimentos', 201);
    const card = page.getByRole('article').filter({ hasText: student });
    await visible(card.getByText('18:00', { exact: true }));
    await page.reload();
    await visible(card.getByText('até 18:45', { exact: true }));
    assert.ok((await card.innerText()).includes(service + ' · ' + professional));
    await card.getByRole('button', { name: 'Consultar' }).click();
    await visible(form.getByRole('heading', { name: 'Consulta do aluno' }));
    await form.getByRole('button', { name: 'Fechar' }).click();
    await screenshot(page, '03-agenda-recarregada');
    console.log('PASS atendimento criado pela interface (201), com os vínculos e 18:00–18:45 após recarregar');

    await appointment(page, '18:15', student, professional);
    await save(page, 'atendimentos', 409);
    await visible(form.getByRole('alert').filter({ hasText: 'Este horário conflita com um atendimento do aluno ou do profissional.' }));
    await screenshot(page, '05-conflito-de-horario');
    await form.getByRole('button', { name: 'Fechar' }).click();
    assert.equal(await card.count(), 1);
    console.log('PASS intervalo sobreposto rejeitado (409) com mensagem na interface');

    const payload = {
      student_id: studentId, professional_id: professionalId, service_type_id: serviceId,
      starts_at: new Date(day + 'T18:45:00-03:00').toISOString(),
    };
    const requests = await Promise.all([1, 2].map(() => page.request.post(origin + '/api/atendimentos', {
      headers: { Origin: origin }, data: payload,
    })));
    assert.deepEqual(requests.map((res) => res.status()).sort(), [201, 409]);
    const adjacentId = (await requests.find((res) => res.status() === 201).json()).id;
    console.log('PASS horário adjacente permitido e concorrência serializada ([201, 409])');

    await deactivateTestProfessional();
    await page.getByRole('button', { name: 'Sair' }).click();
    await page.waitForURL('**/index.html');
    assert.equal((await page.request.get(origin + '/api/auth/session')).status(), 401);
    assert.deepEqual(errors, []);
    console.log('PASS encerramento da sessão e navegador sem exceções JavaScript');
    console.log(JSON.stringify({ suffix, day, professionalId, studentId, appointmentId, adjacentId }));
  } finally {
    try {
      await deactivateTestProfessional();
    } finally {
      await browser.close();
    }
  }
}

main().catch((error) => {
  let message = error.message;
  for (const password of [adminPassword, observerPassword, professionalPassword]) {
    if (password) message = message.replaceAll(password, '[credencial]');
  }
  console.error(message);
  process.exitCode = 1;
});
