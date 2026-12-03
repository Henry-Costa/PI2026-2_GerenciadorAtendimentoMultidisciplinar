import {
  el,
  button,
  field,
  table,
  toolbar,
  money,
  percent,
  one,
  localDate,
  addDays,
  dateLabel,
  timeLabel,
  status,
} from '../../shared/ui.js';
import { csvCell } from '../../shared/validation.js';
import { distribution } from '../agenda/summary.js';

const payable = (appointment) => appointment.status !== 'cancelled' &&
  one(appointment.attendance).status === 'present';
const cents = (amount) => Math.round(Number(amount) * 100);
const csvAmount = (amount) => amount == null ? '' : Number(amount).toFixed(2).replace('.', ',');

function summarizePayouts(records) {
  const summaries = new Map();
  for (const appointment of records.filter(payable)) {
    const professional = appointment.assignment.professional;
    if (!summaries.has(professional.id)) {
      summaries.set(professional.id, { name: professional.full_name, attended: 0, gross: 0, due: 0, missing: 0 });
    }
    const item = summaries.get(professional.id);
    item.attended++;
    item.gross += cents(appointment.charged_amount);
    if (appointment.professional_payout == null) item.missing++;
    else item.due += cents(appointment.professional_payout);
  }
  return [...summaries.values()].sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
}

function payableAmount(appointment) {
  return payable(appointment) ? appointment.professional_payout : 0;
}

