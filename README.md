# Gerenciador de Atendimento Multidisciplinar

Projeto Integrador da Fatec para o Espaço Bianca Petenão. A apresentação cobre cadastro de funcionários, cadastro de alunos e agendamento de atendimentos com dados fictícios.

## Executar no Windows

Use Node.js 24 ou superior, Microsoft Edge e conexão com o Supabase. O servidor local entrega o frontend estático e a API sob o mesmo endereço.

```powershell
Set-Location -LiteralPath 'D:\zDuzzyDev\PI-4sem\PI2026-2_GerenciadorAtendimentoMultidisciplinar\backend'
npm.cmd ci
npm.cmd start
```

Abra [http://127.0.0.1:4173](http://127.0.0.1:4173). O backend lê `backend/.env`. Em outra cópia autorizada, use [backend/.env.example](backend/.env.example) como referência e preencha URL e chaves no arquivo local. Mantenha a chave secreta restrita ao servidor.

No Windows da apresentação, execute em outro PowerShell para abrir o painel como `admin@pi-demo.example.com`, com a credencial protegida pelo perfil do Windows.

```powershell
& 'D:\zDuzzyDev\PI-4sem\PI2026-2_GerenciadorAtendimentoMultidisciplinar\backend\demo\abrir-painel.ps1'
```

O painel usa uma sessão local de até uma hora. A autenticação é feita pelo Supabase Auth, e o backend verifica o perfil e as permissões de cada operação. A sessão local é reiniciada ao parar o servidor. Os registros dos três fluxos continuam no Supabase.

### Perfil profissional

A conta fictícia de Camila Prado (`func-f1780bfe@pi-demo.example.com`) está vinculada ao cadastro profissional existente. O menu exibe **Minha agenda**, com horários, nomes dos alunos e serviços dos atendimentos dela. Em **Consultar**, Camila pode **Confirmar atendimento** e, quando o horário chegar, **Finalizar atendimento** como **Realizado** ou **Não realizado**. O backend confere o vínculo de cada atendimento com a sessão. Cadastros e relatórios exigem perfil administrativo.

```powershell
& 'D:\zDuzzyDev\PI-4sem\PI2026-2_GerenciadorAtendimentoMultidisciplinar\backend\demo\abrir-painel.ps1' -Perfil Profissional
```

Para escolher uma senha e usar o login manual em qualquer navegador no mesmo computador, execute o comando abaixo. A senha é digitada sem aparecer no terminal, atualizada no Supabase Auth e salva no cofre local do atalho.

```powershell
& 'D:\zDuzzyDev\PI-4sem\PI2026-2_GerenciadorAtendimentoMultidisciplinar\backend\demo\definir-senha.ps1'
```

Use `-Perfil Profissional` no comando de senha para escolher a credencial de Camila.

## Apresentação

1. Em **Equipe**, clique em **Novo funcionário**. Use um nome fictício como **Lorena Vidal**, e-mail como `banca.func01@pi-demo.example.com`, telefone `00000000000`, CPF `DEMO-BANCA-FUNC01` e especialidade. Marque o tipo de atendimento, informe o percentual do profissional e mantenha o funcionário ativo.
2. Em **Alunos**, clique em **Novo aluno**. Use um nome fictício como **Nina Santana**, uma data de nascimento fictícia e documentos como `DEMO-BANCA-ALUNO01` e `DEMO-BANCA-RG01`. Informe também o início dos atendimentos.
3. Em **Agenda**, clique em **Novo agendamento**. Selecione o aluno, o funcionário, o serviço e o horário de Brasília. Salve e recarregue a página. O atendimento reaparece no dia selecionado.

Para repetir o roteiro, escolha identificadores fictícios exclusivos. Agendamentos sobrepostos do mesmo aluno ou funcionário são recusados.

## Preços e pagamento

| Atendimento | Duração | Preço inicial | Profissional | Espaço |
| --- | ---: | ---: | ---: | ---: |
| Psicoterapia individual | 45 min | R$ 180,00 | 70% · R$ 126,00 | 30% · R$ 54,00 |
| Psicopedagogia | 60 min | R$ 140,00 | 70% · R$ 98,00 | 30% · R$ 42,00 |
| Reforço escolar | 60 min | R$ 60,00 | 50% · R$ 30,00 | 50% · R$ 30,00 |

Os preços são sugestões editáveis para a demonstração. Edite o preço em **Tipos de atendimento** e a proporção em **Equipe → Editar perfil**. Use as opções **50/50**, **70/30** ou informe outro percentual. O primeiro número é a parte do profissional. Os novos agendamentos registram o preço, o percentual e o repasse em reais. Os valores históricos são preservados.

1. Em **Agenda → Consultar**, registre **Presente** a partir do início da aula.
2. Em **Relatórios**, selecione o período e clique em **Gerar relatório**.
3. Confira **Repasses por profissional** e clique em **Exportar repasses** para baixar o CSV. O total a pagar considera aulas com presença e exclui aulas canceladas.

### Referências de Indaiatuba e região

- **Psicoterapia individual.** Anúncios de atendimento particular em Indaiatuba mostram preços de R$ 150 a R$ 200 na amostra consultada. A referência nacional CFP/FENAPSI vigente desde julho de 2026 indica R$ 235,34 a R$ 403,45. [Anúncios locais](https://www.doctoralia.com.br/servicos-de-tratamento/psicoterapia/indaiatuba) · [Tabela nacional](https://crprj.org.br/uploads/documento/7152/iLIRNSSqxHd9hozScNc7aXITpMWaexVw.pdf#page=2)
- **Psicopedagogia.** A amostra tem uma avaliação anunciada a partir de R$ 150 em Indaiatuba e uma primeira consulta a partir de R$ 120 em Itupeva. R$ 140 por sessão é uma estimativa inicial com evidência regional limitada sobre sessões recorrentes. [Avaliações em Indaiatuba](https://www.doctoralia.com.br/servicos-de-tratamento/avaliacao-psicopedagogica/indaiatuba) · [Primeiras consultas na região](https://www.doctoralia.com.br/psicopedagogo/indaiatuba)
- **Reforço escolar.** A amostra de anúncios presenciais locais inclui preços de R$ 50 a R$ 60 por hora. [Ofertas de reforço em Indaiatuba](https://www.superprof.com.br/aulas/reforco-escolar/indaiatuba/) · [Exemplo de R$ 60/h](https://www.superprof.com.br/formada-pedagogia-anos-educacao-aulas-reforco-com-atividades-educativas-para-criancas-adolescentes.html)

Os percentuais da tabela são exemplos de remuneração pelo atendimento prestado. Na Psicologia, o Código de Ética veda remuneração ou porcentagem por encaminhamento de serviços. [Código de Ética do CFP, art. 2º, p](https://site.cfp.org.br/wp-content/uploads/2022/05/WEB_29535_Codigo_de_etica_da_profissao_14.04.pdf#page=10)

## Banco e verificação

O esquema de referência está em [backend/supabase/migrations/20261105000000_initial_schema.sql](backend/supabase/migrations/20261105000000_initial_schema.sql). As 15 tabelas iniciais já estão no ambiente do PI, embora a versão inicial esteja ausente no histórico remoto de migrações. A [migração aditiva da apresentação](backend/supabase/migrations/20261203192723_pi_demo_workflows.sql) já está aplicada e registrada sob a versão `20261203192723`.

A [correção do catálogo fictício](backend/supabase/migrations/20261203194326_pi_demo_catalog_correction.sql) também está aplicada. Os registros anteriores mantêm seus vínculos, horários e valores.

A [atualização dos nomes de apresentação](backend/supabase/migrations/20261203203021_pi_demo_presentable_names.sql) substituiu os rótulos de teste pelos nomes fictícios, mantendo os cadastros e agendamentos.

A [migração de repasses](backend/supabase/migrations/20261203203736_pi_demo_class_payout.sql) cadastrou os preços fictícios, configurou três profissionais ativos e preservou o histórico dos demais cadastros de teste.

A [migração de percentuais e preços de Indaiatuba](backend/supabase/migrations/20261203205436_pi_demo_percentage_payout.sql) passou a calcular o repasse pelo percentual configurado no perfil e preservou os valores dos atendimentos anteriores.

A [migração da agenda de leitura](backend/supabase/migrations/20261203210200_pi_demo_readonly_professional.sql) restringe a conta profissional à agenda servida pelo backend e aplica a restrição também na API direta do Supabase.

A [migração de confirmação e finalização](backend/supabase/migrations/20261203214215_pi_demo_confirmation_and_completion.sql) permite ao profissional avançar o próprio atendimento e grava o resultado e a presença juntos ao finalizar.

A migração insere o catálogo fictício e cria operações transacionais disponíveis somente para a API. O administrador da demonstração é identificado por metadados administrados pelo Supabase Auth. Ele opera no escopo fictício e possui o papel comum no esquema principal. O cadastro do funcionário cria uma identidade Auth bloqueada e registra perfil e serviços em uma única transação. Uma nova tentativa com o mesmo e-mail fictício recupera a identidade se uma interrupção ocorrer entre essas etapas.

Com o servidor aberto, execute o teste no Edge usando as credenciais protegidas da apresentação.

```powershell
& 'D:\zDuzzyDev\PI-4sem\PI2026-2_GerenciadorAtendimentoMultidisciplinar\backend\tests\rodar-demo.ps1'
```

O teste grava novos exemplos fictícios e cobre login, cadastro, agendamento, recarga, acesso sem privilégio e conflitos. Para os testes unitários existentes, rode `node --test frontend/tests/agenda.test.mjs` na raiz do projeto.

Use `-SomenteRepasses` no mesmo script para verificar a presença, os totais por profissional, a exportação CSV e a preservação do repasse de agendamentos anteriores.

Use `-SomenteAgendaComum` para comparar a agenda da profissional com a do administrador, testar as restrições de acesso e verificar a confirmação e a finalização de um atendimento fictício.

Consulte [frontend/README.md](frontend/README.md) para a estrutura da interface e [backend/docs/modelagem-banco.md](backend/docs/modelagem-banco.md) para os relacionamentos do banco.
