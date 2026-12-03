-- A conta comum consulta a agenda pela API, com campos limitados e vínculo verificado.
create policy "PI agenda sessions use the scoped API" on public.profiles
  as restrictive for select to authenticated
  using ((select auth.jwt() #>> '{app_metadata,pi_demo_agenda}') is distinct from 'true');

create policy "PI agenda sessions use the scoped API" on public.service_types
  as restrictive for select to authenticated
  using ((select auth.jwt() #>> '{app_metadata,pi_demo_agenda}') is distinct from 'true');

create policy "PI agenda sessions use the scoped API" on public.professional_service_types
  as restrictive for select to authenticated
  using ((select auth.jwt() #>> '{app_metadata,pi_demo_agenda}') is distinct from 'true');

create policy "PI agenda sessions use the scoped API" on public.students
  as restrictive for select to authenticated
  using ((select auth.jwt() #>> '{app_metadata,pi_demo_agenda}') is distinct from 'true');

create policy "PI agenda sessions use the scoped API" on public.student_service_assignments
  as restrictive for select to authenticated
  using ((select auth.jwt() #>> '{app_metadata,pi_demo_agenda}') is distinct from 'true');

create policy "PI agenda sessions use the scoped API" on public.appointments
  as restrictive for select to authenticated
  using ((select auth.jwt() #>> '{app_metadata,pi_demo_agenda}') is distinct from 'true');

create policy "PI agenda sessions use the scoped API" on public.attendance
  as restrictive for select to authenticated
  using ((select auth.jwt() #>> '{app_metadata,pi_demo_agenda}') is distinct from 'true');

-- O fluxo legado de presença continua disponível para os demais perfis autorizados.
create or replace function public.record_attendance(
  p_appointment_id uuid, p_status public.attendance_status
) returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.jwt() #>> '{app_metadata,pi_demo_agenda}' = 'true' then
    raise exception using errcode = '42501', message = 'O perfil de agenda tem acesso de leitura.';
  end if;
  if p_status = 'pending' then raise exception 'Attendance cannot be reset to pending'; end if;
  if not public.is_admin() and not exists (
    select 1 from public.appointments a
    join public.student_service_assignments ssa on ssa.id = a.assignment_id
    where a.id = p_appointment_id and ssa.professional_id = auth.uid() and ssa.is_active
  ) then raise exception 'Not authorized to record attendance for this appointment'; end if;
  update public.attendance
  set status = p_status, recorded_by = auth.uid(), recorded_at = now(), updated_at = now()
  where appointment_id = p_appointment_id;
end;
$$;
