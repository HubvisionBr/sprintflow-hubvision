/**
 * Contas aposentadas: na troca de conta, a antiga foi renomeada para "old_<e-mail>"
 * (ex.: old_jeanricardo147@gmail.com). Elas continuam no banco, porque o histórico de
 * tarefas aponta para elas, mas não aparecem mais para escolher nem nas listas de membros.
 */
export function isRetiredAccount(email: string | null | undefined) {
  return !!email && /^old_/i.test(email.trim());
}
