-- Os exemplos da apresentação mantêm os mesmos IDs, vínculos, horários e valores.
with corrected_service as (
  update public.service_types
  set name = 'Psicóloga · Demo PI'
  where pi_demo and name = 'Fonoaudiologia · Demo PI'
  returning id
)
update public.profiles p
set specialty = 'Psicóloga'
where p.pi_demo and p.specialty = 'Fonoaudiologia'
  and exists (
    select 1 from public.professional_service_types link
    join corrected_service s on s.id = link.service_type_id
    where link.professional_id = p.id
  );

update public.service_types
set name = 'Psicopedagoga · Demo PI'
where pi_demo and name = 'Psicopedagogia · Demo PI';

insert into public.service_types (name, default_amount, default_duration_minutes, pi_demo)
values ('Professora · Demo PI', 0, 60, true);
