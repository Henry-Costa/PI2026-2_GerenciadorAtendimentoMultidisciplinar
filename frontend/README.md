# Frontend do Espaço Bianca Petenão

Interface em HTML, CSS e JavaScript. Para abrir a versão da apresentação, inicie a API local seguindo o [README do projeto](../README.md).

- `index.html` recebe o login. No perfil administrativo, `painel.html` contém a navegação de Dashboard, Alunos, Atendimentos, Agenda, Equipe, Tipos de atendimento, Relatórios, Comunicações e Configurações.
- Para a conta profissional, o mesmo login abre **Minha agenda**, com os atendimentos filtrados pelo backend e apresentados para consulta.
- `src/data/api.js` chama a API de mesma origem. As listas consultam o Supabase a cada abertura e recarga da página.
- `src/features/` reúne os formulários e a agenda. O painel de apresentação oferece cadastros e agendamentos individuais.
- `style.css` e `src/app.css` mantêm o visual do projeto.
- `src/data/demo.js` alimenta os testes unitários históricos de agenda. A interface de apresentação carrega o cliente HTTP.
- Configurações guarda apenas as preferências de aparência e navegação no navegador. Comunicações mostra prévias a partir da agenda gravada no Supabase.
