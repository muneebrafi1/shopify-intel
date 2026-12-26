/**
 * Says what is going on while the server opens a store: the form is a plain GET, so the old page
 * stays up until the answer arrives. Works for the address box and the "Check again now" button.
 */
const forms = document.querySelectorAll<HTMLFormElement>('form[data-store-check]');

const hostOf = (value: string) =>
  value
    .trim()
    .replace(/^[a-z]+:\/\//i, '')
    .replace(/^www\./i, '')
    .split(/[/?#\s]/)[0]!
    .slice(0, 60);

function setBusy(form: HTMLFormElement, busy: boolean, message = '') {
  form.toggleAttribute('data-busy', busy);
  form.setAttribute('aria-busy', String(busy));
  const button = form.querySelector<HTMLButtonElement>('button[type="submit"]');
  const label = button?.querySelector<HTMLElement>('.btn__label');
  if (button && label) {
    button.dataset.label ??= label.textContent?.trim() ?? '';
    label.textContent = busy ? 'Checking' : button.dataset.label;
    button.setAttribute('aria-disabled', String(busy));
  }
  const status = form.querySelector<HTMLElement>('[data-check-status]');
  if (status) status.textContent = message;
}

for (const form of forms) {
  form.addEventListener('submit', (event) => {
    if (form.hasAttribute('data-busy')) {
      event.preventDefault();
      return;
    }
    const input = form.querySelector<HTMLInputElement>('input[name="url"]');
    const host = hostOf(input?.value ?? '');
    setBusy(form, true, `Opening ${host}. This can take up to eight seconds.`);
  });
}

// Coming back with the browser's back button restores the page as it was left: busy.
window.addEventListener('pageshow', (event) => {
  if (event.persisted) for (const form of forms) setBusy(form, false);
});
