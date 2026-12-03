import {
  el, button, dialog, field, group, formSubmit, value, table, toolbar, searchBox, status,
} from '../../shared/ui.js';
import { normalizeSearch } from '../../shared/validation.js';
import { showHistory } from '../agenda/summary.js';

export async function mount(root, data) {
  root.className = 'team-view';
  let records = await data.listProfessionals();
  let query = '';
  const list = el('div');
  const feedback = status('');

  function render() {
    const rows = records.filter((p) =>
      normalizeSearch(p.full_name + ' ' + p.specialty).includes(normalizeSearch(query)),
    );
    list.replaceChildren(rows.length
      ? table(['Profissional', 'Especialidade', 'Situação', 'Ações'], rows.map((p) => [
        p.full_name, p.specialty, p.is_active ? 'Ativo' : 'Inativo',
        button('Ver perfil', () => showHistory(data, 'professional', p), 'student-consult-button'),
      ]))
      : status('Nenhum profissional encontrado.'));
  }

  async function openForm() {
    const loading = status('Buscando os tipos de atendimento…');
    const d = dialog('Novo funcionário', loading);
    try {
      const services = await data.listServices();
      if (!d.open) return;
      if (!services.length) throw new Error('O catálogo da demonstração está vazio.');
      const form = el('form', { className: 'feature-form' });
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
      const professional = group(form, 'Dados profissionais');
      field(professional, 'specialty', 'Especialidade', { maxLength: 160 });
      field(professional, 'is_active', 'Situação', {
        value: 'true',
        options: [{ value: 'true', label: 'Ativo' }, { value: 'false', label: 'Inativo' }],
      });
      const checks = el('fieldset', { className: 'service-checks full-width' },
        el('legend', {}, 'Tipos de atendimento *'));
      for (const service of services) {
        checks.append(el('label', {}, el('input', {
          type: 'checkbox', name: 'service_type_ids', value: service.id,
        }), service.name));
      }
      professional.append(checks);
      formSubmit(form, () => {
        const service_type_ids = Array.from(
          form.querySelectorAll('[name=service_type_ids]:checked'), (control) => control.value,
        );
        if (!service_type_ids.length) throw new Error('Selecione ao menos um tipo de atendimento.');
        return data.createProfessional({
          full_name: value(form, 'full_name'),
          email: value(form, 'email'),
          phone: value(form, 'phone'),
          cpf: value(form, 'cpf'),
          specialty: value(form, 'specialty'),
          is_active: value(form, 'is_active') === 'true',
          service_type_ids,
        });
      }, async () => {
        d.close();
        feedback.textContent = 'Funcionário cadastrado.';
        try {
          records = await data.listProfessionals();
          render();
        } catch (error) {
          list.replaceChildren(status('Funcionário cadastrado. Falha ao atualizar a lista. ' + error.message, true));
          feedback.textContent = '';
        }
      });
      loading.replaceWith(form);
    } catch (error) {
      loading.replaceWith(status(error.message, true));
    }
  }

  root.append(
    toolbar('Profissionais', 'Equipe responsável pelos atendimentos da demonstração.',
      button('Novo funcionário', openForm, 'new-student-button')),
    searchBox((input) => {
      query = input;
      render();
    }),
    feedback,
    list,
  );
  render();
}
