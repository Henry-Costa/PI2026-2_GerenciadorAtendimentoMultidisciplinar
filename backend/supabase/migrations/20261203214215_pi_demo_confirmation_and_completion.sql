-- A agenda do profissional permite apenas avançar atendimentos fictícios próprios.
create function public.pi_demo_advance_appointment(
  p_actor uuid, p_appointment uuid, p_status public.appointment_status,
  p_outcome public.attendance_status default null
) returns void language plpgsql set search_path = '' as $$
declare
  v_status public.appointment_status;
  v_start timestamptz;
  v_attendance public.attendance_status;
begin
  if p_status is null or p_status not in ('confirmed', 'completed')
    or (p_status = 'confirmed' and p_outcome is not null)
    or (p_status = 'completed' and (p_outcome is null or p_outcome not in ('present', 'absent')))
  then
    raise exception using errcode = 'PT400', message = 'Escolha a confirmação ou o resultado do atendimento.';
  end if;

  select appointment.status, appointment.starts_at into v_status, v_start
  from public.appointments appointment
  join public.student_service_assignments link on link.id = appointment.assignment_id
  join public.profiles professional on professional.id = link.professional_id
    and professional.id = p_actor and professional.pi_demo and professional.is_active
  join public.students student on student.id = link.student_id and student.pi_demo
  join public.service_types service on service.id = link.service_type_id and service.pi_demo
  where appointment.id = p_appointment
  for update of appointment;
  if not found then
    raise exception using errcode = 'PT404', message = 'Atendimento indisponível na sua agenda.';
  end if;

  if p_status = 'confirmed' then
    if v_status = 'confirmed' then return; end if;
    if v_status <> 'scheduled' then
      raise exception using errcode = 'PT409', message = 'O atendimento precisa estar aguardando confirmação.';
    end if;
    update public.appointments set status = 'confirmed' where id = p_appointment;
    return;
  end if;

  select attendance.status into v_attendance
  from public.attendance attendance
  where attendance.appointment_id = p_appointment
  for update;
  if not found then
    raise exception using errcode = 'PT409', message = 'O atendimento está sem registro de presença.';
  end if;
  if v_status = 'completed' and v_attendance = p_outcome then return; end if;
  if v_status <> 'confirmed' then
    raise exception using errcode = 'PT409', message = 'Confirme o atendimento antes de finalizar.';
  end if;
  if v_start > now() then
    raise exception using errcode = 'PT400', message = 'Finalize o atendimento a partir do horário de início.';
  end if;

  update public.attendance
  set status = p_outcome, recorded_by = p_actor, recorded_at = now()
  where appointment_id = p_appointment;
  update public.appointments set status = 'completed' where id = p_appointment;
end;
$$;

revoke execute on function public.pi_demo_advance_appointment(uuid,uuid,public.appointment_status,public.attendance_status) from public, anon, authenticated;
grant execute on function public.pi_demo_advance_appointment(uuid,uuid,public.appointment_status,public.attendance_status) to service_role;
