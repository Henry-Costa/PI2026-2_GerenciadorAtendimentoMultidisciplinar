alter table public.profiles add column pi_demo boolean not null default false;
alter table public.students add column pi_demo boolean not null default false;
alter table public.service_types add column pi_demo boolean not null default false;

-- O catálogo da apresentação é acessível somente pela API administrativa local.
create policy "hide PI demo services from authenticated catalog"
  on public.service_types as restrictive for select to authenticated using (not pi_demo);

insert into public.service_types (name, default_amount, default_duration_minutes, pi_demo)
values ('Fonoaudiologia · Demo PI', 120, 45, true),
       ('Psicopedagogia · Demo PI', 100, 60, true);

create function public.pi_demo_create_professional(
  p_id uuid, p_name text, p_email text, p_phone text, p_cpf text,
  p_specialty text, p_active boolean, p_services uuid[]
) returns uuid language plpgsql set search_path = '' as $$
begin
  if coalesce(cardinality(p_services), 0) = 0 or exists (
    select 1 from unnest(p_services) as selected(id)
    where not exists (
      select 1 from public.service_types s where s.id = selected.id and s.pi_demo and s.is_active
    )
  ) then
    raise exception using errcode = 'PT400', message = 'Escolha tipos de atendimento ativos da demonstração.';
  end if;

  insert into public.profiles (id, full_name, email, phone, cpf, specialty, role, is_active, pi_demo)
  values (p_id, p_name, p_email, p_phone, p_cpf, p_specialty, 'user', p_active, true);

  insert into public.professional_service_types (professional_id, service_type_id)
  select p_id, selected.id from unnest(p_services) as selected(id);
  return p_id;
end;
$$;

create function public.pi_demo_create_student(
  p_name text, p_birth date, p_care_start date, p_cpf text, p_rg text,
  p_email text, p_phone text
) returns uuid language plpgsql set search_path = '' as $$
declare
  student_id uuid;
begin
  if p_birth > (now() at time zone 'America/Sao_Paulo')::date or p_birth > p_care_start then
    raise exception using errcode = 'PT400', message = 'Confira o nascimento e o início dos atendimentos.';
  end if;

  insert into public.students (full_name, birth_date, care_started_at, pi_demo)
  values (p_name, p_birth, p_care_start, true)
  returning id into student_id;

  insert into public.student_identifiers (student_id, cpf, rg) values (student_id, p_cpf, p_rg);
  if p_email is not null or p_phone is not null then
    insert into public.student_contacts (student_id, email, phone)
    values (student_id, p_email, p_phone);
  end if;
  return student_id;
end;
$$;

create function public.pi_demo_book_appointment(
  p_actor uuid, p_student uuid, p_professional uuid, p_service uuid, p_start timestamptz
) returns uuid language plpgsql set search_path = '' as $$
declare
  v_day date := (p_start at time zone 'America/Sao_Paulo')::date;
  v_duration integer;
  v_amount numeric(12,2);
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
  select s.default_duration_minutes, s.default_amount into v_duration, v_amount
  from public.service_types s
  join public.professional_service_types ps on ps.service_type_id = s.id
  where s.id = p_service and s.pi_demo and s.is_active and ps.professional_id = p_professional;
  if not found then
    raise exception using errcode = 'PT400', message = 'O profissional selecionado não atende esse serviço.';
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

  insert into public.appointments (assignment_id, starts_at, ends_at, charged_amount, reminder_recipient, created_by)
  values (v_assignment, p_start, v_end, v_amount, 'student', p_actor)
  returning id into v_appointment;
  return v_appointment;
end;
$$;

revoke execute on function public.pi_demo_create_professional(uuid,text,text,text,text,text,boolean,uuid[]) from public, anon, authenticated;
revoke execute on function public.pi_demo_create_student(text,date,date,text,text,text,text) from public, anon, authenticated;
revoke execute on function public.pi_demo_book_appointment(uuid,uuid,uuid,uuid,timestamptz) from public, anon, authenticated;
grant execute on function public.pi_demo_create_professional(uuid,text,text,text,text,text,boolean,uuid[]) to service_role;
grant execute on function public.pi_demo_create_student(text,date,date,text,text,text,text) to service_role;
grant execute on function public.pi_demo_book_appointment(uuid,uuid,uuid,uuid,timestamptz) to service_role;
