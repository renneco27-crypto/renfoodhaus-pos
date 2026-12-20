import { User } from './models/User.js';
import { FileStorage } from './utils/FileStorage.js';
import { LoginView } from './views/LoginView.js';
import { DashboardView } from './views/DashboardView.js';

const root = document.getElementById('app');
const storage = new FileStorage(50);

const users = [
  new User('admin', 'admin123', 'Admin', 'Admin User'),
  new User('cashier', '1234', 'Cashier', 'Front Desk Cashier'),
];

function showLogin() {
  const loginView = new LoginView(users, (authenticatedUser) => {
    showDashboard(authenticatedUser);
  });
  loginView.render(root);
}

function showDashboard(user) {
  const dashboardView = new DashboardView(user, storage, () => {
    showLogin();
  });
  dashboardView.render(root);
}

showLogin();
