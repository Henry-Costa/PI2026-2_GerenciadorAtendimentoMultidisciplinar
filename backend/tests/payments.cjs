const assert = require('node:assert/strict');
const { readFile } = require('node:fs/promises');

const localDateTime = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', hour12: false,
});
const currency = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const displayMoney = (amount) => currency.format(amount).replace(/\s/g, ' ');

async function verifyPayments(page, { origin, appointment, save, screenshot }) {
  const { estimatePayout } = await import('../../frontend/src/shared/ui.js');
  async function read(endpoint) {
    const result = await page.request.get(origin + '/api/' + endpoint);
    const data = await result.json();
    assert.equal(result.status(), 200, data.error);
    return data;
  }

  await page.getByRole('link', { name: 'Equipe', exact: true }).click();
  const team = await read('equipe');
  const presentations = [
    ['Camila Prado', 'Psicóloga', 'Psicoterapia individual'],
    ['Carolina Vale', 'Psicopedagoga', 'Psicopedagogia'],
    ['Marina Alencar', 'Professora', 'Reforço escolar'],
  ].map(([name, specialty, className]) => {
    const professional = team.find((entry) => entry.full_name === name && entry.specialty === specialty);
    const available = professional?.services.filter((link) => link.available_for_booking);
    assert.equal(available?.length, 1);
    assert.equal(available[0].service.name, className);
    assert.ok(available[0].payout_percent != null);
    return { professional, link: available[0] };
  });
  for (const { professional, link } of presentations) {
    const row = page.getByRole('row').filter({ has: page.getByRole('cell', {
      name: professional.full_name, exact: true,
    }) });
    await row.waitFor();
    const text = (await row.innerText()).replace(/\s/g, ' ');
    assert.ok(text.includes(displayMoney(link.service.default_amount)));
    assert.ok(text.includes(displayMoney(estimatePayout(link.service.default_amount, link.payout_percent))));
  }
  await screenshot(page, '01-equipe-valores-e-repasses');
  const example = presentations[0];
  const exampleRow = page.getByRole('row').filter({ hasText: example.professional.full_name });
  await exampleRow.getByRole('button', { name: 'Editar perfil' }).click();
  const profile = page.getByRole('dialog');
  await profile.getByRole('button', { name: '70% para o profissional' }).waitFor();
  await screenshot(page, '03-percentual-no-perfil');
  await profile.getByRole('button', { name: 'Fechar' }).click();
  const invalidRate = await page.request.post(origin + '/api/equipe/' + example.professional.id + '/repasses', {
    headers: { Origin: origin },
    data: { is_active: true, rates: [{ service_type_id: example.link.service_type_id, payout_percent: 101 }] },
  });
  assert.equal(invalidRate.status(), 400);

  const interval = 15 * 60000;
  const before = Math.floor((Date.now() - 2 * 3600000) / interval) * interval;
  const date = localDateTime.format(new Date(before)).slice(0, 10);
  const period = 'atendimentos?' + new URLSearchParams({ from: date, to: date });
  const students = (await read('alunos')).filter((student) => student.care_started_at <= date);
  assert.ok(students.length >= presentations.length, 'São necessários três alunos fictícios disponíveis no período.');
  const previous = await read(period);
  const scheduled = [];

  for (const [index, { professional, link }] of presentations.entries()) {
    const student = students[index];
    const starts = Array.from({ length: 40 }, (_, step) => before - step * interval).find((candidate) => {
      const ends = candidate + link.service.default_duration_minutes * 60000;
      return localDateTime.format(new Date(candidate)).startsWith(date) &&
        !previous.some((row) =>
          row.status !== 'cancelled' &&
          (row.assignment.professional.id === professional.id || row.assignment.student.id === student.id) &&
          candidate < Date.parse(row.ends_at) && ends > Date.parse(row.starts_at));
    });
    assert.ok(starts, 'Nenhum horário passado disponível para o teste.');
    const hour = localDateTime.format(new Date(starts)).slice(11, 16);
    await page.getByRole('link', { name: 'Agenda', exact: true }).click();
    await appointment(page, hour, student.full_name, professional.full_name, link.service.name, date);
    const id = await save(page, 'atendimentos', 201);
    await page.getByRole('dialog').waitFor({ state: 'hidden' });
    scheduled.push({ id, hour, professional, student, link });
  }

  async function openReport() {
    await page.getByRole('link', { name: 'Relatórios', exact: true }).click();
    await page.locator('#page-content input[name=from]').fill(date);
    await page.locator('#page-content input[name=to]').fill(date);
    await page.getByRole('button', { name: 'Gerar relatório' }).click();
    await page.getByText('Valores previstos não representam pagamentos recebidos.').waitFor();
  }

  await openReport();
  for (const { professional, hour } of scheduled) {
    const row = page.getByRole('row').filter({ hasText: professional.full_name }).filter({ hasText: hour });
    const due = await row.getByRole('cell').last().innerText();
    assert.equal(due.replace(/\s/g, ' '), displayMoney(0));
  }
  console.log('PASS aulas pendentes ficam fora dos repasses a pagar');

  const recorded = [];
  try {
    await page.getByRole('link', { name: 'Agenda', exact: true }).click();
    for (const { id, student, hour } of scheduled) {
      const card = page.getByRole('article').filter({ hasText: student.full_name })
        .filter({ has: page.getByText(hour, { exact: true }) });
      await card.getByRole('button', { name: 'Consultar' }).click();
      await page.getByLabel('Registrar presença').selectOption('present');
      await save(page, 'atendimentos/' + id + '/presenca', 204);
      recorded.push(id);
      await page.getByRole('dialog').waitFor({ state: 'hidden' });
    }
    const stored = await read(period);
    for (const { id, link } of scheduled) {
      const row = stored.find((entry) => entry.id === id);
      assert.equal(row?.attendance.status, 'present');
      assert.equal(Number(row.charged_amount), Number(link.service.default_amount));
      assert.equal(Number(row.professional_payout_percent), Number(link.payout_percent));
      assert.equal(Number(row.professional_payout), estimatePayout(link.service.default_amount, link.payout_percent));
    }

    await openReport();
    await page.reload();
    await openReport();
    for (const { professional } of presentations) {
      const total = stored.filter((row) => row.assignment.professional.id === professional.id &&
        row.status !== 'cancelled' && row.attendance?.status === 'present')
        .reduce((sum, row) => sum + Math.round(Number(row.professional_payout) * 100), 0) / 100;
      const summary = page.locator('.report-payouts').getByRole('row').filter({ hasText: professional.full_name });
      assert.equal((await summary.getByRole('cell').last().innerText()).replace(/\s/g, ' '), displayMoney(total));
    }
    const downloadEvent = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Exportar repasses' }).click();
    const download = await downloadEvent;
    assert.match(download.suggestedFilename(), /^repasses-.*\.csv$/);
    const csv = await readFile(await download.path(), 'utf8');
    for (const { professional } of presentations) assert.ok(csv.includes(professional.full_name));
    await screenshot(page, '02-relatorio-de-pagamento');
    console.log('PASS presença persistida, total por profissional após recarga e exportação CSV');

    const { professional, link } = presentations.at(-1);
    const originalRate = Number(link.payout_percent);
    const setRate = async (amount) => {
      await page.getByRole('link', { name: 'Equipe', exact: true }).click();
      await page.getByRole('row').filter({ hasText: professional.full_name })
        .getByRole('button', { name: 'Editar perfil' }).click();
      const rate = page.getByLabel('Percentual de ' + link.service.name + ' (%)');
      if ([50, 70].includes(amount)) {
        await page.getByRole('button', { name: amount + '% para o profissional' }).click();
        assert.equal(await rate.inputValue(), String(amount));
      } else {
        await rate.fill(String(amount));
      }
      await save(page, 'equipe/' + professional.id + '/repasses', 204);
      await page.getByRole('dialog').waitFor({ state: 'hidden' });
    };
    const updatedRate = originalRate === 70 ? 50 : 70;
    await setRate(updatedRate);
    try {
      assert.equal(Number((await read('equipe')).find((item) => item.id === professional.id)
        .services.find((item) => item.service_type_id === link.service_type_id).payout_percent), updatedRate);
      const historical = (await read(period)).find((row) => row.id === scheduled.at(-1).id);
      assert.equal(Number(historical.professional_payout_percent), originalRate);
      assert.equal(Number(historical.professional_payout), estimatePayout(link.service.default_amount, originalRate));
    } finally {
      await setRate(originalRate);
    }
    console.log('PASS perfil com opções 70/30 e 50/50 preserva os percentuais e valores já agendados');
  } finally {
    for (const id of recorded) {
      const result = await page.request.post(origin + '/api/atendimentos/' + id + '/presenca', {
        headers: { Origin: origin }, data: { status: 'pending' },
      });
      assert.equal(result.status(), 204);
    }
  }
}

module.exports = { verifyPayments };
