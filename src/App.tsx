import { lazy, Suspense } from "react";
import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import { AuthProvider, useAuth } from "@/contexts/AuthContext";
import { ProtectedRoute } from "@/components/ProtectedRoute";
import Auth from "./pages/Auth";
import NotFound from "./pages/NotFound";
import { AppShell } from "@/components/layout/AppShell";
import { Aviso, Pagina } from "@/components/minimal";
import { useDashboardData } from "@/hooks/use-dashboard-data";

// Cada tela é baixada só quando é aberta
const Setup = lazy(() => import("./pages/Setup"));
const Dashboard = lazy(() => import("./pages/Dashboard"));
const Users = lazy(() => import("./pages/Users"));
const Settings = lazy(() => import("./pages/Settings"));
const ProspeccaoDashboard = lazy(() => import("./pages/ProspeccaoDashboard"));
const RegistrosDashboard = lazy(() => import("./pages/RegistrosDashboard"));
const IndicadoresArea = lazy(() => import("./pages/IndicadoresArea"));
const CarteiraDashboard = lazy(() => import("./pages/CarteiraDashboard"));
const SistemaHome = lazy(() => import("./pages/SistemaHome"));
const HubInicio = lazy(() => import("./pages/processos/HubInicio"));
const Cadeia = lazy(() => import("./pages/processos/Cadeia"));
const Biblioteca = lazy(() => import("./pages/processos/Biblioteca"));
const Estrutura = lazy(() => import("./pages/processos/Estrutura"));
const Eficiencia = lazy(() => import("./pages/processos/Eficiencia"));
const ProcessoPagina = lazy(() => import("./pages/processos/ProcessoPagina"));
const EditorFluxo = lazy(() => import("./pages/processos/EditorFluxo"));

const Carregando = () => (
  <div className="min-h-screen flex items-center justify-center bg-background">
    <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary" />
  </div>
);

const queryClient = new QueryClient();

function AppRoutes() {
  const { user, rolesCarregados, desativado, somenteIndicadores } = useAuth();
  // Os dados de recorrentes (valores de contrato) só são buscados para quem pode vê-los.
  const podeVerRecorrentes = !!user && rolesCarregados && !desativado && !somenteIndicadores;
  const { dashboardData, isLoading, lastUpdated } = useDashboardData(podeVerRecorrentes);

  if (isLoading) return <Carregando />;

  return (
    <Suspense fallback={<Carregando />}>
    <Routes>
      {/* Public routes */}
      <Route path="/auth" element={<Auth />} />
      <Route path="/setup" element={<Setup />} />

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
        path="/users"
        element={
          <ProtectedRoute requireAdmin>
            <Users />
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
      {/* Endereços antigos */}
      <Route path="/metas-2026" element={<Navigate to="/" replace />} />
      <Route path="/admin" element={<Navigate to="/" replace />} />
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
      <Route
        path="/registros"
        element={
          <ProtectedRoute>
            <RegistrosDashboard />
          </ProtectedRoute>
        }
      />
      {/* Process Hub: todos os perfis entram; o banco só entrega a cada um o que ele pode ver */}
      <Route path="/processos" element={<ProtectedRoute permitirIndicadores><HubInicio /></ProtectedRoute>} />
      <Route path="/processos/cadeia" element={<ProtectedRoute permitirIndicadores><Cadeia /></ProtectedRoute>} />
      <Route path="/processos/biblioteca" element={<ProtectedRoute permitirIndicadores><Biblioteca /></ProtectedRoute>} />
      <Route path="/processos/estrutura" element={<ProtectedRoute permitirIndicadores><Estrutura /></ProtectedRoute>} />
      <Route path="/processos/indicadores" element={<ProtectedRoute permitirIndicadores><Eficiencia /></ProtectedRoute>} />
      <Route path="/processos/:id" element={<ProtectedRoute permitirIndicadores><ProcessoPagina /></ProtectedRoute>} />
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
