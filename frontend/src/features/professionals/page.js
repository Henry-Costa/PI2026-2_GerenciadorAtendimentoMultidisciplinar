import {
  el, button, dialog, field, group, formSubmit, value, table, toolbar, money, percent,
  estimatePayout, searchBox, status,
} from '../../shared/ui.js';
import { normalizeSearch } from '../../shared/validation.js';
import { showHistory } from '../agenda/summary.js';

const specialties = new Map([
  ['Psicóloga', 'Psicoterapia individual'],
  ['Psicopedagoga', 'Psicopedagogia'],
  ['Professora', 'Reforço escolar'],
]);

function specialtyServices(catalog, professionals) {
  return new Map([...specialties].map(([specialty, name]) => {
    const named = catalog.find((service) => service.name === name);
    if (named) return [specialty, named.id];
    const linked = new Set(professionals.filter((professional) => professional.specialty === specialty)
      .flatMap((professional) => professional.services.filter((link) => link.available_for_booking)
        .map((link) => link.service_type_id))
      .filter((id) => catalog.some((service) => service.id === id)));
    return [specialty, linked.size === 1 ? [...linked][0] : null];
  }));
}

function payoutField(container, label, initial) {
  return field(container, 'payout', label, {
    type: 'number', min: 0, max: 100, step: '0.01', value: initial,
  });
}

function activeField(container, value = true) {
  return field(container, 'is_active', 'Situação', {
    value: String(value),
    options: [{ value: 'true', label: 'Ativo' }, { value: 'false', label: 'Inativo' }],
  });
}

export async function mount(root, data) {
  root.className = 'team-view';
  let records = await data.listProfessionals();
  let query = '';
  const list = el('div');
  const feedback = status('');
  const inactive = el('input', { type: 'checkbox' });

  function render() {
    const rows = records.filter((p) =>
      normalizeSearch(p.full_name + ' ' + p.specialty).includes(normalizeSearch(query)),
    );
    list.replaceChildren(rows.length
      ? table(['Profissional', 'Especialidade', 'Valor do atendimento', 'Repasse por atendimento', 'Situação', 'Ações'],
        rows.map((p) => {
          const available = p.services.filter((link) => link.available_for_booking);
          return [
            p.full_name,
            p.specialty,
            el('div', {}, ...available.map(({ service }) =>
              el('div', {}, service.name + ' · ' + money(service.default_amount)))),
            el('div', {}, ...available.map(({ service, payout_percent }) =>
              el('div', {}, service.name + ' · ' + (payout_percent == null ? 'A definir'
                : percent(payout_percent) + ' · ' + money(estimatePayout(service.default_amount, payout_percent)))))),
            p.is_active ? 'Ativo' : 'Inativo',
            el('div', { className: 'row-actions' },
              button('Ver perfil', () => showHistory(data, 'professional', p), 'student-consult-button'),
              available.length ? button('Editar perfil', () => editProfile(p)) : null),
          ];
        }))
      : status('Nenhum profissional encontrado.'));
  }

  async function reload() {
    const includeInactive = inactive.checked;
    const fresh = await data.listProfessionals({ includeInactive });
    if (inactive.checked === includeInactive) {
      records = fresh;
      render();
    }
  }

  async function saved(d, message) {
    d.close();
    feedback.textContent = message;
    try {
      await reload();
    } catch (error) {
      list.replaceChildren(status('Cadastro salvo. Falha ao atualizar a lista. ' + error.message, true));
    }
  }

  function editProfile(record) {
    const form = el('form', { className: 'feature-form' });
    const d = dialog('Perfil de ' + record.full_name, form);
    const active = activeField(group(form, 'Dados profissionais'), record.is_active);
    const rates = group(form, 'Repasse');
    const controls = record.services.filter((link) => link.available_for_booking)
      .map(({ service, payout_percent }) => ({
        id: service.id,
        rate: payoutField(rates, 'Percentual de ' + service.name + ' (%)', payout_percent),
      }));
    formSubmit(form, () => data.updatePayouts(record.id, {
      is_active: active.value === 'true',
      rates: controls.map(({ id, rate }) => ({ service_type_id: id, payout_percent: rate.valueAsNumber })),
    }), () => saved(d, 'Repasses atualizados.'));
  }

  async function openForm() {
    const loading = status('Buscando os tipos de atendimento…');
    const d = dialog('Novo funcionário', loading);
    try {
      const catalog = await data.listServices();
      if (!d.open) return;
      const offerings = specialtyServices(catalog, records);
      if (!catalog.length) throw new Error('Cadastre um tipo de atendimento antes de continuar.');
      const pane = el('div', { className: 'professional-steps' });
      const first = el('form', { className: 'feature-form' });
      const personal = group(first, 'Dados pessoais');
      const name = field(personal, 'full_name', 'Nome completo', { minLength: 3, maxLength: 160 });
      field(personal, 'email', 'E-mail', { type: 'email', placeholder: 'profissional01@pi-demo.example.com' });
      field(personal, 'phone', 'Telefone', { type: 'tel', pattern: '0{10,11}', placeholder: '00000000000' });
      field(personal, 'cpf', 'CPF', { pattern: 'DEMO-[A-Z0-9\\-]{1,24}', placeholder: 'DEMO-FUNC01' });
      const professional = group(first, 'Dados profissionais');
      const specialty = field(professional, 'specialty', 'Especialidade', {
        options: [{ value: '', label: 'Selecione' },
          ...[...offerings.keys()].map((name) => ({ value: name, label: name }))],
      });
      const active = activeField(professional);
      const error = status('', true);
      const drafts = new Map();
      function show(form, focus) {
        pane.replaceChildren(form);
        d.scrollTop = 0;
        focus.focus({ preventScroll: true });
      }
      specialty.addEventListener('change', () => { error.textContent = ''; });
      first.append(error, el('button', { type: 'submit', className: 'new-student-button' }, 'Continuar'));
      first.addEventListener('submit', (event) => {
        event.preventDefault();
        const selected = specialty.value;
        const serviceId = offerings.get(selected);
        if (!serviceId) {
          error.textContent = 'O atendimento desta especialidade está indisponível no catálogo.';
          return;
        }
        const second = el('form', { className: 'feature-form' });
        const rate = payoutField(group(second, 'Repasse · ' + selected), 'Percentual de repasse (%)', drafts.get(selected));
        const save = formSubmit(second, () => data.createProfessional({
          full_name: value(first, 'full_name'),
          email: value(first, 'email'),
          phone: value(first, 'phone'),
          cpf: value(first, 'cpf'),
          specialty: selected,
          is_active: active.value === 'true',
          rates: [{ service_type_id: serviceId, payout_percent: rate.valueAsNumber }],
        }), () => saved(d, 'Funcionário cadastrado.'));
        second.append(el('div', { className: 'settings-actions' }, button('Voltar', () => {
          drafts.set(selected, rate.value);
          show(first, specialty);
        }), save));
        show(second, rate);
      });
      loading.replaceWith(pane);
      show(first, name);
    } catch (error) {
      loading.replaceWith(status(error.message, true));
    }
  }

  inactive.addEventListener('change', async () => {
    try {
      await reload();
    } catch (error) {
      list.replaceChildren(status(error.message, true));
    }
  });
  root.append(
    toolbar('Profissionais', 'Valores e repasses por atendimento da equipe.',
      button('Novo funcionário', () => openForm(), 'new-student-button')),
    el('div', { className: 'team-filters' },
      searchBox((input) => {
        query = input;
        render();
      }),
      el('label', {}, inactive, 'Mostrar inativos')),
    feedback,
    list,
  );
  render();
}
