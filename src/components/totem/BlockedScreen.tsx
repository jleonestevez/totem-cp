import { useState } from "react";
import { useAuth } from "@/context/AuthContext";
import { Lock, Eye, EyeOff, Loader2, LogOut } from "lucide-react";
import { toast } from "sonner";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import logo from "@/assets/central-parking-logo.png";

export const BlockedScreen = () => {
  const { user, savedEmail, reauthenticate, logout } = useAuth();
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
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

  return (
    <div className="fixed inset-0 z-[9999] bg-black/85 backdrop-blur-xl flex items-center justify-center p-4">
      {/* Caja de diálogo central */}
      <div className="totem-frame rounded-[2.5rem] p-2 w-full max-w-[400px] border border-white/10 shadow-[0_0_80px_rgba(0,0,0,0.8)]">
        <div className="totem-screen rounded-[2rem] overflow-hidden border border-white/5 p-8 flex flex-col relative text-white items-center text-center">
          
          {/* Alerta Roja de Bloqueo */}
          <div className="h-14 w-14 rounded-full bg-destructive/10 border border-destructive/30 flex items-center justify-center text-destructive animate-pulse mb-4">
            <Lock className="h-6 w-6" />
          </div>

          <h2 className="text-xl font-black tracking-tight text-white leading-tight">
            Sesión Bloqueada
          </h2>
          <p className="text-white/40 text-xs mt-1 px-2">
            La sesión ha expirado (401). Introduce tu contraseña para reanudar operaciones.
          </p>

          {/* Información del Usuario */}
          <div className="my-6 flex flex-col items-center gap-2 bg-white/5 border border-white/5 rounded-2xl p-4 w-full">
            <div className="h-16 w-16 rounded-full border-2 border-primary shadow-lg bg-zinc-900 overflow-hidden flex items-center justify-center p-2">
              <img src={logo} alt="Central Parking" className="h-full w-full object-contain" />
            </div>
            <div>
              <div className="font-bold text-sm text-white">{user?.name || "Usuario Activo"}</div>
              <div className="text-xs text-white/40 mt-0.5">{savedEmail}</div>
            </div>
          </div>

          {/* Formulario de Contraseña */}
          <form onSubmit={handleSubmit} className="w-full space-y-4">
            <div className="space-y-1.5 text-left">
              <label htmlFor="block-password" className="text-xs font-bold text-white/70 uppercase tracking-wider block">
                Contraseña
              </label>
              <div className="relative group">
                <span className="absolute inset-y-0 left-0 pl-3.5 flex items-center text-white/40 group-focus-within:text-primary transition-colors">
                  <Lock className="h-4 w-4" />
                </span>
                <input
                  type={showPassword ? "text" : "password"}
                  name="password"
                  id="block-password"
                  autocomplete="current-password"
                  required
                  placeholder="Contraseña"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  disabled={isLoading}
                  autoFocus
                  className="w-full bg-white/5 hover:bg-white/10 focus:bg-zinc-900/80 border border-white/10 focus:border-primary/50 rounded-xl pl-10 pr-10 py-3.5 text-sm text-white placeholder-white/20 focus:outline-none focus:ring-2 focus:ring-primary/20 transition-all"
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

            <button
              type="submit"
              disabled={isLoading}
              className="w-full bg-primary hover:bg-primary/90 text-primary-foreground font-black text-sm uppercase tracking-wider py-3.5 rounded-xl transition-all duration-200 active:scale-[0.98] disabled:opacity-50 disabled:pointer-events-none shadow-[0_8px_24px_-8px_rgba(234,179,8,0.3)] flex items-center justify-center gap-2"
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
          </form>

          {/* Opción de Cerrar Sesión */}
          <button
            type="button"
            onClick={logout}
            disabled={isLoading}
            className="mt-6 flex items-center justify-center gap-1.5 text-xs font-bold text-white/40 hover:text-destructive transition-colors py-2"
          >
            <LogOut className="h-3.5 w-3.5" />
            Cerrar Sesión por Completo
          </button>

          {/* Stripes en la base del Tótem */}
          <div className="brand-stripes h-2 w-full absolute bottom-0 left-0" />
        </div>
      </div>
    </div>
  );
};
