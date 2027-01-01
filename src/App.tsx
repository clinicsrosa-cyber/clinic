import { useI18n } from './context/I18nContext';
import { ItqanProvider, useItqan } from './context/ItqanContext';
import { ErrorBoundary } from './components/ErrorBoundary';
import { LoginView } from './components/LoginView';
import { ForcePasswordChangeView } from './components/ForcePasswordChangeView';
import { AppShell } from './components/AppShell';

function AppRouter() {
  const { authReady, session } = useItqan();
  const { t } = useI18n();

  if (!authReady) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#FAFBF5] text-sm font-bold text-[#0B3F3A]">
        {t.meta.loading}
      </div>
    );
  }

  if (!session) {
    return <LoginView />;
  }

  if (session.mustChangePassword) {
    return <ForcePasswordChangeView />;
  }

  return <AppShell />;
}

export default function App() {
  return (
    <ErrorBoundary>
      <ItqanProvider>
        <AppRouter />
      </ItqanProvider>
    </ErrorBoundary>
  );
}
