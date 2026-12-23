import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route } from "react-router-dom";
import { AuthProvider, useAuth } from "@/contexts/AuthContext";
import { ProtectedRoute } from "@/components/ProtectedRoute";
import Auth from "./pages/Auth";
import Setup from "./pages/Setup";
import Home from "./pages/Home";
import Dashboard from "./pages/Dashboard";
import Users from "./pages/Users";
import Settings from "./pages/Settings";
import Metas2026 from "./pages/Metas2026";
import ProspeccaoDashboard from "./pages/ProspeccaoDashboard";
import RegistrosDashboard from "./pages/RegistrosDashboard";
import IndicadoresArea from "./pages/IndicadoresArea";
import CarteiraDashboard from "./pages/CarteiraDashboard";
import SistemaHome from "./pages/SistemaHome";
import NotFound from "./pages/NotFound";
import { useDashboardData } from "@/hooks/use-dashboard-data";

const queryClient = new QueryClient();

function AppRoutes() {
  const { user, rolesCarregados, somenteIndicadores } = useAuth();
  // Os dados de recorrentes (valores de contrato) só são buscados para quem pode vê-los.
  const podeVerRecorrentes = !!user && rolesCarregados && !somenteIndicadores;
  const { dashboardData, isLoading, updateData, lastUpdated } = useDashboardData(podeVerRecorrentes);

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary" />
      </div>
    );
  }

  return (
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
              <div className="min-h-screen flex items-center justify-center bg-background">
                <div className="text-center space-y-4 p-8">
                  <h2 className="text-xl font-display font-semibold text-foreground">Nenhum dado encontrado</h2>
                  <p className="text-muted-foreground max-w-md">
                    Nenhum dado encontrado para este período. Use "Atualizar Dados" para importar uma planilha.
                  </p>
                </div>
              </div>
            )}
          </ProtectedRoute>
        }
      />
      <Route
        path="/admin"
        element={
          <ProtectedRoute requireAdmin>
            <Home
              onDataUpdate={updateData}
              hasData={dashboardData !== null}
            />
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
          <ProtectedRoute allowedRoles={['admin', 'socio', 'gestao']}>
            <Settings />
          </ProtectedRoute>
        }
      />
      <Route
        path="/metas-2026"
        element={
          <ProtectedRoute allowedRoles={['socio', 'gestao']}>
            <Metas2026 />
          </ProtectedRoute>
        }
      />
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
      {/* ADD ALL CUSTOM ROUTES ABOVE THE CATCH-ALL "*" ROUTE */}
      <Route path="*" element={<NotFound />} />
    </Routes>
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
