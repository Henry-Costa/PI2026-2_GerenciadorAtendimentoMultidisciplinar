import {
  el, button, dialog, field, group, formSubmit, value, table, toolbar, dateLabel, localDate,
  searchBox, status,
} from '../../shared/ui.js';
import { normalizeSearch } from '../../shared/validation.js';
import { showHistory } from '../agenda/summary.js';

export async function mount(root, data) {
  root.className = 'students-view';
  let records = await data.listStudents();
  let query = '';
  const list = el('div');
  const feedback = status('');

  function render() {
    const rows = records.filter((student) =>
      normalizeSearch(student.full_name).includes(normalizeSearch(query)),
    );
    list.replaceChildren(rows.length
      ? table(['Aluno', 'Nascimento', 'Início dos atendimentos', 'Ações'], rows.map((student) => [
        student.full_name, dateLabel(student.birth_date), dateLabel(student.care_started_at),
        button('Ver perfil', () => showHistory(data, 'student', student), 'student-consult-button'),
      ]))
      : status('Nenhum aluno encontrado.'));
  }

  function openForm() {
    const form = el('form', { className: 'feature-form' });
    const personal = group(form, 'Dados pessoais');
    field(personal, 'full_name', 'Nome completo', { minLength: 3, maxLength: 160 });
    field(personal, 'birth_date', 'Data de nascimento', { type: 'date', max: localDate() });
    field(personal, 'care_started_at', 'Início dos atendimentos', { type: 'date', value: localDate() });
    const documents = group(form, 'Documentos fictícios');
    field(documents, 'cpf', 'CPF fictício', {
      pattern: 'DEMO-[A-Z0-9\\-]{1,24}', placeholder: 'DEMO-ALUNO01',
    });
    field(documents, 'rg', 'RG fictício', {
      pattern: 'DEMO-[A-Z0-9\\-]{1,24}', placeholder: 'DEMO-RG01',
    });
    const contact = group(form, 'Contato');
    field(contact, 'email', 'E-mail fictício', {
      type: 'email', required: false, placeholder: 'aluno01@pi-demo.example.com',
    });
    field(contact, 'phone', 'Telefone fictício', {
      type: 'tel', required: false, pattern: '0{10,11}', placeholder: '00000000000',
    });
    const d = dialog('Novo aluno', form);
    formSubmit(form, () => data.createStudent({
      full_name: value(form, 'full_name'),
      birth_date: value(form, 'birth_date'),
      care_started_at: value(form, 'care_started_at'),
      cpf: value(form, 'cpf'),
      rg: value(form, 'rg'),
      email: value(form, 'email'),
      phone: value(form, 'phone'),
    }), async () => {
      d.close();
      feedback.textContent = 'Aluno cadastrado.';
      try {
        records = await data.listStudents();
        render();
      } catch (error) {
        list.replaceChildren(status('Aluno cadastrado. Falha ao atualizar a lista. ' + error.message, true));
        feedback.textContent = '';
      }
    });
  }

  root.append(
    toolbar('Alunos cadastrados', 'Dados de identificação dos alunos da demonstração.',
      button('Novo aluno', openForm, 'new-student-button')),
    searchBox((input) => {
      query = input;
      render();
    }),
    feedback,
    list,
  );
  render();
}
