import { request } from './data/api.js';

const form = document.querySelector('#login-form');
const feedback = document.querySelector('#login-feedback');
const submit = form.querySelector('button');
form.addEventListener('submit', async (event) => {
  event.preventDefault();
  submit.disabled = true;
  feedback.hidden = true;
  try {
    await request('/auth/login', {
      email: form.elements.email.value,
      password: form.elements.password.value,
    });
    location.replace('painel.html#equipe');
  } catch (error) {
    feedback.textContent = error.message;
    feedback.hidden = false;
  } finally {
    form.elements.password.value = '';
    submit.disabled = false;
  }
});
