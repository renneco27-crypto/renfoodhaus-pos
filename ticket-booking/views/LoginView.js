/**
 * LoginView
 * Handles staff authentication with:
 * - Show/Hide Password checkbox toggle
 * - 3-attempt failed login limiter (disables button & alerts)
 * - Enter key submit (type="submit" inside <form>)
 */
export class LoginView {
  constructor(users, onSuccess) {
    this.users = users;
    this.onSuccess = onSuccess;
    this.failedAttempts = 0;
    this.maxAttempts = 3;
    this.locked = false;
  }

  render(container) {
    this.failedAttempts = 0;
    this.locked = false;

    container.innerHTML = `
      <section class="tb-login-screen">
        <form id="tb-login-form" class="tb-login-card" autocomplete="off">
          <h1>TicketDesk Login</h1>
          <p class="tb-sub">Staff Authentication • Enter credentials to continue</p>

          <label for="tb-user">Username</label>
          <input id="tb-user" type="text" required placeholder="admin or cashier" />

          <label for="tb-pass">Password</label>
          <input id="tb-pass" type="password" required placeholder="Enter password" />

          <label class="tb-check-row">
            <input id="tb-show-pass" type="checkbox" />
            <span>Show Password</span>
          </label>

          <p id="tb-login-error" class="tb-error" role="alert"></p>
          <button id="tb-login-btn" type="submit" class="tb-btn-primary">Login</button>

          <p class="tb-hint">Demo: <code>admin / admin123</code> or <code>cashier / 1234</code></p>
        </form>
      </section>
    `;

    const form = container.querySelector('#tb-login-form');
    const userEl = container.querySelector('#tb-user');
    const passEl = container.querySelector('#tb-pass');
    const showEl = container.querySelector('#tb-show-pass');
    const errEl = container.querySelector('#tb-login-error');
    const btnEl = container.querySelector('#tb-login-btn');

    showEl.addEventListener('change', () => {
      passEl.type = showEl.checked ? 'text' : 'password';
    });

    form.addEventListener('submit', (e) => {
      e.preventDefault();
      if (this.locked) return;

      const u = userEl.value.trim();
      const p = passEl.value;
      const match = this.users.find((usr) => usr.authenticate(u, p));

      if (match) {
        this.failedAttempts = 0;
        errEl.textContent = '';
        this.onSuccess(match);
        return;
      }

      this.failedAttempts += 1;
      const remaining = this.maxAttempts - this.failedAttempts;
      if (remaining <= 0) {
        this.locked = true;
        btnEl.disabled = true;
        userEl.disabled = true;
        passEl.disabled = true;
        errEl.textContent = 'Security Alert: Too many failed attempts (3/3). Login disabled.';
        alert('Security Alert: Maximum failed login attempts reached. Login button has been disabled.');
      } else {
        errEl.textContent = `Invalid credentials. ${remaining} attempt(s) remaining.`;
      }
    });

    setTimeout(() => userEl.focus(), 40);
  }
}
