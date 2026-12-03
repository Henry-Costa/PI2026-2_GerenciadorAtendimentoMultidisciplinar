alter table public.professional_service_types
  add column payout_amount numeric(12,2) check (payout_amount >= 0),
  add column available_for_booking boolean not null default true;

alter table public.appointments
  add column professional_payout numeric(12,2) check (professional_payout >= 0);

-- Os preços são exemplos editáveis. Os valores das aulas já registradas são mantidos.
update public.service_types s
set default_amount = prices.amount
from (values ('Psicóloga · Demo PI', 120), ('Psicopedagoga · Demo PI', 100),
             ('Professora · Demo PI', 80)) as prices(name, amount)
where s.pi_demo and s.name = prices.name;

-- Somente os seis cadastros criados pelos testes participam do ajuste da equipe.
with team (cpf, specialty, active) as (
  values ('DEMO-FUNC-F1780BFE', 'Psicóloga', true),
         ('DEMO-FUNC-248417E6', 'Psicopedagoga', true),
         ('DEMO-FUNC-6CFC84AE', 'Professora', true),
         ('DEMO-FUNC-0CAB8284', 'Psicóloga', false),
         ('DEMO-FUNC-8C733CCA', 'Psicóloga', false),
         ('DEMO-FUNC-014667DB', 'Psicóloga', false)
)
update public.profiles p
set specialty = team.specialty, is_active = team.active
from team
where p.pi_demo and p.cpf = team.cpf;

-- Os vínculos históricos de Psicóloga permanecem com o repasse fictício anterior.
update public.professional_service_types qualification
set payout_amount = 70, available_for_booking = p.is_active and p.specialty = 'Psicóloga'
from public.profiles p, public.service_types s
where p.id = qualification.professional_id and p.pi_demo
  and s.id = qualification.service_type_id and s.pi_demo and s.name = 'Psicóloga · Demo PI'
  and p.cpf in ('DEMO-FUNC-F1780BFE', 'DEMO-FUNC-248417E6', 'DEMO-FUNC-6CFC84AE',
                'DEMO-FUNC-0CAB8284', 'DEMO-FUNC-8C733CCA', 'DEMO-FUNC-014667DB');

insert into public.professional_service_types (professional_id, service_type_id, payout_amount)
select p.id, s.id, rates.payout
from (values ('DEMO-FUNC-248417E6', 'Psicopedagoga · Demo PI', 60),
             ('DEMO-FUNC-6CFC84AE', 'Professora · Demo PI', 45)) as rates(cpf, service, payout)
join public.profiles p on p.cpf = rates.cpf and p.pi_demo
join public.service_types s on s.name = rates.service and s.pi_demo
on conflict (professional_id, service_type_id)
do update set payout_amount = excluded.payout_amount, available_for_booking = true;

update public.appointments a
set professional_payout = qualification.payout_amount
from public.student_service_assignments link
join public.professional_service_types qualification using (professional_id, service_type_id)
join public.students student on student.id = link.student_id and student.pi_demo
join public.profiles p on p.id = link.professional_id and p.pi_demo
join public.service_types s on s.id = link.service_type_id and s.pi_demo
where a.assignment_id = link.id and a.professional_payout is null
  and p.cpf in ('DEMO-FUNC-F1780BFE', 'DEMO-FUNC-248417E6', 'DEMO-FUNC-6CFC84AE',
                'DEMO-FUNC-0CAB8284', 'DEMO-FUNC-8C733CCA', 'DEMO-FUNC-014667DB');

create function public.pi_demo_update_payouts(
  p_professional uuid, p_services uuid[], p_payouts numeric[], p_active boolean
) returns void language plpgsql set search_path = '' as $$
declare
  v_updated integer;
begin
  if coalesce(cardinality(p_services), 0) = 0
    or cardinality(p_services) is distinct from cardinality(p_payouts)
    or p_active is null or exists (
      select 1 from unnest(p_payouts) as amounts(amount)
      where amount is null or amount < 0 or amount > 9999999999.99 or round(amount, 2) <> amount
    )
  then
    raise exception using errcode = 'PT400', message = 'Informe um repasse válido para cada tipo de aula.';
  end if;

  perform 1 from public.profiles
  where id = p_professional and pi_demo for update;
  if not found then
    raise exception using errcode = 'PT404', message = 'Funcionário da demonstração não encontrado.';
  end if;

  update public.professional_service_types qualification
  set payout_amount = selected.amount
  from unnest(p_services, p_payouts) as selected(id, amount)
  join public.service_types s on s.id = selected.id and s.pi_demo
  where qualification.professional_id = p_professional
    and qualification.service_type_id = selected.id and qualification.available_for_booking;
  get diagnostics v_updated = row_count;
  if v_updated <> cardinality(p_services) then
    raise exception using errcode = 'PT400', message = 'Confira os tipos de atendimento vinculados ao funcionário.';
  end if;

  update public.profiles set is_active = p_active where id = p_professional;
end;
$$;

create function public.pi_demo_create_professional(
  p_id uuid, p_name text, p_email text, p_phone text, p_cpf text,
  p_specialty text, p_active boolean, p_services uuid[], p_payouts numeric[]
) returns uuid language plpgsql set search_path = '' as $$
begin
  perform public.pi_demo_create_professional(p_id, p_name, p_email, p_phone, p_cpf,
    p_specialty, p_active, p_services);
  perform public.pi_demo_update_payouts(p_id, p_services, p_payouts, p_active);
  return p_id;
