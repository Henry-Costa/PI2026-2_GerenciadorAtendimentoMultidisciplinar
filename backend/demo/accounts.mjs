export const demoAccounts = {
  admin: {
    email: 'admin@pi-demo.example.com', marker: 'pi_demo_admin',
    role: 'admin', section: 'equipe', heading: 'Equipe',
  },
  professional: {
    email: 'func-f1780bfe@pi-demo.example.com', marker: 'pi_demo_agenda',
    role: 'user', section: 'agenda', heading: 'Minha agenda',
  },
};

export function accountFor(kind = 'admin') {
  if (!Object.hasOwn(demoAccounts, kind)) throw new Error('Escolha o perfil da demonstração.');
  return demoAccounts[kind];
}
