"use client";

import { useState } from "react";
import { useAuth } from "@/lib/auth-context";
import { ApiError } from "@/lib/api";
import { Alert, Button, Field, Input, Plate } from "@/components/ui";

export default function LoginPage() {
  const { login } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [cargando, setCargando] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setCargando(true);
    try {
      await login(email, password);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "No se pudo conectar con el servidor. Revisa tu conexión.");
    } finally {
      setCargando(false);
    }
  }

  return (
    <div className="grid min-h-screen lg:grid-cols-[1.1fr_1fr]">
      <aside className="blueprint relative hidden flex-col justify-between overflow-hidden bg-[#0d3b3d] p-12 text-white lg:flex">
        <div className="pointer-events-none absolute -top-40 -right-40 size-[32rem] rounded-full bg-teal-300/10 blur-3xl" aria-hidden />
        <span className="font-display text-2xl font-semibold tracking-tight">MecánicaOS</span>

        <div>
          <div className="stamp">
            <Plate placa="ABC-1234" size="lg" />
          </div>
          <h1 className="mt-10 max-w-[14ch] font-display text-6xl leading-[0.95] font-semibold tracking-tight">
            La placa abre todo el historial.
          </h1>
          <p className="mt-5 max-w-[44ch] text-lg text-white/75">
            Cada visita, cada repuesto y cada pago de un vehículo, a una foto de distancia.
          </p>
        </div>

        <ul className="grid max-w-md grid-cols-3 gap-3 text-[0.87rem] text-white/70">
          {["Seguimiento en vivo por WhatsApp", "Aprobación del presupuesto con un toque", "Recordatorios que traen clientes"].map((t, i) => (
            <li key={t} className="rise rounded-xl border border-white/10 bg-white/5 p-3" style={{ animationDelay: `${300 + i * 120}ms` }}>
              {t}
            </li>
          ))}
        </ul>
      </aside>

      <main className="flex items-center justify-center px-6 py-12">
        <form onSubmit={onSubmit} className="w-full max-w-sm">
          <span className="font-display text-2xl font-semibold tracking-tight lg:hidden">MecánicaOS</span>
          <h2 className="mt-6 font-display text-4xl font-semibold tracking-tight lg:mt-0">Entrar al taller</h2>
          <p className="mt-2 text-ink-2">Usa el correo y la contraseña que te dio el administrador.</p>

          <div className="mt-8 space-y-4">
            <Field label="Correo">
              <Input type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="nombre@taller.com" className="h-11" />
            </Field>
            <Field label="Contraseña">
              <Input type="password" required autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} className="h-11" />
            </Field>
          </div>

          {error && (
            <div className="mt-4">
              <Alert>{error}</Alert>
            </div>
          )}

          <Button type="submit" size="lg" disabled={cargando} className="mt-6 w-full">
            {cargando ? "Entrando…" : "Entrar"}
          </Button>
          <p className="mt-6 text-center text-[0.87rem] text-ink-3">
            ¿Olvidaste tu contraseña? Pide al administrador del taller que te asigne una nueva.
          </p>
          <p className="mt-2 text-center text-[0.87rem] text-ink-3">
            <a href="/legal/terminos" className="hover:text-ink hover:underline">Términos</a>
            {" · "}
            <a href="/legal/privacidad" className="hover:text-ink hover:underline">Privacidad</a>
          </p>
        </form>
      </main>
    </div>
  );
}
