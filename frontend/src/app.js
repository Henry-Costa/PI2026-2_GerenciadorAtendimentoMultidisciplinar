import { api, request } from './data/api.js';
import { button, el, status } from './shared/ui.js';
import { mount as agenda } from './features/agenda/page.js';
import { mount as students } from './features/patients/page.js';
import { mount as professionals } from './features/professionals/page.js';

const routes = {
  equipe: { title: 'Equipe', icon: '♙', mount: professionals },
  alunos: { title: 'Alunos', icon: '♧', mount: students },
  agenda: { title: 'Agenda', icon: '▦', mount: agenda },
};
const root = document.querySelector('#page-content');
const boot = document.querySelector('#boot-message');

try {
  const profile = await request('/auth/session');
  document.querySelector('#profile-name').textContent = profile.full_name;
  document.querySelector('#profile-role').textContent = 'Administrador';
  const menu = document.querySelector('#navigation-list');
  for (const [key, page] of Object.entries(routes)) {
    menu.append(el('li', {}, el('a', {
      href: '#' + key, className: 'navigation-link', title: page.title,
    },
    el('span', { className: 'navigation-icon', 'aria-hidden': 'true' }, page.icon),
    el('span', { className: 'navigation-link-label' }, page.title))));
  }

  const shell = document.querySelector('#app-shell');
  const toggle = document.querySelector('#sidebar-toggle');
  function collapsed(value) {
    shell.classList.toggle('sidebar-collapsed', value);
    toggle.setAttribute('aria-expanded', String(!value));
    toggle.setAttribute('aria-label', value ? 'Abrir menu' : 'Recolher menu');
    toggle.textContent = value ? '›' : '‹';
  }
  collapsed(matchMedia('(max-width:700px)').matches);
  toggle.addEventListener('click', () => collapsed(!shell.classList.contains('sidebar-collapsed')));

  const logout = document.querySelector('#logout');
  const sessionFeedback = document.querySelector('#session-feedback');
  logout.addEventListener('click', async () => {
    logout.disabled = true;
    sessionFeedback.hidden = true;
    try {
      await request('/auth/logout', {});
      location.replace('index.html');
    } catch (error) {
      sessionFeedback.textContent = error.message;
      sessionFeedback.hidden = false;
      logout.disabled = false;
    }
  });

  let revision = 0;
  async function navigate() {
    const requested = location.hash.slice(1);
    const key = Object.hasOwn(routes, requested) ? requested : 'equipe';
    const page = routes[key];
    const current = ++revision;
    document.querySelectorAll('dialog').forEach((d) => d.close());
    if (location.hash !== '#' + key) history.replaceState(null, '', '#' + key);
    document.querySelector('#page-title').textContent = page.title;
    for (const link of menu.querySelectorAll('a')) {
      if (link.hash === '#' + key) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    }
    root.replaceChildren(status('Carregando…'));
    root.setAttribute('aria-busy', 'true');
    const content = el('section', { className: 'feature-page' });
    try {
      await page.mount(content, api);
      if (current === revision) {
        root.replaceChildren(content);
        root.focus();
      }
    } catch (error) {
      if (current === revision) {
        root.replaceChildren(status(error.message, true), button('Tentar novamente', navigate));
      }
    } finally {
      if (current === revision) root.removeAttribute('aria-busy');
    }
  }
  shell.hidden = false;
  boot.hidden = true;
  window.addEventListener('hashchange', navigate);
  window.addEventListener('pageshow', (event) => {
    if (event.persisted) location.reload();
  });
  await navigate();
} catch (error) {
  if (error.status === 401) location.replace('index.html');
  else {
    boot.textContent = error.message;
    boot.setAttribute('role', 'alert');
    boot.append(' ', el('a', { href: 'index.html' }, 'Voltar ao login'));
  }
}
