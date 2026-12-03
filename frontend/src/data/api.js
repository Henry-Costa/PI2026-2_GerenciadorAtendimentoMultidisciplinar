export async function request(path, body) {
  let response;
  try {
    response = await fetch('/api' + path, {
      credentials: 'same-origin',
      cache: 'no-store',
      ...(body === undefined ? {} : {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      }),
    });
  } catch {
    throw new Error('Falha de conexão com o servidor da demonstração. Tente novamente.');
  }
  if (response.status === 204) return;
  const data = await response.json().catch(() => null);
  if (!response.ok || data === null) {
    const error = new Error(data?.error || 'O servidor não conseguiu concluir a operação.');
    error.status = response.status;
    throw error;
  }
  return data;
}

export const api = {
  listProfessionals: ({ includeInactive } = {}) => request(includeInactive ? '/equipe?inativos=1' : '/equipe'),
  listStudents: () => request('/alunos'),
  listServices: ({ includeInactive } = {}) => request(includeInactive ? '/servicos?catalogo=1' : '/servicos'),
  saveService: (id, body) => request('/servicos' + (id ? '/' + encodeURIComponent(id) : ''), body),
  listAppointments: (range) => request('/atendimentos?' + new URLSearchParams(range)),
  createProfessional: (body) => request('/equipe', body),
  updatePayouts: (id, body) => request('/equipe/' + encodeURIComponent(id) + '/repasses', body),
  createStudent: (body) => request('/alunos', body),
  bookAppointment: (body) => request('/atendimentos', body),
  recordAttendance: (id, status) => request('/atendimentos/' + encodeURIComponent(id) + '/presenca', { status }),
  advanceAppointment: (id, status, outcome) =>
    request('/atendimentos/' + encodeURIComponent(id) + '/andamento', { status, outcome }),
};
