import { cn } from "@/lib/utils";
import { qaAnswers, type QaBrief } from "@/lib/qa-brief";

/** As respostas do dev para o QA. */
export function QaBriefView({ brief, className }: { brief: QaBrief; className?: string }) {
  return (
    <dl className={cn("space-y-2.5", className)}>
      {qaAnswers(brief).map((a) => (
        <div key={a.key}>
          <dt className="text-xs font-medium text-muted-foreground">{a.label}</dt>
          <dd className="whitespace-pre-wrap break-words text-foreground">{a.text}</dd>
        </div>
      ))}
    </dl>
  );
}