end;
$$;

create or replace function public.pi_demo_book_appointment(
  p_actor uuid, p_student uuid, p_professional uuid, p_service uuid, p_start timestamptz
) returns uuid language plpgsql set search_path = '' as $$
declare
  v_day date := (p_start at time zone 'America/Sao_Paulo')::date;
  v_duration integer;
  v_amount numeric(12,2);
  v_payout numeric(12,2);
  v_end timestamptz;
  v_assignment uuid;
  v_appointment uuid;
begin
  if not exists (select 1 from public.profiles where id = p_actor and pi_demo and is_active) then
    raise exception using errcode = 'PT403', message = 'Conta da demonstração sem acesso à agenda.';
  end if;

  -- Em cada transação, trava primeiro o aluno e depois o profissional.
  -- Agendamentos que compartilham um deles são verificados em sequência.
  perform 1 from public.students
  where id = p_student and pi_demo and care_started_at <= v_day
  for update;
  if not found then
    raise exception using errcode = 'PT400', message = 'Escolha um aluno e uma data a partir do início dos atendimentos.';
  end if;
  perform 1 from public.profiles where id = p_professional and pi_demo and is_active for update;
  if not found then
    raise exception using errcode = 'PT400', message = 'Escolha um profissional ativo da demonstração.';
  end if;
  select s.default_duration_minutes, s.default_amount, ps.payout_amount into v_duration, v_amount, v_payout
  from public.service_types s
  join public.professional_service_types ps on ps.service_type_id = s.id
  where s.id = p_service and s.pi_demo and s.is_active and ps.professional_id = p_professional
    and ps.available_for_booking;
  if not found then
    raise exception using errcode = 'PT400', message = 'O profissional selecionado não atende esse serviço.';
  end if;
  if v_payout is null then
    raise exception using errcode = 'PT400', message = 'Defina o repasse da aula no cadastro do profissional.';
  end if;
  v_end := p_start + make_interval(mins => v_duration);
  if exists (
    select 1 from public.appointments a
    join public.student_service_assignments link on link.id = a.assignment_id
    where a.status <> 'cancelled'
      and (link.student_id = p_student or link.professional_id = p_professional)
      and a.starts_at < v_end and a.ends_at > p_start
  ) then
    raise exception using errcode = 'PT409', message = 'Este horário conflita com um atendimento do aluno ou do profissional.';
  end if;

  select id into v_assignment from public.student_service_assignments
  where student_id = p_student and professional_id = p_professional
    and service_type_id = p_service and is_active
    and starts_on <= v_day and (ends_on is null or ends_on >= v_day)
  order by starts_on desc, id limit 1;
  if v_assignment is null then
    insert into public.student_service_assignments (student_id, professional_id, service_type_id, starts_on)
    values (p_student, p_professional, p_service, v_day)
    returning id into v_assignment;
  end if;

  insert into public.appointments (assignment_id, starts_at, ends_at, charged_amount, professional_payout, reminder_recipient, created_by)
  values (v_assignment, p_start, v_end, v_amount, v_payout, 'student', p_actor)
  returning id into v_appointment;
  return v_appointment;
end;
$$;

create function public.pi_demo_record_attendance(
  p_actor uuid, p_appointment uuid, p_status public.attendance_status
) returns void language plpgsql set search_path = '' as $$
declare
  v_start timestamptz;
begin
  if p_status is null or p_status = 'cancelled' then
    raise exception using errcode = 'PT400', message = 'Escolha a presença da aula.';
  end if;
  if not exists (select 1 from public.profiles where id = p_actor and pi_demo and is_active) then
    raise exception using errcode = 'PT403', message = 'Conta da demonstração sem acesso à agenda.';
  end if;
  select a.starts_at into v_start
  from public.appointments a
  join public.student_service_assignments link on link.id = a.assignment_id
  join public.students student on student.id = link.student_id and student.pi_demo
  join public.profiles professional on professional.id = link.professional_id and professional.pi_demo
  join public.service_types service on service.id = link.service_type_id and service.pi_demo
  where a.id = p_appointment and a.status <> 'cancelled'
  for update of a;
  if not found then
    raise exception using errcode = 'PT404', message = 'Aula da demonstração indisponível para registro de presença.';
  end if;
  if p_status <> 'pending' and v_start > now() then
    raise exception using errcode = 'PT400', message = 'Registre a presença a partir do horário da aula.';
  end if;
  update public.attendance set status = p_status, recorded_by = p_actor, recorded_at = now()
  where appointment_id = p_appointment;
  if not found then
    raise exception using errcode = 'PT404', message = 'Registro de presença da aula não encontrado.';
  end if;
end;
$$;

revoke execute on function public.pi_demo_update_payouts(uuid,uuid[],numeric[],boolean) from public, anon, authenticated;
revoke execute on function public.pi_demo_create_professional(uuid,text,text,text,text,text,boolean,uuid[],numeric[]) from public, anon, authenticated;
revoke execute on function public.pi_demo_record_attendance(uuid,uuid,public.attendance_status) from public, anon, authenticated;
grant execute on function public.pi_demo_update_payouts(uuid,uuid[],numeric[],boolean) to service_role;
grant execute on function public.pi_demo_create_professional(uuid,text,text,text,text,text,boolean,uuid[],numeric[]) to service_role;
grant execute on function public.pi_demo_record_attendance(uuid,uuid,public.attendance_status) to service_role;
