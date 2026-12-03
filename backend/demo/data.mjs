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

export async function read(query, duplicate = 'Já existe um cadastro com esse e-mail ou documento fictício.') {
  const { data, error } = await query;
  if (!error) return data;
  if (['PT400', 'PT403', 'PT404', 'PT409'].includes(error.code)) {
    throw new HttpError(Number(error.code.slice(2)), error.message);
  }
  if (error.code === '23505') throw new HttpError(409, duplicate);
  throw new HttpError(503, 'O Supabase não conseguiu concluir a operação. Tente novamente.');
}

const serviceSuffix = ' · Demo PI';
const serviceFields = 'id,name,default_amount,default_duration_minutes,is_active';

function displayService(service) {
  const { name } = service;
  return { ...service, name: name.endsWith(serviceSuffix) ? name.slice(0, -serviceSuffix.length) : name };
}

export async function listServices(includeInactive = false) {
  const query = database.from('service_types').select(serviceFields).eq('pi_demo', true).order('name');
  if (!includeInactive) query.eq('is_active', true);
  return (await read(query)).map(displayService);
}

export async function saveService(id, body) {
  const { default_duration_minutes, default_amount, is_active } = body;
  if (!Number.isInteger(default_duration_minutes) || default_duration_minutes < 15 ||
      default_duration_minutes > 480 || !Number.isFinite(default_amount) ||
      default_amount < 0 || default_amount > 9999999999.99 || typeof is_active !== 'boolean') {
    throw new HttpError(400, 'Confira a duração, o valor e a situação do tipo de atendimento.');
  }
  const name = field(body.name, 'nome do atendimento', { min: 2 });
  const values = { name: name + serviceSuffix, default_duration_minutes, default_amount, is_active };
  const services = database.from('service_types');
  const query = id
    ? services.update(values).eq('id', field(id, 'tipo de atendimento', { pattern: uuid })).eq('pi_demo', true)
    : services.insert({ ...values, pi_demo: true });
  const result = await read(query.select(serviceFields).maybeSingle(), 'Já existe um tipo de atendimento com esse nome.');
  if (!result) throw new HttpError(404, 'Tipo de atendimento da demonstração não encontrado.');
  return displayService(result);
}

export async function listProfessionals(includeInactive = false) {
  const query = database.from('profiles')
    .select(`id,full_name,specialty,is_active,services:professional_service_types!inner(
      service_type_id,payout_percent,available_for_booking,
      service:service_types!inner(${serviceFields},pi_demo)
    )`)
    .eq('pi_demo', true).eq('services.service.pi_demo', true).order('full_name');
  if (!includeInactive) query.eq('is_active', true);
  const records = await read(query);
  return records.map((professional) => ({
    ...professional,
    services: professional.services.map((link) => ({ ...link, service: displayService(link.service) })),
  }));
}

export function listStudents() {
  return read(database.from('students')
    .select('id,full_name,birth_date,care_started_at').eq('pi_demo', true).order('full_name'));
}

export function listOwnAppointments(profileId, { from, to }) {
  const ownProfessionalId = field(profileId, 'profissional da sessão', { pattern: uuid });
  return listAppointments({ from, to }, { ownProfessionalId });
}

