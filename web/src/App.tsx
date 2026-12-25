import type { ReactNode } from 'react';
import { Navigate, createBrowserRouter, useLocation, useParams } from 'react-router';
import { RouterProvider } from 'react-router/dom';
import { Layout } from './components/Layout';
import { PanelColumn } from './components/Panel';
import { AppSplash } from './components/splash/AppSplash';
import { LoadingState } from './components/ui';
import { AuthProvider, useAuth } from './lib/auth';
import { ThemeProvider } from './lib/theme';
import { LoginPage } from './pages/LoginPage';
import { NucleoPage } from './pages/NucleoPage';
import { OverviewPage } from './pages/OverviewPage';
import { PlantPage } from './pages/PlantPage';
import { RegionsPage } from './pages/RegionsPage';
import { NucleoStatsPage, OverviewStatsPage } from './pages/StatsPage';

function RequireAuth({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth();
  const location = useLocation();
  if (loading) return <LoadingState label="Abrindo o Meu Plantio…" />;
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />;
  return children;
}

/** Visões de todos os núcleos são do coordenador; o monitor vai direto para o seu núcleo. */
function CoordinatorOnly({ children, suffix = '' }: { children: ReactNode; suffix?: string }) {
  const { user, isCoordinator } = useAuth();
  const { search } = useLocation();
  if (!isCoordinator && user) return <Navigate to={`/nucleos/${user.nucleoId}${suffix}${search}`} replace />;
  return children;
}

/** `key` zera filtros e busca ao trocar de núcleo/planta. */
function NucleoRoute() {
  const { id } = useParams();
  return <NucleoPage key={id} />;
}
function NucleoStatsRoute() {
  const { id } = useParams();
  return <NucleoStatsPage key={id} />;
}
function PlantRoute() {
  const { id } = useParams();
  return <PlantPage key={id} />;
}

function NotFound() {
  return (
    <PanelColumn nucleo={null} view="mapa" label="Página não encontrada">
      <div className="state">
        <p>Página não encontrada.</p>
      </div>
    </PanelColumn>
  );
}

const router = createBrowserRouter([
  { path: '/login', element: <LoginPage /> },
  {
    element: (
      <RequireAuth>
        <Layout />
      </RequireAuth>
    ),
    children: [
      {
        index: true,
        element: (
          <CoordinatorOnly>
            <OverviewPage />
          </CoordinatorOnly>
        ),
      },
      {
        path: 'estatisticas',
        element: (
          <CoordinatorOnly suffix="/estatisticas">
            <OverviewStatsPage />
          </CoordinatorOnly>
        ),
      },
      {
        path: 'regioes',
        element: (
          <CoordinatorOnly>
            <RegionsPage />
          </CoordinatorOnly>
        ),
      },
      { path: 'nucleos/:id', element: <NucleoRoute /> },
      { path: 'nucleos/:id/estatisticas', element: <NucleoStatsRoute /> },
      { path: 'plantas/:id', element: <PlantRoute /> },
      { path: '*', element: <NotFound /> },
    ],
  },
]);

export function App() {
  return (
    <ThemeProvider>
      <AuthProvider>
        <RouterProvider router={router} />
        {/* Abertura animada ao entrar no site: desenha o logo e revela a página */}
        <AppSplash />
      </AuthProvider>
    </ThemeProvider>
  );
}
