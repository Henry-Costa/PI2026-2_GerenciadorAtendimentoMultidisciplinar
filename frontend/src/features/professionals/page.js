import {
  el, button, dialog, field, group, formSubmit, value, table, toolbar, money, searchBox, status,
} from '../../shared/ui.js';
import { normalizeSearch } from '../../shared/validation.js';
import { showHistory } from '../agenda/summary.js';

function rateFields(form, services, existing) {
  const groupElement = group(form, 'Aulas e repasses');
  return services.map(({ service, payout_amount }) => {
    const row = el('div', { className: 'class-rate' });
    const selected = existing ? null : el('input', {
      type: 'checkbox', name: 'service_type_ids', value: service.id,
    });
    row.append(selected ? el('label', { className: 'class-rate-choice' }, selected, service.name)
      : el('strong', {}, service.name));
    row.append(el('small', {}, 'Valor da aula · ' + money(service.default_amount)));
    const rate = field(row, 'payout-' + service.id, 'Repasse de ' + service.name + ' (R$)', {
      type: 'number', min: 0, max: '9999999999.99', step: '0.01',
      value: payout_amount, required: existing, disabled: !existing,
    });
    selected?.addEventListener('change', () => {
      rate.disabled = !selected.checked;
      rate.required = selected.checked;
    });
    groupElement.append(row);
    return { id: service.id, selected, rate };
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
      ? table(['Profissional', 'Especialidade', 'Valor da aula', 'Repasse por aula', 'Situação', 'Ações'],
        rows.map((p) => {
          const available = p.services.filter((link) => link.available_for_booking);
          return [
            p.full_name,
            p.specialty,
            el('div', {}, ...available.map(({ service }) =>
              el('div', {}, service.name + ' · ' + money(service.default_amount)))),
            el('div', {}, ...available.map(({ service, payout_amount }) =>
              el('div', {}, service.name + ' · ' + (payout_amount == null ? 'A definir' : money(payout_amount))))),
            p.is_active ? 'Ativo' : 'Inativo',
            el('div', { className: 'row-actions' },
              button('Ver perfil', () => showHistory(data, 'professional', p), 'student-consult-button'),
              available.length ? button('Editar repasses', () => openForm(p)) : null),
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

  async function openForm(record) {
    const loading = status('Buscando os tipos de atendimento…');
    const d = dialog(record ? 'Repasses de ' + record.full_name : 'Novo funcionário', loading);
    try {
      const services = record ? record.services.filter((link) => link.available_for_booking)
        : (await data.listServices()).map((service) => ({ service }));
      if (!d.open) return;
      if (!services.length) throw new Error('O funcionário precisa de um tipo de atendimento.');
      const form = el('form', { className: 'feature-form' });
      if (!record) {
        const personal = group(form, 'Dados pessoais');
        field(personal, 'full_name', 'Nome completo', { minLength: 3, maxLength: 160 });
        field(personal, 'email', 'E-mail fictício', {
          type: 'email', placeholder: 'profissional01@pi-demo.example.com',
        });
        field(personal, 'phone', 'Telefone fictício', {
          type: 'tel', pattern: '0{10,11}', placeholder: '00000000000',
        });
        field(personal, 'cpf', 'CPF fictício', {
          pattern: 'DEMO-[A-Z0-9\\-]{1,24}', placeholder: 'DEMO-FUNC01',
        });
      }
      const professional = group(form, 'Dados profissionais');
      if (!record) field(professional, 'specialty', 'Especialidade', { maxLength: 160 });
      field(professional, 'is_active', 'Situação', {
        value: String(record?.is_active ?? true),
        options: [{ value: 'true', label: 'Ativo' }, { value: 'false', label: 'Inativo' }],
      });
      const controls = rateFields(form, services, Boolean(record));
      formSubmit(form, () => {
        const rates = controls.filter(({ selected }) => !selected || selected.checked)
          .map(({ id, rate }) => ({ service_type_id: id, payout_amount: rate.valueAsNumber }));
        if (!rates.length) throw new Error('Selecione um tipo de atendimento e informe o repasse.');
        const is_active = value(form, 'is_active') === 'true';
        if (record) return data.updatePayouts(record.id, { is_active, rates });
        return data.createProfessional({
          full_name: value(form, 'full_name'),
          email: value(form, 'email'),
          phone: value(form, 'phone'),
          cpf: value(form, 'cpf'),
          specialty: value(form, 'specialty'),
          is_active,
          rates,
        });
      }, async () => {
        d.close();
        feedback.textContent = record ? 'Repasses atualizados.' : 'Funcionário cadastrado.';
        try {
          await reload();
        } catch (error) {
          list.replaceChildren(status('Cadastro salvo. Falha ao atualizar a lista. ' + error.message, true));
        }
      });
      loading.replaceWith(form);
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
    toolbar('Profissionais', 'Valores e repasses por aula da equipe.',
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
