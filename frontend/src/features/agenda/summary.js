import {
  addDays,
  button,
  dateLabel,
  dialog,
  el,
  field,
  formSubmit,
  inputDateTime,
  localDate,
  money,
  percent,
  status,
  table,
  timeLabel,
} from '../../shared/ui.js';
import { normalizeSearch } from '../../shared/validation.js';

export const labels = {
  scheduled: 'Aguardando confirmação',
  confirmed: 'Confirmado',
  completed: 'Finalizado',
  cancelled: 'Cancelado',
  pending: 'Pendente',
  present: 'Presente',
  absent: 'Ausente',
};

export function dateOf(row) {
  return inputDateTime(row.starts_at).slice(0, 10);
}

export function badge(state) {
  return el(
    'span',
    { className: 'agenda-status agenda-status-' + (state === 'scheduled' ? 'pending' : state) },
    labels[state],
  );
}

export function distribution(title, records, getName, period) {
  const values = new Map();
  for (const record of records) {
    const name = getName(record.assignment);
    values.set(name, (values.get(name) || 0) + 1);
  }
  const max = Math.max(1, ...values.values());
  const chart = el('div', { className: 'area-chart', role: 'list', 'aria-label': title });
  for (const [name, count] of [...values].sort(([a], [b]) => a.localeCompare(b, 'pt-BR'))) {
    const bar = el('span', { className: 'area-chart-bar' });
    bar.style.width = (count / max) * 100 + '%';
    chart.append(
      el(
        'div',
        { className: 'area-chart-row', role: 'listitem' },
        el('span', { className: 'area-chart-label' }, name),
        el('span', { className: 'area-chart-track' }, bar),
        el('strong', { className: 'area-chart-value' }, count),
      ),
    );
  }
  return el(
    'section',
    { className: 'dashboard-chart' },
    el(
      'div',
      { className: 'dashboard-chart-heading' },
      el('h3', {}, title),
      period && el('span', {}, period),
    ),
    records.length
      ? chart
      : el('p', { className: 'agenda-period' }, 'Nenhum atendimento no período.'),
  );
}

export function timeRange(row) {
  return timeLabel(row.starts_at) + ' – ' + timeLabel(row.ends_at);
}

async function history(data, kind, id) {
  const records = await data.listAppointments({ [kind]: id });
  if (!records.length)
    return el('p', { className: 'agenda-period' }, 'Nenhum atendimento registrado.');
  const isStudent = kind === 'student';
  return table(
    ['Data', 'Horário', isStudent ? 'Profissional' : 'Aluno', 'Área', 'Status'],
    records.map((row) => [
      dateLabel(row.starts_at),
      timeRange(row),
      (isStudent ? row.assignment.professional : row.assignment.student).full_name,
      row.assignment.service.name,
      badge(row.status),
    ]),
  );
}

export async function showHistory(data, kind, record) {
  const loading = status('Carregando histórico…');
  const modal = dialog(record.full_name, el('section', { className: 'student-profile-view' },
    el('p', {}, record.specialty || 'Nascimento em ' + dateLabel(record.birth_date)),
    el('h3', {}, 'Histórico de atendimentos'),
    loading,
  ));
  try {
    const content = await history(data, kind, record.id);
    if (modal.open) loading.replaceWith(content);
  } catch (error) {
    if (modal.open) loading.replaceWith(status(error.message, true));
  }
}

