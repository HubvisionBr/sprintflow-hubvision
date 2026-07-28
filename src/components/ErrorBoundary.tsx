import { Component, ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { AlertTriangle, RotateCcw } from "lucide-react";

interface Props {
  children: ReactNode;
  fallbackTitle?: string;
}

interface State {
  hasError: boolean;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false };

  static getDerivedStateFromError(): State {
    return { hasError: true };
  }

  componentDidCatch(error: unknown, info: unknown) {
    if (import.meta.env.DEV) console.error("[error-boundary]", error, info);
  }

  private reset = () => {
    this.setState({ hasError: false });
    window.location.reload();
  };

  render() {
    if (!this.state.hasError) return this.props.children;

    return (
      <div className="min-h-[60vh] flex items-center justify-center p-6">
        <div className="max-w-md w-full text-center space-y-4 rounded-xl border border-border/60 bg-card p-8">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-destructive/10 text-destructive">
            <AlertTriangle className="h-6 w-6" />
          </div>
          <h1 className="text-lg font-semibold">
            {this.props.fallbackTitle ?? "Algo deu errado nesta tela"}
          </h1>
          <p className="text-sm text-muted-foreground">
            Tivemos um problema inesperado ao exibir este conteúdo. Recarregar costuma resolver. Se
            continuar, tente novamente em alguns minutos.
          </p>
          <Button onClick={this.reset} className="gap-2">
            <RotateCcw className="h-4 w-4" /> Recarregar
          </Button>
        </div>
      </div>
    );
  }
}
