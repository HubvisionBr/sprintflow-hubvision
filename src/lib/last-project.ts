const LAST_PROJECT_KEY = "sprintflow:last-project";

/** Último projeto com sprints que o usuário abriu — usado só como sugestão. */
export const readLastProject = () => {
  try {
    return window.localStorage.getItem(LAST_PROJECT_KEY);
  } catch {
    return null;
  }
};

export const rememberLastProject = (projectId: string) => {
  try {
    window.localStorage.setItem(LAST_PROJECT_KEY, projectId);
  } catch {
    /* armazenamento indisponível: segue sem lembrar */
  }
};
