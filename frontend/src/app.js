import { api, request } from './data/api.js';
import { addDays, button, el, localDate, status } from './shared/ui.js';
import { mount as agenda } from './features/agenda/page.js';
import { mount as students } from './features/patients/page.js';
import { mount as professionals } from './features/professionals/page.js';
import { mount as dashboard } from './features/dashboard/page.js';
import { mount as services } from './features/services/page.js';
import { mount as reports } from './features/reports/page.js';
import { mount as communications } from './features/communications/page.js';
import { applyAppearance, mount as settings, startPage } from './features/settings/page.js';
import { upcomingList } from './features/agenda/summary.js';

const routes = {
  dashboard: { title: 'Dashboard', icon: '⌂', mount: dashboard },
  alunos: { title: 'Alunos', icon: '♧', mount: students },
  atendimentos: {
    title: 'Atendimentos',
    icon: '☷',
    async mount(root, data) {
      const today = localDate();
      const records = await data.listAppointments({ from: today, to: addDays(today, 6) });
      root.className = 'appointments-view';
      root.append(
        el('header', { className: 'appointments-page-header' },
          el('h2', {}, 'Atendimentos registrados')),
        upcomingList(records),
      );
    },
  },
  agenda: { title: 'Agenda', icon: '▦', mount: agenda },
  equipe: { title: 'Equipe', icon: '♙', mount: professionals },
  tipos: { title: 'Tipos de atendimento', icon: '◇', mount: services },
  relatorios: { title: 'Relatórios', icon: '▤', mount: reports },
  comunicacoes: { title: 'Comunicações', icon: '☏', mount: communications },
  configuracoes: {
    title: 'Configurações',
    icon: '⚙',
    mount: (root, data) => settings(root, data, Object.entries(routes)),
  },
};
const root = document.querySelector('#page-content');
const boot = document.querySelector('#boot-message');
history.scrollRestoration = 'manual';

function scrollToTop() {
  window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
}

try {
  const profile = await request('/auth/session');
  const admin = profile.role === 'admin';
  const allowedRoutes = admin ? routes : { agenda: routes.agenda };
  const initialRoute = admin ? startPage() : 'agenda';
  const data = { ...api, profile };
  applyAppearance();
  document.querySelector('#profile-name').textContent = profile.full_name;
  document.querySelector('#profile-role').textContent = admin ? 'Administrador' : 'Profissional';
  if (!admin) {
    document.querySelector('#demo-description').textContent = 'Consulte os atendimentos vinculados ao seu perfil.';
    document.querySelector('.sidebar-brand').href = '#agenda';
  }
  const menu = document.querySelector('#navigation-list');
  for (const [key, page] of Object.entries(allowedRoutes)) {
    menu.append(el('li', {}, el('a', {
      href: '#' + key, className: 'navigation-link', title: page.title,
    },
    el('span', { className: 'navigation-icon', 'aria-hidden': 'true' }, page.icon),
    el('span', { className: 'navigation-link-label' }, page.title))));
  }
  menu.addEventListener('click', (event) => {
    const link = event.target.closest('a');
    if (link?.hash === location.hash && event.button === 0 &&
        !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey) {
      event.preventDefault();
      scrollToTop();
    }
  });

  const shell = document.querySelector('#app-shell');
  const toggle = document.querySelector('#sidebar-toggle');
  function collapsed(value) {
    shell.classList.toggle('sidebar-collapsed', value);
    toggle.setAttribute('aria-expanded', String(!value));
    toggle.setAttribute('aria-label', value ? 'Abrir menu' : 'Recolher menu');
    toggle.textContent = value ? '›' : '‹';
  }
  const mobile = matchMedia('(max-width:700px)');
  collapsed(mobile.matches);
  mobile.addEventListener('change', (event) => collapsed(event.matches));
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
    const requested = location.hash.slice(1) || initialRoute;
    const key = Object.hasOwn(allowedRoutes, requested) ? requested : admin ? 'dashboard' : 'agenda';
    const page = allowedRoutes[key];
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
    scrollToTop();
    const content = el('section', { className: 'feature-page' });
    try {
      await page.mount(content, data);
      if (current === revision) {
        root.replaceChildren(content);
        root.focus({ preventScroll: true });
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
