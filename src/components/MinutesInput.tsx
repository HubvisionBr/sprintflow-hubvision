import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import {
  MINUTE_SHORTCUTS,
  SUSPICIOUSLY_LOW_MINUTES,
  formatMinutes,
  parseMinutesInput,
} from "@/lib/work-time";

/**
 * Campo de tempo gasto em minutos. Mostra a conversão ao vivo ("= 1h 30min"), atalhos
 * e um aviso quando o número é tão baixo que parece ter sido digitado em horas.
 */
export function MinutesInput({
  id,
  value,
  onChange,
  onEnter,
  autoFocus,
  placeholder = "Ex: 90",
}: {
  id: string;
  value: string;
  onChange: (value: string) => void;
  onEnter?: () => void;
  autoFocus?: boolean;
  placeholder?: string;
}) {
  const parsed = parseMinutesInput(value);
  const invalid = value.trim() !== "" && parsed == null;
  const looksLikeHours = parsed != null && parsed > 0 && parsed < SUSPICIOUSLY_LOW_MINUTES;

  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2">
        <Input
          id={id}
          inputMode="numeric"
          autoComplete="off"
          autoFocus={autoFocus}
          placeholder={placeholder}
          value={value}
          aria-invalid={invalid}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") onEnter?.();
          }}
          className="flex-1"
        />
        <span className="w-24 shrink-0 text-xs tabular-nums text-muted-foreground" aria-live="polite">
          {parsed != null && parsed > 0 ? `= ${formatMinutes(parsed)}` : "minutos"}
        </span>
      </div>

      <div className="flex flex-wrap gap-1.5">
        {MINUTE_SHORTCUTS.map((m) => (
          <button
            key={m}
            type="button"
            onClick={() => onChange(String(m))}
            className={cn(
              "rounded-md border px-2 py-0.5 text-xs tabular-nums transition-colors hover:bg-muted",
              parsed === m && "border-primary bg-primary/10 text-primary"
            )}
          >
            {m} min
          </button>
        ))}
      </div>

      {invalid && (
        <p className="text-xs text-destructive">
          Digite os minutos (ex: 90). Também vale 1h30.
        </p>
      )}
      {looksLikeHours && (
        <p className="text-xs text-warning">
          {parsed} {parsed === 1 ? "minuto" : "minutos"}? Se foram {parsed} {parsed === 1 ? "hora" : "horas"},{" "}
          <button
            type="button"
            className="font-medium underline underline-offset-2"
            onClick={() => onChange(String(parsed * 60))}
          >
            use {parsed * 60} min
          </button>
          .
        </p>
      )}
    </div>
  );
}
