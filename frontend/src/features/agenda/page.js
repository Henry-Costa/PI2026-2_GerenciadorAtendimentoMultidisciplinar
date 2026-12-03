import {
  el, button, field, table, toolbar, localDate, addDays, dateLabel, timeLabel, status, searchBox,
} from '../../shared/ui.js';
import { normalizeSearch } from '../../shared/validation.js';
import { calendar, weekStart } from './calendar.js';
import { appointmentForm } from './form.js';
import { details, filterOptions } from './summary.js';

const labels = {
  scheduled: 'Aguardando confirmação', confirmed: 'Confirmado', completed: 'Finalizado',
  cancelled: 'Cancelado', pending: 'Pendente', present: 'Presente', absent: 'Ausente',
};

export async function mount(root, data) {
  const admin = data.profile.role === 'admin';
  const [professionals, services] = admin
    ? await Promise.all([data.listProfessionals(), data.listServices()])
    : [[], []];
  const filters = el('form', { className: 'agenda-filters' });
  const list = el('div');
  const feedback = status('');
  const saved = status('');
  const requested = new URLSearchParams(location.search).get('dia');
  let day = /^\d{4}-\d{2}-\d{2}$/.test(requested) && Number.isFinite(Date.parse(requested))
    ? requested : localDate();
  let mode = 'calendar';
  let records = [];
  let search = '';
  let loadRevision = 0;

  const from = field(filters, 'from', 'De', { type: 'date', value: day });
  const to = field(filters, 'to', 'Até', { type: 'date', value: addDays(day, 6) });
  const state = field(filters, 'status', 'Situação', {
    required: false,
    options: [
      { value: '', label: 'Todas' },
      ...['scheduled', 'confirmed', 'completed', 'cancelled'].map((value) => ({
        value, label: labels[value],
      })),
    ],
  });
  const professional = admin ? field(filters, 'professional', 'Profissional', {
    required: false, options: filterOptions(professionals.map((row) => row.full_name)),
  }) : null;
  const area = admin ? field(filters, 'area', 'Atendimento', {
    required: false, options: filterOptions(services.map((row) => row.name), 'Todos'),
  }) : null;
  const submit = el('button', { type: 'submit', className: 'secondary-button' }, 'Atualizar');
  filters.append(submit);
  const views = [['calendar', 'Calendário'], ['list', 'Lista por período']];
  const modeButtons = views.map(([key, label]) => button(label, () => {
    mode = key;
    load();
  }));

  function selectDay(value) {
    day = value;
    const url = new URL(location.href);
    url.searchParams.set('dia', day);
    history.replaceState(null, '', url);
  }

  function consultationButton(appointment) {
    return button('Consultar', () => details(appointment, {
      showFinancial: admin,
      saveAttendance: admin ? data.recordAttendance : undefined,
      advanceAppointment: admin ? undefined : data.advanceAppointment,
      onSaved: async (message) => {
        saved.textContent = message;
        await load();
      },
    }), 'student-consult-button');
  }

  function render() {
    const rows = records.filter((a) => {
      const { student, professional: employee, service } = a.assignment;
      return (!state.value || a.status === state.value) &&
        (!professional?.value || employee.full_name === professional.value) &&
        (!area?.value || service.name === area.value) &&
        normalizeSearch([student.full_name, employee.full_name, service.name].join(' ')).includes(normalizeSearch(search));
    });
    if (mode === 'calendar') {
      list.replaceChildren(calendar(day, rows, (selected) => {
        selectDay(selected);
        load();
      }, consultationButton, labels));
      return;
    }
    list.replaceChildren(rows.length
      ? table(['Data / horário', 'Aluno', ...(admin ? ['Profissional'] : []), 'Atendimento', 'Consulta', 'Presença', 'Ações'],
        rows.map((a) => [
          el('div', {}, dateLabel(a.starts_at), el('br'), timeLabel(a.starts_at) + ' – ' + timeLabel(a.ends_at)),
          a.assignment.student.full_name,
          ...(admin ? [a.assignment.professional.full_name] : []),
          a.assignment.service.name,
          labels[a.status] || a.status, labels[a.attendance?.status] || 'Pendente',
          consultationButton(a),
        ]))
      : status('Nenhum atendimento no período ou nos filtros selecionados.'));
  }

  async function load() {
    const revision = ++loadRevision;
    modeButtons.forEach((control, index) =>
      control.setAttribute('aria-pressed', String(mode === views[index][0])),
    );
    for (const element of [from.parentElement, to.parentElement, submit]) {
      element.hidden = mode === 'calendar';
    }
    submit.disabled = true;
    feedback.textContent = 'Carregando agenda…';
    feedback.className = 'feedback';
    feedback.setAttribute('role', 'status');
    try {
      const monday = weekStart(day);
      const range = mode === 'calendar'
        ? { from: monday, to: addDays(monday, 6) }
        : { from: from.value, to: to.value };
      const result = await data.listAppointments(range);
      if (revision !== loadRevision) return;
      records = result;
      feedback.textContent = '';
      render();
    } catch (error) {
      if (revision === loadRevision) {
        records = [];
        list.replaceChildren();
        feedback.textContent = error.message;
        feedback.className = 'feedback error';
        feedback.setAttribute('role', 'alert');
      }
    } finally {
      if (revision === loadRevision) submit.disabled = false;
    }
  }

  filters.addEventListener('submit', (event) => {
    event.preventDefault();
    load();
  });
  for (const control of [state, professional, area]) control?.addEventListener('change', render);
  root.append(
    toolbar(admin ? 'Agenda semanal' : 'Minha agenda',
      admin ? 'Agende um atendimento e confira o horário na agenda.' : 'Consulte, confirme e finalize seus atendimentos.',
      admin ? button('Novo agendamento', () => appointmentForm(data, mode === 'calendar' ? day : from.value, async (selected) => {
        selectDay(selected);
        if (mode === 'list' && (day < from.value || day > to.value)) {
          from.value = day;
          to.value = addDays(day, 6);
        }
        saved.textContent = 'Atendimento agendado.';
        await load();
      }), 'new-student-button') : null),
    el('div', { className: 'agenda-views', role: 'group', 'aria-label': 'Visualização da agenda' }, modeButtons),
    el('div', { className: 'calendar-filters' }, filters, searchBox((value) => {
      search = value;
      render();
    })),
    saved,
    feedback,
    list,
  );
  await load();
}
