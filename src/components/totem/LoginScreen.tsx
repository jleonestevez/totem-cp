import { useState, useEffect, useRef } from "react";
import { useAuth } from "@/context/AuthContext";
import { Mail, Lock, Eye, EyeOff, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { VirtualKeyboard } from "@/components/totem/VirtualKeyboard";

export const LoginScreen = () => {
  const { login, savedEmail } = useAuth();
  const [email, setEmail] = useState(savedEmail || "");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [activeField, setActiveField] = useState<"email" | "password">(
    savedEmail ? "password" : "email"
  );

  const emailInputRef = useRef<HTMLInputElement>(null);
  const passwordInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (savedEmail && !email) {
      setEmail(savedEmail);
      setActiveField("password");
    }
  }, [savedEmail]);

  useEffect(() => {
    (window as any).electronAPI?.keyboard?.hide();
    const focusTarget = () => {
      if (email || savedEmail) {
        passwordInputRef.current?.focus();
        setActiveField("password");
      } else {
        emailInputRef.current?.focus();
        setActiveField("email");
      }
    };

    focusTarget();
    const t1 = setTimeout(focusTarget, 150);

    return () => {
      clearTimeout(t1);
    };
  }, [savedEmail]);

  const performLogin = async () => {
    if (!email || !password) {
      toast.error("Por favor, completa todos los campos.");
      return;
    }

    setIsLoading(true);
    try {
      const result = await login(email, password);
      if (result.success) {
        toast.success(result.message);
      } else {
        toast.error(result.message);
      }
    } catch (err) {
      toast.error("Ocurrió un error inesperado al iniciar sesión.");
    } finally {
      setIsLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await performLogin();
  };

  const handleVirtualKey = (char: string) => {
    if (activeField === "email") {
      setEmail((prev) => prev + char);
    } else {
      setPassword((prev) => prev + char);
    }
  };

  const handleVirtualBackspace = () => {
    if (activeField === "email") {
      setEmail((prev) => prev.slice(0, -1));
    } else {
      setPassword((prev) => prev.slice(0, -1));
    }
  };

  const handleVirtualClear = () => {
    if (activeField === "email") {
      setEmail("");
    } else {
      setPassword("");
    }
  };

  const handleVirtualEnter = () => {
    if (activeField === "email") {
      setActiveField("password");
      passwordInputRef.current?.focus();
    } else {
      performLogin();
    }
  };

  return (
    <div className="h-screen w-full bg-zinc-950 flex flex-col items-center justify-center gap-3 p-3 overflow-hidden">
      {/* Chasis exterior del tótem */}
      <div className="totem-frame rounded-[2rem] p-1.5 w-full max-w-[680px] shadow-[0_30px_85px_-20px_rgba(0,0,0,0.8)] border border-white/5">
        {/* Pantalla del tótem */}
        <div className="totem-screen rounded-[1.65rem] overflow-hidden border border-white/5 flex flex-col relative px-6 py-5 text-white justify-between">
          {/* Header compacto */}
          <div className="text-center mb-3">
            <div className="flex items-center justify-center gap-2 mb-1">
              <span className="h-2 w-2 rounded-full bg-primary animate-pulse" />
              <span className="text-[10px] tracking-[0.3em] text-primary font-black uppercase">
                TÓTEM AUTOSERVICIO
              </span>
            </div>
            <h1 className="text-xl md:text-2xl font-black tracking-tight bg-gradient-to-b from-white to-zinc-400 bg-clip-text text-transparent">
              Iniciar Sesión
            </h1>
          </div>

          {/* Formulario */}
          <form onSubmit={handleSubmit} className="space-y-3 flex flex-col justify-center">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {/* Input Email */}
              <div className="space-y-1">
                <label htmlFor="email" className="text-[11px] font-bold text-white/70 uppercase tracking-wider block">
                  Correo Electrónico
                </label>
                <div className="relative group">
                  <span
                    className={`absolute inset-y-0 left-0 pl-3.5 flex items-center transition-colors ${
                      activeField === "email" ? "text-primary" : "text-white/40"
                    }`}
                  >
                    <Mail className="h-4 w-4" />
                  </span>
                  <input
                    ref={emailInputRef}
                    type="email"
                    name="email"
                    id="email"
                    autoComplete="username"
                    required
                    autoFocus={!savedEmail && !email}
                    onFocus={() => setActiveField("email")}
                    onClick={() => setActiveField("email")}
                    enterKeyHint="next"
                    placeholder="ejemplo@correo.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    disabled={isLoading}
                    className={`w-full bg-white/5 hover:bg-white/10 focus:bg-zinc-900/80 border rounded-xl pl-10 pr-3 py-2.5 text-sm text-white placeholder-white/20 focus:outline-none transition-all ${
                      activeField === "email"
                        ? "border-primary/70 ring-2 ring-primary/20 bg-zinc-900/80"
                        : "border-white/10"
                    }`}
                  />
                </div>
              </div>

              {/* Input Password */}
              <div className="space-y-1">
                <label htmlFor="current-password" className="text-[11px] font-bold text-white/70 uppercase tracking-wider block">
                  Contraseña
                </label>
                <div className="relative group">
                  <span
                    className={`absolute inset-y-0 left-0 pl-3.5 flex items-center transition-colors ${
                      activeField === "password" ? "text-primary" : "text-white/40"
                    }`}
                  >
                    <Lock className="h-4 w-4" />
                  </span>
                  <input
                    ref={passwordInputRef}
                    type={showPassword ? "text" : "password"}
                    name="password"
                    id="current-password"
                    autoComplete="current-password"
                    required
                    autoFocus={Boolean(savedEmail || email)}
                    onFocus={() => setActiveField("password")}
                    onClick={() => setActiveField("password")}
                    enterKeyHint="done"
                    placeholder="••••••"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    disabled={isLoading}
                    className={`w-full bg-white/5 hover:bg-white/10 focus:bg-zinc-900/80 border rounded-xl pl-10 pr-10 py-2.5 text-sm text-white placeholder-white/20 focus:outline-none transition-all ${
                      activeField === "password"
                        ? "border-primary/70 ring-2 ring-primary/20 bg-zinc-900/80"
                        : "border-white/10"
                    }`}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    disabled={isLoading}
                    tabIndex={-1}
                    className="absolute inset-y-0 right-0 pr-3 flex items-center text-white/40 hover:text-white transition-colors"
                  >
                    {showPassword ? (
                      <EyeOff className="h-4 w-4" />
                    ) : (
                      <Eye className="h-4 w-4" />
                    )}
                  </button>
                </div>
              </div>
            </div>

            {/* Botón de Enviar */}
            <div className="pt-1">
              <button
                type="submit"
                disabled={isLoading}
                className="w-full bg-primary hover:bg-primary/90 text-primary-foreground font-black text-sm uppercase tracking-wider py-3 rounded-xl transition-all duration-200 active:scale-[0.98] disabled:opacity-50 disabled:pointer-events-none shadow-[0_8px_24px_-8px_rgba(234,179,8,0.3)] hover:shadow-[0_8px_24px_-4px_rgba(234,179,8,0.5)] flex items-center justify-center gap-2"
              >
                {isLoading ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Iniciando sesión...
                  </>
                ) : (
                  "Ingresar al Sistema"
                )}
              </button>
            </div>
          </form>

          {/* Footer - Stripes */}
          <div className="brand-stripes h-1.5 w-full absolute bottom-0 left-0" />
        </div>
      </div>

      {/* Teclado virtual táctil integrado */}
      <VirtualKeyboard
        onKeyPress={handleVirtualKey}
        onBackspace={handleVirtualBackspace}
        onClear={handleVirtualClear}
        onEnter={handleVirtualEnter}
        enterLabel={activeField === "email" ? "Siguiente" : "Ingresar"}
        disabled={isLoading}
      />
    </div>
  );
};
