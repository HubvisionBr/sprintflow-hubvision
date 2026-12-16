import { Navigate, useLocation } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { useManagerAccess } from "@/hooks/useManagerAccess";

export function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth();
  const { data: managerAccess } = useManagerAccess();
  const { pathname } = useLocation();

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-primary border-t-transparent" />
      </div>
    );
  }

  if (!user) return <Navigate to="/login" replace />;

  // O gestor só acompanha: a conta dele usa apenas a tela do Gestor.
  if (managerAccess === "manager" && pathname !== "/gestor") return <Navigate to="/gestor" replace />;

  return <>{children}</>;
}
