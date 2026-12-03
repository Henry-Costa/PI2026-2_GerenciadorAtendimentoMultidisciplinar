const assert = require('node:assert/strict');
const { createClient } = require('@supabase/supabase-js');

async function verifyProfessionalAgenda(browser, { origin, day, admin, adminPassword, professionalPassword, login, screenshot }) {
  assert.ok(professionalPassword, 'Carregue a credencial da profissional pelo cofre local.');
  const { demoAccounts } = await import('../demo/accounts.mjs');
  const { email, heading } = demoAccounts.professional;
  const adminContext = await browser.newContext();
  const page = await browser.newPage();
  const headers = { Origin: origin };
  const period = new URLSearchParams({ from: day, to: day });

  try {
    const adminResponse = await adminContext.request.post(origin + '/api/auth/login', {
      headers, data: { email: admin, password: adminPassword },
    });
    assert.equal(adminResponse.status(), 200);
    const adminAgenda = await adminContext.request.get(origin + '/api/atendimentos?' + period);
    assert.equal(adminAgenda.status(), 200);
    const all = await adminAgenda.json();

    await login(page, email, professionalPassword);
    await page.getByRole('heading', { name: heading, exact: true }).waitFor();
    assert.equal(await page.locator('#profile-name').innerText(), 'Camila Prado');
    const sessionResponse = await page.request.get(origin + '/api/auth/session');
    assert.equal(sessionResponse.status(), 200);
    const profile = await sessionResponse.json();
    assert.equal(profile.role, 'user');
    const expected = all.filter((row) => row.assignment.professional.id === profile.id);
    const unrelated = all.find((row) => row.assignment.professional.id !== profile.id);
    assert.ok(expected.length && unrelated, 'O teste exige atendimentos fictícios próprios e de outro profissional.');

    const menu = page.locator('#navigation-list').getByRole('link');
    assert.equal(await menu.count(), 1);
    assert.equal(await menu.first().getAttribute('href'), '#agenda');
    assert.equal(await page.getByRole('button', { name: 'Novo agendamento' }).count(), 0);
    await page.goto(origin + '/painel.html?dia=' + day + '#relatorios');
    await page.waitForURL((url) => url.hash === '#agenda');
    await page.getByRole('heading', { name: heading, exact: true }).waitFor();
    await page.getByRole('article').first().waitFor();
    assert.equal(await page.getByRole('article').count(), expected.length);
    await page.getByRole('button', { name: 'Consultar' }).first().click();
    const modal = page.getByRole('dialog');
    await modal.getByRole('heading', { name: 'Consulta do aluno' }).waitFor();
    assert.equal(await modal.getByText('Valor do atendimento', { exact: true }).count(), 0);
    assert.equal(await modal.getByText('Repasse', { exact: true }).count(), 0);
    assert.equal(await modal.getByLabel('Registrar presença').count(), 0);
    await modal.getByRole('button', { name: 'Fechar' }).click();
    await screenshot(page, '01-minha-agenda');

    const requested = new URLSearchParams(period);
    requested.set('professional', unrelated.assignment.professional.id);
    requested.set('student', unrelated.assignment.student.id);
    const agenda = await page.request.get(origin + '/api/atendimentos?' + requested);
    assert.equal(agenda.status(), 200);
    const records = await agenda.json();
    assert.deepEqual(records.map((row) => row.id).sort(), expected.map((row) => row.id).sort());
    for (const row of records) {
      assert.equal(row.assignment.professional.id, profile.id);
      assert.ok(!Object.hasOwn(row, 'professional_payout') && !Object.hasOwn(row, 'charged_amount'));
    }

    for (const route of ['equipe', 'alunos', 'servicos', 'relatorios']) {
      assert.equal((await page.request.get(origin + '/api/' + route)).status(), 403);
    }
    for (const route of ['equipe', 'alunos', 'servicos', 'atendimentos', 'atendimentos/' + expected[0].id + '/presenca']) {
      const denied = await page.request.post(origin + '/api/' + route, { headers, data: { status: 'pending' } });
      assert.equal(denied.status(), 403);
    }
    console.log('PASS agenda do profissional filtra pela sessão, e rotas administrativas exigem privilégio');

    const client = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_PUBLISHABLE_KEY, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    });
    const auth = await client.auth.signInWithPassword({ email, password: professionalPassword });
    assert.equal(auth.data.user?.id, profile.id);
    for (const [table, projection] of [
      ['profiles', 'id'], ['students', 'id'], ['service_types', 'id'],
      ['professional_service_types', 'professional_id'], ['student_service_assignments', 'id'],
      ['appointments', 'id,charged_amount,professional_payout'], ['attendance', 'status'],
    ]) {
      const result = await client.from(table).select(projection).limit(1);
      assert.ok(!result.error && result.data.length === 0, 'A RLS deve ocultar os dados diretos de ' + table);
    }
    const present = expected.find((row) => row.attendance.status === 'present');
    assert.ok(present, 'O teste exige um atendimento fictício com presença registrada.');
    const denied = await client.rpc('record_attendance', { p_appointment_id: present.id, p_status: 'present' });
    assert.equal(denied.error?.code, '42501');
    console.log('PASS Supabase recusa a gravação direta de presença e restringe a leitura de tabelas');

    const advance = (id, status, outcome) => page.request.post(origin + '/api/atendimentos/' + id + '/andamento', {
      headers, data: { status, outcome },
    });
    assert.equal((await advance(unrelated.id, 'confirmed')).status(), 404);

    const teamResponse = await adminContext.request.get(origin + '/api/equipe');
    assert.equal(teamResponse.status(), 200);
    const team = await teamResponse.json();
    const qualification = team.find((member) => member.id === profile.id)?.services
      .find((link) => link.available_for_booking && link.service.is_active);
    assert.ok(qualification, 'É preciso um serviço fictício disponível para testar o andamento.');
    const student = expected[0].assignment.student;
    const quarterHour = 15 * 60000;
    const latest = Math.floor((Date.now() - 3600000) / quarterHour) * quarterHour;
    const dayStart = Date.parse(day + 'T00:00:00-03:00');
    const duration = qualification.service.default_duration_minutes * 60000;
    const starts = Array.from({ length: 40 }, (_, index) => latest - index * quarterHour)
      .find((start) => start >= dayStart && !all.some((row) => row.status !== 'cancelled' &&
        (row.assignment.professional.id === profile.id || row.assignment.student.id === student.id) &&
        start < Date.parse(row.ends_at) && start + duration > Date.parse(row.starts_at)));
    assert.ok(starts, 'É preciso um horário passado livre no dia da demonstração.');

    const booked = await adminContext.request.post(origin + '/api/atendimentos', {
      headers,
      data: {
        student_id: student.id, professional_id: profile.id,
        service_type_id: qualification.service_type_id, starts_at: new Date(starts).toISOString(),
      },
    });
    assert.equal(booked.status(), 201);
    const { id } = await booked.json();
    assert.equal((await advance(id, 'completed', 'absent')).status(), 409);
    await page.reload();
    const hour = new Intl.DateTimeFormat('pt-BR', {
      timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit',
    }).format(starts);
    const card = page.getByRole('article').filter({ hasText: student.full_name })
      .filter({ has: page.getByText(hour, { exact: true }) });
    await card.getByText(/Aguardando confirmação/).waitFor();
    await card.getByRole('button', { name: 'Consultar' }).click();
    await modal.getByRole('button', { name: 'Confirmar atendimento' }).click();
    await card.getByText(/Confirmado/).waitFor();
    await card.getByRole('button', { name: 'Consultar' }).click();
    await modal.getByLabel('Resultado do atendimento').selectOption('absent');
    await modal.getByRole('button', { name: 'Finalizar atendimento' }).click();
    await card.getByText(/Finalizado.*Ausente/).waitFor();
    await page.reload();
    await card.getByText(/Finalizado.*Ausente/).waitFor();
    await screenshot(page, '02-atendimento-finalizado');
    const persisted = await adminContext.request.get(origin + '/api/atendimentos?' + period);
    assert.equal(persisted.status(), 200);
    const result = (await persisted.json()).find((row) => row.id === id);
    assert.equal(result?.status, 'completed');
    assert.equal(result?.attendance.status, 'absent');
    assert.equal((await advance(id, 'completed', 'present')).status(), 409);
    console.log('PASS confirmação e finalização pela interface, com persistência e escopo do profissional');
  } finally {
    await page.close();
    await adminContext.close();
  }
}

module.exports = { verifyProfessionalAgenda };