export async function mount(root, data) {
  root.className = 'reports-view feature-page';
  const form = el('form', { className: 'agenda-filters' }),
    from = field(form, 'from', 'De', { type: 'date', value: localDate() }),
    to = field(form, 'to', 'Até', { type: 'date', value: addDays(localDate(), 6) }),
    list = el('div'),
    payoutList = el('div'),
    charts = el('div', { className: 'report-distributions' }),
    metrics = el('dl', { className: 'dashboard-metrics' }),
    feedback = status('');
  form.append(el('button', { type: 'submit', className: 'secondary-button' }, 'Gerar relatório'));
  let records = [],
    payouts = [],
    exportButton = button('Exportar CSV', exportCSV),
    exportPayoutButton = button('Exportar repasses', exportPayouts);
  let loadedRange = {},
    revision = 0;
  exportButton.disabled = exportPayoutButton.disabled = true;

  function downloadCSV(name, rows) {
    const blob = new Blob(['\uFEFF' + rows.map((row) => row.map(csvCell).join(';')).join('\r\n')], {
      type: 'text/csv;charset=utf-8',
    });
    const url = URL.createObjectURL(blob),
      a = el('a', {
        href: url,
        download: name + '-' + loadedRange.from + '-' + loadedRange.to + '.csv',
      });
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function exportCSV() {
    downloadCSV('atendimentos', [
      ['Data', 'Horário', 'Profissional', 'Atendimento', 'Situação', 'Presença', 'Valor da aula (R$)', 'Percentual do profissional (%)', 'Repasse registrado (R$)', 'A pagar (R$)'],
      ...records.map((a) => [
        dateLabel(a.starts_at), timeLabel(a.starts_at), a.assignment.professional.full_name, a.assignment.service.name,
        a.status, one(a.attendance).status, csvAmount(a.charged_amount),
        csvAmount(a.professional_payout_percent), csvAmount(a.professional_payout), csvAmount(payableAmount(a)),
      ]),
    ]);
  }

  function exportPayouts() {
    downloadCSV('repasses', [
      ['Profissional', 'Aulas com presença', 'Valor das aulas (R$)', 'Aulas sem repasse definido', 'Repasse calculado (R$)'],
      ...payouts.map((item) => [
        item.name, item.attended, csvAmount(item.gross / 100), item.missing,
        csvAmount(item.missing === item.attended ? null : item.due / 100),
      ]),
    ]);
  }

  async function load() {
    const current = ++revision,
      range = { from: from.value, to: to.value };
    feedback.textContent = 'Carregando relatório…';
    exportButton.disabled = exportPayoutButton.disabled = true;
    try {
      const result = await data.listAppointments(range);
      if (current !== revision) return;
      records = result;
      payouts = summarizePayouts(records);
      loadedRange = range;
      const total = records
        .filter((a) => a.status !== 'cancelled')
        .reduce((sum, a) => sum + cents(a.charged_amount), 0);
      const totalDue = payouts.reduce((sum, item) => sum + item.due, 0);
      const missing = payouts.reduce((sum, item) => sum + item.missing, 0);
      metrics.replaceChildren(
        ...[
          ['Consultas no período', records.length],
          ['Aguardando confirmação', records.filter((a) => a.status === 'scheduled').length],
          ['Confirmados', records.filter((a) => a.status === 'confirmed').length],
          [
            'Alunos atendidos',
            new Set(
              records
                .filter(payable)
                .map((a) => a.assignment.student.id),
            ).size,
          ],
          ['Presenças', records.filter((a) => one(a.attendance).status === 'present').length],
          ['Ausências', records.filter((a) => one(a.attendance).status === 'absent').length],
          ['Valor previsto (sem canceladas)', money(total / 100)],
          [missing ? 'Repasse calculado até agora' : 'Total a pagar', money(totalDue / 100)],
        ].map(([label, v]) => el('div', {}, el('dt', {}, label), el('dd', {}, v))),
      );
      payoutList.replaceChildren(renderPayouts());
      charts.replaceChildren(
        distribution('Atendimentos por área', records, (a) => a.service.name),
        distribution('Atendimentos por profissional', records, (a) => a.professional.full_name),
      );
      list.replaceChildren(
        records.length
          ? table(
              ['Data e horário', 'Profissional', 'Atendimento', 'Consulta', 'Presença', 'Valor da aula', 'Percentual do profissional', 'Repasse a pagar'],
              records.map((a) => [
                dateLabel(a.starts_at) + ' · ' + timeLabel(a.starts_at),
                one(a.assignment).professional?.full_name || '—',
                one(a.assignment).service?.name || '—',
                {
                  scheduled: 'Agendado',
                  confirmed: 'Confirmado',
                  completed: 'Finalizado',
                  cancelled: 'Cancelado',
                }[a.status],
                {
                  pending: 'Pendente',
                  present: 'Presente',
                  absent: 'Ausente',
                  cancelled: 'Cancelado',
                }[one(a.attendance).status] || 'Pendente',
                money(a.charged_amount),
                a.professional_payout_percent == null ? '—' : percent(a.professional_payout_percent),
                payableAmount(a) == null ? 'A definir' : money(payableAmount(a)),
              ]),
            )
          : status('Nenhum atendimento no período.'),
      );
      feedback.textContent = 'Valores previstos não representam pagamentos recebidos.';
      exportButton.disabled = false;
      exportPayoutButton.disabled = payouts.length === 0;
    } catch (error) {
      if (current !== revision) return;
      records = [];
      payouts = [];
      list.replaceChildren();
      payoutList.replaceChildren();
      metrics.replaceChildren();
      charts.replaceChildren();
      feedback.textContent = error.message;
    }
  }

  function renderPayouts() {
    if (!payouts.length) return status('Nenhuma aula com presença registrada no período.');
    return table(['Profissional', 'Aulas com presença', 'Valor das aulas', 'Aulas sem repasse definido', 'Repasse calculado'],
      payouts.map((item) => [
        item.name, item.attended, money(item.gross / 100), item.missing,
        item.missing === item.attended ? 'A definir' : money(item.due / 100),
      ]));
  }

  form.addEventListener('input', () => {
    revision++;
    exportButton.disabled = exportPayoutButton.disabled = true;
    feedback.textContent = 'Gere o relatório para atualizar o período selecionado.';
  });
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    load();
  });
  root.append(
    toolbar(
      'Relatório de atendimentos',
      'Acompanhamento da agenda e valores previstos no período.',
      exportButton,
    ),
    form,
    feedback,
    metrics,
    el('section', { className: 'report-payouts' },
      toolbar('Repasses por profissional',
        'Considere as aulas com presença registrada no período.', exportPayoutButton),
      payoutList),
    charts,
    list,
  );
  await load();
}
