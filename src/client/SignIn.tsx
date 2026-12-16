import { tr, Language } from "./language.tsx";
import { useState } from "react";
import { Eye, EyeOff, ArrowRight } from "lucide-react";
import { api } from "./ui.tsx";

export function SignIn({
  done,
  guest,
}: {
  done: () => Promise<void>;
  guest?: () => void;
}) {
  const [show, reveal] = useState(false),
    [busy, pending] = useState(false),
    [error, fail] = useState(""),
    [register, change] = useState(false);
  return (
    <form
      className="signin"
      onSubmit={async (e) => {
        e.preventDefault();
        if (busy) return;
        const data = new FormData(e.currentTarget);
        pending(true);
        fail("");
        reveal(false);
        try {
          await api(register ? "register" : "login", {
            email: data.get("email"),
            password: data.get("password"),
            remember: data.has("remember"),
          });
          await done();
        } catch (e) {
          fail(e instanceof Error ? e.message : tr("Please try again."));
        } finally {
          pending(false);
        }
      }}
    >
      {guest && (
        <div className="brand">
          <Language />
          <img src="/routemitra.svg" width="40" height="40" alt="" />
          <strong>{tr("RouteMitra")}</strong>
        </div>
      )}
      <h2>{register ? tr("Create your account") : tr("Sign in")}</h2>
      <p>{tr("Save your commute, track spending and share trip updates.")}</p>
      <label>
        {tr("Email")}
        <input
          required
          type="email"
          name="email"
          autoComplete="username"
          maxLength={200}
        />
      </label>
      <label htmlFor="account-password">{tr("Password")}</label>
      <div className="secret">
        <input
          id="account-password"
          required
          type={show ? "text" : "password"}
          name="password"
          minLength={10}
          maxLength={128}
          autoComplete={register ? "new-password" : "current-password"}
        />
        <button
          type="button"
          aria-label={show ? tr("Hide password") : tr("Show password")}
          onClick={() => reveal(!show)}
        >
          {show ? <EyeOff size={20} /> : <Eye size={20} />}
        </button>
      </div>
      {register && <small>{tr("Use at least 10 characters.")}</small>}
      <label className="remember">
        <input type="checkbox" name="remember" />
        {tr("Remember me for 30 days")}
      </label>
      {error && (
        <p role="alert" className="error">
          {tr(error)}
        </p>
      )}
      <button className="primary full" type="submit" disabled={busy}>
        {busy ? tr("Please wait…") : register ? tr("Register") : tr("Sign in")}
        <ArrowRight size={18} />
      </button>
      <button
        type="button"
        disabled={busy}
        className="switch"
        onClick={() => {
          change(!register);
          fail("");
          reveal(false);
        }}
      >
        {register ? tr("Back to sign in") : tr("Create account")}
      </button>
      {guest && (
        <button type="button" className="guest" disabled={busy} onClick={guest}>
          {tr("Continue as guest")}
        </button>
      )}
    </form>
  );
}
