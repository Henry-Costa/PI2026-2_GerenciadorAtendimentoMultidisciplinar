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

O painel usa uma sessão local de até uma hora. A autenticação é feita pelo Supabase Auth, e o backend verifica a permissão administrativa em cada operação. A sessão local é reiniciada ao parar o servidor. Os registros dos três fluxos continuam no Supabase.

Para escolher uma senha e usar o login manual em qualquer navegador no mesmo computador, execute o comando abaixo. A senha é digitada sem aparecer no terminal, atualizada no Supabase Auth e salva no cofre local do atalho.

```powershell
& 'D:\zDuzzyDev\PI-4sem\PI2026-2_GerenciadorAtendimentoMultidisciplinar\backend\demo\definir-senha.ps1'
```

## Apresentação

1. Em **Equipe**, clique em **Novo funcionário**. Use um nome fictício como **Lorena Vidal**, e-mail como `banca.func01@pi-demo.example.com`, telefone `00000000000`, CPF `DEMO-BANCA-FUNC01` e especialidade. Marque **Psicóloga**, **Psicopedagoga** ou **Professora** e mantenha o funcionário ativo.
2. Em **Alunos**, clique em **Novo aluno**. Use um nome fictício como **Nina Santana**, uma data de nascimento fictícia e documentos como `DEMO-BANCA-ALUNO01` e `DEMO-BANCA-RG01`. Informe também o início dos atendimentos.
3. Em **Agenda**, clique em **Novo agendamento**. Selecione o aluno, o funcionário, o serviço e o horário de Brasília. Salve e recarregue a página. O atendimento reaparece no dia selecionado.

Para repetir o roteiro, escolha identificadores fictícios exclusivos. Agendamentos sobrepostos do mesmo aluno ou funcionário são recusados.

## Banco e verificação

O esquema de referência está em [backend/supabase/migrations/20261105000000_initial_schema.sql](backend/supabase/migrations/20261105000000_initial_schema.sql). As 15 tabelas iniciais já estão no ambiente do PI, embora a versão inicial esteja ausente no histórico remoto de migrações. A [migração aditiva da apresentação](backend/supabase/migrations/20261203192723_pi_demo_workflows.sql) já está aplicada e registrada sob a versão `20261203192723`.

A [correção do catálogo fictício](backend/supabase/migrations/20261203194326_pi_demo_catalog_correction.sql) também está aplicada. Os registros anteriores mantêm seus vínculos, horários e valores.

A [atualização dos nomes de apresentação](backend/supabase/migrations/20261203203021_pi_demo_presentable_names.sql) substituiu os rótulos de teste pelos nomes fictícios, mantendo os cadastros e agendamentos.

A migração insere o catálogo fictício e cria operações transacionais disponíveis somente para a API. O administrador da demonstração é identificado por metadados administrados pelo Supabase Auth. Ele opera no escopo fictício e possui o papel comum no esquema principal. O cadastro do funcionário cria uma identidade Auth bloqueada e registra perfil e serviços em uma única transação. Uma nova tentativa com o mesmo e-mail fictício recupera a identidade se uma interrupção ocorrer entre essas etapas.

Com o servidor aberto, execute o teste no Edge usando as credenciais protegidas da apresentação.

```powershell
& 'D:\zDuzzyDev\PI-4sem\PI2026-2_GerenciadorAtendimentoMultidisciplinar\backend\tests\rodar-demo.ps1'
```

O teste grava novos exemplos fictícios e cobre login, cadastro, agendamento, recarga, acesso sem privilégio e conflitos. Para os testes unitários existentes, rode `node --test frontend/tests/agenda.test.mjs` na raiz do projeto.

Consulte [frontend/README.md](frontend/README.md) para a estrutura da interface e [backend/docs/modelagem-banco.md](backend/docs/modelagem-banco.md) para os relacionamentos do banco.
