import { lazy, Suspense, useEffect } from "react";
import { QueryCache, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Route, Routes, Navigate } from "react-router-dom";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { AuthProvider } from "@/contexts/AuthContext";
import { ProtectedRoute } from "@/components/ProtectedRoute";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { Loader2 } from "lucide-react";
import Login from "./pages/Login";
import { notifyError } from "@/lib/errors";

// Code-splitting: só o login entra no bundle inicial; o resto carrega sob demanda.
const pageLoaders = {
  ForgotPassword: () => import("./pages/ForgotPassword"),
  ResetPassword: () => import("./pages/ResetPassword"),
  Dashboard: () => import("./pages/Dashboard"),
  Roadmap: () => import("./pages/Roadmap"),
  Sprints: () => import("./pages/Sprints"),
  SprintBoard: () => import("./pages/SprintBoard"),
  ProjectDetails: () => import("./pages/ProjectDetails"),
  Portfolio: () => import("./pages/Portfolio"),
  AdminPanel: () => import("./pages/AdminPanel"),
  DevTasksSync: () => import("./pages/DevTasksSync"),
  ActivityLog: () => import("./pages/ActivityLog"),
  Metrics: () => import("./pages/Metrics"),
  MyTasks: () => import("./pages/MyTasks"),
  Movements: () => import("./pages/Movements"),
  NotFound: () => import("./pages/NotFound"),
  Planning: () => import("./pages/Planning"),
  InboxPage: () => import("./pages/InboxPage"),
  BugsPage: () => import("./pages/BugsPage"),
  QaPage: () => import("./pages/QaPage"),
  Dispatches: () => import("./pages/Dispatches"),
  ManagerPage: () => import("./pages/ManagerPage"),
};

const ForgotPassword = lazy(pageLoaders.ForgotPassword);
const ResetPassword = lazy(pageLoaders.ResetPassword);
const Dashboard = lazy(pageLoaders.Dashboard);
const Roadmap = lazy(pageLoaders.Roadmap);
const Sprints = lazy(pageLoaders.Sprints);
const SprintBoard = lazy(pageLoaders.SprintBoard);
const ProjectDetails = lazy(pageLoaders.ProjectDetails);
const Portfolio = lazy(pageLoaders.Portfolio);
const AdminPanel = lazy(pageLoaders.AdminPanel);
const DevTasksSync = lazy(pageLoaders.DevTasksSync);
const ActivityLog = lazy(pageLoaders.ActivityLog);
const Metrics = lazy(pageLoaders.Metrics);
const MyTasks = lazy(pageLoaders.MyTasks);
const Movements = lazy(pageLoaders.Movements);
const NotFound = lazy(pageLoaders.NotFound);
const Planning = lazy(pageLoaders.Planning);
const InboxPage = lazy(pageLoaders.InboxPage);
const BugsPage = lazy(pageLoaders.BugsPage);
const QaPage = lazy(pageLoaders.QaPage);
const Dispatches = lazy(pageLoaders.Dispatches);
const ManagerPage = lazy(pageLoaders.ManagerPage);

// Depois que a primeira tela aparece, baixa as demais em segundo plano.
// Assim, trocar de página não precisa esperar o código dela chegar.
const preloadPages = () => {
  Object.values(pageLoaders).forEach((load) => {
    load().catch(() => {
      /* sem rede agora: a página carrega normalmente quando for aberta */
    });
  });
};

const queryClient = new QueryClient({
  // Falhas de leitura viram mensagens amigáveis em vez de telas vazias silenciosas.
  queryCache: new QueryCache({
    onError: (error, query) => {
      // Consultas de fundo (ex.: o sino, a cada minuto) marcam meta.silent para não encher a tela de avisos.
      if (query.meta?.silent) return;
      notifyError(error, "Não foi possível carregar os dados. Tente novamente.");
    },
  }),
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      gcTime: 5 * 60_000,
      refetchOnWindowFocus: false,
      retry: (failureCount, error: unknown) => {
        const code = (error as { code?: string })?.code;
        // Não insistir em erros de permissão/validação.
        if (code && ["42501", "PGRST301", "PGRST116", "23505"].includes(code)) return false;
        return failureCount < 2;
      },
    },
    mutations: { retry: 0 },
  },
});

