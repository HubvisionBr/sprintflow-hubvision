import { useRef, useState } from "react";
import { AlertTriangle, FileSpreadsheet, Loader2, Upload } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { notifyError } from "@/lib/errors";
import {
  MAX_SHEET_ROWS,
  SHEET_FIELD_LABEL,
  SPREADSHEET_ACCEPT,
  otherProjects,
  readSpreadsheetFile,
  sheetToText,
  type SheetData,
  type SheetField,
} from "@/lib/spreadsheet";

const intFmt = new Intl.NumberFormat("pt-BR");
const WARN_FIELDS: SheetField[] = ["pessoa", "projeto", "tempo"];
const OPTIONAL_FIELDS: SheetField[] = ["prioridade", "tipo", "detalhes"];

/**
 * Importar uma planilha (.xlsx ou .csv) de atividades já planejadas: vira uma parte de texto da
 * pauta e a IA cria uma atividade por linha.
 */
export function SpreadsheetImportDialog({
  open,
  onOpenChange,
  topicName,
  projectId,
  saving,
  onSend,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  topicName: string;
  /** null = Assuntos gerais. */
  projectId: string | null;
  saving: boolean;
  onSend: (input: { file_name: string; content: string }) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [sheet, setSheet] = useState<SheetData | null>(null);
  const [reading, setReading] = useState(false);

  const close = (v: boolean) => {
    if (saving) return;
    if (!v) setSheet(null);
    onOpenChange(v);
  };

  const pick = async (file: File | undefined) => {
    if (inputRef.current) inputRef.current.value = "";
    if (!file) return;
    setReading(true);
    try {
      setSheet(await readSpreadsheetFile(file));
    } catch (e) {
      setSheet(null);
      notifyError(e, "Não foi possível ler a planilha.");
    } finally {
      setReading(false);
    }
  };

  const others = sheet && projectId ? otherProjects(sheet, topicName) : [];
  const hasActivity = !!sheet && sheet.columns.atividade !== undefined;
  const columnOf = (i: number) => (sheet ? (Object.keys(sheet.columns) as SheetField[]).find((f) => sheet.columns[f] === i) : undefined);

  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-[760px]">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <FileSpreadsheet className="h-5 w-5 text-primary" /> Planilha · {topicName}
          </DialogTitle>
          <DialogDescription>
            Cada linha vira uma atividade. Use colunas como Pessoa, Projeto, Atividade e Horas; a IA lê os nomes do cabeçalho.
          </DialogDescription>
        </DialogHeader>

        <input ref={inputRef} type="file" accept={SPREADSHEET_ACCEPT} className="hidden" onChange={(e) => pick(e.target.files?.[0])} />
        <div className="flex flex-wrap items-center gap-3">
          <Button variant="outline" size="sm" onClick={() => inputRef.current?.click()} disabled={reading || saving}>
            {reading ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : <Upload className="mr-1.5 h-3.5 w-3.5" />}
            {sheet ? "Trocar arquivo" : "Escolher arquivo (.xlsx ou .csv)"}
          </Button>
          {sheet && (
            <span className="min-w-0 truncate text-sm text-muted-foreground">
              {sheet.fileName}
              {sheet.sheetName ? ` · aba ${sheet.sheetName}` : ""}
            </span>
          )}
        </div>

        {sheet && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="mr-1 text-xs text-muted-foreground">Colunas achadas:</span>
              {(["atividade", ...WARN_FIELDS, ...OPTIONAL_FIELDS] as SheetField[]).map((f) => {
                const found = sheet.columns[f] !== undefined;
                if (!found && OPTIONAL_FIELDS.includes(f)) return null;
                return (
                  <Badge
                    key={f}
                    variant="outline"
                    className={
                      found
                        ? "border-success/30 bg-success/10 text-success"
                        : f === "atividade"
                          ? "border-destructive/30 bg-destructive/10 text-destructive"
                          : "border-warning/30 bg-warning/10 text-warning"
                    }
                  >
                    {SHEET_FIELD_LABEL[f]}
                    {found ? `: ${sheet.headers[sheet.columns[f]!]}` : " não achada"}
                  </Badge>
                );
              })}
            </div>
            {!hasActivity && (
              <p className="flex items-start gap-1.5 text-sm text-destructive">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /> Não achei a coluna Atividade. Renomeie o cabeçalho (ex.: Atividade ou Tarefa) e envie de novo.
              </p>
            )}
            {hasActivity && WARN_FIELDS.some((f) => sheet.columns[f] === undefined) && (
              <p className="text-xs text-warning">
                Sem {WARN_FIELDS.filter((f) => sheet.columns[f] === undefined).map((f) => SHEET_FIELD_LABEL[f]).join(", ")}: a IA vai deixar esses campos
                vazios para você completar na revisão.
              </p>
            )}
            {sheet.columns.tempo !== undefined && (
              <p className="text-xs text-muted-foreground">Tempo lido em {sheet.timeUnit}.</p>
            )}
            {others.length > 0 && (
              <p className="flex items-start gap-1.5 rounded-md border border-warning/30 bg-warning/10 p-2 text-sm text-warning">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /> Essa planilha tem vários projetos. Envie em &apos;Assuntos gerais&apos; para a IA distribuir
                certo.
              </p>
            )}

            <div className="max-h-64 overflow-auto rounded-md border">
              <Table>
                <TableHeader>
                  <TableRow>
                    {sheet.headers.map((h, i) => (
                      <TableHead key={i} className="whitespace-nowrap">
                        {h || `Coluna ${i + 1}`}
                        {columnOf(i) && <span className="ml-1 text-xs font-normal text-primary">({SHEET_FIELD_LABEL[columnOf(i)!]})</span>}
                      </TableHead>
                    ))}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {sheet.rows.slice(0, 8).map((r, ri) => (
                    <TableRow key={ri}>
                      {sheet.headers.map((_, ci) => (
                        <TableCell key={ci} className="max-w-[240px] truncate">
                          {r[ci] ?? ""}
                        </TableCell>
                      ))}
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
            <p className="text-xs text-muted-foreground">
              {intFmt.format(sheet.totalRows)} {sheet.totalRows === 1 ? "linha" : "linhas"} (mostrando as {Math.min(8, sheet.rows.length)} primeiras).
              {sheet.truncated && ` Só as ${intFmt.format(MAX_SHEET_ROWS)} primeiras linhas serão lidas.`}
            </p>
          </div>
        )}

        <DialogFooter>
          <Button variant="outline" onClick={() => close(false)} disabled={saving}>
            Cancelar
          </Button>
          <Button disabled={!sheet || !hasActivity || saving} onClick={() => sheet && onSend({ file_name: sheet.fileName, content: sheetToText(sheet) })}>
            {saving && <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />} Enviar para a IA
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
