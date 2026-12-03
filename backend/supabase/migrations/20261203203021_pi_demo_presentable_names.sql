-- Renomeia apenas os cadastros fictícios criados na verificação da apresentação.
with examples (suffix, professional_name, student_name) as (
  values
    ('0CAB8284', 'Isabela Vilar', 'Theo Ribeiro'),
    ('248417E6', 'Carolina Vale', 'Luísa Nogueira'),
    ('6CFC84AE', 'Marina Alencar', 'Rafael Flores'),
    ('8C733CCA', 'Helena Azevedo', 'Miguel Lacerda'),
    ('F1780BFE', 'Camila Prado', 'Clara Monteiro')
), renamed_professionals as (
  update public.profiles p
  set full_name = examples.professional_name
  from examples
  where p.pi_demo
    and p.email = 'func-' || lower(examples.suffix) || '@pi-demo.example.com'
    and p.cpf = 'DEMO-FUNC-' || examples.suffix
    and p.full_name = 'Funcionário Fictício ' || examples.suffix
  returning p.id
)
update public.students s
set full_name = examples.student_name
from examples
join public.student_identifiers identifiers on identifiers.cpf = 'DEMO-ALUNO-' || examples.suffix
where s.pi_demo
  and s.id = identifiers.student_id
  and s.full_name = 'Aluno Fictício ' || examples.suffix;