const PageFallback = () => (
  <div className="min-h-[60vh] flex items-center justify-center">
    <Loader2 className="h-6 w-6 animate-spin text-primary" aria-label="Carregando" />
  </div>
);

const App = () => {
  useEffect(() => {
    const id = window.setTimeout(preloadPages, 1500);
    return () => window.clearTimeout(id);
  }, []);

  return (
  <QueryClientProvider client={queryClient}>
    <TooltipProvider>
      <Toaster />
      <Sonner />
      {/* v7_startTransition: a tela atual fica visível até a próxima estar pronta,
          em vez de piscar o fallback vazio do Suspense por um quadro. */}
      <BrowserRouter future={{ v7_startTransition: true }}>
        <AuthProvider>
          <ErrorBoundary>
            <Suspense fallback={<PageFallback />}>
              <Routes>
                <Route path="/" element={<Navigate to="/dashboard" replace />} />
                <Route path="/login" element={<Login />} />
                <Route path="/forgot-password" element={<ForgotPassword />} />
                <Route path="/reset-password" element={<ResetPassword />} />
                <Route path="/dashboard" element={<ProtectedRoute><Dashboard /></ProtectedRoute>} />
                <Route path="/portfolio" element={<ProtectedRoute><Portfolio /></ProtectedRoute>} />
                <Route path="/visao-geral" element={<ProtectedRoute><Portfolio /></ProtectedRoute>} />
                <Route path="/roadmap" element={<ProtectedRoute><Roadmap /></ProtectedRoute>} />

                <Route path="/sprints" element={<ProtectedRoute><Sprints /></ProtectedRoute>} />
                <Route path="/sprint-board" element={<ProtectedRoute><SprintBoard /></ProtectedRoute>} />
                <Route path="/project/:projectId" element={<ProtectedRoute><ProjectDetails /></ProtectedRoute>} />
                <Route path="/admin" element={<ProtectedRoute><AdminPanel /></ProtectedRoute>} />
                <Route path="/automacao-ia" element={<ProtectedRoute><DevTasksSync /></ProtectedRoute>} />
                <Route path="/log" element={<ProtectedRoute><ActivityLog /></ProtectedRoute>} />
                <Route path="/minhas-tarefas" element={<ProtectedRoute><MyTasks /></ProtectedRoute>} />
                <Route path="/metricas" element={<ProtectedRoute><Metrics /></ProtectedRoute>} />
                <Route path="/movimentacoes" element={<ProtectedRoute><Movements /></ProtectedRoute>} />
                <Route path="/backlog-sem-projeto" element={<ProtectedRoute><InboxPage /></ProtectedRoute>} />
                <Route path="/bugs" element={<ProtectedRoute><BugsPage /></ProtectedRoute>} />
                <Route path="/teste" element={<ProtectedRoute><QaPage /></ProtectedRoute>} />
                <Route path="/configuracoes" element={<Navigate to="/admin" replace />} />
                <Route path="/configuracoes/disparos" element={<ProtectedRoute><Dispatches /></ProtectedRoute>} />
                <Route path="/planning" element={<ProtectedRoute><Planning /></ProtectedRoute>} />
                <Route path="/gestor" element={<ProtectedRoute><ManagerPage /></ProtectedRoute>} />
                <Route path="*" element={<NotFound />} />
              </Routes>
            </Suspense>
          </ErrorBoundary>
        </AuthProvider>
      </BrowserRouter>
    </TooltipProvider>
  </QueryClientProvider>
  );
};

export default App;