export async function listAppointments({ from, to, student, professional }, { ownProfessionalId } = {}) {
  const financial = ownProfessionalId ? '' : ',charged_amount,professional_payout,professional_payout_percent,reminder_recipient';
  const query = database.from('appointments')
    .select(`id,starts_at,ends_at,status${financial},attendance(status),
      assignment:student_service_assignments!inner(
        student:students!inner(id,full_name,pi_demo),
        qualification:professional_service_types!inner(
          professional:profiles!inner(id,full_name,pi_demo),
          service:service_types!inner(id,name,pi_demo)
        )
      )`, { count: 'exact' })
    .eq('assignment.student.pi_demo', true)
    .eq('assignment.qualification.professional.pi_demo', true)
    .eq('assignment.qualification.service.pi_demo', true);
  if (ownProfessionalId) query.eq('assignment.qualification.professional.id', ownProfessionalId);
  let rows;
  if (student || professional) {
    if (student) query.eq('assignment.student.id', field(student, 'aluno', { pattern: uuid }));
    if (professional) query.eq('assignment.qualification.professional.id', field(professional, 'profissional', { pattern: uuid }));
    rows = await read(query.order('starts_at', { ascending: false }).order('id').limit(50));
  } else {
    const first = date(from, 'início do período');
    const last = date(to, 'fim do período');
    if (first > last || Date.parse(last) - Date.parse(first) > 31 * 86400000) {
      throw new HttpError(400, 'Escolha um período de até 32 dias.');
    }
    const next = new Date(Date.parse(last + 'T00:00:00Z') + 86400000).toISOString().slice(0, 10);
    query.gte('starts_at', first + 'T00:00:00-03:00')
      .lt('starts_at', next + 'T00:00:00-03:00').order('starts_at').order('id');
    rows = [];
    for (;;) {
      const result = await query.range(rows.length, rows.length + 249);
      const page = await read(result);
      rows.push(...page);
      if (result.count !== null && rows.length >= result.count) break;
      if (!page.length || result.count === null) {
        throw new HttpError(503, 'Não foi possível confirmar a lista completa de aulas. Atualize o período.');
      }
    }
  }
  return rows.map(({ assignment: { student, qualification }, ...row }) => ({
    ...row,
    assignment: { student, professional: qualification.professional, service: displayService(qualification.service) },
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

function professionalRates(body) {
  const { rates, is_active } = body;
  if (typeof is_active !== 'boolean' || !Array.isArray(rates) || rates.length < 1 || rates.length > 20) {
    throw new HttpError(400, 'Confira a situação e informe o percentual de pelo menos um tipo de atendimento.');
  }
  const services = rates.map((rate) => field(rate?.service_type_id, 'tipo de atendimento', { pattern: uuid }));
  const percentages = rates.map((rate) => rate?.payout_percent);
  if (new Set(services).size !== services.length || percentages.some((percent) => (
    !Number.isFinite(percent) || percent < 0 || percent > 100 || Number(percent.toFixed(2)) !== percent
  ))) {
    throw new HttpError(400, 'Informe um percentual de 0% a 100% para cada tipo de atendimento.');
  }
  return { p_services: services, p_percentages: percentages, p_active: is_active };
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
    ...professionalRates(body),
  };
  const services = await listServices();
  if (values.p_services.some((id) => !services.some((service) => service.id === id))) {
    throw new HttpError(400, 'Escolha tipos de atendimento ativos da demonstração.');
  }
  await professionalAuth(id, address);
  return read(database.rpc('pi_demo_create_professional_with_percentages', values));
}

export function updatePayouts(id, body) {
  return read(database.rpc('pi_demo_update_payout_percentages', {
    p_professional: field(id, 'funcionário', { pattern: uuid }),
    ...professionalRates(body),
  }));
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

export function recordAttendance(actor, id, body) {
  if (!['pending', 'present', 'absent'].includes(body.status)) {
    throw new HttpError(400, 'Escolha a presença da aula.');
  }
  return read(database.rpc('pi_demo_record_attendance', {
    p_actor: actor,
    p_appointment: field(id, 'aula', { pattern: uuid }),
    p_status: body.status,
  }));
}

export function advanceAppointment(actor, id, { status, outcome }) {
  if (!['confirmed', 'completed'].includes(status) ||
      (status === 'confirmed' && outcome != null) ||
      (status === 'completed' && !['present', 'absent'].includes(outcome))) {
    throw new HttpError(400, 'Escolha a confirmação ou o resultado do atendimento.');
  }
  return read(database.rpc('pi_demo_advance_appointment', {
    p_actor: actor,
    p_appointment: field(id, 'atendimento', { pattern: uuid }),
    p_status: status,
    p_outcome: outcome ?? null,
  }));
}
