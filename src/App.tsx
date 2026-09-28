import { lazy, Suspense } from "react";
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
const ForgotPassword = lazy(() => import("./pages/ForgotPassword"));
const ResetPassword = lazy(() => import("./pages/ResetPassword"));
const Dashboard = lazy(() => import("./pages/Dashboard"));
const Roadmap = lazy(() => import("./pages/Roadmap"));
const Sprints = lazy(() => import("./pages/Sprints"));
const SprintBoard = lazy(() => import("./pages/SprintBoard"));
const ProjectDetails = lazy(() => import("./pages/ProjectDetails"));
const Portfolio = lazy(() => import("./pages/Portfolio"));
const AdminPanel = lazy(() => import("./pages/AdminPanel"));
const DevTasksSync = lazy(() => import("./pages/DevTasksSync"));
const ActivityLog = lazy(() => import("./pages/ActivityLog"));

const NotFound = lazy(() => import("./pages/NotFound"));

const queryClient = new QueryClient({
  // Falhas de leitura viram mensagens amigáveis em vez de telas vazias silenciosas.
  queryCache: new QueryCache({
    onError: (error) => notifyError(error, "Não foi possível carregar os dados. Tente novamente."),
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

const App = () => (
  <QueryClientProvider client={queryClient}>
    <TooltipProvider>
      <Toaster />
      <Sonner />
      <BrowserRouter>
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
                <Route path="*" element={<NotFound />} />
              </Routes>
            </Suspense>
          </ErrorBoundary>
        </AuthProvider>
      </BrowserRouter>
    </TooltipProvider>
  </QueryClientProvider>
);

export default App;
