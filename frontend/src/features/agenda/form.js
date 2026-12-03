import {
  dialog, el, field, formSubmit, group, inputDateTime, instant, money, percent, estimatePayout, status,
} from '../../shared/ui.js';
import { endOfSession } from './scheduling.js';

export async function appointmentForm(data, day, onSaved) {
  const loading = status('Buscando alunos, profissionais e serviços…');
  const d = dialog('Novo agendamento', loading);
  try {
    const [students, professionals, services] = await Promise.all([
      data.listStudents(), data.listProfessionals(), data.listServices(),
    ]);
    if (!d.open) return;
    const active = professionals.filter((professional) => professional.is_active);
    if (!students.length || !active.length || !services.length) {
      loading.replaceWith(status('Cadastre um aluno e um funcionário ativo com um tipo de atendimento antes de agendar.'));
      return;
    }
    const form = el('form', { className: 'feature-form' });
    const assignment = group(form, 'Atendimento');
    const choices = (records) => [
      { value: '', label: 'Selecione' },
      ...records.map((record) => ({ value: record.id, label: record.full_name })),
    ];
    const student = field(assignment, 'student_id', 'Aluno', { options: choices(students) });
    const professional = field(assignment, 'professional_id', 'Profissional', { options: choices(active) });
    const service = field(assignment, 'service_type_id', 'Tipo de atendimento', {
      options: [{ value: '', label: 'Selecione o profissional primeiro' }],
    });

    const timing = group(form, 'Horário da consulta');
    const start = field(timing, 'starts_at', 'Início (horário de Brasília)', {
      type: 'datetime-local', value: day + 'T09:00',
    });
    const end = field(timing, 'ends_at', 'Término previsto', {
      type: 'datetime-local', readOnly: true, required: false,
    });
    const duration = status('');
    duration.classList.add('full-width');
    timing.append(duration);

    function preview() {
      const selected = services.find((v) => v.id === service.value);
      const chosen = active.find((v) => v.id === professional.value);
      const rate = chosen?.services.find((link) => link.service_type_id === service.value)?.payout_percent;
      end.value = selected && start.value
        ? inputDateTime(endOfSession(instant(start.value), selected.default_duration_minutes, 1))
        : '';
      const split = selected && rate != null
        ? percent(rate) + ' · ' + money(estimatePayout(selected.default_amount, rate))
        : 'a definir';
      duration.textContent = selected
        ? `${selected.default_duration_minutes} minutos · Atendimento ${money(selected.default_amount)} · Repasse ${split}`
        : '';
    }

    professional.addEventListener('change', () => {
      const chosen = active.find((v) => v.id === professional.value);
      const compatible = services.filter((v) =>
        chosen?.services.some((s) => s.service_type_id === v.id && s.available_for_booking));
      service.replaceChildren(
        el('option', { value: '' }, compatible.length ? 'Selecione' : 'Nenhum serviço disponível'),
        ...compatible.map((v) => el('option', { value: v.id }, v.name)),
      );
      if (compatible.length === 1) service.value = compatible[0].id;
      preview();
    });
    service.addEventListener('change', preview);
    start.addEventListener('input', preview);

    formSubmit(form, () => data.bookAppointment({
      student_id: student.value,
      professional_id: professional.value,
      service_type_id: service.value,
      starts_at: instant(start.value),
    }), async () => {
      d.close();
      await onSaved(start.value.slice(0, 10));
    });
    loading.replaceWith(form);
  } catch (error) {
    loading.replaceWith(status(error.message, true));
  }
}
