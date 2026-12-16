import { useState } from "react";
import { AppLayout } from "@/components/AppLayout";
import { PageHeader } from "@/components/PageHeader";
import { SectionNav } from "@/components/SectionNav";
import { useIsAdmin } from "@/hooks/useIsAdmin";
import { settingsSections } from "@/lib/sections";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Copy, Check } from "lucide-react";
import { toast } from "sonner";

const FUNCTION_URL = "https://yebysppnnwvudnjyydra.supabase.co/functions/v1/dev-tasks-sync";

const EXAMPLE_JSON = `{
  "project": "Nome do projeto",
  "sprint": "Nome da sprint (opcional)",
  "author_email": "seu-email@empresa.com",
  "tasks": [
    {
      "title": "Criar endpoint de login",
      "description": "Login com e-mail/senha via Supabase Auth, com validação de campos.",
      "status": "done",
      "priority": "high",
      "task_type": "BE",
      "actual_minutes": 150
    },
    {
      "title": "Adicionar validação de senha",
      "description": "Exigir no mínimo 8 caracteres, 1 número e 1 letra maiúscula.",
      "status": "backlog",
      "priority": "medium",
      "assignee_email": "colega@empresa.com"
    }
  ]
}`;

const CURL_EXAMPLE = `curl -X POST "${FUNCTION_URL}" \\
  -H "Content-Type: application/json" \\
  -H "x-api-key: SUA_API_KEY_AQUI" \\
  -d '${EXAMPLE_JSON.replace(/\n/g, "\n  ")}'`;

const AI_PROMPT = `Registre no SprintFlow as tarefas de desenvolvimento desta sessão em DOIS momentos: ao COMEÇAR cada tarefa, envie-a com status "in_progress" (o relógio começa a contar); ao TERMINAR, envie a mesma tarefa, com o mesmo título, com status "testing" ou "done" (o relógio para). Como enviar:

1. Monte um JSON com as tarefas criadas/concluídas, seguindo este formato:
{
  "project": "<nome do projeto no SprintFlow>",
  "sprint": "<nome da sprint, se houver>",
  "author_email": "<meu e-mail no SprintFlow>",
  "tasks": [
    { "title": "...", "description": "<opcional, detalhes/contexto da tarefa>", "status": "backlog" | "in_progress" | "testing" | "done", "priority": "low" | "medium" | "high" | "critical", "task_type": "BE" | "FE" | "DB" | "N8N", "actual_minutes": <minutos gastos, inteiro; só se a tarefa não passou por "in_progress">, "assignee_email": "<opcional>" }
  ]
}

2. Envie esse JSON com:
curl -X POST "${FUNCTION_URL}" \\
  -H "Content-Type: application/json" \\
  -H "x-api-key: <API key fornecida pelo time>" \\
  -d '<json montado>'

Se estiver no Windows/Git Bash, NÃO use "-d" com o JSON inline (acentos podem corromper por causa da codepage do console). Salve o JSON em um arquivo temporário (UTF-8) e use "--data-binary @arquivo.json" no lugar de "-d".

3. Me avise quantas tarefas foram criadas, atualizadas e se alguma falhou (a resposta traz "created", "updated", "failed" e "results" por tarefa).

Regras importantes:
- O tempo é medido sozinho, dentro do expediente, entre "in_progress" e "testing"/"done": nesse caso NÃO envie "actual_minutes". Se a resposta trouxer erro pedindo os minutos, pergunte-me o tempo real e reenvie com ele. No fim do dia o relógio pausa sozinho: ao retomar a tarefa em outro dia, ou depois de ela voltar do teste, envie "in_progress" de novo.
- Sem ter passado por "in_progress", status "done" exige "actual_minutes" (minutos gastos, número inteiro, ex: 90 para 1h30) maior que 0, só quando a tarefa está passando a "done" agora (se já estava "done", não precisa reenviar).
- status "testing" (enviar para o QA) segue a mesma regra do tempo e exige o campo "qa_brief", com 4 respostas de pelo menos 10 letras: { "what": "o que foi feito, em palavras simples", "where": "onde testar: tela, relatório ou link", "steps": "passo a passo e o que deve acontecer", "attention": "o que merece atenção ou pode ter sido afetado" }. Se a tarefa já foi reprovada, troque "attention" por "fixed" (o que foi corrigido). Nunca coloque senhas.
- O tempo é sempre em MINUTOS. O campo antigo "actual_hours" ainda é aceito, mas prefira "actual_minutes".
- Se já existir uma tarefa com o mesmo título nesse projeto, ela é ATUALIZADA em vez de duplicada — pode reenviar tarefas de sessões anteriores sem medo de duplicar. Só os campos que você enviar são alterados; o que não enviar permanece como estava.
- Não invente project/sprint: pergunte se não tiver certeza do nome exato usado no SprintFlow.
- Uma tarefa por item de trabalho real — não agrupe várias coisas em uma só.`;

