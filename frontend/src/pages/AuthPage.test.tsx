import { describe, expect, it, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import '@/i18n';
import { AuthPage } from './AuthPage';
import { ThemeProvider } from '@/theme/ThemeProvider';
import { ToastProvider } from '@/components/ui';

const mockLogin = vi.fn();
const mockRegister = vi.fn();
let mockAuthState = {
  user: null,
  status: {
    hasUsers: true,
    allowLocalRegistration: true,
    oidcEnabled: false,
    oidcDisplayName: 'SSO',
  },
  loading: false,
  refresh: vi.fn(),
  login: mockLogin,
  register: mockRegister,
  logout: vi.fn(),
  updateLocale: vi.fn(),
  setAtlasWaiting: vi.fn(),
};

vi.mock('@/app/AuthContext', () => ({
  useAuth: () => mockAuthState,
  useOptionalAuth: () => mockAuthState,
}));

function renderAuthPage(initialEntry = '/login') {
  return render(
    <ThemeProvider>
      <ToastProvider>
        <MemoryRouter initialEntries={[initialEntry]}>
          <AuthPage />
        </MemoryRouter>
      </ToastProvider>
    </ThemeProvider>
  );
}

describe('AuthPage placeholders, controls, and invite registration', () => {
  beforeEach(() => {
    mockLogin.mockReset().mockResolvedValue(undefined);
    mockRegister.mockReset().mockResolvedValue(undefined);
    mockAuthState = {
      ...mockAuthState,
      status: {
        hasUsers: true,
        allowLocalRegistration: true,
        oidcEnabled: false,
        oidcDisplayName: 'SSO',
      },
    };
  });

  it('has no placeholders on login inputs', () => {
    renderAuthPage('/login');
    const emailInput = document.getElementById('auth-email') as HTMLInputElement;
    const passwordInput = document.getElementById('auth-password') as HTMLInputElement;

    expect(emailInput).toBeTruthy();
    expect(passwordInput).toBeTruthy();
    expect(emailInput.getAttribute('placeholder')).toBeNull();
    expect(passwordInput.getAttribute('placeholder')).toBeNull();
  });

  it('has no placeholders on register inputs (including username/display name)', () => {
    renderAuthPage('/login?mode=register');
    const emailInput = document.getElementById('auth-email') as HTMLInputElement;
    const nameInput = document.getElementById('auth-name') as HTMLInputElement;
    const passwordInput = document.getElementById('auth-password') as HTMLInputElement;

    expect(emailInput).toBeTruthy();
    expect(nameInput).toBeTruthy();
    expect(passwordInput).toBeTruthy();
    expect(emailInput.getAttribute('placeholder')).toBeNull();
    expect(nameInput.getAttribute('placeholder')).toBeNull();
    expect(passwordInput.getAttribute('placeholder')).toBeNull();
  });

  it('switches between Sign in and Create account via SegmentedControl and shows password rule on register', () => {
    renderAuthPage('/login');
    const radios = screen.getAllByRole('radio');
    expect(radios).toHaveLength(2);
    expect(radios[0]).toHaveAttribute('aria-checked', 'true');
    expect(document.getElementById('auth-name')).toBeNull();
    expect(document.getElementById('auth-password-rule')).toBeNull();

    fireEvent.click(radios[1]);

    expect(radios[1]).toHaveAttribute('aria-checked', 'true');
    const nameInput = document.getElementById('auth-name') as HTMLInputElement;
    expect(nameInput).toBeTruthy();
    expect(nameInput.getAttribute('placeholder')).toBeNull();
    expect(document.getElementById('auth-password-rule')).toBeTruthy();
  });

  it('toggles password visibility with accessible label', () => {
    renderAuthPage('/login');
    const passwordInput = document.getElementById('auth-password') as HTMLInputElement;
    expect(passwordInput.type).toBe('password');

    const toggleBtn = screen.getByRole('button', { name: /show password|passwort anzeigen/i });
    fireEvent.click(toggleBtn);

    expect(passwordInput.type).toBe('text');
    const hideBtn = screen.getByRole('button', { name: /hide password|passwort verbergen/i });
    fireEvent.click(hideBtn);

    expect(passwordInput.type).toBe('password');
  });

  it('expands forgot-password help text on sign-in mode', () => {
    renderAuthPage('/login');
    const forgotBtn = screen.getByRole('button', {
      name: /forgot password|passwort vergessen/i,
    });
    expect(forgotBtn).toHaveAttribute('aria-expanded', 'false');

    fireEvent.click(forgotBtn);

    expect(forgotBtn).toHaveAttribute('aria-expanded', 'true');
    expect(
      screen.getByText(/ask an administrator|bitte eine administratorin/i)
    ).toBeTruthy();
  });

  it('passes inviteToken when registering from an invite returnUrl even if public registration is disabled', async () => {
    mockAuthState.status.allowLocalRegistration = false;
    renderAuthPage('/login?mode=register&returnUrl=%2Finvite%2Ftok-xyz-123');

    fireEvent.change(document.getElementById('auth-email')!, {
      target: { value: 'invited@example.com' },
    });
    fireEvent.change(document.getElementById('auth-name')!, {
      target: { value: 'Invited Traveler' },
    });
    fireEvent.change(document.getElementById('auth-password')!, {
      target: { value: 'StrongPass123!' },
    });

    fireEvent.submit(document.getElementById('auth-email')!.closest('form')!);

    await waitFor(() => {
      expect(mockRegister).toHaveBeenCalledWith(
        'invited@example.com',
        'Invited Traveler',
        'StrongPass123!',
        'tok-xyz-123',
        undefined
      );
    });
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('asks for the setup token on first setup and passes it trimmed to register', async () => {
    mockAuthState.status.hasUsers = false;
    renderAuthPage('/login');

    const tokenInput = document.getElementById('auth-setup-token') as HTMLInputElement;
    expect(tokenInput).toBeTruthy();
    expect(tokenInput.required).toBe(true);

    fireEvent.change(tokenInput, { target: { value: '  0123abcd  ' } });
    fireEvent.change(document.getElementById('auth-email')!, {
      target: { value: 'owner@example.com' },
    });
    fireEvent.change(document.getElementById('auth-name')!, {
      target: { value: 'Owner' },
    });
    fireEvent.change(document.getElementById('auth-password')!, {
      target: { value: 'StrongPass123!' },
    });

    fireEvent.submit(document.getElementById('auth-email')!.closest('form')!);

    await waitFor(() => {
      expect(mockRegister).toHaveBeenCalledWith(
        'owner@example.com',
        'Owner',
        'StrongPass123!',
        undefined,
        '0123abcd'
      );
    });
  });

  it('does not show the setup token field once an account exists', () => {
    renderAuthPage('/login?mode=register');
    expect(document.getElementById('auth-setup-token')).toBeNull();
  });
});
