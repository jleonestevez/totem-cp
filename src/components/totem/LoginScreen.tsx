import { useState, useEffect } from "react";
import { useAuth } from "@/context/AuthContext";
import { Mail, Lock, Eye, EyeOff, Loader2, Key } from "lucide-react";
import { toast } from "sonner";

export const LoginScreen = () => {
  const { login, savedEmail } = useAuth();
  const [email, setEmail] = useState(savedEmail || "");

  useEffect(() => {
    if (savedEmail && !email) {
      setEmail(savedEmail);
    }
  }, [savedEmail]);
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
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

  const handleUseDemoCredentials = () => {
    setEmail("javicentego@gmail.com");
    setPassword("123456");
    toast.info("Credenciales de prueba cargadas.");
  };

  return (
    <div className="min-h-screen w-full bg-zinc-950 flex items-center justify-center p-4">
      {/* Chasis exterior del tótem */}
      <div className="totem-frame rounded-[2.5rem] p-2 w-full max-w-[450px] shadow-[0_30px_85px_-20px_rgba(0,0,0,0.8)] border border-white/5">
        {/* Pantalla del tótem */}
        <div className="totem-screen rounded-[2rem] overflow-hidden border border-white/5 flex flex-col relative p-8 md:p-10 text-white min-h-[520px] justify-between">
          
          {/* Header */}
          <div className="text-center mt-4">
            <div className="flex items-center justify-center gap-2 mb-2">
              <span className="h-2.5 w-2.5 rounded-full bg-primary animate-pulse" />
              <span className="text-[10px] tracking-[0.3em] text-primary font-black uppercase">
                TÓTEM AUTOSERVICIO
              </span>
            </div>
            <h1 className="text-2xl md:text-3xl font-black tracking-tight mt-1 bg-gradient-to-b from-white to-zinc-400 bg-clip-text text-transparent">
              Iniciar Sesión
            </h1>
            <p className="text-white/40 text-xs mt-1">
              Ingresa tus credenciales para acceder al sistema
            </p>
          </div>

          {/* Formulario */}
          <form onSubmit={handleSubmit} className="space-y-4 my-6 flex-1 flex flex-col justify-center">
            {/* Input Email */}
            <div className="space-y-1.5">
              <label htmlFor="email" className="text-xs font-bold text-white/70 uppercase tracking-wider block">
                Correo Electrónico
              </label>
              <div className="relative group">
                <span className="absolute inset-y-0 left-0 pl-3.5 flex items-center text-white/40 group-focus-within:text-primary transition-colors">
                  <Mail className="h-4.5 w-4.5" />
                </span>
                <input
                  type="email"
                  name="email"
                  id="email"
                  autoComplete="username"
                  required
                  enterKeyHint="next"
                  placeholder="ejemplo@correo.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  disabled={isLoading}
                  className="w-full bg-white/5 hover:bg-white/10 focus:bg-zinc-900/80 border border-white/10 focus:border-primary/50 rounded-xl pl-11 pr-4 py-3.5 text-sm text-white placeholder-white/20 focus:outline-none focus:ring-2 focus:ring-primary/20 transition-all"
                />
              </div>
            </div>

            {/* Input Password */}
            <div className="space-y-1.5">
              <div className="flex justify-between items-center">
                <label htmlFor="current-password" className="text-xs font-bold text-white/70 uppercase tracking-wider block">
                  Contraseña
                </label>
              </div>
              <div className="relative group">
                <span className="absolute inset-y-0 left-0 pl-3.5 flex items-center text-white/40 group-focus-within:text-primary transition-colors">
                  <Lock className="h-4.5 w-4.5" />
                </span>
                <input
                  type={showPassword ? "text" : "password"}
                  name="password"
                  id="current-password"
                  autoComplete="current-password"
                  required
                  enterKeyHint="done"
                  placeholder="••••••"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  disabled={isLoading}
                  className="w-full bg-white/5 hover:bg-white/10 focus:bg-zinc-900/80 border border-white/10 focus:border-primary/50 rounded-xl pl-11 pr-11 py-3.5 text-sm text-white placeholder-white/20 focus:outline-none focus:ring-2 focus:ring-primary/20 transition-all"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  disabled={isLoading}
                  tabIndex={-1}
                  className="absolute inset-y-0 right-0 pr-3 flex items-center text-white/40 hover:text-white transition-colors"
                >
                  {showPassword ? (
                    <EyeOff className="h-4.5 w-4.5" />
                  ) : (
                    <Eye className="h-4.5 w-4.5" />
                  )}
                </button>
              </div>
            </div>

            {/* Botón de Enviar */}
            <button
              type="submit"
              disabled={isLoading}
              className="w-full bg-primary hover:bg-primary/90 text-primary-foreground font-black text-sm uppercase tracking-wider py-4 rounded-xl transition-all duration-200 active:scale-[0.98] disabled:opacity-50 disabled:pointer-events-none shadow-[0_8px_24px_-8px_rgba(234,179,8,0.3)] hover:shadow-[0_8px_24px_-4px_rgba(234,179,8,0.5)] flex items-center justify-center gap-2 mt-2"
            >
              {isLoading ? (
                <>
                  <Loader2 className="h-4.5 w-4.5 animate-spin" />
                  Iniciando sesión...
                </>
              ) : (
                "Ingresar al Sistema"
              )}
            </button>

            {/* Shortcut de credenciales de prueba */}
            <button
              type="button"
              onClick={handleUseDemoCredentials}
              disabled={isLoading}
              className="w-full flex items-center justify-center gap-1.5 text-xs text-white/40 hover:text-primary transition-colors py-2 border border-dashed border-white/10 hover:border-primary/40 rounded-xl mt-1"
            >
              <Key className="h-3.5 w-3.5" />
              Usar credenciales de demostración
            </button>
          </form>

          {/* Footer - Stripes */}
          <div className="brand-stripes h-2 w-full absolute bottom-0 left-0" />
        </div>
      </div>
    </div>
  );
};