function CopyBlock({ label, content }: { label: string; content: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div>
      <div className="mb-2 flex items-center justify-between">
        <span className="text-xs font-medium text-muted-foreground">{label}</span>
        <Button
          size="sm"
          variant="outline"
          className="h-7 gap-1.5 text-xs"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(content);
              setCopied(true);
              toast.success("Copiado!", { duration: 1200 });
              setTimeout(() => setCopied(false), 1500);
            } catch {
              toast.error("Não foi possível copiar. Selecione o texto manualmente.");
            }
          }}
        >
          {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
          {copied ? "Copiado" : "Copiar"}
        </Button>
      </div>
      <pre className="overflow-x-auto rounded-lg bg-muted/60 p-3.5 text-xs leading-relaxed whitespace-pre-wrap break-words">
        {content}
      </pre>
    </div>
  );
}

export default function DevTasksSync() {
  const { data: isAdmin } = useIsAdmin();
  return (
    <AppLayout>
      <div className="space-y-6">
        <div className="space-y-4">
          <PageHeader
            title="Configurações"
            description="Automação IA: assistentes de IA (Claude Code, Cursor etc.) criam e concluem tarefas no SprintFlow direto da sessão de desenvolvimento, sem depender de você cadastrar depois."
          />
          <SectionNav items={settingsSections(!!isAdmin)} label="Configurações" />
        </div>
        <div className="max-w-3xl space-y-6">

        <Card className="p-4 md:p-6 space-y-3">
          <h3 className="font-semibold">1. Peça a API key a um administrador</h3>
          <p className="text-sm text-muted-foreground">
            O endpoint usa uma chave compartilhada do time (header <code className="rounded bg-muted px-1 py-0.5 text-xs">x-api-key</code>).
            Ela não fica exposta nesta página por segurança — peça a um admin do workspace.
          </p>
        </Card>

        <Card className="p-4 md:p-6 space-y-4">
          <div className="flex items-center gap-2">
            <h3 className="font-semibold">2. Endpoint</h3>
            <Badge variant="outline" className="text-xs">POST</Badge>
          </div>
          <CopyBlock label="URL" content={FUNCTION_URL} />
          <CopyBlock label="Exemplo de chamada (curl)" content={CURL_EXAMPLE} />
          <p className="text-sm text-muted-foreground">
            <span className="font-medium text-foreground">Windows/Git Bash:</span> evite <code className="rounded bg-muted px-1 py-0.5">-d</code> com
            o JSON inline — a codepage do console pode corromper acentos. Salve o JSON num arquivo
            (UTF-8) e use <code className="rounded bg-muted px-1 py-0.5">--data-binary @arquivo.json</code> no lugar.
          </p>
          <p className="text-sm text-muted-foreground">
            <span className="font-medium text-foreground">Sem duplicar:</span> se já existir uma tarefa
            com o mesmo título nesse projeto, ela é atualizada em vez de criada de novo — pode reenviar
            tarefas de sessões anteriores sem medo.
          </p>
        </Card>

        <Card className="p-4 md:p-6 space-y-2">
          <h3 className="font-semibold">3. Prompt pronto para colar na sua IA</h3>
          <p className="text-sm text-muted-foreground">
            Cole isso nas instruções do seu assistente (ex: CLAUDE.md, regra do Cursor, ou direto no chat)
            para que ele registre o trabalho automaticamente no SprintFlow.
          </p>
          <CopyBlock label="Prompt" content={AI_PROMPT} />
        </Card>

        <Card className="p-4 md:p-6 space-y-2">
          <h3 className="font-semibold">Valores aceitos</h3>
          <ul className="text-sm text-muted-foreground space-y-1">
            <li><span className="font-medium text-foreground">status:</span> backlog, in_progress, testing, done</li>
            <li><span className="font-medium text-foreground">priority:</span> low, medium, high, critical</li>
            <li><span className="font-medium text-foreground">task_type:</span> BE, FE, DB, N8N</li>
            <li><span className="font-medium text-foreground">difficulty_level:</span> easy, medium, hard</li>
          </ul>
        </Card>
        </div>
      </div>
    </AppLayout>
  );
}
