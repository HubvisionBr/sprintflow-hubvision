import { AppLayout } from "@/components/AppLayout";
import { PageHeader } from "@/components/PageHeader";
import { useGoBack } from "@/hooks/useGoBack";

export default function ProjectDetails() {
  const goBack = useGoBack("/dashboard");
  return (
    <AppLayout>
      <div className="space-y-5">
        <PageHeader
          title="Em construção"
          description="Os detalhes do projeto chegam em breve."
          onBack={goBack}
        />
      </div>
    </AppLayout>
  );
}
