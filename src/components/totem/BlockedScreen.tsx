import { useState, useEffect } from "react";
import { useAuth } from "@/context/AuthContext";
import { Lock, Eye, EyeOff, Loader2, LogOut } from "lucide-react";
import { toast } from "sonner";
import logo from "@/assets/central-parking-logo.png";
import { VirtualKeyboard } from "@/components/totem/VirtualKeyboard";

export const BlockedScreen = () => {
  const { user, savedEmail, reauthenticate, logout } = useAuth();
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);

  useEffect(() => {
    (window as any).electronAPI?.keyboard?.hide();
  }, []);

  const performUnlock = async () => {
    if (!password) {
      toast.error("Por favor, ingresa tu contraseña.");
      return;
    }

    setIsLoading(true);
    try {
      const result = await reauthenticate(password);
      if (result.success) {
        toast.success("Sesión desbloqueada correctamente.");
      } else {
        toast.error(result.message || "Contraseña incorrecta. Inténtalo de nuevo.");
      }
    } catch (err) {
      toast.error("Ocurrió un error inesperado al desbloquear la sesión.");
    } finally {
      setIsLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await performUnlock();
  };

  return (
    <div className="fixed inset-0 z-[9999] bg-black/90 backdrop-blur-xl flex flex-col items-center justify-center gap-3 p-3 overflow-hidden">
      {/* Caja de diálogo central compacta */}
      <div className="totem-frame rounded-[2rem] p-1.5 w-full max-w-[540px] border border-white/10 shadow-[0_0_80px_rgba(0,0,0,0.8)]">
        <div className="totem-screen rounded-[1.65rem] overflow-hidden border border-white/5 px-6 py-5 flex flex-col relative text-white gap-4">
          {/* Cabecera horizontal compacta */}
          <div className="flex items-center gap-4">
            <div className="h-12 w-12 rounded-full bg-destructive/10 border border-destructive/30 flex items-center justify-center text-destructive animate-pulse shrink-0">
              <Lock className="h-5 w-5" />
            </div>
            <div className="flex-1 min-w-0 text-left">
              <h2 className="text-lg font-black tracking-tight text-white leading-tight">
                Sesión Bloqueada
              </h2>
              <p className="text-white/45 text-xs truncate">
                {user?.name || "Usuario Activo"} ({savedEmail}) — Sesión expirada (401)
              </p>
            </div>
            <div className="h-11 w-11 rounded-full border border-primary/60 bg-zinc-900 overflow-hidden flex items-center justify-center p-1.5 shrink-0">
              <img src={logo} alt="Central Parking" className="h-full w-full object-contain" />
            </div>
          </div>

          {/* Formulario de Contraseña */}
          <form onSubmit={handleSubmit} className="w-full space-y-3">
            <div className="relative group">
              <span className="absolute inset-y-0 left-0 pl-3.5 flex items-center text-primary transition-colors">
                <Lock className="h-4 w-4" />
              </span>
              <input
                type={showPassword ? "text" : "password"}
                name="password"
                id="block-password"
                autoComplete="current-password"
                required
                placeholder="Contraseña"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                disabled={isLoading}
                autoFocus
                className="w-full bg-zinc-900/80 border border-primary/70 ring-2 ring-primary/20 rounded-xl pl-10 pr-10 py-2.5 text-sm text-white placeholder-white/20 focus:outline-none transition-all"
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

            <div className="flex gap-2">
              <button
                type="submit"
                disabled={isLoading}
                className="flex-1 bg-primary hover:bg-primary/90 text-primary-foreground font-black text-sm uppercase tracking-wider py-2.5 rounded-xl transition-all duration-200 active:scale-[0.98] disabled:opacity-50 disabled:pointer-events-none shadow-[0_8px_24px_-8px_rgba(234,179,8,0.3)] flex items-center justify-center gap-2"
              >
                {isLoading ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Desbloqueando...
                  </>
                ) : (
                  "Desbloquear Sesión"
                )}
              </button>

              <button
                type="button"
                onClick={logout}
                disabled={isLoading}
                className="px-4 flex items-center justify-center gap-1.5 text-xs font-bold text-white/50 hover:text-destructive border border-white/10 hover:border-destructive/40 rounded-xl transition-colors py-2.5"
              >
                <LogOut className="h-3.5 w-3.5" />
                Cerrar Sesión
              </button>
            </div>
          </form>

          {/* Stripes en la base del Tótem */}
          <div className="brand-stripes h-1.5 w-full absolute bottom-0 left-0" />
        </div>
      </div>

      {/* Teclado virtual táctil integrado */}
      <VirtualKeyboard
        onKeyPress={(char) => setPassword((prev) => prev + char)}
        onBackspace={() => setPassword((prev) => prev.slice(0, -1))}
        onClear={() => setPassword("")}
        onEnter={performUnlock}
        enterLabel="Desbloquear"
        disabled={isLoading}
      />
    </div>
  );
};
