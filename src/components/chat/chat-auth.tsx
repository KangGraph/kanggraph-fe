// Adapted from Vercel chatbot (Apache-2.0), app/(auth)/layout.tsx.
import {
  ArrowRight,
  CircleAlert,
  Eye,
  EyeOff,
  LoaderCircle,
  Moon,
  Sun,
  Waypoints,
} from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { useTheme } from "@/lib/use-theme";
import "./chat-auth.css";

const graphNodes = [
  [124, 186, 5],
  [94, 304, 3],
  [204, 128, 4],
  [239, 211, 7],
  [203, 353, 5],
  [273, 303, 4],
  [282, 400, 4],
  [332, 102, 4],
  [340, 161, 3],
  [533, 177, 6],
  [617, 107, 4],
  [689, 168, 5],
  [552, 288, 7],
  [639, 232, 3],
  [685, 318, 5],
  [519, 375, 4],
  [605, 401, 4],
];

function IdeaAtlas() {
  return (
    <aside className="kg-login-atlas" aria-labelledby="atlas-title">
      <div className="kg-login-atlas-copy">
        <span className="kg-login-atlas-caption">
          <span /> The idea atlas
        </span>
        <h2 id="atlas-title">
          Good ideas
          <br />
          connect.
        </h2>
        <p>Start with a question and see where it takes you.</p>
      </div>
      <svg
        className="kg-login-graph"
        viewBox="0 0 780 460"
        fill="none"
        aria-hidden="true"
      >
        <defs>
          <linearGradient
            id="atlas-lines"
            x1="94"
            y1="320"
            x2="680"
            y2="126"
            gradientUnits="userSpaceOnUse"
          >
            <stop stopColor="currentColor" stopOpacity=".25" />
            <stop offset=".43" stopColor="currentColor" stopOpacity=".72" />
            <stop offset="1" stopColor="currentColor" stopOpacity=".36" />
          </linearGradient>
          <radialGradient id="atlas-core">
            <stop stopColor="currentColor" stopOpacity=".14" />
            <stop offset="1" stopColor="currentColor" stopOpacity="0" />
          </radialGradient>
        </defs>
        <g stroke="currentColor" strokeOpacity=".14">
          <circle cx="395" cy="244" r="89" />
          <circle cx="395" cy="244" r="145" />
          <circle cx="395" cy="244" r="198" strokeDasharray="3 8" />
          <path d="M64 244H724M395 34V450" strokeDasharray="2 7" />
        </g>
        <g
          className="kg-login-graph-links"
          stroke="url(#atlas-lines)"
          strokeWidth="1.35"
          strokeLinecap="round"
        >
          <path
            pathLength="1"
            d="M395 244 239 211 124 186M239 211 204 128M239 211 94 304 203 353M395 244 273 303 203 353 282 400M395 244 340 161 332 102M340 161 239 211"
          />
          <path
            pathLength="1"
            d="M395 244 533 177 617 107 689 168M533 177 639 232 689 168M395 244 552 288 639 232M552 288 685 318 605 401M552 288 519 375 605 401"
          />
        </g>
        <g className="kg-login-graph-nodes">
          {graphNodes.map(([x, y, radius]) => (
            <circle
              key={x}
              cx={x}
              cy={y}
              r={radius}
              fill="currentColor"
              fillOpacity={radius > 4 ? 0.82 : 0.5}
            />
          ))}
          <circle cx="395" cy="244" r="107" fill="url(#atlas-core)" />
          <circle
            cx="395"
            cy="244"
            r="34"
            stroke="currentColor"
            strokeOpacity=".4"
          />
          <circle cx="395" cy="244" r="24" fill="var(--foreground)" />
          <g
            stroke="var(--background)"
            strokeWidth="1.8"
            fill="var(--foreground)"
          >
            <path d="m387 248 8-11 9 13" />
            <circle cx="387" cy="248" r="3" />
            <circle cx="395" cy="237" r="3" />
            <circle cx="404" cy="250" r="3" />
          </g>
          <g
            className="kg-login-graph-labels"
            fill="var(--muted-foreground)"
            fontSize="12"
            letterSpacing="2"
          >
            <text x="109" y="162">
              EXPLORE
            </text>
            <text x="361" y="310">
              CONNECT
            </text>
            <text x="623" y="293">
              CREATE
            </text>
          </g>
        </g>
      </svg>
      <div aria-hidden="true" className="kg-login-atlas-footer">
        <span>KangGraph</span>
        <span>AI workspace</span>
      </div>
    </aside>
  );
}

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
  const [showPassword, setShowPassword] = useState(false);
  const { dark, setTheme } = useTheme();

  return (
    <main className="kg-login-page">
      <section className="kg-login-auth" aria-labelledby="auth-title">
        <header className="flex items-center justify-between gap-4">
          <div className="kg-login-brand">
            <span>
              <Waypoints size={19} aria-hidden="true" />
            </span>
            KangGraph
          </div>
          <Button
            variant="ghost"
            size="icon-lg"
            className="size-11"
            aria-label="Dark mode"
            aria-pressed={dark}
            title={dark ? "Switch to light mode" : "Switch to dark mode"}
            onClick={() => setTheme(dark ? "light" : "dark")}
          >
            {dark ? <Sun aria-hidden="true" /> : <Moon aria-hidden="true" />}
          </Button>
        </header>
        <div className="kg-login-form-panel">
          <header className="kg-login-form-heading" key={String(register)}>
            <h1 id="auth-title">
              {register ? "Create your account" : "Welcome back"}
            </h1>
            <p>
              {register
                ? "Make a space for your ideas."
                : "Sign in to pick up where you left off."}
            </p>
          </header>
          <form
            className="kg-login-form"
            aria-busy={busy}
            onSubmit={(event) => {
              event.preventDefault();
              if (busy) return;
              const fields = new FormData(event.currentTarget);
              onSubmit(
                String(fields.get("email")),
                String(fields.get("password")),
              );
            }}
          >
            <div className="kg-login-group">
              <label htmlFor="auth-email">Email</label>
              <input
                id="auth-email"
                name="email"
                required
                type="email"
                autoComplete="email"
                placeholder="you@example.com"
                className="kg-login-field"
              />
            </div>
            <div className="kg-login-group">
              <label htmlFor="auth-password">Password</label>
              <div className="kg-login-password">
                <input
                  id="auth-password"
                  key={String(register)}
                  name="password"
                  required
                  minLength={register ? 10 : undefined}
                  type={showPassword ? "text" : "password"}
                  autoComplete={register ? "new-password" : "current-password"}
                  placeholder={
                    register ? "At least 10 characters" : "Enter your password"
                  }
                  className="kg-login-field"
                />
                <button
                  type="button"
                  className="kg-login-reveal"
                  aria-controls="auth-password"
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  onClick={() => setShowPassword((visible) => !visible)}
                >
                  {showPassword ? (
                    <EyeOff size={18} aria-hidden="true" />
                  ) : (
                    <Eye size={18} aria-hidden="true" />
                  )}
                </button>
              </div>
            </div>
            {error && (
              <p role="alert" className="kg-login-error">
                <CircleAlert size={17} aria-hidden="true" />
                {error}
              </p>
            )}
            <Button
              disabled={busy}
              className="kg-login-submit mt-1 h-[51px] w-full justify-between px-4"
              type="submit"
            >
              {busy ? "Please wait…" : register ? "Create account" : "Sign in"}
              {busy ? (
                <LoaderCircle
                  data-icon="inline-end"
                  aria-hidden="true"
                  className="kg-login-spinner"
                />
              ) : (
                <ArrowRight data-icon="inline-end" aria-hidden="true" />
              )}
            </Button>
          </form>
          <p className="kg-login-switch">
            {register ? "Already have an account?" : "New to KangGraph?"}{" "}
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                setShowPassword(false);
                onToggle();
              }}
            >
              {register ? "Sign in" : "Sign up"}
            </button>
          </p>
        </div>
      </section>
      <IdeaAtlas />
    </main>
  );
}
