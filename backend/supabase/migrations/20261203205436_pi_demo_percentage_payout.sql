alter table public.professional_service_types
  add column payout_percent numeric(5,2) check (payout_percent between 0 and 100);

alter table public.appointments
  add column professional_payout_percent numeric(5,2) check (professional_payout_percent between 0 and 100);

-- Converte a configuração dos vínculos fictícios, sem recalcular nenhuma aula gravada.
update public.professional_service_types link
set payout_percent = round(100 * link.payout_amount / service.default_amount, 2)
from public.profiles professional, public.service_types service
where professional.id = link.professional_id and professional.pi_demo
  and service.id = link.service_type_id and service.pi_demo and service.default_amount > 0
  and link.payout_amount between 0 and service.default_amount;

-- Exemplos editáveis para a apresentação. O percentual pertence ao profissional.
update public.professional_service_types link
set payout_percent = rates.percent
from (values ('DEMO-FUNC-F1780BFE', 'Psicóloga · Demo PI', 70),
             ('DEMO-FUNC-248417E6', 'Psicopedagoga · Demo PI', 70),
             ('DEMO-FUNC-6CFC84AE', 'Professora · Demo PI', 50)) as rates(cpf, service_name, percent)
join public.profiles professional on professional.cpf = rates.cpf and professional.pi_demo
join public.service_types service on service.name = rates.service_name and service.pi_demo
where link.professional_id = professional.id and link.service_type_id = service.id;

-- Referências de preços públicos em Indaiatuba e região registradas no README.
update public.service_types service
set name = presets.new_name, default_amount = presets.amount
from (values ('Psicóloga · Demo PI', 'Psicoterapia individual · Demo PI', 180),
             ('Psicopedagoga · Demo PI', 'Psicopedagogia · Demo PI', 140),
             ('Professora · Demo PI', 'Reforço escolar · Demo PI', 60)) as presets(old_name, new_name, amount)
where service.pi_demo and service.name = presets.old_name;

create function public.pi_demo_update_payout_percentages(
  p_professional uuid, p_services uuid[], p_percentages numeric[], p_active boolean
) returns void language plpgsql set search_path = '' as $$
declare
  v_updated integer;
begin
  if coalesce(cardinality(p_services), 0) = 0
    or cardinality(p_services) is distinct from cardinality(p_percentages)
    or p_active is null or exists (
      select 1 from unnest(p_percentages) as amounts(amount)
      where amount is null or amount < 0 or amount > 100 or round(amount, 2) <> amount
    )
  then
    raise exception using errcode = 'PT400', message = 'Informe um percentual de 0% a 100% para cada tipo de atendimento.';
  end if;

  perform 1 from public.profiles
  where id = p_professional and pi_demo for update;
  if not found then
    raise exception using errcode = 'PT404', message = 'Funcionário da demonstração não encontrado.';
  end if;

  update public.professional_service_types qualification
  set payout_percent = selected.amount
  from unnest(p_services, p_percentages) as selected(id, amount)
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

create function public.pi_demo_create_professional_with_percentages(
  p_id uuid, p_name text, p_email text, p_phone text, p_cpf text,
  p_specialty text, p_active boolean, p_services uuid[], p_percentages numeric[]
) returns uuid language plpgsql set search_path = '' as $$
begin
  perform public.pi_demo_create_professional(p_id, p_name, p_email, p_phone, p_cpf,
    p_specialty, p_active, p_services);
  perform public.pi_demo_update_payout_percentages(p_id, p_services, p_percentages, p_active);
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
  v_percent numeric(5,2);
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
  select s.default_duration_minutes, s.default_amount, ps.payout_percent into v_duration, v_amount, v_percent
  from public.service_types s
  join public.professional_service_types ps on ps.service_type_id = s.id
  where s.id = p_service and s.pi_demo and s.is_active and ps.professional_id = p_professional
    and ps.available_for_booking;
  if not found then
    raise exception using errcode = 'PT400', message = 'O profissional selecionado não atende esse serviço.';
  end if;
  if v_percent is null then
    raise exception using errcode = 'PT400', message = 'Defina o percentual do profissional para esta aula.';
  end if;
  v_payout := round(v_amount * v_percent / 100, 2);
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

  insert into public.appointments (assignment_id, starts_at, ends_at, charged_amount, professional_payout, professional_payout_percent, reminder_recipient, created_by)
  values (v_assignment, p_start, v_end, v_amount, v_payout, v_percent, 'student', p_actor)
  returning id into v_appointment;
  return v_appointment;
end;
$$;

revoke execute on function public.pi_demo_update_payout_percentages(uuid,uuid[],numeric[],boolean) from public, anon, authenticated;
revoke execute on function public.pi_demo_create_professional_with_percentages(uuid,text,text,text,text,text,boolean,uuid[],numeric[]) from public, anon, authenticated;
grant execute on function public.pi_demo_update_payout_percentages(uuid,uuid[],numeric[],boolean) to service_role;
grant execute on function public.pi_demo_create_professional_with_percentages(uuid,text,text,text,text,text,boolean,uuid[],numeric[]) to service_role;
