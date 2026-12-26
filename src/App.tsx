import { lazy, Suspense } from "react";
import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route, Navigate, useLocation } from "react-router-dom";
import { AuthProvider, useAuth } from "@/contexts/AuthContext";
import { ProtectedRoute } from "@/components/ProtectedRoute";
import Auth from "./pages/Auth";
import NotFound from "./pages/NotFound";
import { AppShell, Carregando } from "@/components/layout/AppShell";
import { Aviso, Pagina } from "@/components/minimal";
import { useDashboardData } from "@/hooks/use-dashboard-data";

// Cada tela é baixada só quando é aberta
const Dashboard = lazy(() => import("./pages/Dashboard"));
const Settings = lazy(() => import("./pages/Settings"));
const ProspeccaoDashboard = lazy(() => import("./pages/ProspeccaoDashboard"));
const IndicadoresArea = lazy(() => import("./pages/IndicadoresArea"));
const CarteiraDashboard = lazy(() => import("./pages/CarteiraDashboard"));
const SistemaHome = lazy(() => import("./pages/SistemaHome"));
const HubInicio = lazy(() => import("./pages/processos/HubInicio"));
const Cadeia = lazy(() => import("./pages/processos/Cadeia"));
const Biblioteca = lazy(() => import("./pages/processos/Biblioteca"));
const Estrutura = lazy(() => import("./pages/processos/Estrutura"));
const Decisoes = lazy(() => import("./pages/processos/Decisoes"));
const ProcessoPagina = lazy(() => import("./pages/processos/ProcessoPagina"));
const EditorFluxo = lazy(() => import("./pages/processos/EditorFluxo"));

const queryClient = new QueryClient();

function AppRoutes() {
  const { user, rolesCarregados, desativado, somenteIndicadores } = useAuth();
  // Na tela de login nada disso é usado, e o carregamento a tiraria da frente no meio da troca de senha
  const noLogin = useLocation().pathname === "/auth";
  // Os dados de recorrentes (valores de contrato) só são buscados para quem pode vê-los.
  const podeVerRecorrentes = !!user && rolesCarregados && !desativado && !somenteIndicadores && !noLogin;
  const { dashboardData, isLoading, lastUpdated } = useDashboardData(podeVerRecorrentes);

  if (isLoading) return <Carregando />;

  return (
    <Suspense fallback={<Carregando />}>
    <Routes>
      {/* Public routes */}
      <Route path="/auth" element={<Auth />} />

      {/* Protected routes */}
      <Route
        path="/"
        element={
          <ProtectedRoute>
            <SistemaHome dashboardData={dashboardData} lastUpdated={lastUpdated} />
          </ProtectedRoute>
        }
      />
      <Route
        path="/recorrentes"
        element={
          <ProtectedRoute>
            {dashboardData ? (
              <Dashboard data={dashboardData} lastUpdated={lastUpdated} />
            ) : (
              <AppShell>
                <Pagina titulo="Clientes recorrentes"><Aviso>Ainda não há dados deste mês. Clique em Atualizar na tela inicial.</Aviso></Pagina>
              </AppShell>
            )}
          </ProtectedRoute>
        }
      />
      <Route
        path="/settings"
        element={
          <ProtectedRoute requireAdmin>
            <Settings />
          </ProtectedRoute>
        }
      />
      {/* Endereços antigos: quem guardou o link chega na tela certa */}
      <Route path="/registros" element={<Navigate to="/indicadores?ver=registros" replace />} />
      <Route path="/processos/indicadores" element={<Navigate to="/indicadores?ver=eficiencia" replace />} />
      <Route path="/users" element={<Navigate to="/settings?aba=usuarios" replace />} />
      <Route path="/metas-2026" element={<Navigate to="/" replace />} />
      <Route path="/admin" element={<Navigate to="/" replace />} />
      <Route path="/setup" element={<Navigate to="/auth" replace />} />
      <Route
        path="/prospeccao"
        element={
          <ProtectedRoute>
            <ProspeccaoDashboard />
          </ProtectedRoute>
        }
      />
      <Route
        path="/indicadores"
        element={
          <ProtectedRoute permitirIndicadores>
            <IndicadoresArea />
          </ProtectedRoute>
        }
      />
      <Route
        path="/carteira"
        element={
          <ProtectedRoute>
            <CarteiraDashboard />
          </ProtectedRoute>
        }
      />
      {/* Process Hub: todos os perfis entram; o banco só entrega a cada um o que ele pode ver */}
      <Route path="/processos" element={<ProtectedRoute permitirIndicadores><HubInicio mensais={dashboardData} /></ProtectedRoute>} />
      <Route path="/processos/cadeia" element={<ProtectedRoute permitirIndicadores><Cadeia /></ProtectedRoute>} />
      <Route path="/processos/biblioteca" element={<ProtectedRoute permitirIndicadores><Biblioteca /></ProtectedRoute>} />
      <Route path="/processos/decisoes" element={<ProtectedRoute permitirIndicadores><Decisoes mensais={dashboardData} /></ProtectedRoute>} />
      <Route path="/processos/estrutura" element={<ProtectedRoute permitirIndicadores><Estrutura /></ProtectedRoute>} />
      <Route path="/processos/:id" element={<ProtectedRoute permitirIndicadores><ProcessoPagina mensais={dashboardData} /></ProtectedRoute>} />
      <Route path="/processos/:id/editar" element={<ProtectedRoute permitirIndicadores><EditorFluxo /></ProtectedRoute>} />
      {/* ADD ALL CUSTOM ROUTES ABOVE THE CATCH-ALL "*" ROUTE */}
      <Route path="*" element={<NotFound />} />
    </Routes>
    </Suspense>
  );
}

const App = () => {
  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <Toaster />
        <Sonner />
        <BrowserRouter>
          <AuthProvider>
            <AppRoutes />
          </AuthProvider>
        </BrowserRouter>
      </TooltipProvider>
    </QueryClientProvider>
  );
};

export default App;
