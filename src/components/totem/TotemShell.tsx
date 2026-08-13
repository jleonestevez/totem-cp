import { ReactNode, useState, useEffect, useRef } from "react";
import { toast } from "@/hooks/use-toast";
import { useAuth } from "@/context/AuthContext";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { LogOut, CreditCard, X, RefreshCw } from "lucide-react";
import logo from "@/assets/central-parking-logo.png";

type Props = { children: ReactNode; step: number };

const STEPS = ["INGRESAR PATENTE", "RESUMEN PAGAR", "RETIRO DE BOLETA"];

export const TotemShell = ({ children, step }: Props) => {
  const { user, logout, trigger401 } = useAuth();
  const [logoClicks, setLogoClicks] = useState(0);
  const [showLogin, setShowLogin] = useState(false);
  const [showMenu, setShowMenu] = useState(false);
  const [passcode, setPasscode] = useState("");
  const [isKiosk, setIsKiosk] = useState(false);
  const [loginError, setLoginError] = useState(false);
  const [sysMetrics, setSysMetrics] = useState<any>(null);
  const [time, setTime] = useState(new Date());
  const [showLogoutMenu, setShowLogoutMenu] = useState(false);
  
  // Test POS States
  const [showTestModal, setShowTestModal] = useState(false);
  const [testStatus, setTestStatus] = useState<string>("idle");
  const [testError, setTestError] = useState<string>("");
  const [testElapsed, setTestElapsed] = useState<number>(0);
  const [testResult, setTestResult] = useState<any>(null);

  const testTimerRef = useRef<any>(null);
  const unsubTestRef = useRef<(() => void) | null>(null);

  const startTestTransaction = async () => {
    const api = (window as any).electronAPI?.pos;
    if (!api?.startCharge) {
      toast({
        title: "Error de Conexión",
        description: "La API del terminal POS no está disponible en este entorno.",
        variant: "destructive",
      });
      return;
    }

    setTestStatus("connecting");
    setTestError("");
    setTestResult(null);
    setTestElapsed(0);
    setShowTestModal(true);

    try {
      await api.cancelTransaction();
    } catch {}

    unsubTestRef.current = api.onTransactionUpdate((data: any) => {
      const status = data.status ?? "error";
      setTestStatus(status);

      if (data.result) setTestResult(data.result);
      if (data.message) setTestError(data.message);

      if (["approved", "rejected", "timeout", "error", "cancelled"].includes(status)) {
        if (testTimerRef.current) {
          clearInterval(testTimerRef.current);
          testTimerRef.current = null;
        }
      }
    });

    testTimerRef.current = setInterval(() => {
      setTestElapsed((p) => p + 1);
    }, 1000);

    try {
      await api.startCharge(10, `TEST-CHARGE-${Date.now()}`);
      setTestStatus("initiated");
    } catch (err: any) {
      setTestStatus("error");
      setTestError(err?.message || "No se pudo iniciar el cobro de prueba.");
      if (testTimerRef.current) {
        clearInterval(testTimerRef.current);
        testTimerRef.current = null;
      }
    }
  };

  const cancelTestTransaction = async () => {
    const api = (window as any).electronAPI?.pos;
    if (unsubTestRef.current) {
      unsubTestRef.current();
      unsubTestRef.current = null;
    }
    if (testTimerRef.current) {
      clearInterval(testTimerRef.current);
      testTimerRef.current = null;
    }
    try {
      if (api?.cancelTransaction) {
        await api.cancelTransaction();
      }
    } catch {}
    setTestStatus("cancelled");
    setTimeout(() => {
      setShowTestModal(false);
      setTestStatus("idle");
    }, 1000);
  };

  const closeTestModal = () => {
    if (unsubTestRef.current) {
      unsubTestRef.current();
      unsubTestRef.current = null;
    }
    if (testTimerRef.current) {
      clearInterval(testTimerRef.current);
      testTimerRef.current = null;
    }
    setShowTestModal(false);
    setTestStatus("idle");
  };

  // Limpieza al desmontar
  useEffect(() => {
    return () => {
      if (unsubTestRef.current) unsubTestRef.current();
      if (testTimerRef.current) clearInterval(testTimerRef.current);
    };
  }, []);
  
  const clickTimerRef = useRef<any>(null);

  // Reloj en tiempo real
  useEffect(() => {
    const timer = setInterval(() => setTime(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  // Consultar estado inicial del modo kiosko
  useEffect(() => {
    if ((window as any).electronAPI?.window?.isKiosk) {
      (window as any).electronAPI.window.isKiosk().then((k: boolean) => {
        setIsKiosk(k);
      });
    }
  }, []);

  // Consultar métricas del sistema en tiempo real al abrir el panel
  useEffect(() => {
    if (showMenu && (window as any).electronAPI?.system?.getMetrics) {
      const fetchMetrics = () => {
        (window as any).electronAPI.system.getMetrics().then((metrics: any) => {
          setSysMetrics(metrics);
        });
      };
      
      fetchMetrics();
      const interval = setInterval(fetchMetrics, 3000);
      return () => clearInterval(interval);
    }
  }, [showMenu]);

  // Manejar 10 taps rápidos en la hora para entrar al panel de administración
  const handleLogoClick = () => {
    if (clickTimerRef.current) {
      clearTimeout(clickTimerRef.current);
    }

    const nextClicks = logoClicks + 1;
    if (nextClicks >= 10) {
      setLogoClicks(0);
      setPasscode("");
      setLoginError(false);
      setShowLogin(true);
    } else {
      setLogoClicks(nextClicks);
      // Reiniciar clicks después de 3 segundos de inactividad
      clickTimerRef.current = setTimeout(() => {
        setLogoClicks(0);
      }, 3000);
    }
  };

  // Manejar pulsaciones del teclado numérico
  const handleKeypadPress = (num: string) => {
    if (passcode.length >= 8 || loginError) return;
    
    const newPasscode = passcode + num;
    setPasscode(newPasscode);
    
    // Si se completan los 8 dígitos, validar clave de administración (1 al 8)
    if (newPasscode.length === 8) {
      if (newPasscode === "12345678") {
        setShowLogin(false);
        setShowMenu(true);
        setPasscode("");
        setLoginError(false);
        toast({ title: "Acceso Permitido", description: "Bienvenido al Panel de Control de Administración." });
      } else {
        setLoginError(true);
        setPasscode("");
        setTimeout(() => setLoginError(false), 1500); // Resetear rebote rojo
      }
    }
  };

  const getInitials = (name: string) => {
    return name
      .split(" ")
      .map((n) => n[0])
      .join("")
      .toUpperCase()
      .substring(0, 2);
  };

  return (
    <div className="h-screen w-screen bg-black flex flex-col overflow-hidden p-[5px] m-0 box-border">
      <div className="totem-frame flex-1 w-full h-full flex flex-col rounded-2xl overflow-hidden p-0 max-w-none shadow-none border border-white/10">
        <div className="flex items-center justify-between px-6 py-1 border-b border-white/5 select-none">
          <div className="h-2 w-2 rounded-full bg-primary/70 animate-pulse" />
          <span className="text-[10px] tracking-[0.3em] text-primary/70 font-semibold">
            TÓTEM AUTOSERVICIO
          </span>
          <div className="h-2 w-2 rounded-full bg-primary/30" />
        </div>

        <div className="totem-screen flex-1 w-full h-full rounded-none overflow-hidden border-none flex flex-col relative">
          <header className="flex items-center justify-between px-16 md:px-24 pt-4 gap-8 select-none">
            {/* Usuario autenticado: solo avatar interactivo en el extremo izquierdo */}
            <div className="relative">
              <button
                onClick={() => setShowLogoutMenu(!showLogoutMenu)}
                className="h-10 w-10 rounded-full border border-primary/45 hover:border-primary shadow-inner overflow-hidden transition-all active:scale-95 focus:outline-none flex items-center justify-center bg-white/5"
                title={user?.name || "Usuario"}
              >
                <img src={logo} alt="Central Parking" className="h-full w-full object-contain p-1.5" />
              </button>

              {showLogoutMenu && (
                <>
                  {/* Overlay invisible para cerrar el menú al hacer click fuera */}
                  <div 
                    className="fixed inset-0 z-40 cursor-default" 
                    onClick={() => setShowLogoutMenu(false)}
                  />
                  <div className="absolute left-0 mt-2 z-50 bg-zinc-900/95 border border-white/10 rounded-xl p-2 shadow-2xl flex flex-col min-w-[160px] backdrop-blur-md animate-in fade-in-50 slide-in-from-top-2 duration-150">
                    <div className="px-3 py-1.5 text-left border-b border-white/5 mb-1 select-none">
                      <div className="font-extrabold text-xs text-white truncate">{user?.name}</div>
                      <div className="text-[9px] text-white/40 truncate mt-0.5">Operador Autenticado</div>
                    </div>
                    <button
                      onClick={() => {
                        setShowLogoutMenu(false);
                        startTestTransaction();
                      }}
                      className="w-full text-left px-3 py-2 rounded-lg text-xs font-bold text-emerald-400 hover:bg-emerald-500/10 flex items-center gap-2 transition mb-1"
                    >
                      <CreditCard className="h-3.5 w-3.5" />
                      Probar Venta POS
                    </button>
                    <button
                      onClick={() => {
                        setShowLogoutMenu(false);
                        logout();
                      }}
                      className="w-full text-left px-3 py-2 rounded-lg text-xs font-bold text-red-400 hover:bg-red-500/10 flex items-center gap-2 transition"
                    >
                      <LogOut className="h-3.5 w-3.5" />
                      Cerrar Sesión
                    </button>
                  </div>
                </>
              )}
            </div>

            {/* Barra de progreso de pasos */}
            <div className="flex-1 max-w-4xl">
              <div className="flex items-center gap-4">
                {STEPS.map((label, i) => {
                  const active = i === step;
                  const done = i < step;
                  return (
                    <div key={label} className="flex-1 flex items-center gap-2">
                      <div
                        className={[
                          "h-1.5 flex-1 rounded-full transition-all",
                          done || active ? "bg-primary" : "bg-white/10",
                        ].join(" ")}
                      />
                      <span
                        className={[
                          "text-xs uppercase tracking-widest font-semibold whitespace-nowrap",
                          active ? "text-primary" : done ? "text-white/70" : "text-white/30",
                        ].join(" ")}
                      >
                        {label}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Fecha / Hora (Click target secreto para panel de admin) */}
            <div
              className="text-right cursor-pointer select-none active:scale-95 transition-all p-1"
              onClick={handleLogoClick}
            >
              <div className="text-[10px] uppercase tracking-widest text-white/50 font-bold">
                {time.toLocaleDateString("es-CL", { weekday: "long" }).toUpperCase()}
              </div>
              <div className="text-white font-mono text-xl font-bold mt-0.5">
                {time.toLocaleTimeString("es-CL", { hour: "2-digit", minute: "2-digit" })}
              </div>
            </div>
          </header>

          <main className="px-12 md:px-20 py-3 md:py-4 flex-1 text-white flex flex-col min-h-0 overflow-hidden">
            {children}
          </main>

          <div className="brand-stripes h-2 w-full" />
        </div>
      </div>

      {/* 🔐 MODAL DE LOGIN ADMINISTRADOR */}
      {showLogin && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-md flex items-center justify-center p-4">
          <div className="bg-zinc-900/90 border border-white/15 backdrop-blur-xl rounded-[2.5rem] p-8 w-full max-w-[400px] shadow-[0_0_50px_rgba(0,0,0,0.5)] flex flex-col gap-5 text-white">
            <div className="text-center">
              <span className="text-4xl">🔐</span>
              <h2 className="text-xl font-black mt-2 tracking-tight">Acceso Administrador</h2>
              <p className="text-white/50 text-xs mt-1">Ingresa el PIN de seguridad de 8 dígitos</p>
            </div>

            {/* Display de PIN */}
            <div className="flex justify-center gap-3.5 my-3">
              {Array.from({ length: 8 }).map((_, i) => {
                const active = i < passcode.length;
                return (
                  <div
                    key={i}
                    className={[
                      "h-4.5 w-4.5 rounded-full border-2 transition-all duration-150",
                      loginError
                        ? "border-red-500 bg-red-500/40 animate-bounce"
                        : active
                        ? "border-primary bg-primary shadow-[0_0_8px_var(--color-primary)]"
                        : "border-white/20 bg-white/5",
                    ].join(" ")}
                  />
                );
              })}
            </div>

            {loginError && (
              <p className="text-red-400 font-bold text-xs text-center -mt-1 animate-pulse">
                PIN Incorrecto. Intenta de nuevo.
              </p>
            )}

            {/* Teclado numérico */}
            <div className="grid grid-cols-3 gap-3 max-w-[280px] mx-auto mt-2">
              {["1", "2", "3", "4", "5", "6", "7", "8", "9"].map((num) => (
                <button
                  key={num}
                  onClick={() => handleKeypadPress(num)}
                  disabled={loginError}
                  className="w-16 h-16 rounded-full bg-white/10 hover:bg-white/20 active:bg-primary active:text-primary-foreground font-mono font-bold text-2xl transition-all duration-100 flex items-center justify-center border border-white/5 shadow-inner"
                >
                  {num}
                </button>
              ))}
              <button
                onClick={() => setPasscode("")}
                disabled={loginError}
                className="w-16 h-16 rounded-full bg-white/5 hover:bg-white/10 active:bg-red-500/20 text-red-400 font-bold text-[10px] transition flex items-center justify-center uppercase tracking-wider border border-white/5"
              >
                Limpiar
              </button>
              <button
                onClick={() => handleKeypadPress("0")}
                disabled={loginError}
                className="w-16 h-16 rounded-full bg-white/10 hover:bg-white/20 active:bg-primary active:text-primary-foreground font-mono font-bold text-2xl transition flex items-center justify-center border border-white/5 shadow-inner"
              >
                0
              </button>
              <button
                onClick={() => {
                  setShowLogin(false);
                  setPasscode("");
                }}
                className="w-16 h-16 rounded-full bg-white/5 hover:bg-white/10 text-white/50 font-bold text-[10px] transition flex items-center justify-center uppercase tracking-wider border border-white/5"
              >
                Salir
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 🛠️ PANEL ADMINISTRADOR GENERAL */}
      {showMenu && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-md flex items-center justify-center p-4">
          <div className="bg-zinc-955 border border-white/10 rounded-[2.5rem] p-6 md:p-8 w-full max-w-[560px] shadow-2xl flex flex-col gap-6 text-white max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-white/10 pb-4">
              <div className="flex items-center gap-2.5">
                <span className="text-3xl">🛠️</span>
                <div>
                  <h2 className="text-xl font-black tracking-tight leading-tight">Panel Administrativo</h2>
                  <p className="text-white/40 text-xs mt-0.5">Control local del Tótem de Autoservicio</p>
                </div>
              </div>
              <button
                onClick={() => setShowMenu(false)}
                className="h-8 w-8 rounded-full bg-white/5 hover:bg-white/10 flex items-center justify-center border border-white/5 text-white/60 transition text-sm"
              >
                ✕
              </button>
            </div>

            {/* 1. Control de Modo Kiosko */}
            <div className="bg-white/5 border border-white/5 rounded-2xl p-5 flex flex-col gap-4">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="font-bold text-base">Modo Kiosko (Nativo)</h3>
                  <p className="text-white/50 text-xs mt-0.5">Expande la app a pantalla completa y bloquea la interfaz</p>
                </div>
                <span
                  className={[
                    "px-2.5 py-1 rounded-full text-[10px] font-black uppercase tracking-wider shadow-sm",
                    isKiosk
                      ? "bg-emerald-500/20 text-emerald-300 border border-emerald-500/30"
                      : "bg-amber-500/20 text-amber-300 border border-amber-500/30"
                  ].join(" ")}
                >
                  {isKiosk ? "Activo" : "Inactivo"}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <button
                  onClick={async () => {
                    if ((window as any).electronAPI?.window?.setKiosk) {
                      const active = await (window as any).electronAPI.window.setKiosk(true);
                      setIsKiosk(active);
                      toast({ title: "Kiosko Activado", description: "La aplicación ha entrado en modo kiosko nativo." });
                    } else {
                      setIsKiosk(true);
                      toast({ title: "Kiosko Simulado", description: "Modo Kiosko simulado activado." });
                    }
                  }}
                  className={[
                    "py-3.5 rounded-xl font-bold text-sm transition border-2 flex items-center justify-center gap-2",
                    isKiosk
                      ? "bg-emerald-600/25 border-emerald-500/30 text-emerald-300 cursor-default"
                      : "bg-emerald-500 text-black border-emerald-500 hover:bg-emerald-400 active:scale-95"
                  ].join(" ")}
                >
                  🚀 Activar Kiosko
                </button>

                <button
                  onClick={async () => {
                    if ((window as any).electronAPI?.window?.setKiosk) {
                      const active = await (window as any).electronAPI.window.setKiosk(false);
                      setIsKiosk(active);
                      toast({ title: "Kiosko Desactivado", description: "La aplicación ha salido de modo kiosko." });
                    } else {
                      setIsKiosk(false);
                      toast({ title: "Kiosko Simulado", description: "Modo Kiosko simulado desactivado." });
                    }
                  }}
                  className={[
                    "py-3.5 rounded-xl font-bold text-sm transition border-2 flex items-center justify-center gap-2",
                    !isKiosk
                      ? "bg-zinc-900 border-white/5 text-white/30 cursor-default"
                      : "bg-white text-black border-white hover:bg-white/95 active:scale-95"
                  ].join(" ")}
                >
                  🛑 Desactivar
                </button>
              </div>
            </div>

            {/* 2. Métricas de Diagnóstico */}
            <div className="bg-white/5 border border-white/5 rounded-2xl p-5 flex flex-col gap-3">
              <h3 className="font-bold text-sm text-white/70 flex items-center gap-1.5 uppercase tracking-wider">
                📊 Diagnóstico de Hardware
              </h3>
              {sysMetrics ? (
                <div className="grid grid-cols-2 gap-x-4 gap-y-3 text-xs mt-1">
                  <div className="flex flex-col gap-0.5">
                    <span className="text-white/40">CPU</span>
                    <span className="font-semibold text-white/90 truncate">{sysMetrics.cpu?.model}</span>
                  </div>
                  <div className="flex flex-col gap-0.5">
                    <span className="text-white/40">Procesadores</span>
                    <span className="font-semibold text-white/90">{sysMetrics.cpu?.cores} núcleos</span>
                  </div>
                  <div className="flex flex-col gap-0.5">
                    <span className="text-white/40">Uso de CPU</span>
                    <div className="flex items-center gap-2 mt-0.5">
                      <div className="flex-1 h-1.5 bg-white/10 rounded-full overflow-hidden">
                        <div
                          className="h-full bg-primary transition-all duration-300"
                          style={{ width: `${sysMetrics.cpu?.usage}%` }}
                        />
                      </div>
                      <span className="font-mono font-bold text-[10px] w-8 text-right">{sysMetrics.cpu?.usage}%</span>
                    </div>
                  </div>
                  <div className="flex flex-col gap-0.5">
                    <span className="text-white/40">Uso de RAM</span>
                    <div className="flex items-center gap-2 mt-0.5">
                      <div className="flex-1 h-1.5 bg-white/10 rounded-full overflow-hidden">
                        <div
                          className="h-full bg-indigo-400 transition-all duration-300"
                          style={{ width: `${sysMetrics.memory?.usage}%` }}
                        />
                      </div>
                      <span className="font-mono font-bold text-[10px] w-8 text-right">{sysMetrics.memory?.usage}%</span>
                    </div>
                  </div>
                  <div className="flex flex-col gap-0.5 col-span-2 border-t border-white/5 pt-2 mt-1">
                    <div className="flex justify-between items-center text-[10px] text-white/50">
                      <span>Plataforma: {sysMetrics.os?.platform} ({sysMetrics.os?.arch})</span>
                      <span>Host: {sysMetrics.os?.hostname}</span>
                    </div>
                    <div className="text-[10px] text-primary/80 font-mono mt-1 bg-black/40 px-2.5 py-1 rounded-md border border-white/5 truncate flex items-center justify-between">
                      <span>📂 Logs: ~/.brave-turing/logs/app.log</span>
                      <span className="text-[9px] text-white/40">Activo (REQ/RES)</span>
                    </div>
                  </div>
                </div>
              ) : (
                <p className="text-xs text-white/30 animate-pulse my-2">Cargando telemetría en tiempo real...</p>
              )}
            </div>

            {/* 3. Pruebas de Sistema */}
            <div className="bg-white/5 border border-white/5 rounded-2xl p-5 flex flex-col gap-3">
              <h3 className="font-bold text-sm text-white/70 flex items-center gap-1.5 uppercase tracking-wider">
                🧪 Simulación y Pruebas
              </h3>
              
              <button
                onClick={async () => {
                  const api = (window as any).electronAPI?.pos;
                  if (!api?.checkPrinter) {
                    toast({ title: "Modo Navegador", description: "API de impresora no disponible en entorno web." });
                    return;
                  }
                  toast({ title: "Verificando...", description: "Comprobando estado de la impresora." });
                  try {
                    const res = await api.checkPrinter();
                    if (res.available) {
                      toast({ title: "Impresora Detectada 🖨️", description: `Estado OK (${res.details || '/dev/usb/lp0'})` });
                      if (api.printTestPage) {
                        await api.printTestPage();
                        toast({ title: "Impresión de Prueba", description: "Ticket de prueba enviado a la impresora." });
                      }
                    } else {
                      toast({ title: "Impresora No Detectada ⚠️", description: "Comprueba el cable USB o CUPS en la Raspberry Pi.", variant: "destructive" });
                    }
                  } catch (err: any) {
                    toast({ title: "Error al Probar Impresora", description: err.message || "Error desconocido", variant: "destructive" });
                  }
                }}
                className="w-full py-3.5 rounded-xl font-bold text-xs bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 hover:bg-emerald-500 hover:text-black transition flex items-center justify-center gap-1.5"
              >
                🖨️ Probar Impresora Térmica
              </button>

              <button
                onClick={() => {
                  setShowMenu(false);
                  trigger401();
                  toast({ title: "Error 401 Simulado", description: "Se ha bloqueado la sesión por falta de autorización." });
                }}
                className="w-full py-3.5 rounded-xl font-bold text-xs bg-amber-500/20 text-amber-300 border border-amber-500/30 hover:bg-amber-500 hover:text-black transition flex items-center justify-center gap-1.5"
              >
                ⚠️ Simular Error 401 (Bloquear App)
              </button>
            </div>

            {/* 4. Acciones Finales */}
            <div className="flex justify-between items-center gap-3 border-t border-white/10 pt-4 mt-1">
              <button
                onClick={() => {
                  if ((window as any).electronAPI?.window?.close) {
                    (window as any).electronAPI.window.close();
                  } else {
                    toast({ title: "Cierre Simulado", description: "La aplicación se habría cerrado nativamente en el tótem." });
                  }
                }}
                className="px-4 py-3.5 rounded-xl font-bold text-xs bg-red-500/20 text-red-300 border border-red-500/30 hover:bg-red-500 hover:text-white transition flex items-center gap-1.5"
              >
                🔌 Apagar App/Tótem
              </button>
              
              <button
                onClick={() => setShowMenu(false)}
                className="px-6 py-3.5 rounded-xl font-bold text-xs bg-white text-black hover:bg-white/90 active:scale-95 transition"
              >
                Finalizar Configuración
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 💳 MODAL DE PRUEBA DE TRANSACCIÓN POS */}
      {showTestModal && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-zinc-900 border border-white/10 rounded-[2rem] p-8 w-full max-w-[480px] shadow-2xl flex flex-col gap-6 text-white text-center relative overflow-hidden">
            <button
              onClick={closeTestModal}
              className="absolute top-6 right-6 text-white/50 hover:text-white transition active:scale-95"
            >
              <X className="h-5 w-5" />
            </button>

            <div>
              <div className="h-14 w-14 rounded-2xl bg-primary/10 text-primary flex items-center justify-center mx-auto mb-3 border border-primary/20">
                <CreditCard className="h-7 w-7" />
              </div>
              <h3 className="text-lg font-black tracking-tight">Prueba de Terminal POS</h3>
              <p className="text-white/40 text-xs mt-1 font-semibold">Simulando cobro de prueba por $10</p>
            </div>

            {/* Caja de Estado */}
            <div className="bg-white/5 border border-white/5 rounded-2xl p-5 flex flex-col gap-2 items-center justify-center min-h-[140px]">
              {testStatus === "connecting" && (
                <>
                  <RefreshCw className="h-7 w-7 text-primary animate-spin" />
                  <span className="text-sm font-extrabold text-white mt-2">Conectando con el POS...</span>
                  <span className="text-[10px] text-white/40">Verificando socket de red</span>
                </>
              )}

              {testStatus === "initiated" && (
                <>
                  <RefreshCw className="h-7 w-7 text-emerald-400 animate-spin" />
                  <span className="text-sm font-extrabold text-white mt-2">Iniciando Venta...</span>
                  <span className="text-[10px] text-emerald-400/70 font-semibold">Comando PAY enviado</span>
                </>
              )}

              {testStatus === "waiting" && (
                <>
                  <div className="relative flex items-center justify-center h-10 w-10">
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-primary opacity-75"></span>
                    <CreditCard className="h-6 w-6 text-primary relative z-10" />
                  </div>
                  <span className="text-sm font-extrabold text-white mt-3 uppercase tracking-wider">PASE O INSERTE TARJETA</span>
                  <span className="text-[10px] text-white/50">Esperando respuesta del terminal</span>
                  <span className="font-mono text-xs text-primary/70 mt-1 font-bold">Tiempo: {testElapsed}s</span>
                </>
              )}

              {testStatus === "approved" && (
                <>
                  <span className="text-3xl">✅</span>
                  <span className="text-sm font-black text-emerald-400 mt-2">TRANSACCIÓN APROBADA</span>
                  {testResult && (
                    <div className="text-[10px] text-white/50 flex flex-col gap-0.5 mt-1 font-mono text-left max-w-xs border-t border-white/5 pt-1.5 w-full">
                      <div>Tarjeta: {testResult.cardBrand} ({testResult.lastFourDigits})</div>
                      <div>Código Aut: {testResult.authorizationCode}</div>
                      <div>Nº Operación: {testResult.operationNumber}</div>
                    </div>
                  )}
                </>
              )}

              {testStatus === "rejected" && (
                <>
                  <span className="text-3xl">❌</span>
                  <span className="text-sm font-black text-red-400 mt-2">TRANSACCIÓN RECHAZADA</span>
                  <span className="text-xs text-white/70 mt-1 font-semibold">{testError || "Operación denegada."}</span>
                </>
              )}

              {testStatus === "cancelled" && (
                <>
                  <span className="text-3xl">🚫</span>
                  <span className="text-sm font-black text-amber-400 mt-2">TRANSACCIÓN CANCELADA</span>
                  <span className="text-[10px] text-white/40 mt-1">Cerrando aplicación en el POS...</span>
                </>
              )}

              {testStatus === "error" && (
                <>
                  <span className="text-3xl">⚠️</span>
                  <span className="text-sm font-black text-red-400 mt-2 animate-pulse">ERROR EN LA CONEXIÓN</span>
                  <span className="text-xs text-white/70 text-center mt-1 px-2 font-semibold">{testError || "No se pudo comunicar con el POS."}</span>
                </>
              )}
            </div>

            {/* Acciones */}
            <div className="flex gap-3">
              {["connecting", "initiated", "waiting"].includes(testStatus) ? (
                <button
                  onClick={cancelTestTransaction}
                  className="w-full py-3.5 rounded-xl font-bold text-xs bg-red-500/20 text-red-300 border border-red-500/30 hover:bg-red-500 hover:text-white transition active:scale-95"
                >
                  Cancelar Prueba (Detener POS)
                </button>
              ) : (
                <button
                  onClick={closeTestModal}
                  className="w-full py-3.5 rounded-xl font-bold text-xs bg-white text-black hover:bg-white/90 transition active:scale-95"
                >
                  Cerrar Ventana
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
