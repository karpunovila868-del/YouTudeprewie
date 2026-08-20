// Ambient types for the Deno global used by Supabase Edge Functions.
// These files run on the Deno runtime, not Node/browser — this declaration
// stops the editor's TypeScript server from flagging `Deno` as undefined.
declare namespace Deno {
  interface Env {
    get(key: string): string | undefined;
  }

  const env: Env;

  function serve(handler: (request: Request) => Response | Promise<Response>): void;
}
