// Adapted from Vercel chatbot (Apache-2.0), app/(auth)/layout.tsx and components/chat/preview.tsx.
import { Sparkles } from "lucide-react";
import { ChatGreeting } from "./chat-composer";

export function ChatAuth({
  register,
  onToggle,
  onSubmit,
  error,
  busy = false,
}: {
  register: boolean;
  onToggle: () => void;
  onSubmit: (email: string, password: string) => void;
  error?: string;
  busy?: boolean;
}) {
  const field =
    "block w-full rounded-md border bg-card px-3 py-2.5 text-sm font-normal placeholder:text-muted-foreground";
  return (
    <main className="flex min-h-dvh bg-sidebar">
      <section className="flex w-full flex-col bg-background p-8 md:p-16 xl:w-[600px] xl:shrink-0 xl:rounded-r-2xl xl:border-r xl:border-border/40">
        <span className="text-[13px] font-medium text-muted-foreground">
          KangGraph
        </span>
        <div className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center gap-6 py-8">
          <div className="space-y-2">
            <div className="mb-4 grid size-9 place-items-center rounded-lg bg-muted/60 text-muted-foreground ring-1 ring-border/50">
              <Sparkles size={15} />
            </div>
            <h1 className="text-2xl font-semibold tracking-tight">
              {register ? "Create an account" : "Welcome back"}
            </h1>
            <p className="text-sm text-muted-foreground">
              {register
                ? "Enter your email and password to get started"
                : "Sign in to your account to continue"}
            </p>
          </div>
          <form
            className="space-y-4"
            onSubmit={(event) => {
              event.preventDefault();
              const fields = new FormData(event.currentTarget);
              onSubmit(
                String(fields.get("email")),
                String(fields.get("password")),
              );
            }}
          >
            <label className="block space-y-1.5 text-[13px] font-medium">
              <span>Email</span>
              <input
                name="email"
                required
                type="email"
                autoComplete="email"
                placeholder="you@example.com"
                className={field}
              />
            </label>
            <label className="block space-y-1.5 text-[13px] font-medium">
              <span>Password</span>
              <input
                key={String(register)}
                name="password"
                required
                minLength={register ? 10 : undefined}
                type="password"
                autoComplete={register ? "new-password" : "current-password"}
                className={field}
              />
            </label>
            {error && (
              <p role="alert" className="text-sm text-destructive">
                {error}
              </p>
            )}
            <button
              disabled={busy}
              className="w-full rounded-md bg-primary px-4 py-2.5 text-sm font-medium text-primary-foreground disabled:opacity-50"
            >
              {busy ? "Please wait…" : register ? "Sign up" : "Sign in"}
            </button>
            <p className="text-center text-[13px] text-muted-foreground">
              {register ? "Already have an account?" : "No account?"}{" "}
              <button
                type="button"
                disabled={busy}
                onClick={onToggle}
                className="text-foreground underline-offset-4 hover:underline"
              >
                {register ? "Sign in" : "Sign up"}
              </button>
            </p>
          </form>
        </div>
      </section>
      <div
        aria-hidden
        className="hidden flex-1 flex-col overflow-hidden pl-12 xl:flex"
      >
        <p className="flex items-center gap-1.5 pt-8 text-[13px] text-muted-foreground">
          Powered by <Sparkles size={14} />{" "}
          <span className="font-medium">Gemini</span>
        </p>
        <div className="mt-4 flex flex-1 flex-col overflow-hidden rounded-tl-2xl bg-background">
          <div className="flex h-14 shrink-0 items-center gap-2 border-b border-border/40 px-5 text-[13px] text-muted-foreground">
            <Sparkles size={13} />
            KangGraph
          </div>
          <div className="grid flex-1 place-items-center">
            <ChatGreeting />
          </div>
          <div className="m-5 rounded-2xl border border-border/50 bg-card/40 px-4 py-3 text-[13px] text-muted-foreground">
            Ask anything...
          </div>
        </div>
      </div>
    </main>
  );
}
