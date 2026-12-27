import { ItqanProvider, useItqan } from './context/ItqanContext';
import { ErrorBoundary } from './components/ErrorBoundary';
import { LoginView } from './components/LoginView';
import { AppShell } from './components/AppShell';

function AppRouter() {
  const { authReady, session } = useItqan();

  if (!authReady) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#FAFBFC] text-sm text-[#5C6B82]">
        جاري تهيئة تطبيق إتقان...
      </div>
    );
  }

  if (!session) {
    return <LoginView />;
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
