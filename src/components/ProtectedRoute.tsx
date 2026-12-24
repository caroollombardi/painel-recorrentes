import { Navigate, useLocation } from 'react-router-dom';
import { useAuth, AppRole } from '@/contexts/AuthContext';
import { Loader2 } from 'lucide-react';

interface ProtectedRouteProps {
  children: React.ReactNode;
  requireAdmin?: boolean;
  allowedRoles?: AppRole[];
  /** Libera a rota para o perfil "indicadores". Sem isso, ele é mandado para /indicadores. */
  permitirIndicadores?: boolean;
}

export function ProtectedRoute({ children, requireAdmin = false, allowedRoles, permitirIndicadores = false }: ProtectedRouteProps) {
  const { user, isAdmin, isLoading, rolesCarregados, desativado, somenteIndicadores, hasRole, signOut } = useAuth();
  const location = useLocation();

  // Espera saber o perfil antes de mostrar qualquer tela.
  if (isLoading || (user && !rolesCarregados)) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <Loader2 className="w-8 h-8 animate-spin text-primary" />
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/auth" state={{ from: location }} replace />;
  }

  if (desativado) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center gap-4 bg-background text-center px-6">
        <p className="text-sm text-foreground">Seu acesso ao painel foi desativado. Fale com a administração do escritório.</p>
        <button onClick={signOut} className="text-[13px] text-foreground underline underline-offset-4 decoration-primary">Sair</button>
      </div>
    );
  }

  // Perfil "indicadores": só a tela de Indicadores por área.
  if (somenteIndicadores) {
    return permitirIndicadores ? <>{children}</> : <Navigate to="/indicadores" replace />;
  }

  if (requireAdmin && !isAdmin) {
    return <Navigate to="/" replace />;
  }

  if (allowedRoles && allowedRoles.length > 0) {
    const hasAccess = allowedRoles.some(role => hasRole(role));
    if (!hasAccess) {
      return <Navigate to="/" replace />;
    }
  }

  return <>{children}</>;
}

export default ProtectedRoute;