export function details(row, { showFinancial = true, saveAttendance, advanceAppointment, onSaved } = {}) {
  const { student, professional, service } = row.assignment;
  const body = el('div', {}, el('dl', { className: 'student-details' }, ...[
    ['Aluno', student.full_name],
    ['Data e horário', dateLabel(row.starts_at) + ' · ' + timeRange(row)],
    ['Profissional', professional.full_name],
    ['Área', service.name],
    ['Status', badge(row.status)],
    ['Presença', labels[row.attendance?.status || 'pending']],
    ...(showFinancial ? [
      ['Valor do atendimento', money(row.charged_amount)],
      ['Repasse', row.professional_payout == null ? 'A definir' :
        [row.professional_payout_percent == null ? null : percent(row.professional_payout_percent),
          money(row.professional_payout)].filter(Boolean).join(' · ')],
    ] : []),
    ['Sessão', row.session_units === 2 ? 'Dupla' : 'Simples'],
    ['Frequência', row.series_id ? 'Semanal' : 'Única'],
  ].map(([label, value]) => el('div', {}, el('dt', {}, label), el('dd', {}, value)))));
  const d = dialog('Consulta do aluno', body);
  if (advanceAppointment && ['scheduled', 'confirmed'].includes(row.status)) {
    const confirming = row.status === 'scheduled';
    if (!confirming && Date.parse(row.starts_at) > Date.now()) {
      body.append(status('A finalização fica disponível a partir do horário do atendimento.'));
      return;
    }
    const form = el('form', { className: 'feature-form' });
    const outcome = confirming ? null : field(form, 'outcome', 'Resultado do atendimento', {
      options: [
        { value: '', label: 'Selecione' },
        { value: 'present', label: 'Realizado' },
        { value: 'absent', label: 'Não realizado' },
      ],
    });
    const next = confirming ? 'confirmed' : 'completed';
    const save = formSubmit(form, () => advanceAppointment(row.id, next, outcome?.value), async () => {
      d.close();
      await onSaved(confirming ? 'Atendimento confirmado.' : 'Atendimento finalizado.');
    });
    save.textContent = confirming ? 'Confirmar atendimento' : 'Finalizar atendimento';
    body.append(form);
    return;
  }
  if (!saveAttendance || row.status === 'cancelled') return;
  if (Date.parse(row.starts_at) > Date.now()) {
    body.append(status('O registro de presença fica disponível no horário da aula.'));
    return;
  }
  const form = el('form', { className: 'feature-form' });
  const presence = field(form, 'attendance', 'Registrar presença', {
    value: row.attendance?.status || 'pending',
    options: ['pending', 'present', 'absent'].map((value) => ({ value, label: labels[value] })),
  });
  formSubmit(form, () => saveAttendance(row.id, presence.value), async () => {
    d.close();
    await onSaved('Presença atualizada.');
  });
  body.append(form);
}

export function filterOptions(names, first = 'Todos') {
  return [
    { value: '', label: first },
    ...[...new Set(names)]
      .sort((a, b) => a.localeCompare(b, 'pt-BR'))
      .map((name) => ({ value: name, label: name })),
  ];
}

export function upcomingList(records) {
  const today = localDate();
  const form = el('form', {
    className: 'agenda-filters',
    'aria-label': 'Busca e filtros da agenda',
  });
  const query = field(form, 'search', 'Buscar aluno, profissional ou área', {
    required: false,
    type: 'search',
    placeholder: 'Nome ou área de atendimento',
  });
  query.parentElement.classList.add('agenda-search');
  const period = field(form, 'period', 'Período', {
    value: 7,
    required: false,
    options: [
      { value: 7, label: 'Próximos 7 dias' },
      { value: 1, label: 'Hoje' },
    ],
  });
  const staff = field(form, 'professional', 'Profissional', {
    required: false,
    options: filterOptions(records.map((r) => r.assignment.professional.full_name)),
  });
  const area = field(form, 'area', 'Área', {
    required: false,
    options: filterOptions(
      records.map((r) => r.assignment.service.name),
      'Todas',
    ),
  });
  const state = field(form, 'status', 'Status', {
    required: false,
    options: [
      { value: '', label: 'Todos' },
      ...['scheduled', 'confirmed', 'completed', 'cancelled'].map((value) => ({
        value,
        label: labels[value],
      })),
    ],
  });
  form.append(
    el(
      'button',
      { type: 'reset', className: 'agenda-reset', 'aria-label': 'Limpar busca e filtros' },
      '↺',
    ),
  );
  const range = el('p', { className: 'agenda-period' });
  const result = el('p', { className: 'agenda-results', role: 'status' });
  const list = el('div');
  function render() {
    const last = addDays(today, Number(period.value) - 1);
    const window = records.filter((r) => dateOf(r) <= last);
    const search = normalizeSearch(query.value);
    const rows = window.filter(
      ({ assignment: { student, professional, service }, status }) =>
        (!staff.value || staff.value === professional.full_name) &&
        (!area.value || area.value === service.name) &&
        (!state.value || state.value === status) &&
        normalizeSearch(
          [student.full_name, professional.full_name, service.name].join(' '),
        ).includes(search),
    );
    range.textContent = dateLabel(today) + ' a ' + dateLabel(last);
    result.textContent = rows.length + ' de ' + window.length + ' atendimentos no período';
    list.replaceChildren(
      rows.length
        ? table(
            ['Data', 'Horário', 'Aluno', 'Profissional', 'Área', 'Status', 'Ações'],
            rows.map((row) => [
              dateLabel(row.starts_at),
              timeRange(row),
              row.assignment.student.full_name,
              row.assignment.professional.full_name,
              row.assignment.service.name,
              badge(row.status),
              button('Consultar', () => details(row), 'student-consult-button'),
            ]),
          )
        : el(
            'p',
            { className: 'agenda-period' },
            'Nenhum atendimento corresponde à busca e aos filtros.',
          ),
    );
  }
  form.addEventListener('input', render);
  form.addEventListener('reset', () => queueMicrotask(render));
  form.addEventListener('submit', (event) => event.preventDefault());
  render();
  return el('div', {}, form, range, result, list);
}
