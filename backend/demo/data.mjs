import { database, demoEmail, demoUserId } from './supabase.mjs';

export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function field(value, label, { min = 1, max = 160, pattern, optional = false } = {}) {
  if (optional && (value === undefined || value === null || value === '')) return null;
  const input = typeof value === 'string' ? value.trim() : '';
  if (input.length < min || input.length > max || (pattern && !pattern.test(input))) {
    throw new HttpError(400, 'Confira o campo ' + label + '.');
  }
  return input;
}

function date(value, label) {
  const input = field(value, label, { pattern: /^\d{4}-\d{2}-\d{2}$/ });
  const timestamp = new Date(input + 'T00:00:00Z');
  if (!Number.isFinite(timestamp.valueOf()) || timestamp.toISOString().slice(0, 10) !== input) {
    throw new HttpError(400, 'Confira a data de ' + label + '.');
  }
  return input;
}

export function email(value, optional = false) {
  return field(typeof value === 'string' ? value.trim().toLowerCase() : value, 'e-mail da demonstração', {
    optional,
    pattern: demoEmail,
  });
}

function demoDocument(value, label) {
  return field(value, label, { pattern: /^DEMO-[A-Z0-9-]{1,24}$/ });
}

function phone(value, optional = false) {
  return field(value, 'telefone fictício', { optional, pattern: /^0{10,11}$/ });
}

export async function read(query) {
  const { data, error } = await query;
  if (!error) return data;
  if (['PT400', 'PT403', 'PT409'].includes(error.code)) {
    throw new HttpError(Number(error.code.slice(2)), error.message);
  }
  if (error.code === '23505') throw new HttpError(409, 'Já existe um cadastro com esse e-mail ou documento fictício.');
  throw new HttpError(503, 'O Supabase não conseguiu concluir a operação. Tente novamente.');
}

export function listServices() {
  return read(database.from('service_types')
    .select('id,name,default_amount,default_duration_minutes')
    .eq('pi_demo', true).eq('is_active', true).order('name'));
}

export function listProfessionals() {
  return read(database.from('profiles')
    .select('id,full_name,specialty,is_active,services:professional_service_types!inner(service_type_id,service:service_types!inner(pi_demo))')
    .eq('pi_demo', true).eq('services.service.pi_demo', true).order('full_name'));
}

export function listStudents() {
  return read(database.from('students')
    .select('id,full_name,birth_date,care_started_at').eq('pi_demo', true).order('full_name'));
}

export async function listAppointments(query) {
  const from = date(query.from, 'início do período');
  const to = date(query.to, 'fim do período');
  if (from > to || Date.parse(to) - Date.parse(from) > 31 * 86400000) {
    throw new HttpError(400, 'Escolha um período de até 32 dias.');
  }
  const next = new Date(Date.parse(to + 'T00:00:00Z') + 86400000).toISOString().slice(0, 10);
  const rows = await read(database.from('appointments')
    .select(`id,starts_at,ends_at,status,attendance(status),
      assignment:student_service_assignments!inner(
        student:students!inner(id,full_name,pi_demo),
        qualification:professional_service_types!inner(
          professional:profiles!inner(id,full_name,pi_demo),
          service:service_types!inner(id,name,pi_demo)
        )
      )`)
    .eq('assignment.student.pi_demo', true)
    .eq('assignment.qualification.professional.pi_demo', true)
    .eq('assignment.qualification.service.pi_demo', true)
    .gte('starts_at', from + 'T00:00:00-03:00')
    .lt('starts_at', next + 'T00:00:00-03:00').order('starts_at'));
  return rows.map(({ assignment, ...row }) => ({
    ...row,
    assignment: { student: assignment.student, ...assignment.qualification },
  }));
}

async function professionalAuth(id, emailAddress) {
  const result = await database.auth.admin.createUser({
    id,
    email: emailAddress,
    ban_duration: '876000h',
    app_metadata: { pi_demo_professional: true },
  });
  const created = result.data?.user;
  if (created?.id === id) return;

  // O mesmo e-mail pode recuperar uma etapa de Auth que terminou antes da gravação do perfil.
  const { data } = await database.auth.admin.getUserById(id);
  if (data?.user?.email === emailAddress && data.user.app_metadata?.pi_demo_professional === true) return;
  if (['email_exists', 'user_already_exists'].includes(result.error?.code)) {
    throw new HttpError(409, 'Esse e-mail já está em uso.');
  }
  throw new HttpError(503, 'O Supabase Auth não conseguiu vincular o profissional. Tente novamente.');
}

export async function createProfessional(body) {
  const address = email(body.email);
  const id = demoUserId(address);
  const values = {
    p_id: id,
    p_name: field(body.full_name, 'nome completo', { min: 3 }),
    p_email: address,
    p_phone: phone(body.phone),
    p_cpf: demoDocument(body.cpf, 'CPF fictício'),
    p_specialty: field(body.specialty, 'especialidade'),
    p_active: body.is_active,
  };
  if (typeof values.p_active !== 'boolean' || !Array.isArray(body.service_type_ids) ||
      body.service_type_ids.length === 0 || body.service_type_ids.length > 20) {
    throw new HttpError(400, 'Confira a situação e selecione ao menos um tipo de atendimento.');
  }
  values.p_services = [...new Set(body.service_type_ids.map((id) => field(id, 'tipo de atendimento', { pattern: uuid })))];
  const services = await listServices();
  if (values.p_services.some((id) => !services.some((service) => service.id === id))) {
    throw new HttpError(400, 'Escolha tipos de atendimento ativos da demonstração.');
  }
  await professionalAuth(id, address);
  return read(database.rpc('pi_demo_create_professional', values));
}

export function createStudent(body) {
  return read(database.rpc('pi_demo_create_student', {
    p_name: field(body.full_name, 'nome completo', { min: 3 }),
    p_birth: date(body.birth_date, 'nascimento'),
    p_care_start: date(body.care_started_at, 'início dos atendimentos'),
    p_cpf: demoDocument(body.cpf, 'CPF fictício'),
    p_rg: demoDocument(body.rg, 'RG fictício'),
    p_email: email(body.email, true),
    p_phone: phone(body.phone, true),
  }));
}

export function bookAppointment(actor, body) {
  const start = field(body.starts_at, 'início do atendimento', {
    pattern: /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:00\.000Z$/,
  });
  date(start.slice(0, 10), 'agendamento');
  if (!Number.isFinite(Date.parse(start))) throw new HttpError(400, 'Confira o horário de início.');
  return read(database.rpc('pi_demo_book_appointment', {
    p_actor: actor,
    p_student: field(body.student_id, 'aluno', { pattern: uuid }),
    p_professional: field(body.professional_id, 'profissional', { pattern: uuid }),
    p_service: field(body.service_type_id, 'tipo de atendimento', { pattern: uuid }),
    p_start: start,
  }));
}
