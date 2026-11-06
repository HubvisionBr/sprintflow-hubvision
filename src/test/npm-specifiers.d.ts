// A edge function (Deno) importa pacotes com "npm:"; nos testes o vitest.config.ts aponta
// para o node_modules. Isto só ensina o TypeScript do app a achar os tipos.
declare module "npm:pdf-lib@1.17.1" {
  export * from "pdf-lib";
}
declare module "npm:@pdf-lib/fontkit@1.1.1" {
  import fontkit from "@pdf-lib/fontkit";
  export default fontkit;
}
