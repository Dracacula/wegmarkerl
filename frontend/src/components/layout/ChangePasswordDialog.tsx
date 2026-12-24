import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Eye, EyeOff } from 'lucide-react';
import {
  Alert,
  Button,
  Dialog,
  FieldLabel,
  Input,
  useToast,
  type InputProps,
} from '@/components/ui';
import { api, ApiError } from '@/lib/api';

function DialogPasswordInput({
  className = '',
  ...props
}: Omit<InputProps, 'type' | 'placeholder'>) {
  const { t } = useTranslation();
  const [visible, setVisible] = useState(false);

  return (
    <div className="relative">
      <Input
        {...props}
        type={visible ? 'text' : 'password'}
        className={`pe-11 ${className}`}
      />
      <button
        type="button"
        onClick={() => setVisible((prev) => !prev)}
        aria-label={visible ? t('auth.hidePassword') : t('auth.showPassword')}
        aria-pressed={visible}
        className="absolute top-0.5 end-0.5 h-10 w-10 sm:h-9 sm:w-9 coarse:h-10 coarse:w-10 inline-flex items-center justify-center rounded-[var(--radius-control)] text-[var(--ink-muted)] hover:text-[var(--ink-primary)] atlas-interactive cursor-pointer"
      >
        {visible ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
      </button>
    </div>
  );
}

export function useChangePasswordForm() {
  const { t } = useTranslation();
  const { pushToast } = useToast();
  const [pwOpen, setPwOpen] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [pwSubmitted, setPwSubmitted] = useState(false);
  const [pwError, setPwError] = useState<string | null>(null);
  const [pwBusy, setPwBusy] = useState(false);

  const confirmError =
    (confirmPassword.length > 0 || pwSubmitted) && newPassword !== confirmPassword
      ? t('auth.passwordMismatch')
      : undefined;

  const handleOpenChangePassword = () => {
    setPwError(null);
    setPwSubmitted(false);
    setCurrentPassword('');
    setNewPassword('');
    setConfirmPassword('');
    setPwOpen(true);
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwSubmitted(true);
    setPwError(null);
    if (newPassword !== confirmPassword) {
      return;
    }
    setPwBusy(true);
    try {
      await api.auth.changePassword({ currentPassword, newPassword });
      setPwOpen(false);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setPwSubmitted(false);
      pushToast({ title: t('auth.passwordChanged') });
    } catch (err) {
      setPwError(err instanceof ApiError ? err.message : t('app.errorGeneric'));
    } finally {
      setPwBusy(false);
    }
  };

  return {
    pwOpen,
    setPwOpen,
    currentPassword,
    setCurrentPassword,
    newPassword,
    setNewPassword,
    confirmPassword,
    setConfirmPassword,
    confirmError,
    pwError,
    pwBusy,
    handleOpenChangePassword,
    handleChangePassword,
  };
}

export function ChangePasswordDialog({
  form,
}: {
  form: ReturnType<typeof useChangePasswordForm>;
}) {
  const { t } = useTranslation();
  const {
    pwOpen,
    setPwOpen,
    currentPassword,
    setCurrentPassword,
    newPassword,
    setNewPassword,
    confirmPassword,
    setConfirmPassword,
    confirmError,
    pwError,
    pwBusy,
    handleChangePassword,
  } = form;

  return (
    <Dialog
      open={pwOpen}
      onOpenChange={setPwOpen}
      title={t('auth.changePassword')}
      size="sm"
      footer={
        <>
          <Button variant="ghost" disabled={pwBusy} onClick={() => setPwOpen(false)}>
            {t('app.cancel')}
          </Button>
          <Button
            type="submit"
            form="change-password-form"
            variant="primary"
            loading={pwBusy}
          >
            {t('app.save')}
          </Button>
        </>
      }
    >
      <form id="change-password-form" onSubmit={handleChangePassword} className="space-y-3.5">
        {pwError && <Alert tone="danger" title={pwError} />}
        <div>
          <FieldLabel htmlFor="pw-current">{t('auth.currentPassword')}</FieldLabel>
          <DialogPasswordInput
            id="pw-current"
            required
            autoComplete="current-password"
            value={currentPassword}
            onChange={(e) => setCurrentPassword(e.target.value)}
          />
        </div>
        <div>
          <FieldLabel htmlFor="pw-new">{t('auth.newPassword')}</FieldLabel>
          <DialogPasswordInput
            id="pw-new"
            required
            minLength={8}
            autoComplete="new-password"
            aria-describedby="pw-new-rule"
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
          />
          <p id="pw-new-rule" className="mt-1.5 text-xs text-[var(--ink-muted)]">
            {t('auth.passwordRule')}
          </p>
        </div>
        <div>
          <FieldLabel htmlFor="pw-confirm">{t('auth.confirmPassword')}</FieldLabel>
          <DialogPasswordInput
            id="pw-confirm"
            required
            minLength={8}
            autoComplete="new-password"
            invalid={Boolean(confirmError)}
            errorMessage={confirmError}
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
          />
        </div>
      </form>
    </Dialog>
  );
}
